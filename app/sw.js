/*
 * Service Worker：讓 App 離線也能開啟，而且開啟速度不受網路影響。
 * 策略：快取優先。App 的檔案一律直接從手機快取讀（不等網路），所以不論網路多慢、甚至沒有網路都能立刻打開。
 * 更新：每次發佈時，GitHub Actions 會把下面的 __BUILD__ 換成這次的 commit 編號，瀏覽器發現 sw.js 變了，
 *       就會在背景把整套新檔案下載到新的快取，完成後 App 會在你沒有輸入資料時自動重新載入（見 js/app.js）。
 * GitHub API（api.github.com）完全不經過這裡，同步資料一律直接連線。
 */
const VERSION = '__BUILD__';
const CACHE = 'expense-' + VERSION;
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/theme.css', 'css/base.css', 'css/components.css',
  'js/config.js', 'js/util.js', 'js/events.js', 'js/ime.js', 'js/db.js', 'js/store.js', 'js/sync.js', 'js/csv.js', 'js/calc.js', 'js/charts.js', 'js/sheet.js',
  'js/views/filterbar.js', 'js/views/add.js', 'js/views/list.js', 'js/views/chart.js', 'js/views/categories.js', 'js/views/merchants.js', 'js/views/settings.js', 'js/app.js', 'js/boot.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

// 整套檔案一起下載（略過瀏覽器的 HTTP 快取，確保拿到的是同一個版本），任何一個失敗就整個放棄，舊版繼續用
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async url => {
      const res = await fetch(new Request(url, { cache: 'reload' }));
      if (!res.ok) throw new Error(url + ' ' + res.status);
      await cache.put(url, res);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('expense-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (e) {
      return (await cache.match('index.html')) || Response.error();
    }
  })());
});
