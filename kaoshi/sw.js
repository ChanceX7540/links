/* 省考助手 · Service Worker */
const VERSION = 'v1.0.5';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'focus.js', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VERSION).then(c => Promise.all(SHELL.map(u =>
      // cache:'reload' 绕过浏览器 HTTP 缓存（GitHub Pages 静态文件会缓存 10 分钟），保证新版本真的进缓存
      fetch(new Request(u, { cache: 'reload' })).then(r => { if (r && (r.ok || r.type === 'opaque')) return c.put(u, r); })
    ))).then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // API 请求 / CDN 不缓存
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(VERSION).then(c => c.put('index.html', cp)); return r; })
      .catch(() => caches.match('index.html')));
    return;
  }
  // 同源静态资源：先用缓存，后台顺手用新版本覆盖（stale-while-revalidate）
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(r => { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); return r; }).catch(() => hit);
    return hit || net;
  }));
});
