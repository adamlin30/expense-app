/*
 * 資料層：狀態、查詢（selectors）與異動（mutations）。
 * 畫面層只透過這裡讀寫資料；正式版把這層換成 IndexedDB + GitHub 同步即可，畫面不用改。
 */
(function () {
  const App = window.App;
  const cfg = App.config;
  const { pad } = App.util;

  const [TY, TM] = cfg.today.split('-').map(Number);

  const newDraft = () => ({ amt: '', cat: '食', sub: '', payer: 0, date: cfg.today, mer: '', tags: '' });
  const newFilter = () => ({ year: String(TY), month: String(TM), from: '', to: '', cat: 'all', subs: [], payer: 'all', kw: '', prev: null });

  const state = {
    data: [],
    nextId: 1,
    cats: Object.fromEntries(Object.entries(cfg.categories).map(([k, v]) => [k, [...v.subs]])),
    catColors: Object.fromEntries(Object.entries(cfg.categories).map(([k, v]) => [k, v.color])),
    filter: newFilter(),
    draft: newDraft(),
    ui: { view: 'add', catTab: '食', merQ: '', chartMode: 'pie', listMode: 'calendar', calMonth: cfg.today.slice(0, 7), calDay: cfg.today },
    // 鎖定標籤（旅程模式）：開啟後，每筆新明細都自動帶上這些標籤
    sticky: { on: false, tags: '' },
    // 釘選的搜尋關鍵字：在搜尋框下方一鍵套用
    pins: ['202607'],
  };

  // 標籤用空白（或逗號）分隔，例如「202607 飲料 洋芋片」
  const parseTags = s => s.split(/[\s,，、]+/).filter(Boolean);
  const catColor = cat => state.catColors[cat] || '#8c8a84';

  function addDays(iso, n) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  /* ---------- 查詢 ---------- */
  function yearList() {
    let max = TY;
    for (const e of state.data) max = Math.max(max, +e.date.slice(0, 4));
    return Array.from({ length: max - cfg.firstYear + 1 }, (_, i) => cfg.firstYear + i);
  }

  // 目前篩選的期間範圍 { from, to }（ISO 日期，空字串表示不設限）
  function periodBounds() {
    const f = state.filter;
    if (f.year === 'custom') return { from: f.from, to: f.to };
    if (f.year === 'all') return { from: '', to: '' };
    if (f.month === 'all') return { from: f.year + '-01-01', to: f.year + '-12-31' };
    const last = new Date(+f.year, +f.month, 0).getDate();
    return { from: `${f.year}-${pad(f.month)}-01`, to: `${f.year}-${pad(f.month)}-${pad(last)}` };
  }

  function filtered({ ignoreMonth = false } = {}) {
    const f = state.filter;
    const terms = f.kw.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let { from, to } = periodBounds();
    if (ignoreMonth && f.year !== 'all' && f.year !== 'custom') { from = f.year + '-01-01'; to = f.year + '-12-31'; }
    return state.data.filter(e =>
      (!from || e.date >= from) && (!to || e.date <= to) &&
      (f.cat === 'all' || e.cat === f.cat) &&
      (!f.subs.length || f.subs.includes(e.sub)) &&
      (f.payer === 'all' || e.payer == f.payer) &&
      (!terms.length || terms.every(t => [e.mer, e.sub, e.cat, ...e.tags].join(' ').toLowerCase().includes(t))));
  }

  function isFilterDirty() {
    const f = state.filter;
    return !!f.kw || f.cat !== 'all' || f.subs.length > 0 || f.payer !== 'all' || f.year !== String(TY) || f.month !== String(TM);
  }

  function merchantStats() {
    const map = {};
    for (const e of state.data) {
      if (!e.mer) continue;
      const o = map[e.mer] || (map[e.mer] = { name: e.mer, n: 0, sum: 0, subs: {} });
      o.n++; o.sum += e.amt;
      const k = e.cat + '|' + e.sub;
      o.subs[k] = (o.subs[k] || 0) + 1;
    }
    Object.values(map).forEach(o => { o.top = Object.entries(o.subs).sort((a, b) => b[1] - a[1])[0][0]; });
    return map;
  }

  const getEntry = id => state.data.find(e => e.id === id);
  const countSub = (cat, sub) => state.data.filter(e => e.cat === cat && e.sub === sub).length;

  /* ---------- 儲存前檢查 ---------- */
  // 必填：金額（>0）、日期、分類、子分類；商家與標籤可留白。回傳有問題的欄位 [{ field, label }]
  function validateEntry({ amt, date, cat, sub }) {
    const bad = [];
    if (!(Number.isFinite(amt) && amt > 0)) bad.push({ field: 'amt', label: '金額' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) bad.push({ field: 'date', label: '日期' });
    if (!state.cats[cat]) bad.push({ field: 'cat', label: '分類' });
    if (!state.cats[cat] || !state.cats[cat].includes(sub)) bad.push({ field: 'sub', label: '子分類' });
    return bad;
  }

  /* ---------- 篩選條件 ---------- */
  function setFilter(key, value) {
    const f = state.filter;
    if (key === 'year') {
      f.prev = null; f.year = value;
      if (value === 'all' || value === 'custom') f.month = 'all';
      // 切到自訂區間時預設為「最近 12 個月」
      if (value === 'custom' && !f.from && !f.to) {
        const start = new Date(TY, TM - 1 - 12, 1);
        f.from = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-01`;
        f.to = cfg.today;
      }
    }
    else if (key === 'month') { f.prev = null; f.month = value; }
    else if (key === 'cat') { f.cat = value; f.subs = []; }
    else f[key] = value;
  }

  // 輸入關鍵字時自動放寬為「全部年」，清除關鍵字後還原原本的期間
  function setKeyword(v) {
    const f = state.filter;
    if (!f.kw && v) { f.prev = { year: f.year, month: f.month }; f.year = 'all'; f.month = 'all'; }
    else if (f.kw && !v && f.prev) { f.year = f.prev.year; f.month = f.prev.month; f.prev = null; }
    f.kw = v;
  }

  const resetFilter = () => { state.filter = newFilter(); };

  /* ---------- 明細異動 ---------- */
  function seed(rows) {
    rows.forEach(r => state.data.push({ id: state.nextId++, ...r }));
  }

  function addEntry(entry) {
    const e = { id: state.nextId++, ...entry };
    state.data.push(e);
    // 存檔後讓明細頁（清單與月曆）直接顯示該筆所在的日期
    state.filter = { ...newFilter(), year: e.date.slice(0, 4), month: String(+e.date.slice(5, 7)) };
    state.ui.calMonth = e.date.slice(0, 7);
    state.ui.calDay = e.date;
    return e;
  }

  const updateEntry = (id, patch) => Object.assign(getEntry(id), patch);
  const deleteEntry = id => { state.data = state.data.filter(e => e.id !== id); };
  const resetDraft = () => {
    state.draft = { ...newDraft(), payer: state.draft.payer, tags: state.sticky.on ? state.sticky.tags : '' };
  };

  /* ---------- 鎖定標籤與釘選關鍵字 ---------- */
  function setSticky(tags) {
    state.sticky = tags ? { on: true, tags } : { on: false, tags: '' };
  }

  function addPin(keyword) {
    if (!keyword || state.pins.includes(keyword) || state.pins.length >= cfg.maxPins) return false;
    state.pins.push(keyword);
    return true;
  }

  const removePin = keyword => { state.pins = state.pins.filter(p => p !== keyword); };

  /* ---------- 分類／子分類異動 ---------- */
  function addCategory(name) {
    if (!name || state.cats[name]) return false;
    const used = Object.values(state.catColors);
    state.cats[name] = [cfg.newCategorySub];
    state.catColors[name] = cfg.extraColors.find(c => !used.includes(c)) || '#8c8a84';
    return true;
  }

  // 改名：保留原本的排序與顏色，明細與目前的草稿／篩選一併更新。回傳受影響的明細筆數，名稱重複回傳 -1
  function renameCategory(old, name) {
    if (!name || state.cats[name]) return -1;
    state.cats = Object.fromEntries(Object.entries(state.cats).map(([k, v]) => [k === old ? name : k, v]));
    state.catColors = Object.fromEntries(Object.entries(state.catColors).map(([k, v]) => [k === old ? name : k, v]));
    let n = 0;
    state.data.forEach(e => { if (e.cat === old) { e.cat = name; n++; } });
    if (state.draft.cat === old) state.draft.cat = name;
    if (state.filter.cat === old) state.filter.cat = name;
    if (state.ui.catTab === old) state.ui.catTab = name;
    return n;
  }

  // 刪除：子分類與明細併入 target 分類（同名子分類合併），至少保留一個分類
  function deleteCategory(cat, target) {
    if (Object.keys(state.cats).length < 2) return { error: 'min' };
    if (!target || target === cat || !state.cats[target]) return { error: 'target' };
    let n = 0;
    state.data.forEach(e => { if (e.cat === cat) { e.cat = target; n++; } });
    state.cats[cat].forEach(s => { if (!state.cats[target].includes(s)) state.cats[target].push(s); });
    delete state.cats[cat];
    delete state.catColors[cat];
    if (state.draft.cat === cat) state.draft.cat = target;
    if (state.filter.cat === cat) { state.filter.cat = 'all'; state.filter.subs = []; }
    if (state.ui.catTab === cat) state.ui.catTab = target;
    return { n, subs: state.cats[target].length };
  }

  function toggleFilterSub(sub) {
    const f = state.filter, i = f.subs.indexOf(sub);
    if (i >= 0) f.subs.splice(i, 1); else f.subs.push(sub);
  }

  // 新子分類一律排在最後，不會改變既有按鈕的位置
  function addSub(cat, name) {
    if (state.cats[cat].includes(name)) return false;
    state.cats[cat].push(name);
    return true;
  }

  // 整個順序一次寫入（拖曳排序放開時呼叫）；order 必須和現有子分類是同一批名稱
  function setSubOrder(cat, order) {
    const list = state.cats[cat];
    if (order.length !== list.length || !order.every(s => list.includes(s))) return false;
    state.cats[cat] = [...order];
    return true;
  }

  function renameSub(cat, old, name) {
    if (state.cats[cat].includes(name)) return -1;
    state.cats[cat][state.cats[cat].indexOf(old)] = name;
    let n = 0;
    state.data.forEach(e => { if (e.cat === cat && e.sub === old) { e.sub = name; n++; } });
    if (state.draft.cat === cat && state.draft.sub === old) state.draft.sub = name;
    if (state.filter.cat === cat) state.filter.subs = state.filter.subs.map(s => s === old ? name : s);
    return n;
  }

  // target 為 'cat|sub'；沒有明細時可省略
  function deleteSub(cat, sub, target) {
    if (state.cats[cat].length < 2) return { error: 'min' };
    let n = 0;
    if (target) {
      const [c2, s2] = target.split('|');
      state.data.forEach(e => { if (e.cat === cat && e.sub === sub) { e.cat = c2; e.sub = s2; n++; } });
    }
    state.cats[cat].splice(state.cats[cat].indexOf(sub), 1);
    if (state.draft.cat === cat && state.draft.sub === sub) state.draft.sub = '';
    if (state.filter.cat === cat) state.filter.subs = state.filter.subs.filter(s => s !== sub);
    return { n };
  }

  /* ---------- 商家異動 ---------- */
  function renameMerchant(old, name) {
    const merged = !!merchantStats()[name];
    let n = 0;
    state.data.forEach(e => { if (e.mer === old) { e.mer = name; n++; } });
    if (state.draft.mer === old) state.draft.mer = name;
    return { n, merged };
  }

  function deleteMerchant(name) {
    let n = 0;
    state.data.forEach(e => { if (e.mer === name) { e.mer = ''; n++; } });
    if (state.draft.mer === name) state.draft.mer = '';
    return n;
  }

  App.store = {
    state, TY, TM,
    parseTags, catColor,
    yearList, periodBounds, filtered, isFilterDirty, merchantStats, getEntry, countSub, validateEntry,
    setFilter, setKeyword, resetFilter,
    seed, addEntry, updateEntry, deleteEntry, resetDraft, setSticky, addPin, removePin,
    addCategory, renameCategory, deleteCategory, toggleFilterSub, addSub, setSubOrder, renameSub, deleteSub, renameMerchant, deleteMerchant,
  };
})();
