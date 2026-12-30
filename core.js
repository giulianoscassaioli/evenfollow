// Lettura del report e calcoli. Nessun accesso alla rete e nessun DOM.
const has = Object.hasOwn;
const MAX_TEXT = 150e6;
const HANDLE = /^[A-Za-z0-9._]{1,30}$/;

// Il formato cambia tra follower (nome in "value") e seguiti (nome in "title", link con /_u/).
function handleOf(entry, leaf) {
  const fromLink = /instagram\.com\/(?:_u\/)?([A-Za-z0-9._]{1,30})\/?(?:[?#]|$)/.exec(leaf.href || '');
  return [leaf.value, entry.title, fromLink && fromLink[1]].find(n => typeof n === 'string' && HANDLE.test(n));
}

export function parseList(json, byTitle = false) {
  const items = Array.isArray(json) ? json : Object.values(json || {}).find(Array.isArray) || [];
  const out = {};
  for (const item of items) {
    for (const leaf of item?.string_list_data || []) {
      const name = byTitle ? (HANDLE.test(item.title) ? item.title : null) : handleOf(item, leaf);
      if (name) out[name.toLowerCase()] = Number(leaf.timestamp) || 0;
    }
  }
  return out;
}

// Nel formato HTML le date sono testo nella lingua dell'account: qui bastano le prime lettere del mese.
const MONTHS = [/^(jan|gen|ene|jän)/, /^(feb|fév|fev)/, /^(mar|mär)/, /^(apr|abr|avr)/, /^(may|mag|mai)/, /^(jun|giu|juin)/, /^(jul|lug|juil)/, /^(aug|ago|aoû)/, /^(sep|set)/, /^(oct|ott|okt|out)/, /^(nov)/, /^(dec|dic|déc|dez)/];
export function parseDate(text) {
  const a = /(\p{L}{3,})\.?\s+(\d{1,2}),?\s+(\d{4})/u.exec(text), b = /(\d{1,2})\.?\s+(?:de\s+)?(\p{L}{3,})\.?,?\s+(?:de\s+)?(\d{4})/u.exec(text);
  const [word, day, year] = a ? [a[1], a[2], a[3]] : b ? [b[2], b[1], b[3]] : [];
  const month = word ? MONTHS.findIndex(m => m.test(word.toLowerCase())) : -1;
  if (month < 0) return 0;
  const clock = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?m?/i.exec(text.slice((a || b).index + (a || b)[0].length));
  let hour = clock ? Number(clock[1]) : 12;
  if (clock?.[3]) hour = hour % 12 + (clock[3].toLowerCase() === 'p' ? 12 : 0);
  return Math.floor(new Date(Number(year), month, Number(day), hour, clock ? Number(clock[2]) : 0).getTime() / 1000);
}

// Ogni account è un link al profilo; la data è nel testo che segue, prima del link successivo.
export function parseHtml(html) {
  const link = /<a\b[^>]*href="https?:\/\/(?:www\.)?instagram\.com\/(?:_u\/)?([A-Za-z0-9._]{1,30})\/?(?:\?[^"]*)?"[^>]*>[\s\S]*?<\/a>/gi;
  const found = [...html.matchAll(link)], out = {};
  found.forEach((m, i) => {
    const rest = html.slice(m.index + m[0].length, found[i + 1]?.index ?? html.length);
    out[m[1].toLowerCase()] = parseDate(rest.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#8239;|[\u00a0\u202f]/g, ' '));
  });
  return out;
}

// Le voci più recenti usano "label_values" con etichette nella lingua dell'account: conta la posizione, non il testo.
const rows = json => (Array.isArray(json) ? json : Object.values(json || {}).find(Array.isArray) || []);
function lastHandle(fields) {
  const value = Array.isArray(fields) && fields.length >= 3 ? fields[fields.length - 1]?.value : null;
  return typeof value === 'string' && HANDLE.test(value) ? value.toLowerCase() : null;
}
function newest(pairs) {
  const out = {};
  for (const [u, t] of pairs) if (u) out[u] = Math.max(has(out, u) ? out[u] : 0, Number(t) || 0);
  return out;
}
export const parseContacts = json => newest(rows(json).map(x => [lastHandle(x?.label_values), x?.timestamp]));
// Gruppi in ordine: hashtag, titolare del post, partner. Interessa solo il titolare; testi e link non si conservano.
export const parseOwners = json => newest(rows(json).flatMap(x => {
  const groups = (Array.isArray(x?.label_values) ? x.label_values : []).filter(v => Array.isArray(v?.dict));
  return (groups[groups.length - 2]?.dict || []).map(o => [lastHandle(o?.dict), x.timestamp]);
}));
export const parseComments = json => newest(rows(json).map(x => {
  const owner = x?.string_map_data?.['Media Owner']?.value;
  return [typeof owner === 'string' && HANDLE.test(owner) ? owner.toLowerCase() : null, x?.string_map_data?.Time?.timestamp];
}));

const parseEither = (text, name) => /\.html$/i.test(name) ? parseHtml(text) : parseList(JSON.parse(text));

async function inflate(blob) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Questo browser non riesce ad aprire gli ZIP. Aggiornalo, oppure estrai lo ZIP e carica i file JSON.');
  // Limite contro ZIP costruiti apposta per esaurire la memoria.
  const reader = blob.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
  for (let size = 0, r; !(r = await reader.read()).done;) {
    if ((size += r.value.length) > MAX_TEXT) { await reader.cancel(); throw new Error('Un file del report è troppo grande per essere letto.'); }
    parts.push(r.value);
  }
  return new Blob(parts).text();
}

// Legge l'indice dello ZIP (anche oltre 4 GB). Il contenuto di un file si apre solo chiamando read().
async function openZip(file) {
  const bad = () => new Error(`${file.name}: lo ZIP sembra incompleto o danneggiato. Prova a scaricarlo di nuovo.`);
  const view = async (from, length) => new DataView(await file.slice(from, from + length).arrayBuffer());
  const u64 = (v, p) => Number(v.getBigUint64(p, true));
  const tailStart = Math.max(0, file.size - 65577);
  const tail = await view(tailStart, 65577);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw bad();
  let size = tail.getUint32(end + 12, true), start = tail.getUint32(end + 16, true);
  if (end >= 20 && tail.getUint32(end - 20, true) === 0x07064b50) {
    const big = await view(u64(tail, end - 12), 56);
    if (big.byteLength < 56 || big.getUint32(0, true) !== 0x06064b50) throw bad();
    size = u64(big, 40); start = u64(big, 48);
  }
  if (start + size > file.size) throw bad();
  const dir = await view(start, size), entries = [];
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
    const nameLen = dir.getUint16(p + 28, true), extraLen = dir.getUint16(p + 30, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLen));
    const method = dir.getUint16(p + 10, true), full = dir.getUint32(p + 24, true);
    let packed = dir.getUint32(p + 20, true), at = dir.getUint32(p + 42, true);
    for (let x = p + 46 + nameLen, stop = x + extraLen; x + 4 <= stop; x += 4 + dir.getUint16(x + 2, true)) {
      if (dir.getUint16(x, true) !== 1) continue;
      let v = x + 4;
      if (full === 0xffffffff) v += 8;
      if (packed === 0xffffffff) { packed = u64(dir, v); v += 8; }
      if (at === 0xffffffff) at = u64(dir, v);
    }
    if (!name.endsWith('/')) entries.push({ name, read: async () => {
      const local = await view(at, 30);
      if (local.byteLength < 30 || local.getUint32(0, true) !== 0x04034b50) throw bad();
      const from = at + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      const body = file.slice(from, from + packed);
      return method === 0 ? body.text() : inflate(body);
    } });
    p += 46 + nameLen + extraLen + dir.getUint16(p + 32, true);
  }
  return entries;
}

const base = name => name.split('/').pop();

// Le parti del report che l'app usa. Per una nuova funzione basta aggiungere qui un'altra voce.
const SOURCES = {
  followers: { dir: 'followers_and_following', file: /^followers(_\d+)?( ?\(\d+\))?\.(json|html)$/, parse: parseEither },
  following: { dir: 'followers_and_following', file: /^following( ?\(\d+\))?\.(json|html)$/, parse: parseEither },
  // Facoltative e solo JSON: se mancano o cambiano formato, l'app nasconde la funzione.
  pending: { dir: 'followers_and_following', file: /^pending_follow_requests\.json$/, parse: t => parseContacts(JSON.parse(t)), optional: true },
  unfollowed: { dir: 'followers_and_following', file: /^recently_unfollowed_profiles\.json$/, parse: t => parseContacts(JSON.parse(t)), optional: true },
  likes: { dir: 'likes', file: /^liked_posts(_\d+)?\.json$/, parse: t => parseOwners(JSON.parse(t)), optional: true },
  likedComments: { dir: 'likes', file: /^liked_comments(_\d+)?\.json$/, parse: t => parseList(JSON.parse(t), true), optional: true },
  comments: { dir: 'comments', file: /^(post_comments|reels_comments|hype)(_\d+)?\.json$/, parse: t => parseComments(JSON.parse(t)), optional: true },
  stories: { dir: 'story_interactions', file: /^(story_likes|stories_viewed)(_\d+)?\.json$/, parse: t => parseOwners(JSON.parse(t)), optional: true },
};
const ACTIVITY = ['likes', 'likedComments', 'comments', 'stories'];

// Aree note del report completo. Servono solo a dire cosa c'è: questi file non vengono aperti.
const SECTIONS = {
  connections: 'Follower e contatti', messages: 'Messaggi', likes: 'Mi piace', comments: 'Commenti', saved: 'Elementi salvati',
  story_interactions: 'Interazioni con le storie', media: 'Foto, video e storie', personal_information: 'Informazioni personali',
  security_and_login_information: 'Accessi e sicurezza', ads_information: 'Inserzioni', logged_information: 'Attività registrate',
  preferences: 'Preferenze', apps_and_websites_off_of_instagram: 'App e siti web', your_instagram_activity: 'Altre attività',
};
export function sectionOf(name) {
  const dirs = name.split('/').slice(0, -1);
  const activity = dirs.indexOf('your_instagram_activity');
  const key = (activity >= 0 && dirs.slice(activity + 1).find(d => has(SECTIONS, d))) || dirs.find(d => has(SECTIONS, d));
  return key ? SECTIONS[key] : 'Altro';
}

export async function readReport(fileList) {
  const entries = [], sections = {};
  for (const file of fileList) {
    if (/\.zip$/i.test(file.name)) entries.push(...await openZip(file));
    else entries.push({ name: file.name, read: () => file.text() });
  }
  const report = {};
  for (const e of entries) {
    if (e.name.includes('/')) { const s = sectionOf(e.name); sections[s] = (sections[s] || 0) + 1; }
    for (const [key, source] of Object.entries(SOURCES)) {
      if (!source.file.test(base(e.name)) || (e.name.includes('/') && e.name.split('/').at(-2) !== source.dir)) continue;
      let list;
      try { list = source.parse(await e.read(), e.name); } catch (err) {
        if (source.optional && !(err instanceof RangeError)) continue;
        throw err instanceof SyntaxError ? new Error(`Non riesco a leggere ${base(e.name)}.`) : err;
      }
      const into = report[key] ||= {};
      for (const [u, t] of Object.entries(list)) into[u] = Math.max(t, has(into, u) ? into[u] : 0);
    }
  }
  if (!report.followers || !report.following) throw new Error('Mancano follower o seguiti. Se il report è diviso in più ZIP, selezionali tutti insieme.');
  if (!Object.keys(report.following).length) throw new Error('Il report non contiene account seguiti. Controlla di aver scelto “Sempre” come intervallo di date.');
  const { followers, following, pending = null, unfollowed = null } = report;
  // Servono i Mi piace per dire che con un account non c'è interazione: senza, il confronto sarebbe falsato.
  const activity = report.likes ? newest(ACTIVITY.flatMap(k => Object.entries(report[k] || {}))) : null;
  return { followers, following, pending, unfollowed, activity, sections };
}

export const emptyState = () => ({ v: 1, report: null, before: null, keep: {}, skip: {}, done: {}, queue: [], opened: null, limit: 50, goal: null, demo: false });

export function applyReport(state, report, now) {
  const next = structuredClone(state);
  if (next.report) next.before = { followers: next.report.followers, at: next.report.at };
  next.report = { ...report, at: now };
  // L'evento più recente nel report: il report è stato creato almeno in quel momento.
  const madeAfter = Math.max(0, ...Object.values(report.following), ...Object.values(report.followers), ...Object.values(report.unfollowed || {}), ...Object.values(report.activity || {})) * 1000;
  const missed = Object.keys(next.done).filter(u => has(report.following, u) && next.done[u] < madeAfter);
  for (const u of missed) delete next.done[u];
  next.queue = []; next.opened = null; next.demo = false;
  if (next.goal === null) next.goal = Math.round(Object.keys(report.followers).length * 1.05);
  return { state: next, missed };
}

// File facoltativo che l'utente scarica da sé per riprendere un altro giorno.
export function exportChoices(state, now) {
  const { keep, skip, done, goal, limit, report } = state;
  return { app: 'igmanager', v: 1, at: now, keep, skip, done, goal, limit, followers: Object.keys(report.followers) };
}

export async function splitFiles(fileList) {
  let choices = null; const rest = [];
  for (const file of fileList) {
    if (/\.json$/i.test(file.name) && file.size < 5e6) {
      try { const j = JSON.parse(await file.text()); if (j?.app === 'igmanager' && j.v === 1) { choices = j; continue; } } catch { /* ci pensa readReport */ }
    }
    rest.push(file);
  }
  return { choices, rest };
}

export function applyChoices(state, c, now) {
  const next = structuredClone(state), report = next.report;
  const clean = o => Object.fromEntries(Object.entries(o || {}).filter(([u, t]) => HANDLE.test(u) && Number.isFinite(t)));
  const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  for (const k of ['keep', 'skip', 'done']) next[k] = { ...clean(c[k]), ...next[k] };
  if (whole(c.goal, 0, 7500)) next.goal = c.goal;
  if (whole(c.limit, 1, 100)) next.limit = c.limit;
  if (Array.isArray(c.followers)) next.before = { followers: Object.fromEntries(c.followers.filter(u => typeof u === 'string' && HANDLE.test(u)).map(u => [u, 0])), at: Number(c.at) || now };
  if (!report) return { state: next, missed: [] };
  next.report = null;
  return applyReport(next, report, report.at);
}

export function derive(state, now) {
  const { followers, following, pending, unfollowed, activity } = state.report;
  const byAge = (a, b) => (following[a] || Infinity) - (following[b] || Infinity) || a.localeCompare(b);
  const all = Object.keys(following).filter(u => !has(followers, u)).sort(byAge);
  const open = all.filter(u => !has(state.done, u) && !has(state.keep, u) && !has(state.skip, u));
  const openSet = new Set(open);
  const picked = state.queue.filter(u => openSet.has(u));
  const day = new Date(now).toDateString();
  // Anche i tolti che risultano dal report contano per il limite di oggi.
  const removed = Object.fromEntries(Object.entries(unfollowed || {}).map(([u, t]) => [u, t * 1000]));
  const times = Object.values({ ...removed, ...state.done });
  const count = Object.keys(following).filter(u => !has(state.done, u)).length;
  return {
    open, picked,
    queue: picked.length ? picked : open,
    keep: all.filter(u => has(state.keep, u)),
    skip: all.filter(u => has(state.skip, u)),
    done: Object.keys(state.done).sort((a, b) => state.done[b] - state.done[a]),
    today: times.filter(t => new Date(t).toDateString() === day).length,
    lastHour: times.filter(t => now - t < 3600e3).length,
    following: count,
    followers: Object.keys(followers).length,
    toGoal: Math.max(0, count - state.goal),
    silent: activity ? open.filter(u => !has(activity, u)) : null,
    pending: pending && Object.keys(pending).filter(u => !has(following, u)).sort((a, b) => pending[a] - pending[b]),
    unfollowed: unfollowed && Object.keys(unfollowed).filter(u => !has(following, u)).sort((a, b) => unfollowed[b] - unfollowed[a]),
    fans: Object.keys(followers).filter(u => !has(following, u)).sort((a, b) => followers[b] - followers[a]),
    lost: state.before ? Object.keys(state.before.followers).filter(u => !has(followers, u)).sort() : [],
    gained: state.before ? Object.keys(followers).filter(u => !has(state.before.followers, u)).sort() : [],
  };
}

export function demoReport(now) {
  const a = ['luna', 'marco', 'giada', 'nico', 'sole', 'teo', 'ambra', 'leo', 'iris', 'dario', 'nina', 'elio'];
  const b = ['prova', 'demo', 'esempio', 'finto', 'test'];
  const followers = {}, following = {};
  const sec = now / 1000;
  for (let i = 0; i < 180; i++) {
    const name = `${a[i % 12]}_${b[i % 5]}_${i + 1}`;
    const t = Math.round(sec - (180 - i) * 86400 * 22 - (i % 7) * 40000);
    if (i % 5 !== 0) following[name] = t;
    if (i % 5 === 0 || i % 3 === 0) followers[name] = t + 90000;
  }
  const names = Object.keys(following), pick = (n, k) => names.filter((_, i) => i % n === k);
  const activity = Object.fromEntries(pick(2, 0).map((u, i) => [u, Math.round(sec - i * 86400 * 9)]));
  const pending = { richiesta_demo_1: Math.round(sec - 86400 * 900), richiesta_demo_2: Math.round(sec - 86400 * 200) };
  const unfollowed = { tolto_demo_1: Math.round(sec - 86400 * 3) };
  return { followers, following, activity, pending, unfollowed };
}
