/* J.A.R.V.I.S Service Worker — cache-first shell */
const CACHE = 'jarvis-v1';
const SHELL = ['index.html', 'style.css', 'app.js', 'manifest.json', 'icon.svg'];

self.addEventListener('install', (evt) => {
  evt.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (evt) => {
  evt.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (evt) => {
  const url = new URL(evt.request.url);

  // Never cache API traffic
  if (evt.request.method !== 'GET' || url.pathname.includes('/chat/completions')) return;

  // Cache-first for app shell
  evt.respondWith(
    caches.match(evt.request).then((cached) => {
      return (
        cached ||
        fetch(evt.request).then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(evt.request, copy));
          return res;
        })
      );
    })
  );
});
