// PWA Service Worker:
// - 僅對 Vite 帶內容 hash 的不可變靜態資源 (/taiwan-stock-reviewer/assets/*) 採 Cache-First，加速冷啟動
// - HTML 與所有 API 維持 Network-Only，確保行情、登入狀態與新版前端永遠最新
const STATIC_CACHE = 'stock-review-assets-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('stock-review-assets-') && k !== STATIC_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isHashedStaticAsset =
    url.origin === self.location.origin &&
    url.pathname.includes('/assets/') &&
    /\.[a-zA-Z0-9_-]{6,}\.(js|css|woff2?|svg|png)$/.test(url.pathname);

  if (isHashedStaticAsset) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          cache.put(req, fresh.clone()).catch(() => {});
        }
        return fresh;
      })
    );
    return;
  }

  event.respondWith(fetch(req));
});
