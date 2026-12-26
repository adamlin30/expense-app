/* 路由與啟動：負責畫出目前的頁面與底部導覽 */
(function () {
  const App = window.App;
  const { $ } = App.util;
  const ui = App.store.state.ui;

  // [分頁, 名稱, 圖示, 顏色]：每個分頁一個顏色（取自分類的配色）
  const TABS = [['add', '記帳', 'add', '#d98a4a'], ['list', '明細', 'list', '#5b8aa3'], ['chart', '圖表', 'chart', '#8aa57c'], ['cats', '分類', 'cats', '#9b8bb4'], ['set', '設定', 'set', '#6aa6a0']];

  function render() {
    const view = App.views[ui.view], main = $('#main'), scroll = main.scrollTop;
    $('#title').textContent = view.title;
    main.innerHTML = view.render();
    $('#nav').innerHTML = TABS.map(([key, label, icon, color]) =>
      `<button class="${view.tab === key ? 'on' : ''}" style="--c:${color}" data-act="go" data-v="${key}"><span class="ic">${App.util.icons.tab[icon]}</span>${label}</button>`).join('');
    main.scrollTop = scroll;
    if (view.mount) view.mount();
    App.sync.refreshBadge();
  }

  function go(name) {
    ui.view = name;
    render();
    $('#main').scrollTop = 0;
  }

  App.render = render;
  App.go = go;
  App.register('click', { go: el => go(el.dataset.v) });

  document.title = App.config.title;

  /* ---------- 手機：版面跟著「看得到的範圍」走，打字時畫面不會被鍵盤推歪 ----------
   * iPhone 的網頁無法像原生 App 那樣在鍵盤彈出時自動縮小版面，所以：
   *  1. #phone 的高度與位置跟著 visualViewport（鍵盤彈出時變矮）
   *  2. 在文字框打字時加上 .typing：隱藏數字鍵盤與導覽列（見 base.css），上方表單不動
   *  3. 鍵盤收起後把畫面捲回原位（避免 iOS 留下偏移） */
  const phone = $('#phone'), vv = window.visualViewport;
  const TEXT_INPUT = 'input:not([type=date]):not([type=checkbox]):not([type=radio]):not([type=button]),textarea';
  function fitViewport() {
    if (!vv) return;
    phone.style.setProperty('--vh', vv.height + 'px');
    phone.style.setProperty('--vt', vv.offsetTop + 'px');
  }
  if (vv) { vv.addEventListener('resize', fitViewport); vv.addEventListener('scroll', fitViewport); fitViewport(); }
  document.addEventListener('focusin', ev => {
    if (!ev.target.matches(TEXT_INPUT)) return;
    phone.classList.add('typing');
    setTimeout(() => ev.target.scrollIntoView({ block: 'nearest' }), 250); // 等鍵盤彈出動畫結束
  });
  document.addEventListener('focusout', () => {
    setTimeout(() => {
      if (document.activeElement && document.activeElement.matches(TEXT_INPUT)) return; // 只是換到另一個文字框
      phone.classList.remove('typing');
      window.scrollTo(0, 0);
      fitViewport();
    }, 50);
  });

  // 先從本機資料庫載入，再畫第一個畫面，然後在背景同步
  App.store.load().then(() => {
    render();
    App.sync.start();
  });
})();
