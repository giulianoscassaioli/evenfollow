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
const inFolder = name => !name.includes('/') || name.includes('followers_and_following/');

// Le parti del report che l'app usa. Per una nuova funzione basta aggiungere qui un'altra voce.
const SOURCES = {
  followers: { file: /^followers(_\d+)?( ?\(\d+\))?\.json$/, parse: parseList },
  following: { file: /^following( ?\(\d+\))?\.json$/, parse: parseList },
};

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
  const key = (activity >= 0 && dirs.slice(activity + 1).find(d => d in SECTIONS)) || dirs.find(d => d in SECTIONS);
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
    if (!inFolder(e.name)) continue;
    for (const [key, source] of Object.entries(SOURCES)) {
      if (!source.file.test(base(e.name))) continue;
      let json;
      try { json = JSON.parse(await e.read()); } catch (err) {
        throw err instanceof SyntaxError ? new Error(`Non riesco a leggere ${base(e.name)}.`) : err;
      }
      report[key] = Object.assign(report[key] || {}, source.parse(json));
    }
  }
  if (!report.followers && !report.following && entries.some(e => /^(followers(_\d+)?|following)\.html$/.test(base(e.name)))) throw new Error('Il report è in formato HTML. Richiedilo di nuovo scegliendo JSON.');
  if (!report.followers || !report.following) throw new Error('Mancano follower o seguiti. Se il report è diviso in più ZIP, selezionali tutti insieme.');
  if (!Object.keys(report.following).length) throw new Error('Il report non contiene account seguiti. Controlla di aver scelto “Sempre” come intervallo di date.');
  return { ...report, sections };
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
