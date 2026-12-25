/* 共用篩選列（期間／月／付款人／分類／子分類／關鍵字），明細與圖表兩頁共用 */
(function () {
  const App = window.App;
  const { $, esc, icons } = App.util;
  const cfg = App.config, store = App.store;

  const opt = (cur, value, label) => `<option value="${value}" ${String(cur) === String(value) ? 'selected' : ''}>${label}</option>`;

  // 子分類可複選：沒選 = 全部；選 1～2 個直接列名稱，更多則顯示個數
  function subLabel(f) {
    if (f.cat === 'all') return '子分類（先選分類）';
    if (!f.subs.length) return '全部子分類 ▾';
    return (f.subs.length <= 2 ? f.subs.join('、') : `${f.subs.length} 個子分類`) + ' ▾';
  }

  function subSheet() {
    const f = store.state.filter, subs = store.state.cats[f.cat];
    return `<div class="panel"><h3 class="title">${esc(f.cat)} 的子分類（可複選）</h3>
      <div class="note" style="margin-top:4px">${f.subs.length ? `已選 ${f.subs.length} 個` : '沒有勾選 = 全部子分類'}</div>
      <div class="subgrid auto" style="margin-top:12px">${subs.map((s, i) =>
        `<span class="chip ${f.subs.includes(s) ? 'on' : ''}" data-act="toggleSub" data-i="${i}">${esc(s)}</span>`).join('')}</div>
      <button class="btn ghost" data-act="clearSubs">清除（全部子分類）</button>
      <button class="btn" data-act="sheetClose">完成</button></div>`;
  }

  function selectsHtml() {
    const f = store.state.filter, custom = f.year === 'custom';
    const cats = Object.keys(store.state.cats);
    return `<div class="filters">
        <select data-change="fYear">${opt(f.year, 'all', '全部年') + store.yearList().map(y => opt(f.year, y, y + ' 年')).join('') + opt(f.year, 'custom', '自訂區間')}</select>
        <select data-change="fMonth" ${f.year === 'all' || custom ? 'disabled' : ''}>${opt(f.month, 'all', '全年') + [...Array(12)].map((_, i) => opt(f.month, i + 1, (i + 1) + ' 月')).join('')}</select>
        <select data-change="fPayer">${opt(f.payer, 'all', '兩人') + cfg.payers.map((p, i) => opt(f.payer, i, p.name)).join('')}</select>
      </div>
      ${custom ? `<div class="rangerow"><input type="date" value="${f.from}" data-change="fFrom"><span>～</span><input type="date" value="${f.to}" data-change="fTo"></div>` : ''}
      <div class="filters">
        <select data-change="fCat">${opt(f.cat, 'all', '全部分類') + cats.map(c => opt(f.cat, c, c)).join('')}</select>
        <button type="button" class="selbtn" data-act="openSubFilter" ${f.cat === 'all' ? 'disabled' : ''}>${esc(subLabel(f))}</button>
      </div>`;
  }

  // 釘選的關鍵字（最多 cfg.maxPins 個）：點一下套用；有關鍵字時可釘選／取消釘選
  function pinsHtml() {
    const kw = store.state.filter.kw.trim(), pins = store.state.pins;
    const chips = pins.map((p, i) => `<span class="chip sm ${kw === p ? 'on' : ''}" data-act="applyPin" data-i="${i}">${esc(p)}</span>`);
    if (kw && pins.includes(kw)) chips.push('<span class="chip sm new" data-act="unpin">取消釘選</span>');
    else if (kw && pins.length < cfg.maxPins) chips.push('<span class="chip sm new" data-act="pin">＋ 釘選</span>');
    return chips.length ? `<div class="row pinrow">${chips.join('')}</div>` : '';
  }

  function html() {
    // 搜尋框只在整頁重繪時建立；輸入過程只更新其他區塊，避免打斷輸入法
    return `<div id="fsel">${selectsHtml()}</div>
      <div class="sbox"><input type="text" id="kw" value="${esc(store.state.filter.kw)}">${icons.search}
        <span class="resetbtn ${store.isFilterDirty() ? '' : 'hide'}" id="freset" data-act="fReset">重設</span></div>
      <div id="pins">${pinsHtml()}</div>`;
  }

  function paint() {
    $('#fsel').innerHTML = selectsHtml();
    $('#pins').innerHTML = pinsHtml();
    $('#freset').classList.toggle('hide', !store.isFilterDirty());
    const view = App.views[store.state.ui.view];
    if (view.paintResults) view.paintResults();
  }

  function onKeyword(value) {
    store.setKeyword(value);
    const input = $('#kw');
    if (input && input.value !== value) input.value = value;
    paint();
  }

  const mount = () => App.ime.watch($('#kw'), () => store.state.filter.kw, onKeyword);

  const change = key => el => { store.setFilter(key, el.value); App.render(); };
  App.register('change', {
    fYear: change('year'), fMonth: change('month'), fPayer: change('payer'),
    fCat: change('cat'), fFrom: change('from'), fTo: change('to'),
  });
  App.register('click', {
    // 面板關閉時才重繪背後的篩選列與結果
    openSubFilter() { App.sheet.show(subSheet, paint); },
    toggleSub(el) { store.toggleFilterSub(store.state.cats[store.state.filter.cat][+el.dataset.i]); App.sheet.refresh(); },
    clearSubs() { store.state.filter.subs = []; App.sheet.refresh(); },
    fReset() { store.resetFilter(); App.render(); },
    applyPin(el) {
      const pin = store.state.pins[+el.dataset.i];
      onKeyword(store.state.filter.kw.trim() === pin ? '' : pin);
    },
    pin() { store.addPin(store.state.filter.kw.trim()); paint(); },
    unpin() { store.removePin(store.state.filter.kw.trim()); paint(); },
  });

  App.filterbar = { html, mount };
})();
