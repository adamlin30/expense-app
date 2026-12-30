/* 記帳頁：單頁不捲動；每一行的高度固定，切換分類時版面不會跳動 */
(function () {
  const App = window.App;
  const { $, esc, toast, icons } = App.util;
  const cfg = App.config, store = App.store;
  const SUB_SLOTS = 8; // 子分類固定 4 欄 × 2 列
  let suggestions = [];

  const draft = () => store.state.draft;

  /* ---------- 商家建議 ---------- */
  // 沒打字 → 目前子分類下用過最多次的商家（子分類還沒選時，改看整個分類）；有打字 → 名稱包含關鍵字者（依總次數）
  function paintSuggest(el = $('#msug')) {
    if (!el) return;
    const d = draft(), q = d.mer.trim().toLowerCase();
    const all = Object.values(store.merchantStats());
    const used = o => d.sub ? o.subs[d.cat + '|' + d.sub] || 0
      : Object.entries(o.subs).reduce((s, [k, n]) => s + (k.startsWith(d.cat + '|') ? n : 0), 0);
    const list = (q
      ? all.filter(o => o.name.toLowerCase().includes(q)).sort((a, b) => b.n - a.n)
      : all.filter(used).sort((a, b) => used(b) - used(a))).slice(0, cfg.suggestLimit);
    suggestions = list.map(o => o.name);
    el.innerHTML = list.map((o, i) => `<span class="chip xs" data-act="pickMer" data-i="${i}">${esc(o.name)}</span>`).join('');
  }

  /* ---------- 子分類：固定 8 格 ---------- */
  // 順序＝分類頁設定的順序，不會自動變動。子分類 ≤7 個：全部顯示 + 「＋ 新增」；
  // ≥8 個：前 7 個 + 第 8 格（「全部 ›」；若選到的子分類在第 7 個之後，這格改顯示它的名稱，前 7 個位置不動）
  function subGrid() {
    const d = draft(), list = store.state.cats[d.cat];
    let shown = list, more = '＋ 新增', moreOn = false;
    if (list.length > SUB_SLOTS - 1) {
      shown = list.slice(0, SUB_SLOTS - 1);
      const hidden = d.sub && !shown.includes(d.sub);
      more = hidden ? d.sub + ' ›' : '全部 ›';
      moreOn = hidden;
    }
    return `<div class="subgrid">${shown.map(s =>
      `<span class="chip xs ${d.sub === s ? 'on' : ''}" data-act="setSub" data-v="${esc(s)}">${esc(s)}</span>`).join('')}` +
      `<span class="chip xs ${moreOn ? 'on' : 'new'}" data-act="openSubs">${esc(more)}</span></div>`;
  }

  function allSubsSheet() {
    const d = draft(), subs = store.state.cats[d.cat];
    return `<div class="panel"><h3 class="title">${esc(d.cat)} 的子分類</h3>
      <div class="subgrid auto" style="margin-top:12px">${subs.map(s =>
        `<span class="chip ${d.sub === s ? 'on' : ''}" data-act="pickSub" data-v="${esc(s)}">${esc(s)}</span>`).join('')}</div>
      <div class="addsub"><input type="text" id="newsub"><button data-act="quickAddSub">新增子分類</button></div>
      <button class="btn ghost" data-act="sheetClose">關閉</button></div>`;
  }

  /* ---------- 版面 ---------- */
  // errs：上次按儲存時檢查不過的欄位，只在緊接著的那次重繪標紅，之後再操作就消失
  let errs = new Set();
  const field = (label, body, cls = '', key = '') =>
    `<div class="frow ${errs.has(key) ? 'err' : ''}" data-f="${key}"><span class="flbl">${label}</span><div class="fbody ${cls}">${body}</div></div>`;
  const clearErr = key => { const row = $(`.frow[data-f="${key}"]`); if (row) row.classList.remove('err'); };

  function render() {
    const d = draft(), cats = store.state.cats;
    const keys = ['/', 7, 8, 9, '*', 4, 5, 6, '-', 1, 2, 3, '+', 0, '00', '.', '⌫'];
    const html = `<div class="addpage"><div class="card tight">
        ${field('金額', `<div class="amount"><span class="res" id="amtres"></span><small>NT$</small><span id="amt"></span></div>`, '', 'amt')}
        ${field('日期', `<input type="date" value="${d.date}" data-input="draftDate">`, '', 'date')}
        ${field('分類', `<div class="catrow">${Object.keys(cats).map(c => `<span class="chip xs ${d.cat === c ? 'on' : ''}" data-act="setCat" data-v="${esc(c)}">${esc(c)}</span>`).join('')}</div>`, '', 'cat')}
        ${field('子分類', subGrid(), '', 'sub')}
        ${field('商家', `<div class="clearable"><div class="fakeinput" id="mer" role="button" data-act="openMer">${esc(d.mer)}</div><span class="xbtn ${d.mer ? '' : 'hide'}" id="xmer" data-act="clearMer" aria-label="清除">×</span></div><div id="msug" class="chipline"></div>`, 'col')}
        ${field('標籤', `<div class="clearable two"><div class="fakeinput" id="tg" role="button" data-act="openTags">${esc(d.tags)}</div><span class="lockbtn ${store.state.sticky.on ? 'on' : ''}" data-act="toggleLock" aria-label="鎖定標籤" title="鎖定標籤：之後每筆都自動帶上">${store.state.sticky.on ? icons.lockOn : icons.lockOff}</span><span class="xbtn ${d.tags ? '' : 'hide'}" id="xtg" data-act="clearTags" aria-label="清除">×</span></div>`, 'col')}
      </div>
      <div class="keypad">${keys.map(k => `<button class="${App.calc.isOperator(String(k)) ? 'op' : k === '⌫' ? 'bs' : ''}" data-act="key" data-v="${k}"${k === '⌫' ? ' aria-label="退格"' : ''}>${k === '⌫' ? icons.backspace : App.calc.label(String(k))}</button>`).join('')}
        <button class="save" data-act="save" aria-label="儲存">${icons.enter}</button></div></div>`;
    errs = new Set();
    return html;
  }

  // 付款人切換放在最上方標題列（取代「記帳」兩個字，下方分頁已標示目前在記帳），省下的高度給數字鍵盤
  function headerHtml() {
    return `<div class="seg hdr">${cfg.payers.map((p, i) =>
      `<button class="${draft().payer === i ? 'on' : ''}" data-act="setPayer" data-v="${i}"><i class="dot" style="background:${p.color}"></i>${p.name}</button>`).join('')}</div>`;
  }

  // 金額欄：顯示算式；有運算符時，旁邊即時顯示結果
  function paintAmount() {
    const expr = draft().amt, value = App.calc.evaluate(expr);
    $('#amt').textContent = App.calc.display(expr) || '0';
    $('#amtres').textContent = App.calc.hasOperator(expr) && Number.isFinite(value) ? '= ' + value.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '';
  }

  function save() {
    const d = draft(), amt = App.calc.evaluate(d.amt);
    const bad = store.validateEntry({ amt, date: d.date, cat: d.cat, sub: d.sub });
    if (bad.length) {
      errs = new Set(bad.map(b => b.field));
      App.render();
      return toast('請填寫：' + bad.map(b => b.field === 'amt' && d.amt ? '金額（算式有誤）' : b.label).join('、'));
    }
    store.addEntry({ date: d.date, payer: d.payer, mer: d.mer.trim(), tags: store.parseTags(d.tags), amt, cat: d.cat, sub: d.sub });
    store.resetDraft();
    App.render();
    toast('已儲存');
  }

  /* ---------- 商家／標籤的輸入面板 ----------
   * 記帳頁上的商家、標籤只是顯示文字的按鈕；點下去才在畫面上方彈出輸入面板。
   * 這樣鍵盤彈出時 iPhone 不會去推動底下的版面，版面保持固定。 */
  let panelKind = 'mer'; // 'mer' | 'tags'

  const TAG_HINT = '用空白分隔多個標籤，例如「202701 飲料」。';
  const LOCK_HINT = '已鎖定：之後每筆都會自動帶上這些標籤。再按一次鎖頭可解除。';

  function panelHtml() {
    const mer = panelKind === 'mer', d = draft(), value = mer ? d.mer : d.tags, locked = store.state.sticky.on;
    const lock = mer ? '' : `<span class="lockbtn ${locked ? 'on' : ''}" data-act="panelLock" aria-label="鎖定標籤">${locked ? icons.lockOn : icons.lockOff}</span>`;
    return `<div class="panel"><div class="phead"><b>${mer ? '商家' : '標籤'}</b><button class="done" data-act="panelDone">完成</button></div>
      <div class="clearable ${mer ? '' : 'two'}"><input type="text" id="pin" value="${esc(value)}" data-input="panelInput" enterkeyhint="done" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
        ${lock}<span class="xbtn ${value ? '' : 'hide'}" id="xpin" data-act="panelClear" aria-label="清除">×</span></div>
      ${mer ? '<div id="psug" class="chipwrap"></div>' : `<div class="note" id="pnote" style="margin-top:8px">${locked ? LOCK_HINT : TAG_HINT}</div>`}</div>`;
  }

  // 標籤面板裡的鎖頭與說明文字（只改這兩處，不重畫面板，鍵盤才不會收起）
  function paintPanelLock() {
    const on = store.state.sticky.on, btn = $('.panel .lockbtn');
    if (btn) { btn.classList.toggle('on', on); btn.innerHTML = on ? icons.lockOn : icons.lockOff; }
    const note = $('#pnote');
    if (note) note.textContent = on ? LOCK_HINT : TAG_HINT;
  }

  function openPanel(kind) {
    panelKind = kind;
    App.sheet.show(panelHtml, () => App.render(), { top: true });
    const input = $('#pin');
    input.focus(); // 必須在點擊事件裡同步呼叫，iPhone 才會叫出鍵盤
    input.setSelectionRange(input.value.length, input.value.length);
    if (kind === 'mer') paintSuggest($('#psug'));
  }

  const syncClear = () => {
    const d = draft();
    $('#xmer').classList.toggle('hide', !d.mer);
    $('#xtg').classList.toggle('hide', !d.tags);
  };

  // 鎖頭只更新圖示，不重畫整頁
  const paintLock = () => {
    const btn = $('.lockbtn'), on = store.state.sticky.on;
    btn.classList.toggle('on', on);
    btn.innerHTML = on ? icons.lockOn : icons.lockOff;
  };

  // 鍵盤的「換行」鍵 = 完成
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ev.target.id === 'pin' && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); App.sheet.hide(); }
  });

  App.register('click', {
    openMer() { openPanel('mer'); },
    openTags() { openPanel('tags'); },
    panelDone() { App.sheet.hide(); },
    panelClear() {
      const input = $('#pin');
      input.value = '';
      draft()[panelKind] = '';
      $('#xpin').classList.add('hide');
      if (panelKind === 'mer') paintSuggest($('#psug'));
      else if (store.state.sticky.on) { store.setSticky(''); paintPanelLock(); } // 清掉文字 = 解除鎖定
      input.focus();
    },
    // 在輸入面板裡直接鎖定：鎖的是目前輸入框裡的標籤；鎖定後繼續修改文字，鎖定的內容會跟著更新
    panelLock() {
      const tags = $('#pin').value.trim();
      if (store.state.sticky.on) store.setSticky('');
      else if (tags) store.setSticky(tags);
      else { $('#pnote').textContent = '請先輸入要鎖定的標籤。'; return; }
      paintPanelLock();
    },
    clearMer() { draft().mer = ''; $('#mer').textContent = ''; paintSuggest(); syncClear(); },
    clearTags() {
      draft().tags = ''; $('#tg').textContent = ''; syncClear();
      if (store.state.sticky.on) { store.setSticky(''); paintLock(); toast('已解除標籤鎖定'); }   // 清掉文字 = 解除鎖定
    },
    toggleLock() {
      const d = draft(), tags = d.tags.trim();
      if (store.state.sticky.on) { store.setSticky(''); toast('已解除鎖定'); }
      else if (!tags) return toast('請先在標籤欄輸入要鎖定的標籤');
      else { store.setSticky(tags); toast(`已鎖定「${tags}」，之後每筆都會自動帶上`); }
      paintLock();
    },
    setPayer(el) { draft().payer = +el.dataset.v; App.render(); },
    setCat(el) { const d = draft(); d.cat = el.dataset.v; d.sub = ''; App.render(); },
    setSub(el) { draft().sub = el.dataset.v; App.render(); },
    openSubs() { App.sheet.show(allSubsSheet); },
    pickSub(el) { draft().sub = el.dataset.v; App.sheet.hide(); App.render(); },
    quickAddSub() {
      const name = $('#newsub').value.trim(), d = draft();
      if (!name) return;
      if (!store.addSub(d.cat, name)) return toast('已存在');
      d.sub = name;
      App.sheet.hide();
      App.render();
      toast(`已新增 ${d.cat}／${name}`);
    },
    key(el) {
      const d = draft();
      d.amt = App.calc.press(d.amt, el.dataset.v);
      clearErr('amt');
      paintAmount();
    },
    save,
    // 選商家只填入商家；唯一的例外是「子分類還沒選」時，帶入它在目前分類下最常用的子分類。已選的子分類絕不更動
    pickMer(el) {
      const d = draft(), name = suggestions[+el.dataset.i], stat = store.merchantStats()[name];
      d.mer = name;
      if (!d.sub && stat) {
        const top = Object.entries(stat.subs).filter(([k]) => k.startsWith(d.cat + '|')).sort((a, b) => b[1] - a[1])[0];
        if (top) d.sub = top[0].split('|')[1];
      }
      if (App.sheet.isOpen()) App.sheet.hide(); else App.render(); // 在輸入面板裡選了商家：關閉面板（關閉時會重畫）
    },
  });

  App.register('input', {
    draftDate(el) { draft().date = el.value; clearErr('date'); },
    panelInput(el) {
      draft()[panelKind] = el.value;
      $('#xpin').classList.toggle('hide', !el.value);
      if (panelKind === 'mer') paintSuggest($('#psug'));
      else if (store.state.sticky.on) { store.setSticky(el.value.trim()); paintPanelLock(); }
    },
  });

  App.views.add = { title: '記帳', tab: 'add', render, headerHtml, mount() { paintAmount(); paintSuggest(); } };
})();
