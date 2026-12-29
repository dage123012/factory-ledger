/* 家账本 · 离线缓存 Service Worker */
const CACHE_NAME = 'family-ledger-v6';
const CACHE_PREFIX = 'family-ledger-';
const PRECACHE = [
  './',
  './index.html',
  './styles.css?v=1.1.4',
  './app.js?v=1.1.4',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/family-ledger.ico',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(PRECACHE); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        /* 只清理本应用自己的旧缓存，避免影响同一域名下的其他站点 */
        return Promise.all(keys.filter(function (key) { return key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME; }).map(function (key) { return caches.delete(key); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  /* 版本文件必须走网络：不能被离线缓存挡住，否则无法检查更新 */
  if (url.pathname.slice(-13) === '/version.json') return;

  /* manifest 走网络优先：线上总是拿最新版（已安装应用才能及时拿到方向等设置变更），断网时才用缓存兜底 */
  if (url.pathname.slice(-21) === '/manifest.webmanifest') {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then(function (response) {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(function (cache) { cache.put('./manifest.webmanifest', copy); });
          }
          return response;
        })
        .catch(function () { return caches.match('./manifest.webmanifest'); })
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(function (cache) { cache.put('./index.html', copy); });
          }
          return response;
        })
        .catch(function () { return caches.match('./index.html'); })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
      const network = fetch(request)
        .then(function (response) {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(function (cache) { cache.put(request, copy); });
          }
          return response;
        })
        .catch(function () { return cached; });
      return cached || network;
    })
  );
});
