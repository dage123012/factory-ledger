const CACHE = 'factory-contract-v1-offline-3';
const ASSETS = ['./', './index.html', './app.css', './app.js', './xlsx-lite.js', './manifest.webmanifest', './icon-180.png', './icon-512.png', './icons.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.indexOf('factory-contract-') === 0 && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* 只接管厂记自己的页面和静态资源。
   同一目录下的其他应用（如 /family-ledger/、/workshop/）有自己的 Service Worker，
   这里绝不能拦截；否则手机网络打不开时，它们的链接会被替换成厂记页面。 */
const APP_URLS = new Set(ASSETS.map(asset => new URL(asset, self.location.href).pathname));
const ENTRY_PATHS = new Set([new URL('./', self.location.href).pathname, new URL('./index.html', self.location.href).pathname]);

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  const isNavigation = e.request.mode === 'navigate';
  if (isNavigation) {
    if (!ENTRY_PATHS.has(url.pathname)) return;
  } else if (!APP_URLS.has(url.pathname)) {
    return;
  }

  e.respondWith(
    fetch(e.request)
      .then(r => {
        if (r && r.ok) {
          const copy = r.clone();
          caches.open(CACHE).then(x => x.put(e.request, copy));
        }
        return r;
      })
      .catch(() => caches.match(e.request).then(hit => hit || (isNavigation ? caches.match('./index.html') : undefined)))
  );
});
