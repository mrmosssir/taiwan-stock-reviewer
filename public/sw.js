// Minimal PWA Service Worker (enables Android Chrome standalone WebAPK install without stale cache issues)
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // 直接走網路（確保行情、登入狀態與新版前端永遠最新）
  event.respondWith(fetch(event.request));
});
