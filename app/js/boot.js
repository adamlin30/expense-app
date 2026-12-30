/* 註冊 Service Worker（離線可用、快取優先）。需要 https 或 localhost，file:// 會自動略過 */
(function () {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const hadController = !!navigator.serviceWorker.controller; // 第一次安裝時沒有舊版，不需要重新載入
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && window.App && App.updateReady) App.updateReady();
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
})();
