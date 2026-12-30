// Rete prima, copia salvata quando sei offline. Si salvano solo i file dell'app elencati qui, mai i dati dell'utente.
const CACHE = 'igmanager-10';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'core.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const ALLOWED = new Set(FILES.map(f => new URL(f, self.registration.scope).href));
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => /^(pari|igmanager)-/.test(n) && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !ALLOWED.has(e.request.url)) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await (await caches.open(CACHE)).match(e.request)) || Response.error()));
});
