/* 路由與啟動：負責畫出目前的頁面與底部導覽 */
(function () {
  const App = window.App;
  const { $ } = App.util;
  const ui = App.store.state.ui;

  const TABS = [['add', '記帳', '✎'], ['list', '明細', '☰'], ['chart', '圖表', '◔'], ['cats', '分類', '▦'], ['set', '設定', '⚙']];

  function render() {
    const view = App.views[ui.view], main = $('#main'), scroll = main.scrollTop;
    $('#title').textContent = view.title;
    main.innerHTML = view.render();
    $('#nav').innerHTML = TABS.map(([key, label, icon]) =>
      `<button class="${view.tab === key ? 'on' : ''}" data-act="go" data-v="${key}"><span class="ic">${icon}</span>${label}</button>`).join('');
    main.scrollTop = scroll;
    if (view.mount) view.mount();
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

  // 先從本機資料庫載入，再畫第一個畫面，然後在背景同步
  App.store.load().then(() => {
    render();
    App.sync.start();
  });
})();
