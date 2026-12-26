/* 底部面板（bottom sheet）容器：各功能提供 render 函式，這裡負責顯示、重繪、關閉。
 * 輸入文字的面板（商家、標籤）用 top 模式貼在畫面上方：鍵盤彈出時 iPhone 不需要推動畫面，底下的版面就能保持不動 */
(function () {
  const App = window.App;
  const { $ } = App.util;
  let current = null, onHide = null, pending = null, topMode = false;

  function paint() {
    const el = $('#sheet');
    el.innerHTML = current ? current() : '';
    el.classList.toggle('on', !!current);
    el.classList.toggle('top', !!current && topMode);
  }

  App.sheet = {
    // onHide：面板以任何方式關閉（按鈕、點背景）後都會呼叫，用來讓背後的畫面套用變更
    show(renderFn, hideCallback = null, { top = false } = {}) { current = renderFn; onHide = hideCallback; topMode = top; paint(); },
    refresh() { paint(); },
    isOpen: () => !!current,
    hide() {
      const callback = onHide;
      current = null; onHide = null; topMode = false;
      paint();
      if (callback) callback();
    },
    // 二次確認：蓋在目前的面板上；取消會回到原本的面板，確定則關閉面板後執行 onOk
    confirm({ title, body, ok, danger = false, onOk }) {
      const back = current, backHide = onHide;
      pending = { back, backHide, onOk };
      current = () => `<div class="panel"><h3 class="title">${title}</h3>
        <div class="note" style="margin:6px 0 4px;line-height:1.7">${body}</div>
        <button class="btn ${danger ? 'red' : ''}" data-act="confirmOk">${ok}</button>
        <button class="btn ghost" data-act="confirmCancel">取消</button></div>`;
      onHide = null;
      paint();
    },
  };

  App.register('click', {
    // 面板內任何點擊都會冒泡到背景層，只有點到背景本身才關閉
    sheetBackdrop(el, ev) { if (ev.target === el) App.sheet.hide(); },
    sheetClose() { App.sheet.hide(); },
    confirmOk() {
      const { onOk } = pending;
      pending = null;
      App.sheet.hide();
      onOk();
    },
    confirmCancel() {
      const { back, backHide } = pending;
      pending = null;
      App.sheet.show(back, backHide);
    },
  });
})();
