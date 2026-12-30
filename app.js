import { applyReport, splitFiles, applyChoices, exportChoices, derive, emptyState, exampleReport } from './core.js';
import { languages, detect } from './i18n.js';

const EXPORT_URL = 'https://accountscenter.instagram.com/info_and_permissions/dyi/';
const $ = id => document.getElementById(id);

// All data lives in these variables only: no cookies, no browser storage, no network.
let state = emptyState(), tab = 'today', filter = 'open', onlySilent = false, query = '', selected = new Set(), message = null, busy = false, toastTimer, stopReading = null, job = 0;
let lang = detect(), t = languages[lang];

const locale = () => lang === 'it' ? 'it-IT' : 'en-GB';
const fmt = n => n.toLocaleString(locale(), { useGrouping: 'always' });
const dateOf = s => s ? new Date(s * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) : null;

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'checked' || k === 'value') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
function svg(tag, attrs, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids); return e;
}
function toast(text, undo) {
  clearTimeout(toastTimer);
  $('toast').replaceChildren(h('span', {}, text), ...(undo ? [h('button', { onclick: undo }, t.undo)] : []));
  toastTimer = setTimeout(() => $('toast').replaceChildren(), 6000);
}
function change(fn, text) {
  const before = structuredClone(state);
  fn(); render();
  if (text) toast(text, () => { state = before; $('toast').replaceChildren(); render(); });
}
function go(next) { tab = next; selected.clear(); query = ''; render(); scrollTo(0, 0); $('view').focus({ preventScroll: true }); }
function clearAll() {
  job++; stopReading?.(); clearTimeout(toastTimer);
  state = emptyState(); tab = 'today'; filter = 'open'; onlySilent = false; query = ''; selected.clear(); message = null; busy = false;
  $('toast').replaceChildren(); render();
}
// Longer lists are drawn in steps: hundreds of thousands of rows at once would freeze the page.
const STEP = 500;
function rowsOf(items, row) {
  const ul = h('ul', { class: 'list' }), more = h('button', { class: 'wide', onclick: () => add() });
  let shown = 0;
  function add() {
    ul.append(...items.slice(shown, shown += STEP).map(row));
    if (shown >= items.length) more.remove(); else more.textContent = t.more(fmt(items.length - shown));
  }
  add();
  return shown < items.length ? [ul, more] : [ul];
}
function saveChoices() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(exportChoices(state, Date.now()))], { type: 'application/json' }));
  h('a', { href: url, download: `evenfollow-choices-${new Date().toLocaleDateString('sv-SE')}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast(t.saved);
}

const profile = u => state.example ? 'https://www.instagram.com/' : `https://www.instagram.com/${encodeURIComponent(u)}/`;
const external = (cls, href, text, extra = {}) => h('a', { class: `btn ${cls}`, href, target: '_blank', rel: 'noopener noreferrer', ...extra }, text);
const switcher = () => h('button', { class: 'quiet lang', 'aria-label': t.otherLabel, onclick: () => { lang = lang === 'it' ? 'en' : 'it'; t = languages[lang]; message = null; $('toast').replaceChildren(); render(); } }, t.other);
const brand = () => h('div', { class: 'brand' }, h('span', { class: 'mark', 'aria-hidden': 'true' }, h('i'), h('i')), 'EvenFollow', switcher());
const notice = () => message && h('div', { class: `note${message.error ? ' error' : ''}`, role: message.error ? 'alert' : null }, h('p', {}, message.text));
const upload = (text, cls = 'main wide') => h('button', { class: cls, onclick: () => $('file').click(), disabled: busy }, busy ? t.loading : text);

const steps = items => h('ol', { class: 'steps' }, items.map(([title, text, settings]) => h('li', {}, h('b', {}, title), h('p', {}, text),
  settings && h('dl', { class: 'settings' }, settings.map(([name, value, why]) => h('div', {}, h('dt', {}, name), h('dd', {}, h('b', {}, value), h('p', { class: 'mute small' }, why))))))));
const part = (p, open, ...body) => h('details', { class: 'card', open }, h('summary', {}, h('h3', {}, p.title), h('span', { class: 'pill' }, t.stepCount(p.steps.length))), ...body);
const guide = open => h('section', { id: 'guide' }, h('h2', {}, t.guide),
  part(t.request, open, h('p', { class: 'mute' }, t.request.note), steps(t.request.steps), h('div', { class: 'note' }, h('p', {}, h('b', {}, t.request.extra[0])), h('p', {}, t.request.extra[1])), external('wide', EXPORT_URL, t.openExport)),
  part(t.download, false, steps(t.download.steps), external('wide', EXPORT_URL, t.openExport)),
  part(t.use, false, steps(t.use.steps)),
  h('details', { class: 'card' }, h('summary', {}, h('h3', {}, t.help.title), h('span', { class: 'pill' }, String(t.help.items.length))), t.help.items.map(([q, answer]) => h('div', { class: 'answer' }, h('b', {}, q), h('p', {}, answer)))));
const privacy = () => h('section', { class: 'card' }, h('h2', {}, t.privacy), t.privacyText.map(p => h('p', {}, p)), h('p', { class: 'mute small' }, t.independent));

function welcome() {
  return [brand(), h('h1', {}, t.tagline), h('p', { class: 'mute' }, t.intro), notice(),
    h('div', { class: 'stack' }, upload(t.load), h('button', { class: 'wide', onclick: () => $('guide').scrollIntoView() }, t.noReport), h('button', { class: 'quiet wide', onclick: startExample }, t.example)),
    h('p', { class: 'mute small' }, t.promise), guide(true), privacy()];
}

const activityOf = u => {
  const a = state.report.activity;
  if (!a) return null;
  if (!Object.hasOwn(a, u)) return t.noActivity;
  return a[u] ? t.lastActivity(dateOf(a[u])) : t.someActivity;
};

function balance(d) {
  const max = Math.max(Object.keys(state.report.following).length, d.followers, state.goal, 1);
  const bar = (label, n, cls, goal) => h('div', { class: 'bar' },
    h('div', {}, h('span', {}, label), h('span', { class: 'num' }, fmt(n))),
    svg('svg', { class: 'track', 'aria-hidden': 'true' },
      svg('rect', { class: 'bg', width: '100%', height: 16, rx: 8 }),
      svg('rect', { class: cls, width: `${n / max * 100}%`, height: 16, rx: 8 }),
      ...(goal ? [svg('rect', { class: 'goal', x: `${Math.min(99, goal / max * 100)}%`, y: -4, width: 3, height: 24, rx: 1.5 })] : [])));
  return h('section', { class: 'balance' }, h('h1', {}, d.toGoal ? t.toGoal(fmt(d.toGoal)) : t.goalDone),
    bar(t.youFollow, d.following, 'you', state.goal), bar(t.followYou, d.followers, 'them'),
    h('p', { class: 'mute small' }, t.goalMark(fmt(state.goal))));
}

function mark(kind, u, text) {
  change(() => { state[kind][u] = Date.now(); state.opened = null; state.queue = state.queue.filter(x => x !== u); }, text);
}

function today(d) {
  const u = d.queue[0], out = [balance(d), notice()];
  if (state.example) out.push(h('div', { class: 'note' }, h('p', {}, t.exampleNote), upload(t.loadYours, 'wide')));
  out.push(h('div', { class: 'top' }, h('h2', {}, d.picked.length ? t.picked(fmt(d.picked.length)) : t.next), h('span', { class: 'pill' }, t.todayCount(d.today, state.limit))));
  if (!u) return [...out, h('div', { class: 'card' }, h('h2', {}, t.empty), h('p', { class: 'mute' }, t.emptyText))];
  if (d.today >= state.limit) return [...out, h('div', { class: 'card' }, h('h2', {}, t.enough), h('p', { class: 'mute' }, t.enoughText))];
  if (d.lastHour >= 15) out.push(h('div', { class: 'note' }, h('p', {}, t.slow(d.lastHour))));
  const opened = state.opened === u, date = dateOf(state.report.following[u]);
  const link = cls => external(`wide ${cls}`, profile(u), opened ? t.reopen : t.open, { onclick: () => setTimeout(() => { state.opened = u; render(); }, 300) });
  const done = cls => h('button', { class: `wide ${cls}`, onclick: () => mark('done', u, t.didRemove(u)) }, t.removed);
  out.push(h('section', { class: 'card person' },
    h('div', { class: 'avatar', 'aria-hidden': 'true' }, u.replace(/[^a-z0-9]/gi, '')[0] || '?'),
    h('div', { class: 'who' }, u),
    h('p', { class: 'mute' }, date ? t.since(date) : t.noDate),
    activityOf(u) && h('p', { class: 'mute small' }, activityOf(u)),
    h('div', { class: 'stack' }, ...(opened ? [done('main'), link('')] : [link('main'), done('')]),
      h('div', { class: 'row' },
        h('button', { class: 'quiet', onclick: () => mark('keep', u, t.didKeep(u)) }, t.keep),
        h('button', { class: 'quiet', onclick: () => mark('skip', u, t.didSkip(u)) }, t.skip)))));
  out.push(h('p', { class: 'mute small' }, t.howTo));
  if (d.today || d.keep.length) out.push(h('button', { class: 'wide', onclick: saveChoices }, t.save), h('p', { class: 'mute small' }, t.saveNote));
  if (d.picked.length) out.push(h('button', { class: 'quiet wide', onclick: () => change(() => { state.queue = []; state.opened = null; }) }, t.byDate));
  return out;
}

function list(d) {
  const box = h('div'), bar = h('div', { class: 'dock' });
  const search = h('input', { type: 'search', placeholder: t.search, 'aria-label': t.search, value: query, autocapitalize: 'none', autocomplete: 'off', oninput: e => { query = e.target.value; rows(); } });
  const keepSelected = () => { const n = [...selected]; change(() => { for (const u of n) state.keep[u] = Date.now(); state.queue = state.queue.filter(u => !selected.has(u)); selected.clear(); }, t.manyKept(fmt(n.length))); };
  const start = queue => { state.queue = queue; state.opened = null; go('today'); };
  const actions = () => {
    if (selected.size) $('toast').replaceChildren();
    bar.replaceChildren(...(selected.size ? [h('div', { class: 'actions' }, h('p', {}, t.selected(fmt(selected.size))),
      h('div', { class: 'row' }, h('button', { onclick: keepSelected }, t.keep), h('button', { class: 'main', onclick: () => start(d.open.filter(u => selected.has(u))) }, t.start)))] : []));
  };
  function rows() {
    const q = query.trim().toLowerCase().replace(/^@/, ''), found = (filter === 'open' && onlySilent && d.silent ? d.silent : d[filter]).filter(u => u.includes(q));
    box.replaceChildren(...(found.length ? rowsOf(found, u => {
      const date = dateOf(state.report.following[u]), text = h('span', {}, h('b', {}, u), h('small', {}, date ? t.from(date) : t.noDate), filter === 'open' && activityOf(u) && h('small', {}, activityOf(u)));
      return filter === 'open'
        ? h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: selected.has(u), onchange: e => { e.target.checked ? selected.add(u) : selected.delete(u); actions(); } }), text),
            external('', profile(u), t.openShort, { 'aria-label': t.openLabel(u) }))
        : h('li', {}, h('label', {}, text), h('button', { onclick: () => change(() => { delete state[filter][u]; }, t.didBack(u)), 'aria-label': t.backLabel(u) }, t.back));
    }) : [h('p', { class: 'mute' }, q ? t.noneFound : t.noneYet)]));
  }
  rows(); actions();
  return [h('h1', {}, t.listTitle), h('p', { class: 'mute' }, t.listText[filter]), search,
    h('div', { class: 'chips' }, Object.entries(t.names).map(([k, n]) => h('button', { 'aria-pressed': String(filter === k), onclick: () => { filter = k; selected.clear(); render(); } }, `${n} ${fmt(d[k].length)}`))),
    ...(filter === 'open' && d.silent ? [h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: onlySilent, onchange: e => { onlySilent = e.target.checked; selected.clear(); render(); } }), h('span', {}, t.silent(fmt(d.silent.length)))),
      onlySilent && h('p', { class: 'mute small' }, t.silentNote),
      onlySilent && d.silent.length > 0 && h('button', { class: 'wide', onclick: () => start([...d.silent]) }, t.startThese)] : []),
    box, bar];
}

function discover(d) {
  const people = (title, users, none, note, dates, when) => h('details', { class: 'card' }, h('summary', {}, h('h2', {}, title), h('span', { class: 'pill' }, fmt(users.length))),
    note && h('p', { class: 'mute small' }, note),
    users.length ? rowsOf(users, u => h('li', {}, h('label', {}, h('span', {}, h('b', {}, u), dates?.[u] ? h('small', {}, when(dateOf(dates[u]))) : null)), external('', profile(u), t.openShort, { 'aria-label': t.openLabel(u) }))) : h('p', { class: 'mute' }, none));
  const r = state.report, extra = [
    d.pending && people(t.pending, d.pending, t.pendingNone, t.pendingNote, r.pending, t.from),
    people(t.fans, d.fans, t.fansNone, t.fansNote, r.followers, t.from),
    d.unfollowed && people(t.unfollowed, d.unfollowed, t.unfollowedNone, t.unfollowedNote, r.unfollowed, t.on)];
  if (!state.before) return [h('h1', {}, t.discover), ...extra, h('section', { class: 'card' }, h('h2', {}, t.lostTitle), h('p', { class: 'mute' }, t.lostHint), upload(t.loadNew, 'wide'))];
  return [h('h1', {}, t.discover), ...extra, h('h2', {}, t.changed), h('p', { class: 'mute' }, t.compared(dateOf(state.before.at / 1000))),
    people(t.lost, d.lost, t.lostNone), people(t.gained, d.gained, t.gainedNone), h('p', { class: 'mute small' }, t.changedNote)];
}

function contents() {
  const found = Object.entries(state.report.sections || {}).sort((a, b) => b[1] - a[1]);
  return found.length > 0 && h('section', { class: 'card' }, h('h2', {}, t.contents), h('p', { class: 'mute small' }, t.contentsNote),
    h('ul', { class: 'list plain' }, found.map(([k, n]) => h('li', {}, h('span', {}, t.sections[k]), h('span', { class: 'mute' }, t.files(fmt(n)))))));
}

function report() {
  const number = (label, key, min, max) => h('label', { class: 'field' }, h('span', {}, label), h('input', { type: 'number', inputmode: 'numeric', min, max, value: state[key],
    onchange: e => { const n = Math.min(max, Math.max(min, Math.round(Number(e.target.value)) || state[key])); state[key] = n; e.target.value = n; toast(t.updated); } }));
  return [brand(), h('h1', {}, t.reportTitle), notice(),
    h('section', { class: 'card' }, h('h2', {}, state.example ? t.exampleTitle : t.loadedOn(dateOf(state.report.at / 1000))), h('p', { class: 'mute' }, t.reportNote), upload(t.loadNew)),
    contents(),
    h('section', { class: 'card' }, number(t.goal, 'goal', 0, 7500), number(t.limit, 'limit', 1, 100), h('p', { class: 'mute small' }, t.limitNote)),
    guide(false),
    h('section', { class: 'card' }, h('h2', {}, t.data), h('p', { class: 'mute' }, t.dataNote), h('p', { class: 'mute small' }, t.countNote),
      h('div', { class: 'stack' }, h('button', { class: 'wide', onclick: saveChoices }, t.save),
        h('button', { class: 'wide', onclick: () => { clearAll(); scrollTo(0, 0); } }, t.clear))),
    privacy()];
}

const icons = { today: 'M5 12l5 5L20 7', list: 'M4 6h16M4 12h16M4 18h10', discover: 'M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4', report: 'M12 3v12M7 10l5 5 5-5M4 20h16' };
function render() {
  document.documentElement.lang = lang;
  const nav = $('nav');
  nav.hidden = !state.report;
  if (!state.report) { $('view').replaceChildren(...welcome().filter(Boolean)); return; }
  const d = derive(state, Date.now());
  $('view').replaceChildren(...({ today, list, discover, report }[tab])(d).filter(Boolean));
  nav.setAttribute('aria-label', t.sectionsNav);
  nav.replaceChildren(...Object.entries(t.tabs).map(([k, n]) => h('button', { onclick: () => go(k), 'aria-current': tab === k ? 'page' : null },
    svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: icons[k] })), n)));
}

function startExample() {
  state = applyReport(emptyState(), exampleReport(Date.now()), Date.now()).state; state.example = true; message = null; go('today');
}
// Only these two scripts can ever be started, and no text can become HTML (Trusted Types).
const SCRIPTS = ['worker.js', 'sw.js'];
const trusted = window.trustedTypes?.createPolicy('evenfollow', { createScriptURL: u => { if (SCRIPTS.includes(u)) return u; throw new TypeError(u); } });
const script = name => trusted ? trusted.createScriptURL(name) : name;

const READ_LIMIT = 60000;
function readInWorker(files) {
  return new Promise((ok, no) => {
    const worker = new Worker(script('worker.js'), { type: 'module' });
    const end = (fn, value) => { clearTimeout(timer); worker.terminate(); stopReading = null; fn(value); };
    const timer = setTimeout(() => end(no, { code: 'tooBig' }), READ_LIMIT);
    stopReading = () => { clearTimeout(timer); worker.terminate(); stopReading = null; };
    worker.onmessage = e => e.data.report ? end(ok, e.data.report) : end(no, e.data);
    worker.onerror = () => end(no, { code: 'unknown' });
    worker.postMessage(files);
  });
}

$('file').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = '';
  if (!files.length) return;
  const mine = ++job;
  stopReading?.(); busy = true; message = null; render();
  try {
    const { choices, rest } = await splitFiles(files);
    if (mine !== job) return;
    let next = state.example ? emptyState() : state, missed = [];
    const r = rest.length ? await readInWorker(rest) : next.report;
    if (mine !== job) return;
    if (choices) ({ state: next, missed } = applyChoices(next, choices, Date.now()));
    if (rest.length) ({ state: next, missed } = applyReport(next, r, Date.now()));
    state = next; busy = false;
    if (!r) { message = { text: t.choicesFirst }; render(); return; }
    const undated = Object.values(r.following).filter(x => !x).length;
    const notes = [missed.length && t.missed(fmt(missed.length), missed.length), rest.reduce((n, f) => n + f.size, 0) > 150e6 && t.heavy, undated && t.undated(fmt(undated), undated)].filter(Boolean);
    message = notes.length ? { text: notes.join(' ') } : null;
    go('today'); toast(rest.length ? t.loaded : t.choicesLoaded);
  } catch (err) {
    if (mine !== job) return;
    busy = false; message = { error: true, text: (t.errors[err.code] || t.errors.unknown)(err.file) }; render(); scrollTo(0, 0);
  }
});
// Browsers can keep a page in memory and show it again with the Back button: leave nothing behind.
addEventListener('pagehide', clearAll);
if ('serviceWorker' in navigator) navigator.serviceWorker.register(script('sw.js')).catch(() => {});
if (window.top !== window.self) document.body.replaceChildren(t.framed);
else render();
