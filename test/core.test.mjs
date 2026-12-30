import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { readReport, sectionOf, parseDate, splitFiles, applyChoices, exportChoices, applyReport, derive, emptyState, exampleReport } from '../core.js';

const er = (u, t) => ({ title: '', string_list_data: [{ href: `https://www.instagram.com/${u}`, value: u, timestamp: t }] });
const ing = (u, t) => ({ title: u, string_list_data: [{ href: `https://www.instagram.com/_u/${u}`, timestamp: t }] });
const NOW = new Date('2026-12-30T12:00:00').getTime();

const b = (n, f) => { const x = Buffer.alloc(n); f(x); return x; };
function zip(files, method = 8) {
  const parts = [], dirs = []; let at = 0;
  for (const [file, text] of Object.entries(files)) {
    const n = Buffer.from(file.includes('/') ? file : 'connections/followers_and_following/' + file), d = method ? deflateRawSync(text) : Buffer.from(text), pos = at;
    parts.push(b(30, x => { x.writeUInt32LE(0x04034b50, 0); x.writeUInt16LE(method, 8); x.writeUInt16LE(n.length, 26); }), n, d);
    at += 30 + n.length + d.length;
    dirs.push(b(46, x => { x.writeUInt32LE(0x02014b50, 0); x.writeUInt16LE(method, 10); x.writeUInt32LE(d.length, 20); x.writeUInt32LE(Buffer.byteLength(text), 24); x.writeUInt16LE(n.length, 28); x.writeUInt32LE(pos, 42); }), n);
  }
  const dir = Buffer.concat(dirs);
  return new File([...parts, dir, b(22, x => { x.writeUInt32LE(0x06054b50, 0); x.writeUInt32LE(dir.length, 12); x.writeUInt32LE(at, 16); })], 'instagram.zip');
}
const good = { 'followers_1.json': JSON.stringify([er('amico', 100)]), 'followers_2.json': JSON.stringify([er('nuova', 300)]),
  'following.json': JSON.stringify({ relationships_following: [ing('recente', 250), ing('amico', 90), ing('vecchio', 50)] }),
  'blocked_profiles.json': '{"x":[]}' };

for (const method of [8, 0]) test(`reads a ZIP, method ${method}`, async () => {
  const r = await readReport([zip(good, method)]);
  assert.deepEqual({ followers: r.followers, following: r.following }, { followers: { amico: 100, nuova: 300 }, following: { recente: 250, amico: 90, vecchio: 50 } });
});
test('clear error codes', async () => {
  await assert.rejects(readReport([zip({ 'following.html': 'x', 'followers_1.html': 'x' })]), /noFollowing/);
  await assert.rejects(readReport([zip({ 'following.json': good['following.json'] })]), /missing/);
  await assert.rejects(readReport([new File(['no'], 'a.zip')]), /badZip/);
});
test('order, kept accounts, counts', async () => {
  const s = applyReport(emptyState(), await readReport([zip(good)]), NOW).state;
  assert.deepEqual(derive(s, NOW).open, ['vecchio', 'recente']);
  s.keep.vecchio = NOW; s.done.recente = NOW;
  const d = derive(s, NOW);
  assert.deepEqual([d.open, d.keep, d.today, d.following], [[], ['vecchio'], 1, 2]);
  assert.equal(derive(s, NOW + 86400e3).today, 0);
});
test('new report: missed unfollows and lost followers', async () => {
  let s = applyReport(emptyState(), await readReport([zip(good)]), NOW).state;
  s.done.vecchio = 200e3; s.done.recente = 900e3; s.keep.amico = 1;
  const r = { followers: { nuova: 300 }, following: { vecchio: 50, recente: 250 } };
  const out = applyReport(s, r, NOW);
  assert.deepEqual(out.missed, ['vecchio']);
  assert.ok('recente' in out.state.done && 'amico' in out.state.keep);
  assert.deepEqual(derive(out.state, NOW).lost, ['amico']);
});

// Hand-built ZIP64: 32-bit fields are saturated and the real values sit in the extended fields.
function zip64(files) {
  const parts = [], dirs = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), d = Buffer.from(text), pos = at;
    const local = b(30, x => { x.writeUInt32LE(0x04034b50, 0); x.writeUInt16LE(n.length, 26); });
    parts.push(local, n, d); at += 30 + n.length + d.length;
    dirs.push(b(46, x => { x.writeUInt32LE(0x02014b50, 0); x.writeUInt32LE(0xffffffff, 20); x.writeUInt32LE(0xffffffff, 24); x.writeUInt16LE(n.length, 28); x.writeUInt16LE(28, 30); x.writeUInt32LE(0xffffffff, 42); }), n,
      b(28, x => { x.writeUInt16LE(1, 0); x.writeUInt16LE(24, 2); x.writeBigUInt64LE(BigInt(d.length), 4); x.writeBigUInt64LE(BigInt(d.length), 12); x.writeBigUInt64LE(BigInt(pos), 20); }));
  }
  const dir = Buffer.concat(dirs), end64 = at + dir.length;
  return new File([...parts, dir,
    b(56, x => { x.writeUInt32LE(0x06064b50, 0); x.writeBigUInt64LE(BigInt(dir.length), 40); x.writeBigUInt64LE(BigInt(at), 48); }),
    b(20, x => { x.writeUInt32LE(0x07064b50, 0); x.writeBigUInt64LE(BigInt(end64), 8); }),
    b(22, x => { x.writeUInt32LE(0x06054b50, 0); x.writeUInt32LE(0xffffffff, 12); x.writeUInt32LE(0xffffffff, 16); })], 'grande.zip');
}
const P = 'connections/followers_and_following/';
test('ZIP64 format', async () => {
  const r = await readReport([zip64({ [P + 'followers_1.json']: good['followers_1.json'], [P + 'following.json']: good['following.json'] })]);
  assert.deepEqual(r.followers, { amico: 100 });
  assert.equal(Object.keys(r.following).length, 3);
});
test('full report split across ZIPs, without opening the rest', async () => {
  const r = await readReport([
    zip64({ 'media/posts/a.jpg': 'x', 'your_instagram_activity/messages/inbox/tizio/message_1.json': 'NON JSON', 'your_instagram_activity/altro/following.json': 'NON JSON', [P + 'followers_1.json']: good['followers_1.json'] }),
    zip64({ [P + 'following.json']: good['following.json'], 'media/posts/b.jpg': 'x' })]);
  assert.deepEqual(r.sections, { media: 2, messages: 1, your_instagram_activity: 1, connections: 2 });
  assert.equal(sectionOf('instagram-x/your_instagram_activity/likes/liked_posts.json'), 'likes');
});

const day = t => { const d = new Date(t * 1000); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${d.getMinutes()}`; };
test('HTML dates in several languages', () => {
  assert.equal(day(parseDate('Mar 20, 2013 8:05 pm')), '2013-3-20 20:5');
  assert.equal(day(parseDate('dic 9, 2015 12:30 am')), '2015-12-9 0:30');
  assert.equal(day(parseDate('29 dicembre 2026, 17:05')), '2026-12-29 17:5');
  assert.equal(day(parseDate('5 de mayo de 2020 9:00')), '2020-5-5 9:0');
  assert.equal(parseDate('03/04/2020'), 0);
  assert.equal(parseDate(''), 0);
});
test('reads an HTML report', async () => {
  const page = rows => `<html><head><style>a{color:red}</style></head><body><a href="../../index.html">Home</a><a href="https://www.instagram.com/">Instagram</a>${rows}</body></html>`;
  const r = await readReport([zip({
    'followers_1.html': page('<div><div><a target="_blank" href="https://www.instagram.com/amico">amico</a></div><div>Jul 9, 2014 3:12 pm</div></div>'),
    'following.html': page('<div><h2>Vecchio.1</h2><div><a target="_blank" href="https://www.instagram.com/_u/Vecchio.1">https://www.instagram.com/_u/Vecchio.1</a></div><div>mar 20, 2013 8:05 am</div></div><div><h2>amico</h2><a href="https://www.instagram.com/_u/amico">x</a><div>lug 9, 2014 3:12 pm</div></div>') })]);
  assert.deepEqual(Object.keys(r.followers), ['amico']);
  assert.deepEqual(Object.entries(r.following).map(([u, t]) => [u, day(t)]), [['vecchio.1', '2013-3-20 8:5'], ['amico', '2014-7-9 15:12']]);
});

test('choices file round trip', async () => {
  const s = applyReport(emptyState(), await readReport([zip(good)]), NOW).state;
  s.keep.vecchio = NOW; s.done.recente = NOW; s.goal = 7;
  const file = new File([JSON.stringify(exportChoices(s, NOW))], 'igmanager-scelte.json');
  const { choices, rest } = await splitFiles([file, zip(good)]);
  assert.equal(rest.length, 1);
  const fresh = applyChoices(emptyState(), choices, NOW).state;
  const next = applyReport(fresh, { followers: { nuova: 300 }, following: { vecchio: 50, recente: 250 } }, NOW).state;
  const d = derive(next, NOW);
  assert.deepEqual([d.open, d.keep, d.done, d.lost, next.goal], [[], ['vecchio'], ['recente'], ['amico'], 7]);
  const late = applyChoices(applyReport(emptyState(), await readReport([zip(good)]), NOW).state, choices, NOW).state;
  assert.deepEqual(derive(late, NOW).keep, ['vecchio']);
  const bad = applyChoices(emptyState(), { keep: { '<img>': 1, ok: 'x' }, goal: 'a', limit: 1e9, followers: [1, '<b>'] }, NOW).state;
  assert.deepEqual([bad.keep, bad.goal, bad.limit, bad.before.followers], [{}, null, 50, {}]);
});

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('privacy: no storage and no network in the code', () => {
  const code = src('app.js') + src('core.js') + src('worker.js') + src('i18n.js');
  assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|document\.cookie|caches\.|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|RTCPeer|navigator\.share|innerHTML|insertAdjacentHTML|eval\(|console\./);
  const hosts = [...(code + src('index.html') + src('style.css') + src('sw.js')).matchAll(/https?:\/\/([^/'"`\s)]+)/g)].map(m => m[1]);
  assert.deepEqual([...new Set(hosts)].filter(h => !['www.instagram.com', 'accountscenter.instagram.com', 'www.w3.org'].includes(h) && !h.includes('(')), []);
});
test('privacy: the page cannot send data', () => {
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(src('index.html'))[1];
  for (const rule of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "script-src 'self'", "base-uri 'none'", "require-trusted-types-for 'script'"]) {
    assert.ok(csp.includes(rule), rule);
    if (!rule.startsWith('connect-src')) assert.ok(src('_headers').includes(rule), `_headers: ${rule}`);
  }
  assert.match(src('index.html'), /name="referrer" content="no-referrer"/);
  assert.match(src('sw.js'), /ALLOWED\.has/);
});
test('names that match JavaScript built-ins', () => {
  const s = applyReport(emptyState(), { followers: { amico: 1 }, following: { constructor: 5, amico: 6 } }, NOW).state;
  assert.deepEqual(derive(s, NOW).open, ['constructor']);
});

const contact = (u, t) => ({ timestamp: t, media: [], label_values: [{ label: 'URL', value: 'https://altro.sito/x' }, { label: 'Nome', value: 'Nome' }, { label: 'Nome utente', value: u }] });
const post = (owner, t, partner) => ({ timestamp: t, media: [], label_values: [{ label: 'URL', value: 'https://www.instagram.com/p/x/' },
  { title: 'Hashtag', dict: [{ title: '', dict: [{ label: 'Nome', value: 'festa' }] }] },
  { title: 'Titolare', dict: owner ? [{ title: '', dict: contact(owner).label_values }] : [] },
  { title: 'Brand partner', dict: partner ? [{ title: '', dict: contact(partner).label_values }] : [] }] });
const A = 'your_instagram_activity/';
test('extended report: interactions, requests, unfollows', async () => {
  const r = await readReport([zip({ ...good, 'pending_follow_requests.json': JSON.stringify([contact('Privato', 20)]),
    'recently_unfollowed_profiles.json': JSON.stringify([contact('via', NOW / 1000 - 60), contact('amico', 5)]),
    [A + 'likes/liked_posts.json']: JSON.stringify([post('Vecchio', 70), post('vecchio', 60), post(null, 80, 'recente')]),
    [A + 'comments/post_comments_1.json']: JSON.stringify([{ string_map_data: { Comment: { value: 'ciao' }, 'Media Owner': { value: 'vecchio' }, Time: { timestamp: 99 } } }]),
    [A + 'messages/inbox/x/liked_posts.json']: 'NON JSON' })]);
  assert.deepEqual([r.activity, r.pending], [{ vecchio: 99 }, { privato: 20 }]);
  const d = derive(applyReport(emptyState(), r, NOW).state, NOW);
  assert.deepEqual([d.silent, d.pending, d.unfollowed, d.fans, d.today], [['recente'], ['privato'], ['via'], ['nuova'], 1]);
});
test('missing or broken optional sections: the basics still work', async () => {
  const r = await readReport([zip({ ...good, 'pending_follow_requests.json': 'NON JSON', [A + 'story_interactions/story_likes.json']: JSON.stringify([post('vecchio', 1)]) })]);
  const d = derive(applyReport(emptyState(), r, NOW).state, NOW);
  assert.deepEqual([d.silent, d.pending, d.unfollowed, d.open], [null, null, null, ['vecchio', 'recente']]);
});

test('security: files crafted to freeze the app', async () => {
  const html = t => [new File([t], 'following.html'), new File([good['followers_1.json']], 'followers_1.json')];
  const start = performance.now();
  await assert.rejects(readReport(html('<a '.repeat(300000))), /noFollowing/);
  await readReport(html('<a href="https://www.instagram.com/x">'.repeat(100000)));
  assert.ok(performance.now() - start < 3000);
  const big = Buffer.alloc(80e6, 32); big.write('[]');
  await assert.rejects(readReport([zip({ ...good, 'followers_3.json': big, 'followers_4.json': big })]), /tooBig/);
  await assert.rejects(readReport([zip({ ...good, 'followers_3.json': big, 'followers_4.json': big }, 0)]), /tooBig/);
  const many = Object.fromEntries(Array.from({ length: 300000 }, (_, i) => ['u' + i, 1]));
  assert.equal(derive(applyReport(emptyState(), { followers: many, following: { x: 1 } }, NOW).state, NOW).followers, 300000);
});
test('security: hostile names and choices', async () => {
  const bad = ['<img src=x onerror=alert(1)>', '../../x', '__proto__', '__PROTO__', '\u202Eabc'];
  const r = await readReport([zip({ 'followers_1.json': JSON.stringify(['ok', ...bad].map(u => er(u, 1))), 'following.json': JSON.stringify([ing('buono', 1), ...bad.map(u => ing(u, 1))]) })]);
  assert.deepEqual([Object.keys(r.followers), Object.keys(r.following)], [['ok'], ['buono']]);
  const s = applyChoices(emptyState(), JSON.parse('{"keep":{"__proto__":{"rotto":1}},"done":{"futuro":1e300},"at":"<b>"}'), NOW).state;
  assert.deepEqual([s.keep, s.done, {}.rotto, s.keep.rotto], [{}, {}, undefined, undefined]);
  const upper = applyChoices(emptyState(), { keep: { Anna: 1, __PROTO__: 1 }, followers: ['Bruno', '__PROTO__'] }, NOW).state;
  assert.deepEqual([Object.keys(upper.keep), Object.keys(upper.before.followers)], [['anna'], ['bruno']]);
});
test('privacy: leaving the page clears the data, and hostile files are read in a separate worker', () => {
  assert.match(src('app.js'), /addEventListener\('pagehide', clearAll\)/);
  assert.doesNotMatch(src('app.js'), /readReport/);
  for (const f of ['sw.js', 'build.sh', 'serve.py']) assert.ok(src(f).includes('worker.js'), f);
});

test('both languages have the same texts', async () => {
  const { languages } = await import('../i18n.js');
  const shape = o => o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map(k => [k, shape(o[k])])) : typeof o;
  assert.deepEqual(shape(languages.it), shape(languages.en));
  // The guide quotes buttons and errors, so it must change when they do.
  for (const [k, l] of Object.entries(languages)) for (const n of ['load', 'open', 'removed', 'keep', 'skip', 'start', 'save']) assert.ok(JSON.stringify(l.use).includes(`“${l[n]}”`), `${k}: ${n}`);
});
test('suggested order: no interaction first, then oldest', () => {
  const s = applyReport(emptyState(), { followers: { x: 1 }, following: { a: 1, b: 2, c: 3 }, activity: { a: 9 } }, NOW).state;
  assert.deepEqual(derive(s, NOW).queue, ['b', 'c', 'a']);
  assert.ok(derive(applyReport(emptyState(), exampleReport(NOW), NOW).state, NOW).silent.length > 20);
});
