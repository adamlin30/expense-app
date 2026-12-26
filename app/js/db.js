/*
 * 本機資料庫（IndexedDB）：
 *   entries：每筆明細（含已刪除的墓碑），key = id
 *   meta：其他資料（分類文件、同步狀態），key = 名稱
 * IndexedDB 不能用時（例如某些無痕模式）退回只存在記憶體，App 仍可使用，但關閉後資料只剩 GitHub 上那份。
 */
(function () {
  const App = window.App;
  const NAME = 'expense', VERSION = 1;
  let opening = null, memory = null;

  function open() {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        if (!window.indexedDB) return reject(new Error('no indexedDB'));
        const req = indexedDB.open(NAME, VERSION);
        req.onupgradeneeded = () => {
          req.result.createObjectStore('entries', { keyPath: 'id' });
          req.result.createObjectStore('meta', { keyPath: 'key' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }).catch(err => { memory = { entries: new Map(), meta: new Map() }; App.db.persistent = false; console.warn('IndexedDB 不可用，改用記憶體', err); return null; });
    }
    return opening;
  }

  // 在單一 object store 上跑一個交易；fn 回傳的 request 結果會在交易完成後傳回
  async function run(storeName, mode, fn) {
    const db = await open();
    if (!db) { const req = fn(null); return req && 'result' in req ? req.result : undefined; }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const req = fn(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }

  App.db = {
    persistent: true,
    async allEntries() {
      const r = await run('entries', 'readonly', s => s ? s.getAll() : { result: [...memory.entries.values()] });
      return r || [];
    },
    async putEntries(rows) {
      if (!rows.length) return;
      await run('entries', 'readwrite', s => { rows.forEach(r => s ? s.put(r) : memory.entries.set(r.id, r)); });
    },
    async deleteEntries(ids) {
      if (!ids.length) return;
      await run('entries', 'readwrite', s => { ids.forEach(id => s ? s.delete(id) : memory.entries.delete(id)); });
    },
    async getMeta(key) {
      const r = await run('meta', 'readonly', s => s ? s.get(key) : { result: memory.meta.get(key) });
      return r ? r.value : undefined;
    },
    async setMeta(key, value) {
      await run('meta', 'readwrite', s => { if (s) s.put({ key, value }); else memory.meta.set(key, { key, value }); });
    },
  };

  // 請瀏覽器盡量不要在空間不足時清掉這份資料（Safari 對已加入主畫面的 App 通常會同意）
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
