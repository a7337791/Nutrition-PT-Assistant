const CACHE = 'nutrition-pt-v10';

const ASSETS = [
  './',
  './index.html',
  './login.html',
  './admin.html',
  './style.css',
  './script.js',
  './auth.js',
  './login.js',
  './admin.js',
  './config.js',
  './settings.js',
  './tabs.js',
  './progress.js',
  './meals.js',
  './monthutil.js',
  './social.js',
  './account.js',
  './guide.js',
  './store.js',
  './injuries.js',
  './months.js',
  './foodplan.js',
  './training.js',
  './analysis.js',
  './guest-analyzer.js',
  './guest-analyzer.css',
  './analysis-ui.js',
  './foods.js',
  './print.js',
  './manifest.json',
  './logo.jpg',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(ASSETS.map(asset => cache.add(asset).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

/*
  Only same-origin app files are handled here.
  Supabase API / Auth requests (cross-origin) are never cached, so client
  data is always fresh and never shared between accounts on one device.
  App files are network-first: updates show immediately, and the cache is
  only a fallback when offline.
*/
self.addEventListener('fetch', event => {
  const request = event.request;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then(response => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then(cached =>
          cached || (request.mode === 'navigate' ? caches.match('./index.html') : undefined)
        )
      )
  );
});
