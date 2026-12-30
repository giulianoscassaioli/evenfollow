// Lettura del report e calcoli. Nessun accesso alla rete e nessun DOM.
const HANDLE = /^[A-Za-z0-9._]{1,30}$/;

// Il formato cambia tra follower (nome in "value") e seguiti (nome in "title", link con /_u/).
function handleOf(entry, leaf) {
  const fromLink = /instagram\.com\/(?:_u\/)?([A-Za-z0-9._]{1,30})\/?(?:[?#]|$)/.exec(leaf.href || '');
  return [leaf.value, entry.title, fromLink && fromLink[1]].find(n => typeof n === 'string' && HANDLE.test(n));
}

export function parseList(json) {
  const items = Array.isArray(json) ? json : Object.values(json || {}).find(Array.isArray) || [];
  const out = {};
  for (const item of items) {
    for (const leaf of item?.string_list_data || []) {
      const name = handleOf(item, leaf);
      if (name) out[name.toLowerCase()] = Number(leaf.timestamp) || 0;
    }
  }
  return out;
}

async function inflate(blob) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Questo browser non riesce ad aprire gli ZIP. Aggiornalo, oppure estrai lo ZIP e carica i file JSON.');
  return new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}

// Legge solo i file richiesti, senza caricare tutto lo ZIP in memoria.
async function readZip(file, wanted) {
  const bad = () => new Error('Lo ZIP sembra incompleto o danneggiato. Prova a scaricarlo di nuovo.');
  const tailStart = Math.max(0, file.size - 65557);
  const tail = new DataView(await file.slice(tailStart).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw bad();
  const size = tail.getUint32(end + 12, true), start = tail.getUint32(end + 16, true);
  if (start === 0xffffffff || start + size > file.size) throw bad();
  const dir = new DataView(await file.slice(start, start + size).arrayBuffer());
  const files = [];
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
    const nameLen = dir.getUint16(p + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLen));
    if (wanted(name)) {
      const method = dir.getUint16(p + 10, true), packed = dir.getUint32(p + 20, true), at = dir.getUint32(p + 42, true);
      const local = new DataView(await file.slice(at, at + 30).arrayBuffer());
      const from = at + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      const body = file.slice(from, from + packed);
      files.push({ name, text: method === 0 ? await body.text() : await inflate(body) });
    }
    p += 46 + nameLen + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  return files;
}

const base = name => name.split('/').pop();
const isFollowers = name => /^followers(_\d+)?( ?\(\d+\))?\.json$/.test(base(name));
const isFollowing = name => /^following( ?\(\d+\))?\.json$/.test(base(name));
const isHtml = name => /^(followers(_\d+)?|following)\.html$/.test(base(name));

export async function readReport(fileList) {
  const files = [];
  for (const file of fileList) {
    if (/\.zip$/i.test(file.name)) files.push(...await readZip(file, n => isFollowers(n) || isFollowing(n) || isHtml(n)));
    else files.push({ name: file.name, text: await file.text() });
  }
  const followers = {}, following = {};
  let a = false, b = false;
  for (const f of files) {
    if (!isFollowers(f.name) && !isFollowing(f.name)) continue;
    let list;
    try { list = parseList(JSON.parse(f.text)); } catch { throw new Error(`Non riesco a leggere ${base(f.name)}.`); }
    if (isFollowers(f.name)) { a = true; Object.assign(followers, list); } else { b = true; Object.assign(following, list); }
  }
  if (!a && !b && files.some(f => isHtml(f.name))) throw new Error('Il report è in formato HTML. Richiedilo di nuovo scegliendo JSON.');
  if (!a || !b) throw new Error('Mancano follower o seguiti. Nel report seleziona “Follower e persone/Pagine seguite”.');
  if (!Object.keys(following).length) throw new Error('Il report non contiene account seguiti. Controlla di aver scelto “Sempre” come intervallo di date.');
  return { followers, following };
}

export const emptyState = () => ({ v: 1, report: null, before: null, keep: {}, skip: {}, done: {}, queue: [], opened: null, limit: 50, goal: null, demo: false });

export function applyReport(state, report, now) {
  const next = structuredClone(state);
  if (next.report) next.before = { followers: next.report.followers, at: next.report.at };
  next.report = { ...report, at: now };
  // L'evento più recente nel report: il report è stato creato almeno in quel momento.
  const madeAfter = Math.max(0, ...Object.values(report.following), ...Object.values(report.followers)) * 1000;
  const missed = Object.keys(next.done).filter(u => u in report.following && next.done[u] < madeAfter);
  for (const u of missed) delete next.done[u];
  next.queue = []; next.opened = null; next.demo = false;
  if (next.goal === null) next.goal = Math.round(Object.keys(report.followers).length * 1.05);
  return { state: next, missed };
}

export function derive(state, now) {
  const { followers, following } = state.report;
  const byAge = (a, b) => (following[a] || Infinity) - (following[b] || Infinity) || a.localeCompare(b);
  const all = Object.keys(following).filter(u => !(u in followers)).sort(byAge);
  const open = all.filter(u => !(u in state.done) && !(u in state.keep) && !(u in state.skip));
  const openSet = new Set(open);
  const picked = state.queue.filter(u => openSet.has(u));
  const day = new Date(now).toDateString();
  const times = Object.values(state.done);
  const count = Object.keys(following).filter(u => !(u in state.done)).length;
  return {
    open, picked,
    queue: picked.length ? picked : open,
    keep: all.filter(u => u in state.keep),
    skip: all.filter(u => u in state.skip),
    done: Object.keys(state.done).sort((a, b) => state.done[b] - state.done[a]),
    today: times.filter(t => new Date(t).toDateString() === day).length,
    lastHour: times.filter(t => now - t < 3600e3).length,
    following: count,
    followers: Object.keys(followers).length,
    toGoal: Math.max(0, count - state.goal),
    lost: state.before ? Object.keys(state.before.followers).filter(u => !(u in followers)).sort() : [],
    gained: state.before ? Object.keys(followers).filter(u => !(u in state.before.followers)).sort() : [],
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
  return { followers, following };
}
