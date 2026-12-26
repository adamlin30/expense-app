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

  /* ---------- 手機：打字時隱藏數字鍵盤與導覽列 ----------
   * 在商家／標籤打字時，iPhone 鍵盤會蓋住下半部；此時數字鍵盤和導覽列用不到，隱藏它們（.typing，見 base.css），
   * 上方的表單就不會被擠壓。注意：這裡**只讀取** visualViewport，不去移動或改變版面大小——
   * 之前讓版面追著 visualViewport 跑，會和 iOS 自己的捲動互相拉扯，造成畫面閃動、點不到按鈕。 */
  const phone = $('#phone'), vv = window.visualViewport;
  const TEXT_INPUT = 'input:not([type=date]):not([type=checkbox]):not([type=radio]):not([type=button]),textarea';

  // 「打字中」＝ 鍵盤真的彈出來了，而且焦點在文字框。不只看焦點：用 iPhone 截圖等操作會讓鍵盤消失但不一定觸發 blur，
  // 只看焦點會卡在「打字中」。所以在畫面尺寸變動、焦點變動、回到前景時都重新判斷
  const keyboardUp = () => !!vv && window.innerHeight - vv.height > 120;
  function syncTyping() {
    const el = document.activeElement;
    phone.classList.toggle('typing', keyboardUp() && !!el && el.matches(TEXT_INPUT));
  }
  if (vv) vv.addEventListener('resize', syncTyping);
  document.addEventListener('focusin', () => setTimeout(syncTyping, 50));
  document.addEventListener('focusout', () => setTimeout(syncTyping, 50));
  window.addEventListener('focus', syncTyping);
  window.addEventListener('pageshow', syncTyping);
  document.addEventListener('visibilitychange', syncTyping);

  // 按「清除 ×」和「鎖頭」時不要讓文字框失去焦點：否則第一下只是讓鍵盤收起、版面跟著變動，要連按好幾次才有反應
  document.addEventListener('mousedown', ev => { if (ev.target.closest('.xbtn, .lockbtn')) ev.preventDefault(); });

  // 禁止雙指縮放（iPhone 連點或雙指放大會讓整個版面變形，而且很難還原；字體本來就夠大）
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(type => document.addEventListener(type, ev => ev.preventDefault()));

  // 先從本機資料庫載入，再畫第一個畫面，然後在背景同步
  App.store.load().then(() => {
    render();
    App.sync.start();
  });
})();
