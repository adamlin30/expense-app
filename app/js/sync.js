/*
 * 同步：本機（IndexedDB）⇄ GitHub 私有資料 repo，用 GitHub Contents API 讀寫。
 *
 * repo 內容
 *   data/categories.json   分類與子分類（逐項帶 updatedAt）
 *   data/YYYY-MM.json      明細，依「建立時的月份」分檔；每筆有 id／createdAt／updatedAt，刪除用 deletedAt 標記
 *
 * 一次同步 = ① 列出 data/ 的檔案，只下載 sha 變了的 → 逐筆合併（updatedAt 較新者為準）
 *          ② 把有改動的檔案上傳；若上傳時發現檔案已被對方更新（409/422），重新下載、合併、再傳
 * 兩支手機各自新增永遠不會衝突；同一筆被兩人改，以最後修改者為準；刪除不會被舊資料復活。
 * Access Token 與 repo 名稱只存在這支手機的 localStorage，不會寫進 repo。
 */
(function () {
  const App = window.App;
  const { $, toast } = App.util;
  const store = App.store;
  // 測試用（tools/fake_github.py）：只接受本機位址，避免 Token 被導到別的主機
  const API = () => { try { const b = localStorage.getItem('expense.apiBase'); if (b && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(b)) return b; } catch (e) { /* 用預設 */ } return 'https://api.github.com'; };
  const SETTINGS_KEY = 'expense.settings';
  const FILE_RE = /^(\d{4}-\d{2}|categories)\.json$/;
  const DEBOUNCE_MS = 1500, MIN_GAP_MS = 20000, POLL_MS = 5 * 60 * 1000;

  let running = false, rerun = false, timer = null, lastRun = 0;
  let status = 'off', lastError = '';
  let st = null; // 同步狀態：{ shas, counts, lastSync }

  /* ---------- 設定（只存在這支手機） ---------- */
  const settings = {
    get() {
      let s = {};
      try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch (e) { /* 壞掉就當沒有 */ }
      return { repo: s.repo || App.config.dataRepo, token: s.token || '' };
    },
    set(patch) {
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings.get(), ...patch })); } catch (e) { toast('無法儲存設定'); }
      refreshBadge();
      if (configured()) schedule(); // 貼上 Token 後自動同步，不用再按鈕
    },
  };
  const configured = () => { const s = settings.get(); return !!(s.repo && s.token); };

  /* ---------- 狀態列 ---------- */
  const LABELS = { off: '○ 未連線', syncing: '⟳ 同步中…', ok: '● 已同步', pending: '◐ 待同步', error: '⚠ 同步失敗' };
  function setStatus(s) { status = s; refreshBadge(); }
  function refreshBadge() {
    const badge = $('#sync');
    if (!badge) return;
    let s = status;
    if (s !== 'syncing' && s !== 'error') s = !configured() ? 'off' : (store.sync.pendingCount() || !(st && st.lastSync)) ? 'pending' : 'ok';
    badge.className = 'badge' + (s === 'syncing' ? ' sync' : s === 'error' ? ' err' : s === 'ok' ? '' : ' warn');
    badge.textContent = LABELS[s];
  }

  /* ---------- HTTP ---------- */
  async function gh(method, path, body) {
    const { token } = settings.get();
    const res = await fetch(API() + path, {
      method, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const err = new Error('HTTP ' + res.status);
      err.status = res.status;
      try { err.body = await res.json(); } catch (e) { /* 沒有內容 */ }
      throw err;
    }
    return res.status === 204 ? null : res.json();
  }

  const enc = s => {
    const bytes = new TextEncoder().encode(s);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const dec = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));

  const filePath = name => `/repos/${settings.get().repo}/contents/data/${name}`;

  async function listFiles() {
    try { return (await gh('GET', `/repos/${settings.get().repo}/contents/data`)).filter(f => f.type === 'file' && FILE_RE.test(f.name)); }
    catch (e) { if (e.status === 404) return []; throw e; }
  }

  async function pool(items, size, fn) {
    const queue = [...items];
    await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => { while (queue.length) await fn(queue.shift()); }));
  }

  /* ---------- 下載與合併 ---------- */
  let remoteChanged = 0;

  function applyFile(name, doc) {
    if (name === 'categories.json') {
      if (store.sync.mergeCategories(doc).changed) remoteChanged++;
    } else {
      st.counts[name] = (doc.entries || []).filter(e => !e.deletedAt).length;
      remoteChanged += store.sync.mergeEntries(doc.entries || [], name.slice(0, 7));
    }
  }

  async function fetchFile(name) {
    const j = await gh('GET', filePath(name));
    applyFile(name, JSON.parse(dec(j.content)));
    st.shas[name] = j.sha;
  }

  // 上傳被拒絕後，重新取得最新版並合併
  async function refreshFile(name) {
    try { await fetchFile(name); } catch (e) { if (e.status === 404) delete st.shas[name]; else throw e; }
  }

  /* ---------- 上傳 ---------- */
  const entriesText = (month, docs) => `{"version":1,"month":"${month}","entries":[\n${docs.map(d => JSON.stringify(d)).join(',\n')}\n]}\n`;

  async function put(name, text, message) {
    const r = await gh('PUT', filePath(name), { message, content: enc(text), ...(st.shas[name] ? { sha: st.shas[name] } : {}) });
    st.shas[name] = r.content.sha;
  }

  const stale = e => e.status === 409 || e.status === 422;
  const who = () => App.config.payers[store.state.me].name;

  async function pushBucket(b) {
    const name = `${b}.json`;
    for (let attempt = 0; attempt < 4; attempt++) {
      const snap = store.sync.bucket(b);
      try {
        await put(name, entriesText(b, snap.docs), `記帳 ${b}（${who()}）`);
        st.counts[name] = snap.docs.filter(d => !d.deletedAt).length;
        await store.sync.markBucketClean(b, snap.stamp);
        return snap.docs.length;
      } catch (e) {
        if (!stale(e)) throw e;
        await refreshFile(name);
      }
    }
    throw new Error('同一個檔案連續衝突，請稍後再試');
  }

  async function pushCategories() {
    const name = 'categories.json';
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await put(name, store.sync.categoryText(), `分類設定（${who()}）`);
        await store.sync.markCatClean();
        return;
      } catch (e) {
        if (!stale(e)) throw e;
        await refreshFile(name);
        if (!store.sync.catDirty()) return;
      }
    }
    throw new Error('分類設定連續衝突，請稍後再試');
  }

  /* ---------- 一次完整同步 ---------- */
  async function loadState() {
    if (!st) st = (await App.db.getMeta('sync')) || {};
    st.shas = st.shas || {}; st.counts = st.counts || {};
    return st;
  }

  async function run({ manual = false } = {}) {
    await loadState();
    if (!configured()) { setStatus('off'); if (manual) toast('請先在設定頁填入 repo 與 Token'); return; }
    if (running) { rerun = true; return; }
    running = true; lastRun = Date.now(); remoteChanged = 0;
    setStatus('syncing');
    let uploaded = 0;
    try {
      const files = await listFiles();
      files.sort((a, b) => (a.name === 'categories.json' ? -1 : b.name === 'categories.json' ? 1 : 0)); // 先分類、後明細
      const todo = files.filter(f => st.shas[f.name] !== f.sha);
      const cat = todo.find(f => f.name === 'categories.json');
      if (cat) await fetchFile(cat.name);
      await pool(todo.filter(f => f !== cat), 6, f => fetchFile(f.name));

      // 雲端沒有分類檔時（第一次同步）一定要建立
      if (!files.some(f => f.name === 'categories.json') && !st.shas['categories.json']) store.sync.mergeCategories({ categories: [], subs: [] });
      if (store.sync.catDirty()) await pushCategories();
      for (const b of store.sync.dirtyBuckets()) uploaded += await pushBucket(b);

      st.lastSync = new Date().toISOString();
      lastError = '';
      await App.db.setMeta('sync', st);
      setStatus('ok');
      if (manual) toast(remoteChanged || uploaded ? `已同步（下載 ${remoteChanged} 筆、上傳 ${uploaded} 筆）` : '已是最新');
      afterSync();
    } catch (e) {
      handleError(e, manual);
      await App.db.setMeta('sync', st).catch(() => {});
    } finally {
      running = false;
      if (rerun) { rerun = false; schedule(); }
    }
  }

  function handleError(e, manual) {
    let msg;
    if (e instanceof TypeError) msg = '目前沒有網路，連線後會自動同步';
    else if (e.status === 401) msg = 'Token 無效或已過期，請重新產生並貼到設定頁';
    else if (e.status === 403) msg = (e.body && /rate limit/i.test(e.body.message || '')) ? 'GitHub 暫時限制請求，稍後再試' : '沒有權限：請確認 Token 對資料 repo 有 Contents 讀寫權限';
    else if (e.status === 404) msg = '找不到資料 repo，或 Token 沒有這個 repo 的權限';
    else msg = '同步失敗：' + (e.message || e);
    lastError = msg;
    if (e instanceof TypeError) setStatus('pending'); else setStatus('error');
    if (manual || !(e instanceof TypeError)) toast(msg);
    console.warn('同步失敗', e);
    if (App.views.set && App.views.set.paintInfo) App.views.set.paintInfo();
  }

  // 雲端有新資料時更新畫面；正在記帳頁或開著面板時不打斷使用者
  function afterSync() {
    const view = store.state.ui.view;
    if (remoteChanged && App.render && view !== 'add' && view !== 'set' && !$('#sheet').classList.contains('on')) App.render();
    else if (App.views.set && App.views.set.paintInfo) App.views.set.paintInfo();
  }

  function schedule() {
    refreshBadge();
    if (!configured()) return;
    clearTimeout(timer);
    timer = setTimeout(() => run(), DEBOUNCE_MS);
  }

  /* ---------- 給設定頁看的資訊 ---------- */
  function lastSyncText() {
    if (!st || !st.lastSync) return '尚未同步';
    const mins = Math.round((Date.now() - Date.parse(st.lastSync)) / 60000);
    if (mins < 1) return '剛剛';
    if (mins < 60) return `${mins} 分鐘前`;
    const d = new Date(st.lastSync), p = n => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  const info = () => ({
    lastSync: lastSyncText(),
    remoteCount: st ? Object.values(st.counts || {}).reduce((s, n) => s + n, 0) : 0,
    pending: store.sync.pendingEntryCount(),
    error: lastError,
    configured: configured(),
  });

  /* ---------- 觸發時機：開啟、回到前景、恢復連線、定時 ---------- */
  function start() {
    loadState().then(() => { refreshBadge(); run(); });
    const soon = () => { if (Date.now() - lastRun > MIN_GAP_MS) run(); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(); });
    window.addEventListener('online', () => run());
    setInterval(() => { if (document.visibilityState === 'visible') soon(); }, POLL_MS);
  }

  App.register('click', { syncNow: () => run({ manual: true }) });
  App.sync = { run, schedule, start, settings, info, refreshBadge };
})();
