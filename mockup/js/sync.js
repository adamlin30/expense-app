/* 同步狀態（mockup 僅模擬；正式版在這裡實作 IndexedDB ⇄ GitHub 同步） */
(function () {
  const App = window.App;
  const { $, toast } = App.util;

  function run() {
    const badge = $('#sync');
    badge.className = 'badge sync';
    badge.textContent = '⟳ 同步中…';
    setTimeout(() => {
      badge.className = 'badge';
      badge.textContent = '● 已同步';
      toast('已同步至 GitHub');
      const last = $('#lastsync');
      if (last) last.textContent = '剛剛';
    }, 900);
  }

  App.register('click', { syncNow: run });
  App.sync = { run };
})();
