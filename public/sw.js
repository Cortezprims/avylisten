/* Service Worker AVYLISTEN — PWA installable, mode hors-ligne basique */
const VERSION = 'avylisten-v2';
const CORE_CACHE = 'avy-core-' + VERSION;
const STATIC_CACHE = 'avy-static-' + VERSION;

const CORE_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/pdf.worker.min.mjs',
  '/logo.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CORE_CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => null))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CORE_CACHE && k !== STATIC_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Jamais de cache pour les API et les requêtes non GET
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Icônes, manifest et worker : cache d'abord
  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/pdf.worker.min.mjs'
  ) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(STATIC_CACHE).then((c) => c.put(req, copy));
            return res;
          })
      )
    );
    return;
  }

  // Navigations et le reste : réseau d'abord, cache en secours (mode hors-ligne)
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (req.mode === 'navigate' || (res.ok && url.pathname.startsWith('/_next/static/'))) {
          const copy = res.clone();
          caches.open(STATIC_CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => {
          if (hit) return hit;
          if (req.mode === 'navigate') {
            return caches.match('/').then(
              (root) =>
                root ||
                new Response(
                  '<!doctype html><html lang="fr"><meta charset="utf-8">' +
                  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
                  '<title>AVYLISTEN — hors-ligne</title>' +
                  '<body style="font-family:system-ui;display:flex;min-height:100vh;' +
                  'align-items:center;justify-content:center;text-align:center;padding:2rem">' +
                  '<div><h1>📱 Hors-ligne</h1><p>AVYLISTEN ne peut pas charger cette page sans connexion.</p></div></body></html>',
                  '<p>Les pages déjà visitées restent disponibles.</p></div></body></html>',
                  { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 200 }
                )
            );
          }
          return new Response('Hors-ligne', { status: 503, statusText: 'Hors-ligne' });
        })
      )
  );
});
