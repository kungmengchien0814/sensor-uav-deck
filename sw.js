/* 山區搜救無人機｜期末互動簡報：離線用 Service Worker
   - 第一次打開網站時，先把 offline.html（單一檔案，內含 three.js、字型、圖）存在裝置上。
   - 打開網頁時：有網路就用最新版；沒有網路、或 4 秒內沒回應，就改用存好的 offline.html。
   - 有網路時順便檢查 offline.html 有沒有更新（用 ETag 比對，沒變就不重抓）。
   - CACHE 後面那串是 vendor/ 和 fonts/ 內容的雜湊值：檔案有改，建置時會自動換號，裝置就會重抓。 */
const PREFIX = 'uav-deck-';
const CACHE = PREFIX + '966043cf82';
const CORE = ['offline.html', 'manifest.webmanifest', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png',
  'vendor/three.module.js', 'vendor/OrbitControls.js', 'fonts/NotoSansTC-sub.woff2?v=68c55c1028', 'fonts/RobotoMono-sub.woff2?v=78c8284fd2'];
const TIMEOUT = 4000;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter(k => k.startsWith(PREFIX) && k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    if (!old.length) {
      const cs = await self.clients.matchAll({ type: 'window' });
      cs.forEach(c => c.postMessage({ type: 'offline-ready' }));
    }
  })());
});

let lastCheck = 0;
async function refreshOffline() {
  if (Date.now() - lastCheck < 60000) return;
  lastCheck = Date.now();
  try {
    const c = await caches.open(CACHE), old = await c.match('offline.html');
    const res = await fetch('offline.html', { cache: 'no-cache' });
    if (!res.ok) return;
    const tag = r => r && (r.headers.get('etag') || r.headers.get('last-modified'));
    if (!old || !tag(res) || tag(res) !== tag(old)) await c.put('offline.html', res);
  } catch (err) { /* 沒網路就算了，下次再檢查 */ }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.mode !== 'navigate') {
    if (new URL(req.url).origin !== self.location.origin) return;
    /* 網址連同 ?v= 都一樣才用存好的；換過版本就抓新的，沒網路才拿舊的頂著 */
    e.respondWith((async () => (await caches.match(req, { cacheName: CACHE })) || fetch(req).catch(async () =>
      (await caches.match(req, { cacheName: CACHE, ignoreSearch: true })) || Response.error()))());
    return;
  }
  e.respondWith((async () => {
    try {
      const res = await Promise.race([
        fetch(req),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT)),
      ]);
      e.waitUntil(refreshOffline());
      return res;
    } catch (err) {
      const hit = await caches.match('offline.html', { cacheName: CACHE });
      return hit || Response.error();
    }
  })());
});
