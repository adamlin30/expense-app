/* 明細頁：月曆模式（預設）與清單模式；點選單筆可編輯／刪除 */
(function () {
  const App = window.App;
  const { esc, fmt, fmtShort, pad, sum, toast } = App.util;
  const cfg = App.config, store = App.store;
  const WEEKDAYS = '日一二三四五六';
  const MAX_ROWS = 120;
  let ed = null; // 正在編輯的明細（草稿）
  let limit = MAX_ROWS, limitKey = ''; // 清單目前顯示幾筆；換了篩選條件就從頭開始

  const ui = () => store.state.ui;
  const weekday = iso => WEEKDAYS[new Date(iso + 'T00:00:00').getDay()];

  // 第一行：子分類 + 付款人；第二行：商家 + 標籤（商家一般字色，標籤藍色）
  function rowHtml(e) {
    const payer = cfg.payers[e.payer];
    const second = [e.mer ? `<span class="mer">${esc(e.mer)}</span>` : '', ...e.tags.map(t => `<span class="tg">${esc(t)}</span>`)].filter(Boolean).join('　');
    return `<div class="item tap" data-act="editEntry" data-id="${e.id}">
      <div class="ico" style="background:${store.catColor(e.cat)}">${e.cat}</div>
      <div class="mid"><b>${esc(e.sub)}</b><span class="pill" style="background:${payer.color}">${payer.name}</span><div>${second || '&nbsp;'}</div></div>
      <div class="amt">$${fmt(e.amt)}</div></div>`;
  }

  /* ---------- 清單模式 ---------- */
  function listBody() {
    const entries = store.filtered().sort(store.newestFirst);
    const kw = store.state.filter.kw, key = JSON.stringify(store.state.filter);
    if (key !== limitKey) { limitKey = key; limit = MAX_ROWS; }
    let rows = '', lastDate = '';
    for (const e of entries.slice(0, limit)) {
      if (e.date !== lastDate) {
        lastDate = e.date;
        rows += `<div class="day"><span>${e.date}（${weekday(e.date)}）</span><span>$${fmt(sum(entries.filter(x => x.date === lastDate)))}</span></div>`;
      }
      rows += rowHtml(e);
    }
    return `<div class="card"><div class="note">${kw ? `關鍵字「${esc(kw)}」・` : ''}合計支出（${entries.length} 筆）</div>
        <div class="total">$${fmt(sum(entries))}</div>
        <button class="btn ghost slim" data-act="exportFiltered">分享目前篩選結果（CSV）</button></div>
      <div class="card" style="padding:4px 14px">${rows || '<div class="note" style="padding:24px;text-align:center">沒有符合的資料</div>'}
        ${entries.length > limit ? `<button class="btn ghost slim" data-act="listMore">再顯示 ${Math.min(MAX_ROWS, entries.length - limit)} 筆（已顯示 ${limit} / ${entries.length}）</button>` : ''}</div>`;
  }

  const listPage = () => App.filterbar.html() + `<div id="res">${listBody()}</div>`;
  const paintResults = () => { document.getElementById('res').innerHTML = listBody(); };

  /* ---------- 月曆模式 ---------- */
  function calendarPage() {
    const { calMonth, calDay } = ui(), [y, m] = calMonth.split('-').map(Number);
    const dayTotals = {}, monthEntries = store.state.data.filter(e => e.date.startsWith(calMonth));
    monthEntries.forEach(e => { dayTotals[e.date] = (dayTotals[e.date] || 0) + e.amt; });
    // 顏色深淺以該月第 90 百分位為上限，避免房租之類的大額把其他天都洗淡
    const vals = Object.values(dayTotals).sort((a, b) => a - b);
    const cap = vals.length ? vals[Math.min(vals.length - 1, Math.floor(vals.length * .9))] : 1;
    const lead = new Date(y, m - 1, 1).getDay(), days = new Date(y, m, 0).getDate();

    let cells = '<span></span>'.repeat(lead);
    for (let d = 1; d <= days; d++) {
      const iso = `${calMonth}-${pad(d)}`, amt = dayTotals[iso] || 0;
      const tint = amt ? (.08 + .32 * Math.min(1, amt / cap)).toFixed(2) : 0;
      cells += `<div class="cal-cell ${iso === calDay ? 'sel' : ''} ${iso === cfg.today ? 'today' : ''}" data-act="calDay" data-d="${iso}"${amt ? ` style="background:rgba(192,70,58,${tint})"` : ''}>
        <span class="cn">${d}</span><span class="ca">${amt ? fmtShort(amt) : ''}</span></div>`;
    }

    const dayEntries = store.state.data.filter(e => e.date === calDay).sort(store.newestFirst);
    return `<div class="card tight">
        <div class="cal-head"><span class="chip" data-act="calPrev">‹</span>
          <div style="text-align:center"><b style="font-size:16px">${y} 年 ${m} 月</b><div class="note">本月合計 $${fmt(sum(monthEntries))}</div></div>
          <span class="chip" data-act="calNext">›</span></div>
        <div class="cal-grid cal-week">${[...WEEKDAYS].map(w => `<span>${w}</span>`).join('')}</div>
        <div class="cal-grid">${cells}</div>
        <div style="text-align:right;margin-top:6px"><span class="chip sm" data-act="calToday">回到今天</span></div></div>
      <div class="card" style="padding:4px 14px"><div class="day" style="margin-top:10px"><span>${calDay}（${weekday(calDay)}）${calDay === cfg.today ? '・今天' : ''}</span><span>${dayEntries.length} 筆・$${fmt(sum(dayEntries))}</span></div>
        ${dayEntries.map(rowHtml).join('') || '<div class="note" style="padding:20px;text-align:center">這天沒有花費</div>'}</div>`;
  }

  function moveMonth(delta) {
    const [y, m] = ui().calMonth.split('-').map(Number), d = new Date(y, m - 1 + delta, 1);
    ui().calMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    ui().calDay = ui().calMonth === cfg.today.slice(0, 7) ? cfg.today : ui().calMonth + '-01';
    App.render();
  }

  /* ---------- 組合 ---------- */
  function render() {
    const mode = ui().listMode;
    return `<div class="seg slim">${[['calendar', '月曆'], ['list', '清單']].map(([k, label]) =>
        `<button class="${mode === k ? 'on' : ''}" data-act="listMode" data-v="${k}">${label}</button>`).join('')}</div>` +
      (mode === 'calendar' ? calendarPage() : listPage());
  }

  /* ---------- 編輯單筆 ---------- */
  function entrySheet() {
    const cats = store.state.cats;
    const opts = (list, cur) => list.map(v => `<option ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');
    return `<div class="panel"><h3 class="title">編輯明細</h3>
      <div class="lbl">金額</div><input type="text" inputmode="decimal" value="${esc(ed.amt)}" data-input="edAmt">
      <div class="lbl">日期</div><input type="date" value="${ed.date}" data-input="edDate">
      <div class="lbl">付款人</div>
      <div class="seg" style="margin:0">${cfg.payers.map((p, i) =>
        `<button class="${ed.payer === i ? 'on' : ''}" data-act="edPayer" data-v="${i}"><i class="dot" style="background:${p.color}"></i>${p.name}</button>`).join('')}</div>
      <div class="lbl">分類</div>
      <div style="display:flex;gap:6px">
        <select data-change="edCat">${opts(Object.keys(cats), ed.cat)}</select>
        <select data-change="edSub">${opts(cats[ed.cat], ed.sub)}</select></div>
      <div class="lbl">商家</div><input type="text" value="${esc(ed.mer)}" list="merchant-list" data-input="edMer">
      <datalist id="merchant-list">${Object.keys(store.merchantStats()).map(m => `<option value="${esc(m)}">`).join('')}</datalist>
      <div class="lbl">標籤（空白分隔）</div><input type="text" value="${esc(ed.tags)}" data-input="edTags">
      <button class="btn" data-act="edSave">儲存修改</button>
      <button class="btn red" data-act="edDelete">${ed.confirmDelete ? '確定刪除？再按一次' : '刪除這筆'}</button>
      <button class="btn ghost" data-act="sheetClose">取消</button></div>`;
  }

  function openEntry(el) {
    const e = store.getEntry(el.dataset.id);
    if (!e) return;
    ed = { id: e.id, amt: String(e.amt), date: e.date, payer: e.payer, cat: e.cat, sub: e.sub, mer: e.mer, tags: e.tags.join(' '), confirmDelete: false };
    const cats = store.state.cats;
    if (!cats[ed.cat]) ed.cat = Object.keys(cats)[0];
    if (!cats[ed.cat].includes(ed.sub)) ed.sub = cats[ed.cat][0];
    App.sheet.show(entrySheet);
  }

  function saveEdit() {
    const amt = App.calc.evaluate(ed.amt);
    const bad = store.validateEntry({ amt, date: ed.date, cat: ed.cat, sub: ed.sub });
    if (bad.length) return toast('請填寫：' + bad.map(b => b.label).join('、'));
    store.updateEntry(ed.id, { amt, date: ed.date, payer: ed.payer, cat: ed.cat, sub: ed.sub, mer: ed.mer.trim(), tags: store.parseTags(ed.tags) });
    App.sheet.hide();
    App.render();
    toast('已更新');
  }

  function deleteEdit() {
    if (!ed.confirmDelete) { ed.confirmDelete = true; return App.sheet.refresh(); }
    store.deleteEntry(ed.id);
    App.sheet.hide();
    App.render();
    toast('已刪除');
  }

  App.register('click', {
    listMore() { limit += MAX_ROWS; paintResults(); },
    listMode(el) { ui().listMode = el.dataset.v; App.render(); },
    calDay(el) { ui().calDay = el.dataset.d; App.render(); },
    calPrev() { moveMonth(-1); },
    calNext() { moveMonth(1); },
    calToday() { ui().calMonth = cfg.today.slice(0, 7); ui().calDay = cfg.today; App.render(); },
    editEntry: openEntry,
    exportFiltered() { App.csv.download(store.filtered(), App.csv.filterFileName()); },
    edPayer(el) { ed.payer = +el.dataset.v; App.sheet.refresh(); },
    edSave: saveEdit,
    edDelete: deleteEdit,
  });
  App.register('input', {
    edAmt(el) { ed.amt = el.value; },
    edDate(el) { ed.date = el.value; },
    edMer(el) { ed.mer = el.value; },
    edTags(el) { ed.tags = el.value; },
  });
  App.register('change', {
    edCat(el) { ed.cat = el.value; ed.sub = store.state.cats[ed.cat][0]; App.sheet.refresh(); },
    edSub(el) { ed.sub = el.value; },
  });

  App.views.list = {
    title: '明細', tab: 'list', render, paintResults,
    mount() { if (ui().listMode === 'list') App.filterbar.mount(); },
  };
})();
