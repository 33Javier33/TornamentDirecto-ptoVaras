// Primero busca la versión nueva en la red; sin internet usa la copia guardada.
const CACHE = 'torneo-holdem-v1';
const ARCHIVOS = [
  './',
  'index.html',
  'styles.css',
  'importar.js',
  'imagenes.js',
  'script.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)));
});

self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(
    fetch(e.request)
      .then(r => {
        if (r.ok) {
          const copia = r.clone();
          e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copia)));
        }
        return r;
      })
      .catch(async () => {
        const c = await caches.open(CACHE);
        return (await c.match(e.request, { ignoreSearch: true })) || Response.error();
      })
  );
});
