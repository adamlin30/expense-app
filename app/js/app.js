/* 路由與啟動：負責畫出目前的頁面與底部導覽 */
(function () {
  const App = window.App;
  const { $ } = App.util;
  const ui = App.store.state.ui;

  // [分頁, 名稱, 圖示, 顏色]：每個分頁一個顏色（取自分類的配色）
  const TABS = [['add', '記帳', 'add', '#d98a4a'], ['list', '明細', 'list', '#5b8aa3'], ['chart', '圖表', 'chart', '#8aa57c'], ['cats', '分類', 'cats', '#9b8bb4'], ['set', '設定', 'set', '#6aa6a0']];

  function render() {
    const view = App.views[ui.view], main = $('#main'), scroll = main.scrollTop;
    if (view.headerHtml) $('#title').innerHTML = view.headerHtml(); else $('#title').textContent = view.title;
    document.body.dataset.view = ui.view;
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

  // 輸入面板裡按「清除 ×」「鎖頭」時不要讓文字框失去焦點（否則鍵盤會收起）
  document.addEventListener('mousedown', ev => { if (ev.target.closest('.xbtn, .lockbtn')) ev.preventDefault(); });

  // 禁止雙指縮放（iPhone 連點或雙指放大會讓整個版面變形，而且很難還原；字體本來就夠大）
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(type => document.addEventListener(type, ev => ev.preventDefault()));

  // 先從本機資料庫載入，再畫第一個畫面，然後在背景同步
  App.store.load().then(() => {
    render();
    App.sync.start();
  });
})();
