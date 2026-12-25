/*
 * 事件委派：畫面上不寫 inline onclick，統一用 data-act / data-input / data-change 指向動作。
 * 各模組以 App.register('click' | 'input' | 'change', { 動作名: (el, event) => … }) 註冊。
 * 好處：不會有全域變數名稱被 DOM 屬性（如 element.form）遮蔽的問題，也方便日後測試與擴充。
 */
(function () {
  const App = window.App;
  const handlers = { click: {}, input: {}, change: {} };
  const attr = { click: 'act', input: 'input', change: 'change' };

  App.register = (kind, map) => Object.assign(handlers[kind], map);

  Object.keys(handlers).forEach(kind => {
    document.addEventListener(kind, ev => {
      const el = ev.target.closest(`[data-${attr[kind]}]`);
      if (!el) return;
      const fn = handlers[kind][el.dataset[attr[kind]]];
      if (fn) fn(el, ev);
    });
  });
})();
