// Brinco · funcionamiento sin conexión. Sube VERSION en cada cambio (v1, v2, v3…).
const VERSION = 'v2';
const CACHE = 'brinco-' + VERSION;
const ARCHIVOS = [
  './', 'index.html', 'styles.css', 'niveles.js', 'juego.js', 'app.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('brinco-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then((c) =>
      c.match(req, { ignoreSearch: true }).then((r) => r || (req.mode === 'navigate' ? c.match('index.html') : null)).then((r) => r || fetch(req))
    )
  );
});
