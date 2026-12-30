/*
 * 資料層：狀態、查詢（selectors）與異動（mutations）。
 * 畫面層只透過這裡讀寫資料。
 *
 * 資料模型
 *   records：所有明細（含已刪除的墓碑）。每筆存「分類／子分類的識別碼」，名稱另外放在分類文件，
 *            所以改名只改一個地方；畫面用的 cat／sub 名稱由識別碼即時對應出來。
 *   state.data：未刪除的明細（畫面使用）。
 *   catDoc：分類文件 { categories: [...], subs: [...] }，每一項都有 updatedAt，同步時逐項合併。
 * 所有異動都會寫進本機資料庫（IndexedDB）並通知同步模組。
 */
(function () {
  const App = window.App;
  const cfg = App.config;
  const { pad } = App.util;

  const [TY, TM] = cfg.today.split('-').map(Number);

  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  const now = () => new Date().toISOString();
  const time = iso => Date.parse(iso) || 0;

  /* ---------- 使用者偏好（只存在這支手機） ---------- */
  const PREFS_KEY = 'expense.prefs';
  const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch (e) { return {}; } };
  const savePrefs = () => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ me: state.me, pins: state.pins, sticky: state.sticky })); } catch (e) { /* 空間不足就算了 */ }
  };

  const newDraft = () => ({ amt: '', cat: Object.keys(state.cats)[0] || '', sub: '', payer: state.me, date: cfg.today, mer: '', tags: '' });
  const newFilter = () => ({ year: String(TY), month: String(TM), from: '', to: '', cat: 'all', subs: [], payer: 'all', kw: '', prev: null });

  const prefs = loadPrefs();
  const state = {
    records: [],          // 全部（含墓碑）
    data: [],             // 未刪除，畫面使用
    catDoc: { categories: [], subs: [] },
    cats: {},             // 名稱 → 子分類名稱陣列（已依順序排好）
    catColors: {},
    me: Number.isInteger(prefs.me) ? prefs.me : 0,
    filter: newFilter(),
    draft: null,
    ui: { view: 'add', catTab: '', merQ: '', chartMode: 'pie', listMode: 'calendar', calMonth: cfg.today.slice(0, 7), calDay: cfg.today },
    // 鎖定標籤（旅程模式）：開啟後，每筆新明細都自動帶上這些標籤
    sticky: prefs.sticky && prefs.sticky.on ? prefs.sticky : { on: false, tags: '' },
    // 釘選的搜尋關鍵字：在搜尋框下方一鍵套用
    pins: Array.isArray(prefs.pins) ? prefs.pins : [],
    loaded: false,
  };

  const byId = new Map();          // id → record
  let catById = new Map(), subById = new Map(), catByName = new Map(), subByKey = new Map();
  const pendingEntries = new Set();
  let catDirty = false;

  // 標籤用空白（或逗號）分隔，例如「202607 飲料 洋芋片」
  const parseTags = s => s.split(/[\s,，、]+/).filter(Boolean);
  const catColor = cat => state.catColors[cat] || '#8c8a84';

  /* ---------- 明細 ⇄ 文件 ---------- */
  const payerName = i => (cfg.payers[i] || cfg.payers[0]).name;
  const payerIndex = name => Math.max(0, cfg.payers.findIndex(p => p.name === name));

  // 寫進檔案／雲端的格式（不含畫面用的名稱與本機旗標）
  function toDoc(r) {
    const d = { id: r.id, date: r.date, amt: r.amt, catId: r.catId, subId: r.subId, payer: payerName(r.payer), mer: r.mer, tags: r.tags, createdAt: r.createdAt, updatedAt: r.updatedAt };
    if (r.deletedAt) d.deletedAt = r.deletedAt;
    return d;
  }

  function fromDoc(d, bucket) {
    return { id: d.id, date: d.date, amt: d.amt, catId: d.catId, subId: d.subId, payer: payerIndex(d.payer), mer: d.mer || '', tags: d.tags || [],
      createdAt: d.createdAt, updatedAt: d.updatedAt, deletedAt: d.deletedAt || null, bucket, dirty: false, cat: '', sub: '', ct: time(d.createdAt) };
  }

  const localRow = r => ({ ...toDoc(r), _bucket: r.bucket, _dirty: r.dirty });

  // 時間戳一定比上一版新：即使這支手機的時鐘比對方慢幾秒，剛做的修改也不會被舊版蓋掉
  const stamp = prev => { const t = now(); return prev && t <= prev ? new Date(time(prev) + 1).toISOString() : t; };

  function touch(r) {
    r.updatedAt = stamp(r.updatedAt);
    r.dirty = true;
    pendingEntries.add(r);
  }

  /* ---------- 墓碑清理 ----------
   * 刪除只是標記 deletedAt（見 sync.js 說明），超過 cfg.tombstoneDays 天就真的移除：本機、雲端檔案都清掉。 */
  const isExpired = r => !!r.deletedAt && Date.now() - time(r.deletedAt) > cfg.tombstoneDays * 86400000;
  const cleanBuckets = new Set(); // 雲端檔案裡有過期墓碑、需要重寫一次的月份

  function removeRecords(ids) {
    if (!ids.length) return;
    const gone = new Set(ids);
    state.records = state.records.filter(r => !gone.has(r.id));
    ids.forEach(id => { byId.delete(id); });
    for (const r of [...pendingEntries]) if (gone.has(r.id)) pendingEntries.delete(r);
    App.db.deleteEntries(ids).catch(e => console.error('清除過期墓碑失敗', e));
  }

  /* ---------- 分類文件 ---------- */
  function defaultCatDoc() {
    const categories = [], subs = [], t = cfg.seedAt;
    Object.entries(cfg.categories).forEach(([name, v], ci) => {
      const id = 'c:' + name;
      categories.push({ id, name, color: v.color, pos: ci + 1, updatedAt: t });
      v.subs.forEach((s, si) => subs.push({ id: 's:' + name + '/' + s, catId: id, name: s, pos: si + 1, updatedAt: t }));
    });
    return { categories, subs };
  }

  // 由分類文件重建：名稱對照、畫面用的 cats／catColors，以及每筆明細的 cat／sub 名稱
  function rebuild() {
    const doc = state.catDoc;
    catById = new Map(doc.categories.map(c => [c.id, c]));
    subById = new Map(doc.subs.map(s => [s.id, s]));
    catByName = new Map(); subByKey = new Map();
    state.cats = {}; state.catColors = {};
    for (const c of doc.categories) c._n = c.name;
    for (const s of doc.subs) s._n = s.name;
    const live = doc.categories.filter(c => !c.deletedAt).sort((a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1));
    for (const c of live) {
      let name = c.name, n = 2;
      while (catByName.has(name)) name = `${c.name}(${n++})`; // 兩支手機同時建立同名分類時的保險
      c._n = name;
      catByName.set(name, c);
      state.catColors[name] = c.color;
      state.cats[name] = [];
      const subs = doc.subs.filter(s => s.catId === c.id && !s.deletedAt).sort((a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1));
      for (const s of subs) {
        let sn = s.name, k = 2;
        while (subByKey.has(c.id + '|' + sn)) sn = `${s.name}(${k++})`;
        s._n = sn;
        subByKey.set(c.id + '|' + sn, s);
        state.cats[name].push(sn);
      }
    }
    for (const r of state.records) nameRecord(r);
    repairSelection();
  }

  // 分類被改名、刪除或從雲端合併後，畫面上暫存的選擇（草稿、篩選、分頁）可能指向不存在的項目
  function repairSelection() {
    const first = Object.keys(state.cats)[0] || '';
    const d = state.draft;
    if (d) {
      if (!state.cats[d.cat]) { d.cat = first; d.sub = ''; }
      else if (d.sub && !state.cats[d.cat].includes(d.sub)) d.sub = '';
    }
    const f = state.filter;
    if (f.cat !== 'all' && !state.cats[f.cat]) { f.cat = 'all'; f.subs = []; }
    else if (f.cat !== 'all') f.subs = f.subs.filter(s => state.cats[f.cat].includes(s));
    if (!state.cats[state.ui.catTab]) state.ui.catTab = first;
  }

  function nameRecord(r) {
    const c = catById.get(r.catId), s = subById.get(r.subId);
    r.cat = c ? c._n : '（未知）';
    r.sub = s ? s._n : '（未知）';
  }

  const refreshData = () => { state.data = state.records.filter(r => !r.deletedAt); };
  const catIdOf = name => { const c = catByName.get(name); return c ? c.id : null; };
  const subIdOf = (cat, name) => { const c = catByName.get(cat); const s = c && subByKey.get(c.id + '|' + name); return s ? s.id : null; };
  const liveSubs = catId => state.catDoc.subs.filter(s => s.catId === catId && !s.deletedAt);

  function touchItem(item) { item.updatedAt = stamp(item.updatedAt); catDirty = true; }

  /* ---------- 存檔與通知 ---------- */
  function commit() {
    flush();
    if (App.sync) App.sync.schedule();
  }

  async function flush() {
    const batch = [...pendingEntries];
    pendingEntries.clear();
    try {
      await App.db.putEntries(batch.map(localRow));
      await App.db.setMeta('catDoc', { doc: state.catDoc, dirty: catDirty });
    } catch (e) {
      batch.forEach(r => { if (byId.get(r.id) === r) pendingEntries.add(r); }); // 下次再寫，不會漏掉
      console.error('寫入本機資料庫失敗', e); App.util.toast('本機儲存失敗');
    }
  }

  /* ---------- 啟動：從本機資料庫載入 ---------- */
  async function load() {
    const rows = await App.db.allEntries();
    const saved = await App.db.getMeta('catDoc');
    if (saved && saved.doc) { state.catDoc = saved.doc; catDirty = !!saved.dirty; }
    // 預設分類不算「待上傳」：雲端已有分類檔就以雲端為準；雲端沒有時，第一次同步會自動建立（見 sync.js）
    else { state.catDoc = defaultCatDoc(); catDirty = false; }
    state.records = rows.map(row => { const r = fromDoc(row, row._bucket); r.dirty = !!row._dirty; return r; });
    byId.clear(); state.records.forEach(r => byId.set(r.id, r));
    removeRecords(state.records.filter(r => isExpired(r) && !r.dirty).map(r => r.id)); // 超過保留期限的墓碑
    rebuild();
    refreshData();
    state.ui.catTab = Object.keys(state.cats)[0] || '';
    state.draft = newDraft();
    state.loaded = true;
    if (!saved) await App.db.setMeta('catDoc', { doc: state.catDoc, dirty: catDirty });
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

  const getEntry = id => { const r = byId.get(id); return r && !r.deletedAt ? r : undefined; };
  const countSub = (cat, sub) => state.data.filter(e => e.cat === cat && e.sub === sub).length;
  // 同一天內新的在上面
  const newestFirst = (a, b) => b.date.localeCompare(a.date) || b.ct - a.ct;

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
  function addEntry(entry) {
    const t = now();
    const r = { id: uid(), date: entry.date, amt: entry.amt, catId: catIdOf(entry.cat), subId: subIdOf(entry.cat, entry.sub), payer: entry.payer,
      mer: entry.mer || '', tags: entry.tags || [], createdAt: t, updatedAt: t, deletedAt: null, bucket: entry.date.slice(0, 7), dirty: true, cat: entry.cat, sub: entry.sub, ct: time(t) };
    state.records.push(r);
    byId.set(r.id, r);
    pendingEntries.add(r);
    refreshData();
    // 存檔後讓明細頁（清單與月曆）直接顯示該筆所在的日期
    state.filter = { ...newFilter(), year: r.date.slice(0, 4), month: String(+r.date.slice(5, 7)) };
    state.ui.calMonth = r.date.slice(0, 7);
    state.ui.calDay = r.date;
    commit();
    return r;
  }

  function updateEntry(id, patch) {
    const r = byId.get(id);
    if (!r) return null;
    const { cat, sub, ...rest } = patch;
    Object.assign(r, rest);
    if (cat !== undefined) { r.catId = catIdOf(cat); r.subId = subIdOf(cat, sub); nameRecord(r); }
    touch(r);
    commit();
    return r;
  }

  function deleteEntry(id) {
    const r = byId.get(id);
    if (!r) return;
    touch(r);
    r.deletedAt = r.updatedAt;
    refreshData();
    commit();
  }

  const resetDraft = () => {
    state.draft = { ...newDraft(), payer: state.draft.payer, tags: state.sticky.on ? state.sticky.tags : '' };
  };

  // 「我是誰」：同時決定記帳時預設的付款人
  function setMe(i) { state.me = i; state.draft.payer = i; savePrefs(); }

  /* ---------- 鎖定標籤與釘選關鍵字 ---------- */
  function setSticky(tags) {
    state.sticky = tags ? { on: true, tags } : { on: false, tags: '' };
    savePrefs();
  }

  function addPin(keyword) {
    if (!keyword || state.pins.includes(keyword) || state.pins.length >= cfg.maxPins) return false;
    state.pins.push(keyword);
    savePrefs();
    return true;
  }

  const removePin = keyword => { state.pins = state.pins.filter(p => p !== keyword); savePrefs(); };

  /* ---------- 分類／子分類異動 ---------- */
  function addCategory(name) {
    if (!name || catByName.has(name)) return false;
    const used = Object.values(state.catColors), doc = state.catDoc, t = now();
    const id = uid();
    doc.categories.push({ id, name, color: cfg.extraColors.find(c => !used.includes(c)) || '#8c8a84', pos: Math.max(0, ...doc.categories.map(c => c.pos)) + 1, updatedAt: t });
    doc.subs.push({ id: uid(), catId: id, name: cfg.newCategorySub, pos: 1, updatedAt: t });
    catDirty = true;
    rebuild(); commit();
    return true;
  }

  // 改名：只改分類文件裡的一行，所有明細自動顯示新名稱。回傳受影響的明細筆數，名稱重複回傳 -1
  function renameCategory(old, name) {
    const c = catByName.get(old);
    if (!c || !name || catByName.has(name)) return -1;
    c.name = name; touchItem(c);
    if (state.draft.cat === old) state.draft.cat = name;
    if (state.filter.cat === old) state.filter.cat = name;
    if (state.ui.catTab === old) state.ui.catTab = name;
    rebuild();
    commit();
    return state.data.filter(e => e.catId === c.id).length;
  }

  // 刪除：子分類與明細併入 target 分類（同名子分類合併），至少保留一個分類
  function deleteCategory(cat, target) {
    const c = catByName.get(cat), t = catByName.get(target);
    if (Object.keys(state.cats).length < 2) return { error: 'min' };
    if (!c || !t || c === t) return { error: 'target' };
    const n = state.data.filter(e => e.catId === c.id).length;
    for (const s of liveSubs(c.id)) {
      const same = subByKey.get(t.id + '|' + s._n);
      if (same) {
        for (const r of state.records) if (r.subId === s.id) { r.subId = same.id; r.catId = t.id; touch(r); }
        s.deletedAt = now(); touchItem(s);
      } else {
        s.catId = t.id; s.pos = Math.max(0, ...liveSubs(t.id).map(x => x.pos)) + 1; touchItem(s);
      }
    }
    for (const r of state.records) if (r.catId === c.id) { r.catId = t.id; touch(r); }
    c.deletedAt = now(); touchItem(c);
    if (state.draft.cat === cat) state.draft.cat = target;
    if (state.filter.cat === cat) { state.filter.cat = 'all'; state.filter.subs = []; }
    if (state.ui.catTab === cat) state.ui.catTab = target;
    rebuild();
    commit();
    return { n, subs: state.cats[target].length };
  }

  function toggleFilterSub(sub) {
    const f = state.filter, i = f.subs.indexOf(sub);
    if (i >= 0) f.subs.splice(i, 1); else f.subs.push(sub);
  }

  // 新子分類一律排在最後，不會改變既有按鈕的位置
  function addSub(cat, name) {
    const c = catByName.get(cat);
    if (!c || !name || subByKey.has(c.id + '|' + name)) return false;
    state.catDoc.subs.push({ id: uid(), catId: c.id, name, pos: Math.max(0, ...liveSubs(c.id).map(x => x.pos)) + 1, updatedAt: now() });
    catDirty = true;
    rebuild(); commit();
    return true;
  }

  // 整個順序一次寫入（拖曳排序放開時呼叫）；order 必須和現有子分類是同一批名稱
  function setSubOrder(cat, order) {
    const c = catByName.get(cat);
    const list = state.cats[cat];
    if (!c || order.length !== list.length || !order.every(s => list.includes(s))) return false;
    order.forEach((name, i) => {
      const s = subByKey.get(c.id + '|' + name);
      if (s.pos !== i + 1) { s.pos = i + 1; touchItem(s); }
    });
    rebuild(); commit();
    return true;
  }

  function renameSub(cat, old, name) {
    const c = catByName.get(cat), s = c && subByKey.get(c.id + '|' + old);
    if (!s || !name || subByKey.has(c.id + '|' + name)) return -1;
    s.name = name; touchItem(s);
    if (state.draft.cat === cat && state.draft.sub === old) state.draft.sub = name;
    if (state.filter.cat === cat) state.filter.subs = state.filter.subs.map(x => x === old ? name : x);
    rebuild();
    commit();
    return state.data.filter(e => e.subId === s.id).length;
  }

  // target 為 'cat|sub'；沒有明細時可省略
  function deleteSub(cat, sub, target) {
    const c = catByName.get(cat), s = c && subByKey.get(c.id + '|' + sub);
    if (!s) return { error: 'missing' };
    if (state.cats[cat].length < 2) return { error: 'min' };
    let n = 0;
    if (target) {
      const [c2, s2] = target.split('|'), tc = catByName.get(c2), ts = tc && subByKey.get(tc.id + '|' + s2);
      if (ts) for (const r of state.records) if (r.subId === s.id) { r.catId = tc.id; r.subId = ts.id; touch(r); if (!r.deletedAt) n++; }
    }
    s.deletedAt = now(); touchItem(s);
    if (state.draft.cat === cat && state.draft.sub === sub) state.draft.sub = '';
    if (state.filter.cat === cat) state.filter.subs = state.filter.subs.filter(x => x !== sub);
    rebuild();
    commit();
    return { n };
  }

  /* ---------- 商家異動（商家是明細上的文字，改名就是改這些明細） ---------- */
  function renameMerchant(old, name) {
    const merged = !!merchantStats()[name];
    let n = 0;
    for (const r of state.data) if (r.mer === old) { r.mer = name; touch(r); n++; }
    if (state.draft.mer === old) state.draft.mer = name;
    commit();
    return { n, merged };
  }

  function deleteMerchant(name) {
    let n = 0;
    for (const r of state.data) if (r.mer === name) { r.mer = ''; touch(r); n++; }
    if (state.draft.mer === name) state.draft.mer = '';
    commit();
    return n;
  }

  /* ---------- 給同步模組使用 ---------- */
  const stripLocal = ({ _n, ...rest }) => rest;

  const sync = {
    // 合併雲端某個月份檔的明細：同一筆以 updatedAt 較新者為準；回傳有變動的筆數
    mergeEntries(docs, bucket) {
      let changed = 0;
      const removed = [];
      for (const d of docs) {
        const cur = byId.get(d.id);
        if (d.deletedAt && Date.now() - time(d.deletedAt) > cfg.tombstoneDays * 86400000) {
          // 雲端檔裡超過保留期限的墓碑：不收進來，並讓這個月份檔重寫一次把它們清掉
          cleanBuckets.add(bucket);
          if (cur && !cur.dirty && time(cur.updatedAt) <= time(d.updatedAt)) removed.push(cur.id);
          continue;
        }
        if (!cur) {
          const r = fromDoc(d, bucket); nameRecord(r);
          state.records.push(r); byId.set(r.id, r); pendingEntries.add(r); changed++;
        } else if (time(d.updatedAt) > time(cur.updatedAt)) {
          Object.assign(cur, fromDoc(d, cur.bucket)); nameRecord(cur); pendingEntries.add(cur); changed++;
        } else if (time(d.updatedAt) === time(cur.updatedAt) && cur.dirty) {
          cur.dirty = false; pendingEntries.add(cur); // 雲端已經是同一版
        }
      }
      if (removed.length) { removeRecords(removed); changed++; }
      if (changed) refreshData();
      if (pendingEntries.size) flush();
      return changed;
    },
    // 合併雲端的分類文件（逐項比較 updatedAt）。回傳 { changed, needPush }
    mergeCategories(remote) {
      const doc = state.catDoc;
      let changed = false, needPush = false;
      for (const key of ['categories', 'subs']) {
        const local = new Map(doc[key].map(x => [x.id, x]));
        const seen = new Set();
        for (const rem of remote[key] || []) {
          seen.add(rem.id);
          const cur = local.get(rem.id);
          if (!cur) { doc[key].push({ ...rem }); changed = true; }
          else if (time(rem.updatedAt) > time(cur.updatedAt)) { Object.assign(cur, rem); changed = true; }
          else if (time(rem.updatedAt) < time(cur.updatedAt)) needPush = true;
        }
        for (const cur of doc[key]) if (!seen.has(cur.id)) needPush = true;
      }
      if (changed) rebuild();
      catDirty = needPush;
      App.db.setMeta('catDoc', { doc: state.catDoc, dirty: catDirty });
      return { changed, needPush };
    },
    categoryText: () => JSON.stringify({ version: 1, categories: state.catDoc.categories.map(stripLocal), subs: state.catDoc.subs.map(stripLocal) }, null, 1) + '\n',
    catDirty: () => catDirty,
    markCatClean() { catDirty = false; return App.db.setMeta('catDoc', { doc: state.catDoc, dirty: false }); },
    dirtyBuckets: () => [...new Set([...state.records.filter(r => r.dirty).map(r => r.bucket), ...cleanBuckets])].sort(),
    // 某個月份檔的完整內容，以及當下各筆的 updatedAt（上傳成功後只清掉沒被改過的）。超過保留期限的墓碑不寫進檔案
    bucket(b) {
      const rows = state.records.filter(r => r.bucket === b && !isExpired(r)).sort((x, y) => x.date.localeCompare(y.date) || x.ct - y.ct);
      return { docs: rows.map(toDoc), stamp: new Map(rows.map(r => [r.id, r.updatedAt])) };
    },
    async markBucketClean(b, stamp) {
      for (const r of state.records) if (r.bucket === b && r.dirty && stamp.get(r.id) === r.updatedAt) { r.dirty = false; pendingEntries.add(r); }
      cleanBuckets.delete(b);
      removeRecords(state.records.filter(r => r.bucket === b && isExpired(r) && !r.dirty).map(r => r.id));
      refreshData();
      return flush();
    },
    pendingCount: () => state.records.filter(r => r.dirty).length + (catDirty ? 1 : 0),
    pendingEntryCount: () => state.records.filter(r => r.dirty).length,
  };

  App.store = {
    state, TY, TM, load, flush,
    parseTags, catColor, newestFirst,
    yearList, periodBounds, filtered, isFilterDirty, merchantStats, getEntry, countSub, validateEntry,
    setFilter, setKeyword, resetFilter,
    addEntry, updateEntry, deleteEntry, resetDraft, setMe, setSticky, addPin, removePin,
    addCategory, renameCategory, deleteCategory, toggleFilterSub, addSub, setSubOrder, renameSub, deleteSub, renameMerchant, deleteMerchant,
    sync,
  };
})();
