/*
 * 輸入法友善的即時輸入監聽。
 * 注音／拼音／鼠鬚管（Rime）提交文字時，compositionend 當下 input.value 可能還是空的，
 * 所以不依賴事件內容：任何相關事件之後都「事後讀取」實際值，並以輪詢兜底。
 * 組字中（preedit）不套用，避免半成品字串造成結果閃爍。
 */
(function () {
  const App = window.App;

  function watch(el, get, set) {
    if (!el) return;
    let composing = false;
    const sync = () => {
      if (composing || !el.isConnected) return;
      if (el.value !== get()) set(el.value);
    };
    ['input', 'keyup', 'change'].forEach(type =>
      el.addEventListener(type, ev => { if (!ev.isComposing) sync(); }));
    el.addEventListener('compositionstart', () => { composing = true; });
    el.addEventListener('compositionend', () => {
      composing = false;
      setTimeout(sync, 0);
      setTimeout(sync, 80);
    });
    el.addEventListener('blur', () => { composing = false; sync(); });
    const timer = setInterval(() => {
      if (!el.isConnected) return clearInterval(timer);
      sync();
    }, 250);
  }

  App.ime = { watch };
})();
