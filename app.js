import { readReport, applyReport, splitFiles, applyChoices, exportChoices, derive, emptyState, demoReport } from './core.js';

const EXPORT_URL = 'https://accountscenter.instagram.com/info_and_permissions/dyi/';
const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString('it-IT', { useGrouping: 'always' });
const many = (n, one, more) => `${fmt(n)} ${n === 1 ? one : more}`;
const since = t => t ? new Date(t * 1000).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : null;

// I dati vivono solo in questa variabile: niente cookie, niente salvataggi del browser, niente rete.
let state = emptyState(), tab = 'oggi', filter = 'open', onlySilent = false, query = '', selected = new Set(), message = null, busy = false, toastTimer;

function saveChoices() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(exportChoices(state, Date.now()))], { type: 'application/json' }));
  h('a', { href: url, download: `igmanager-scelte-${new Date().toLocaleDateString('sv-SE')}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('File creato: la prossima volta caricalo insieme al report');
}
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
  $('toast').replaceChildren(h('span', {}, text), ...(undo ? [h('button', { onclick: undo }, 'Annulla')] : []));
  toastTimer = setTimeout(() => $('toast').replaceChildren(), 6000);
}
function change(fn, text) {
  const before = structuredClone(state);
  fn(); render();
  if (text) toast(text, () => { state = before; $('toast').replaceChildren(); render(); });
}
function go(t) { tab = t; selected.clear(); query = ''; render(); scrollTo(0, 0); $('view').focus({ preventScroll: true }); }

const profile = u => `https://www.instagram.com/${encodeURIComponent(u)}/`;
const pickFile = () => $('file').click();
const brand = () => h('div', { class: 'brand' }, h('span', { class: 'mark', 'aria-hidden': 'true' }, h('i'), h('i')), 'IGManager');
const notice = () => message && h('div', { class: `note${message.error ? ' error' : ''}`, role: message.error ? 'alert' : null }, h('p', {}, message.text));
const upload = (text, cls = 'main wide') => h('button', { class: cls, onclick: pickFile, disabled: busy }, busy ? 'Leggo il report…' : text);

const guide = () => h('section', { class: 'card' },
  h('h2', {}, 'Come avere il report'),
  h('ol', { class: 'steps' },
    h('li', {}, 'Apri la pagina di esportazione e scegli “Crea esportazione”, poi il tuo profilo Instagram.'),
    h('li', {}, 'Scegli “Esporta sul dispositivo”.'),
    h('li', {}, 'In “Personalizza informazioni” togli tutto e lascia solo “Follower e persone/Pagine seguite”. Di solito pesa pochi MB.'),
    h('li', {}, 'Facoltativo: aggiungi “Mi piace”, “Commenti” e “Interazioni con le storie” per scoprire con chi non interagisci mai. Il file può arrivare a decine di MB: meglio con il Wi-Fi.'),
    h('li', {}, 'Imposta l’intervallo su “Sempre”. Come formato scegli JSON. Con HTML funziona solo il confronto tra follower e seguiti.'),
    h('li', {}, 'Quando arriva l’email di Meta, scarica lo ZIP e caricalo qui.')),
  h('a', { class: 'btn wide', href: EXPORT_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Apri la pagina di Instagram'));

const privacy = () => h('section', { class: 'card' }, h('h2', {}, 'Privacy'),
  h('p', {}, 'IGManager non ha account, non usa cookie né statistiche e non invia il report a nessuno. Il file viene letto dal tuo browser.'),
  h('p', {}, 'Dal report legge follower, seguiti, richieste in sospeso e account tolti di recente. Se li includi, legge anche Mi piace, commenti e storie, ma tiene solo il nome dell’account e la data dell’ultima interazione. Messaggi e foto non vengono aperti.'),
  h('p', {}, 'Nomi e scelte non vengono salvati: restano in memoria finché la pagina è aperta e spariscono se la chiudi o la ricarichi. Nel dispositivo resta solo una copia dell’app per aprirla offline, senza dati tuoi.'),
  h('p', {}, 'Il file delle scelte esiste solo se lo scarichi tu, e resta a te. Quando apri un profilo passi a Instagram, che applica le sue regole.'),
  h('p', {}, 'Il servizio che ospita la pagina può registrare dati tecnici come l’indirizzo IP, come ogni sito.'),
  h('p', { class: 'mute small' }, 'Progetto indipendente, non affiliato, approvato o sponsorizzato da Instagram o Meta.'));

function welcome() {
  return [brand(),
    h('h1', {}, 'Chi segui, ti segue?'),
    h('p', { class: 'mute' }, 'Carica il report di Instagram e scopri chi non ricambia, partendo da chi segui da più tempo.'),
    notice(),
    h('div', { class: 'stack' }, upload('Carica il report'),
      h('button', { class: 'wide', onclick: startDemo }, 'Prova con dati finti')),
    h('p', { class: 'mute small' }, 'Niente password e niente iscrizione. Il report non viene inviato a nessuno e i dati spariscono quando chiudi la pagina.'),
    guide(), privacy()];
}

const activityOf = u => {
  const a = state.report.activity;
  if (!a) return null;
  if (!Object.hasOwn(a, u)) return 'Nessuna tua interazione trovata';
  return a[u] ? `Ultima tua interazione: ${since(a[u])}` : 'Hai interagito con questo account';
};

function balance(d) {
  const max = Math.max(Object.keys(state.report.following).length, d.followers, state.goal, 1);
  const bar = (label, n, cls, goal) => h('div', { class: 'bar' },
    h('div', {}, h('span', {}, label), h('span', { class: 'num' }, fmt(n))),
    svg('svg', { class: 'track', 'aria-hidden': 'true' },
      svg('rect', { class: 'bg', width: '100%', height: 16, rx: 8 }),
      svg('rect', { class: cls, width: `${n / max * 100}%`, height: 16, rx: 8 }),
      ...(goal ? [svg('rect', { class: 'goal', x: `${Math.min(99, goal / max * 100)}%`, y: -4, width: 3, height: 24, rx: 1.5 })] : [])));
  return h('section', { class: 'balance' },
    h('h1', {}, d.toGoal ? `${fmt(d.toGoal)} al tuo obiettivo` : 'Obiettivo raggiunto'),
    bar('Segui', d.following, 'you', state.goal), bar('Ti seguono', d.followers, 'them'),
    h('p', { class: 'mute small' }, `La tacca segna l’obiettivo: ${fmt(state.goal)} seguiti.`));
}

function mark(kind, u, text) {
  change(() => { state[kind][u] = Date.now(); state.opened = null; state.queue = state.queue.filter(x => x !== u); }, text);
}

function today(d) {
  const u = d.queue[0], out = [balance(d), notice()];
  if (state.demo) out.push(h('div', { class: 'note' }, h('p', {}, 'Stai usando dati finti: i profili non esistono.'), upload('Carica il tuo report', 'wide')));
  out.push(h('div', { class: 'top' }, h('h2', {}, d.picked.length ? `Scelti da te: ${fmt(d.picked.length)}` : 'Il prossimo'),
    h('span', { class: 'pill' }, `Oggi ${d.today} di ${state.limit}`)));
  if (!u) return [...out, h('div', { class: 'card' }, h('h2', {}, 'Lista finita'), h('p', { class: 'mute' }, 'Non resta nessuno da valutare. Trovi protetti e saltati nella Lista.'))];
  if (d.today >= state.limit) return [...out, h('div', { class: 'card' }, h('h2', {}, 'Per oggi basta così'), h('p', { class: 'mute' }, 'Hai raggiunto il limite che ti sei dato. Riprendi domani: troppi unfollow ravvicinati possono portare a un blocco.'))];
  if (d.lastHour >= 15) out.push(h('div', { class: 'note' }, h('p', {}, `Ne hai tolti ${d.lastHour} nell’ultima ora. Meglio fare una pausa prima di continuare.`)));
  const opened = state.opened === u, date = since(state.report.following[u]);
  const link = cls => h('a', { class: `btn wide ${cls}`, href: profile(u), target: '_blank', rel: 'noopener noreferrer',
    onclick: () => setTimeout(() => { state.opened = u; render(); }, 300) }, opened ? 'Riapri il profilo' : 'Apri il profilo');
  const done = cls => h('button', { class: `wide ${cls}`, onclick: () => mark('done', u, `${u}: segnato come tolto`) }, 'L’ho tolto, avanti');
  out.push(h('section', { class: 'card person' },
    h('div', { class: 'avatar', 'aria-hidden': 'true' }, u.replace(/[^a-z0-9]/gi, '')[0] || '?'),
    h('div', { class: 'who' }, u),
    h('p', { class: 'mute' }, date ? `Segui questo account dal ${date}` : 'Data non disponibile'),
    activityOf(u) && h('p', { class: 'mute small' }, activityOf(u)),
    h('div', { class: 'stack' }, ...(opened ? [done('main'), link('')] : [link('main'), done('')]),
      h('div', { class: 'row' },
        h('button', { class: 'quiet', onclick: () => mark('keep', u, `${u}: protetto`) }, 'Tienilo'),
        h('button', { class: 'quiet', onclick: () => mark('skip', u, `${u}: saltato`) }, 'Salta')))));
  out.push(h('p', { class: 'mute small' }, 'Su Instagram tocca “Segui già”, poi “Non seguire più”. IGManager non può farlo al posto tuo e non controlla se l’hai fatto.'));
  if (d.today || d.keep.length) out.push(h('button', { class: 'wide', onclick: saveChoices }, 'Salva le scelte in un file'),
    h('p', { class: 'mute small' }, 'Se chiudi o ricarichi la pagina si cancella tutto. Con questo file riprendi da qui.'));
  if (d.picked.length) out.push(h('button', { class: 'quiet wide', onclick: () => change(() => { state.queue = []; state.opened = null; }) }, 'Torna all’ordine per data'));
  return out;
}

const names = { open: 'Da valutare', keep: 'Protetti', skip: 'Saltati', done: 'Tolti' };
function list(d) {
  const box = h('div'), bar = h('div', { class: 'dock' });
  const search = h('input', { type: 'search', placeholder: 'Cerca un nome', 'aria-label': 'Cerca un nome', value: query, autocapitalize: 'none', autocomplete: 'off', oninput: e => { query = e.target.value; rows(); } });
  const setMany = (kind, text) => { const n = [...selected]; change(() => { for (const u of n) state[kind][u] = Date.now(); state.queue = state.queue.filter(u => !selected.has(u)); selected.clear(); }, `${many(n.length, 'account', 'account')}: ${text}`); };
  const actions = () => { if (selected.size) $('toast').replaceChildren(); bar.replaceChildren(...(selected.size ? [h('div', { class: 'actions' }, h('p', {}, many(selected.size, 'selezionato', 'selezionati')),
    h('div', { class: 'row' },
      h('button', { onclick: () => setMany('keep', 'protetti') }, 'Proteggi'),
      h('button', { class: 'main', onclick: () => { const q = d.open.filter(u => selected.has(u)); state.queue = q; state.opened = null; go('oggi'); } }, 'Inizia')))] : [])); };
  function rows() {
    const q = query.trim().toLowerCase().replace(/^@/, ''), found = (filter === 'open' && onlySilent && d.silent ? d.silent : d[filter]).filter(u => u.includes(q));
    box.replaceChildren(found.length ? h('ul', { class: 'list' }, found.map(u => {
      const date = since(state.report.following[u]), text = h('span', {}, h('b', {}, u), h('small', {}, date ? `dal ${date}` : 'Data non disponibile'), filter === 'open' && activityOf(u) && h('small', {}, activityOf(u)));
      return filter === 'open'
        ? h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: selected.has(u), onchange: e => { e.target.checked ? selected.add(u) : selected.delete(u); actions(); } }), text),
            h('a', { class: 'btn', href: profile(u), target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Apri il profilo di ${u}` }, 'Apri'))
        : h('li', {}, h('label', {}, text), h('button', { onclick: () => change(() => { delete state[filter][u]; }, `${u}: di nuovo da valutare`), 'aria-label': `Rimetti ${u} da valutare` }, 'Rimetti'));
    })) : h('p', { class: 'mute' }, q ? 'Nessun nome trovato.' : 'Qui non c’è ancora nessuno.'));
  }
  rows(); actions();
  return [h('h1', {}, 'Chi non ricambia'),
    h('p', { class: 'mute' }, filter === 'open' ? 'Dal più vecchio al più nuovo. Seleziona chi vuoi togliere, poi tocca Inizia.' : filter === 'keep' ? 'Queste persone non ti verranno più proposte.' : filter === 'skip' ? 'Le hai rimandate o il profilo non si apriva.' : 'Li hai segnati come tolti.'),
    search,
    h('div', { class: 'chips' }, Object.entries(names).map(([k, n]) => h('button', { 'aria-pressed': String(filter === k), onclick: () => { filter = k; selected.clear(); render(); } }, `${n} ${fmt(d[k].length)}`))),
    ...(filter === 'open' && d.silent ? [h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: onlySilent, onchange: e => { onlySilent = e.target.checked; selected.clear(); render(); } }),
      h('span', {}, `Solo account con cui non interagisci (${fmt(d.silent.length)})`)),
      onlySilent && h('p', { class: 'mute small' }, 'Vuol dire nessun Mi piace, commento o storia tua nel report. Le storie viste coprono solo l’ultimo periodo e chi ha cambiato nome può comparire per errore.'),
      onlySilent && d.silent.length && h('button', { class: 'wide', onclick: () => { state.queue = [...d.silent]; state.opened = null; go('oggi'); } }, 'Inizia da questi')] : []),
    box, bar];
}

function news(d) {
  const people = (title, arr, none, note, dates, word) => h('details', { class: 'card' }, h('summary', {}, h('h2', {}, title), h('span', { class: 'pill' }, fmt(arr.length))),
    note && h('p', { class: 'mute small' }, note),
    arr.length ? h('ul', { class: 'list' }, arr.map(u => h('li', {}, h('label', {}, h('span', {}, h('b', {}, u), dates?.[u] ? h('small', {}, `${word} ${since(dates[u])}`) : null)), h('a', { class: 'btn', href: profile(u), target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Apri il profilo di ${u}` }, 'Apri')))) : h('p', { class: 'mute' }, none));
  const r = state.report, extra = [
    d.pending && people('Richieste in sospeso', d.pending, 'Nessuna richiesta in sospeso.', 'Account privati che non hanno ancora accettato. Per annullare, apri il profilo e tocca “Richiesta effettuata”. Alcuni potrebbero non esistere più.', r.pending, 'dal'),
    people('Ti seguono, tu no', d.fans, 'Segui tutti i tuoi follower.', 'Dal follower più recente.', r.followers, 'dal'),
    d.unfollowed && people('Tolti di recente', d.unfollowed, 'Nessun account tolto di recente.', 'Secondo il report di Instagram, non segui più questi account.', r.unfollowed, 'il')];
  if (!state.before) return [h('h1', {}, 'Scopri'), ...extra, h('section', { class: 'card' }, h('h2', {}, 'Chi ha smesso di seguirti'), h('p', { class: 'mute' }, 'La prossima volta carica un report nuovo insieme al file delle scelte: qui vedrai chi ha smesso di seguirti e chi ha iniziato.'), upload('Carica un nuovo report', 'wide'))];
  return [h('h1', {}, 'Scopri'), ...extra, h('h2', {}, 'Cosa è cambiato'), h('p', { class: 'mute' }, `Rispetto alla volta precedente, il ${since(state.before.at / 1000)}.`),
    people('Non ti seguono più', d.lost, 'Nessuno ha smesso di seguirti.'), people('Nuovi follower', d.gained, 'Nessun nuovo follower.'),
    h('p', { class: 'mute small' }, 'Chi ha cambiato nome o disattivato l’account può comparire qui.')];
}

function contents() {
  const found = Object.entries(state.report.sections || {}).sort((a, b) => b[1] - a[1]);
  if (!found.length) return null;
  return h('section', { class: 'card' }, h('h2', {}, 'Cosa contiene il report'),
    h('p', { class: 'mute small' }, 'IGManager apre solo i file che gli servono, in queste categorie: follower e contatti, Mi piace, commenti e storie. Gli altri non vengono aperti.'),
    h('ul', { class: 'list plain' }, found.map(([name, n]) => h('li', {}, h('span', {}, name), h('span', { class: 'mute' }, many(n, 'file', 'file'))))));
}

function report() {
  const number = (label, key, min, max) => h('label', { class: 'field' }, h('span', {}, label), h('input', { type: 'number', inputmode: 'numeric', min, max, value: state[key],
    onchange: e => { const n = Math.min(max, Math.max(min, Math.round(Number(e.target.value)) || state[key])); state[key] = n; e.target.value = n; toast('Salvato'); } }));
  return [h('h1', {}, 'Report e impostazioni'), notice(),
    h('section', { class: 'card' }, h('h2', {}, state.demo ? 'Dati finti' : `Caricato il ${since(state.report.at / 1000)}`),
      h('p', { class: 'mute' }, 'Con un report nuovo i conteggi si aggiornano. Protetti, saltati e tolti restano finché la pagina è aperta.'), upload('Carica un nuovo report')),
    contents(),
    h('section', { class: 'card' }, number('Quanti account vuoi seguire', 'goal', 0, 7500), number('Limite al giorno', 'limit', 1, 100),
      h('p', { class: 'mute small' }, 'Instagram non pubblica un limite preciso. Se ricevi un avviso, fermati per qualche giorno.')),
    guide(),
    h('section', { class: 'card' }, h('h2', {}, 'I tuoi dati'), h('p', { class: 'mute' }, 'Si cancellano da soli se chiudi o ricarichi la pagina. Per riprendere un altro giorno salva le scelte in un file e ricaricalo insieme al report. Il file contiene nomi di account: conservalo tu.'),
      h('p', { class: 'mute small' }, 'I numeri possono differire dal profilo, perché il report può contare account non più disponibili.'),
      h('button', { class: 'wide', onclick: saveChoices }, 'Salva le scelte in un file'), h('p'),
      h('button', { class: 'wide', onclick: () => change(() => { state = emptyState(); $('toast').replaceChildren(); tab = 'oggi'; message = null; selected.clear(); }) }, 'Cancella tutto')), privacy()];
}

const icons = { oggi: 'M5 12l5 5L20 7', lista: 'M4 6h16M4 12h16M4 18h10', novita: 'M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4', report: 'M12 3v12M7 10l5 5 5-5M4 20h16' };
const tabs = { oggi: 'Oggi', lista: 'Lista', novita: 'Scopri', report: 'Report' };
function render() {
  const nav = $('nav');
  nav.hidden = !state.report;
  if (!state.report) { $('view').replaceChildren(...welcome().filter(Boolean)); return; }
  const d = derive(state, Date.now());
  $('view').replaceChildren(...({ oggi: today, lista: list, novita: news, report }[tab])(d).filter(Boolean));
  nav.replaceChildren(...Object.entries(tabs).map(([k, n]) => h('button', { onclick: () => go(k), 'aria-current': tab === k ? 'page' : null },
    svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: icons[k] })), n)));
}

function startDemo() {
  state = applyReport(emptyState(), demoReport(Date.now()), Date.now()).state; state.demo = true; message = null; go('oggi');
}
$('file').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = '';
  if (!files.length) return;
  busy = true; message = null; render();
  try {
    const { choices, rest } = await splitFiles(files);
    let next = state.demo ? emptyState() : state, missed = [];
    const r = rest.length ? await readReport(rest) : next.report;
    if (choices) ({ state: next, missed } = applyChoices(next, choices, Date.now()));
    if (rest.length) ({ state: next, missed } = applyReport(next, r, Date.now()));
    state = next; busy = false;
    if (!r) { message = { text: 'Scelte caricate. Ora carica il report di Instagram.' }; render(); return; }
    if (missed.length) message = { text: `${many(missed.length, 'account che avevi segnato come tolto risulta ancora seguito: è tornato', 'account che avevi segnato come tolti risultano ancora seguiti: sono tornati')} nella lista.` };
    if (rest.reduce((n, f) => n + f.size, 0) > 150e6) message = { text: `${message ? message.text + ' ' : ''}Questo report è molto pesante. La prossima volta segui la guida e togli foto, video e messaggi.` };
    const undated = Object.values(r.following).filter(t => !t).length;
    if (undated) message = { text: `${message ? message.text + ' ' : ''}Non riesco a leggere la data di ${many(undated, 'account', 'account')}: li trovi in fondo alla lista.` };
    go('oggi'); toast(rest.length ? 'Report caricato' : 'Scelte caricate');
  } catch (err) { busy = false; message = { error: true, text: err.message }; render(); scrollTo(0, 0); }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (window.top !== window.self) document.body.replaceChildren('Apri questa pagina direttamente, non dentro un altro sito.');
else render();
