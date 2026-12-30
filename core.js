// Report parsing and calculations. No network access and no DOM.
const has = Object.hasOwn;
const MAX_TEXT = 100e6, MAX_INDEX = 50e6, MAX_FILES = 500;
const HANDLE = /^(?!__proto__$)[a-z0-9._]{1,30}$/i;

// Followers carry the name in "value", following in "title" with a /_u/ link.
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

// HTML reports write dates as text in the account's language: the first letters of the month are enough.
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

// Each account is a profile link followed by its date. Single pass, with no backtracking over the whole file.
const PROFILE = /\bhref="https?:\/\/(?:www\.)?instagram\.com\/(?:_u\/)?([A-Za-z0-9._]{1,30})\/?(?:\?[^"]*)?"/i;
export function parseHtml(html) {
  const out = {};
  let name = null, text = '';
  const flush = () => { if (name) out[name] = parseDate(text.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#8239;|[\u00a0\u202f]/g, ' ')); };
  for (const part of html.split(/<a\b/i).slice(1)) {
    const found = PROFILE.exec(part.slice(0, 1000))?.[1];
    if (!found || !HANDLE.test(found)) continue;
    flush();
    const close = part.indexOf('</a>');
    name = found.toLowerCase(); text = close < 0 ? '' : part.slice(close + 4, close + 604);
  }
  flush();
  return out;
}

// Newer sections use "label_values" with labels in the account's language: position matters, not text.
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
// Groups come in order: hashtags, post owner, partners. Only the owner is kept; captions and links are discarded.
export const parseOwners = json => newest(rows(json).flatMap(x => {
  const groups = (Array.isArray(x?.label_values) ? x.label_values : []).filter(v => Array.isArray(v?.dict));
  return (groups[groups.length - 2]?.dict || []).map(o => [lastHandle(o?.dict), x.timestamp]);
}));
export const parseComments = json => newest(rows(json).map(x => {
  const owner = x?.string_map_data?.['Media Owner']?.value;
  return [typeof owner === 'string' && HANDLE.test(owner) ? owner.toLowerCase() : null, x?.string_map_data?.Time?.timestamp];
}));

const parseEither = (text, name) => /\.html$/i.test(name) ? parseHtml(text) : parseList(JSON.parse(text));

// Errors carry a code; the interface turns it into text in the chosen language.
const fail = (code, file) => Object.assign(new Error(code), { code, file });

// Reads one entry within the report's overall budget, so crafted files can't exhaust memory.
async function readText(blob, packed, budget) {
  if (!packed) {
    if ((budget.left -= blob.size) < 0) throw fail('tooBig');
    return blob.text();
  }
  if (typeof DecompressionStream === 'undefined') throw fail('oldBrowser');
  const reader = blob.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
  for (let r; !(r = await reader.read()).done;) {
    if ((budget.left -= r.value.length) < 0) { await reader.cancel(); throw fail('tooBig'); }
    parts.push(r.value);
  }
  return new Blob(parts).text();
}

// Reads the ZIP index (ZIP64 included). An entry's content is only opened by calling read().
async function openZip(file) {
  const bad = () => fail('badZip', file.name);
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
  if (size > MAX_INDEX) throw fail('tooBig');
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
    if (!name.endsWith('/')) entries.push({ name, read: async budget => {
      const local = await view(at, 30);
      if (local.byteLength < 30 || local.getUint32(0, true) !== 0x04034b50) throw bad();
      const from = at + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      const body = file.slice(from, from + packed);
      return readText(body, method !== 0, budget);
    } });
    p += 46 + nameLen + extraLen + dir.getUint16(p + 32, true);
  }
  return entries;
}

const base = name => name.split('/').pop();

// The parts of the report the app uses. New features start by adding an entry here.
const SOURCES = {
  followers: { dir: 'followers_and_following', file: /^followers(_\d+)?( ?\(\d+\))?\.(json|html)$/, parse: parseEither },
  following: { dir: 'followers_and_following', file: /^following( ?\(\d+\))?\.(json|html)$/, parse: parseEither },
  // Optional and JSON only: if they are missing or change format, the app hides the feature.
  pending: { dir: 'followers_and_following', file: /^pending_follow_requests\.json$/, parse: t => parseContacts(JSON.parse(t)), optional: true },
  unfollowed: { dir: 'followers_and_following', file: /^recently_unfollowed_profiles\.json$/, parse: t => parseContacts(JSON.parse(t)), optional: true },
  likes: { dir: 'likes', file: /^liked_posts(_\d+)?\.json$/, parse: t => parseOwners(JSON.parse(t)), optional: true },
  likedComments: { dir: 'likes', file: /^liked_comments(_\d+)?\.json$/, parse: t => parseList(JSON.parse(t), true), optional: true },
  comments: { dir: 'comments', file: /^(post_comments|reels_comments|hype)(_\d+)?\.json$/, parse: t => parseComments(JSON.parse(t)), optional: true },
  stories: { dir: 'story_interactions', file: /^(story_likes|stories_viewed)(_\d+)?\.json$/, parse: t => parseOwners(JSON.parse(t)), optional: true },
};
const ACTIVITY = ['likes', 'likedComments', 'comments', 'stories'];

// Known areas of a full report, only used to say what it contains.
const SECTIONS = new Set(['connections', 'messages', 'likes', 'comments', 'saved', 'story_interactions', 'media', 'personal_information', 'security_and_login_information',
  'ads_information', 'logged_information', 'preferences', 'apps_and_websites_off_of_instagram', 'your_instagram_activity']);
export function sectionOf(name) {
  const dirs = name.split('/').slice(0, -1);
  const activity = dirs.indexOf('your_instagram_activity');
  const key = (activity >= 0 && dirs.slice(activity + 1).find(d => SECTIONS.has(d))) || dirs.find(d => SECTIONS.has(d));
  return key || 'other';
}

export async function readReport(fileList) {
  const entries = [], sections = {}, budget = { left: MAX_TEXT };
  let opened = 0;
  for (const file of fileList) {
    if (/\.zip$/i.test(file.name)) {
      let found;
      try { found = await openZip(file); } catch (err) { throw err.constructor === Error ? err : fail('badZip', file.name); }
      for (const e of found) entries.push(e);
    }
    else entries.push({ name: file.name, read: b => readText(file, false, b) });
  }
  const report = {};
  for (const e of entries) {
    if (e.name.includes('/')) { const s = sectionOf(e.name); sections[s] = (sections[s] || 0) + 1; }
    for (const [key, source] of Object.entries(SOURCES)) {
      if (!source.file.test(base(e.name)) || (e.name.includes('/') && e.name.split('/').at(-2) !== source.dir)) continue;
      if (++opened > MAX_FILES) throw fail('tooBig');
      let list;
      try { list = source.parse(await e.read(budget), e.name); } catch (err) {
        if (budget.left < 0) throw err;
        if (source.optional) continue;
        throw err.constructor === Error ? err : fail('unreadable', base(e.name));
      }
      const into = report[key] ||= {};
      for (const [u, t] of Object.entries(list)) into[u] = Math.max(t, has(into, u) ? into[u] : 0);
    }
  }
  if (!report.followers || !report.following) throw fail('missing');
  if (!Object.keys(report.following).length) throw fail('noFollowing');
  const { followers, following, pending = null, unfollowed = null } = report;
  // Without likes, "no interaction" would be misleading, so the feature needs them.
  const activity = report.likes ? newest(ACTIVITY.flatMap(k => Object.entries(report[k] || {}))) : null;
  return { followers, following, pending, unfollowed, activity, sections };
}

export const emptyState = () => ({ v: 1, report: null, before: null, keep: {}, skip: {}, done: {}, queue: [], opened: null, limit: 50, goal: null });

export function applyReport(state, report, now) {
  const next = structuredClone(state);
  if (next.report) next.before = { followers: next.report.followers, at: next.report.at };
  next.report = { ...report, at: now };
  // The newest event in the report: the report was created at that moment or later.
  let latest = 0;
  for (const part of [report.following, report.followers, report.unfollowed, report.activity]) for (const t of Object.values(part || {})) if (t > latest) latest = t;
  const madeAfter = latest * 1000;
  const missed = Object.keys(next.done).filter(u => has(report.following, u) && next.done[u] < madeAfter);
  for (const u of missed) delete next.done[u];
  next.queue = []; next.opened = null;
  if (next.goal === null) next.goal = Math.round(Object.keys(report.followers).length * 1.05);
  return { state: next, missed };
}

// Optional file the user downloads to continue another day.
export function exportChoices(state, now) {
  const { keep, skip, done, goal, limit, report } = state;
  return { app: 'evenfollow', v: 1, at: now, keep, skip, done, goal, limit, followers: Object.keys(report.followers) };
}

export async function splitFiles(fileList) {
  let choices = null; const rest = [];
  for (const file of fileList) {
    if (/\.json$/i.test(file.name) && file.size < 5e6) {
      try { const j = JSON.parse(await file.text()); if (['evenfollow', 'igmanager'].includes(j?.app) && j.v === 1) { choices = j; continue; } } catch { /* readReport reports it */ }
    }
    rest.push(file);
  }
  return { choices, rest };
}

export function applyChoices(state, c, now) {
  const next = structuredClone(state), report = next.report;
  const clean = o => Object.fromEntries(Object.entries(o || {}).filter(([u, t]) => HANDLE.test(u) && Number.isFinite(t) && t > 0 && t <= now).map(([u, t]) => [u.toLowerCase(), t]));
  const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  for (const k of ['keep', 'skip', 'done']) next[k] = { ...clean(c[k]), ...next[k] };
  if (whole(c.goal, 0, 7500)) next.goal = c.goal;
  if (whole(c.limit, 1, 100)) next.limit = c.limit;
  if (Array.isArray(c.followers)) next.before = { followers: Object.fromEntries(c.followers.filter(u => typeof u === 'string' && HANDLE.test(u)).map(u => [u.toLowerCase(), 0])), at: c.at > 0 && c.at <= now ? c.at : now };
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
  const silent = activity ? open.filter(u => !has(activity, u)) : null, silentSet = new Set(silent);
  const picked = state.queue.filter(u => openSet.has(u));
  const day = new Date(now).toDateString();
  // Unfollows listed in the report also count towards today's limit.
  const removed = Object.fromEntries(Object.entries(unfollowed || {}).map(([u, t]) => [u, t * 1000]));
  const times = Object.values({ ...removed, ...state.done });
  const count = Object.keys(following).filter(u => !has(state.done, u)).length;
  return {
    open, picked,
    // Suggested order: accounts without interactions first, each group from the oldest.
    queue: picked.length ? picked : silent ? [...silent, ...open.filter(u => !silentSet.has(u))] : open,
    keep: all.filter(u => has(state.keep, u)),
    skip: all.filter(u => has(state.skip, u)),
    done: Object.keys(state.done).sort((a, b) => state.done[b] - state.done[a]),
    today: times.filter(t => new Date(t).toDateString() === day).length,
    lastHour: times.filter(t => now - t < 3600e3).length,
    following: count,
    followers: Object.keys(followers).length,
    toGoal: Math.max(0, count - state.goal),
    silent,
    pending: pending && Object.keys(pending).filter(u => !has(following, u)).sort((a, b) => pending[a] - pending[b]),
    unfollowed: unfollowed && Object.keys(unfollowed).filter(u => !has(following, u)).sort((a, b) => unfollowed[b] - unfollowed[a]),
    fans: Object.keys(followers).filter(u => !has(following, u)).sort((a, b) => followers[b] - followers[a]),
    lost: state.before ? Object.keys(state.before.followers).filter(u => !has(followers, u)).sort() : [],
    gained: state.before ? Object.keys(followers).filter(u => !has(state.before.followers, u)).sort() : [],
  };
}

// Made-up data for "View an example".
export function exampleReport(now) {
  const a = ['luna', 'marco', 'jade', 'nico', 'sole', 'theo', 'amber', 'leo', 'iris', 'dario', 'nina', 'elio'], b = ['example', 'sample', 'demo', 'test', 'fake'];
  const followers = {}, following = {}, activity = {}, sec = Math.floor(now / 1000), day = 86400;
  for (let i = 0; i < 180; i++) {
    const name = `${a[i % 12]}_${b[i % 5]}_${i + 1}`, t = sec - (180 - i) * day * 22 - (i % 7) * 40000;
    if (i % 5) following[name] = t;
    if (i % 5 === 0 || i % 3 === 0) followers[name] = t + 90000;
    if (i % 5 && i % 2) activity[name] = sec - i * day * 2;
  }
  return { followers, following, activity, pending: { request_example_1: sec - 900 * day, request_example_2: sec - 200 * day }, unfollowed: { removed_example_1: sec - 3 * day } };
}
