/*
 * Service Worker：讓 App 離線也能開啟。
 * 策略：網路優先（有網路時永遠拿最新版程式），失敗再用快取，所以更新程式後不需要手動清快取。
 * GitHub API（api.github.com）完全不經過這裡，同步資料一律直接連線。
 * 改了程式請順便把 VERSION 加 1，舊快取才會被清掉。
 */
const VERSION = 'v8';
const CACHE = 'expense-' + VERSION;
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/theme.css', 'css/base.css', 'css/components.css',
  'js/config.js', 'js/util.js', 'js/events.js', 'js/ime.js', 'js/db.js', 'js/store.js', 'js/sync.js', 'js/csv.js', 'js/calc.js', 'js/charts.js', 'js/sheet.js',
  'js/views/filterbar.js', 'js/views/add.js', 'js/views/list.js', 'js/views/chart.js', 'js/views/categories.js', 'js/views/merchants.js', 'js/views/settings.js', 'js/app.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('expense-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('index.html'))));
});
