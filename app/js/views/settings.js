/* 設定與同步 */
(function () {
  const App = window.App;
  const { $, fmt, esc, toast } = App.util;
  const cfg = App.config, store = App.store;

  const STATUS_TEXT = { true: '已設定', false: '尚未設定' };

  function render() {
    const s = App.sync.settings.get(), count = fmt(store.state.data.length), me = store.state.me;
    return `<div class="card"><h3>GitHub 同步</h3>
        <div class="lbl first">私有資料 repo（帳號/名稱）</div><input type="text" id="repo" value="${esc(s.repo)}" autocapitalize="off" autocorrect="off" spellcheck="false" data-input="setRepo">
        <div class="lbl">Access Token（僅存在本機，兩人共用）</div><input type="password" id="token" value="${esc(s.token)}" autocapitalize="off" autocorrect="off" spellcheck="false" data-input="setToken">
        <div class="note" style="margin-top:6px">Token 要自己在 GitHub 產生後貼在這裡，只存在這支手機，做法見說明書。</div>
        <div class="kv" style="margin-top:10px"><span>最近同步</span><span id="lastsync"></span></div>
        <div class="kv"><span>本機筆數</span><span id="localcount">${count}</span></div>
        <div class="kv"><span>Repo 筆數</span><span id="remotecount"></span></div>
        <div class="kv"><span>等待上傳</span><span id="pendingcount"></span></div>
        <div class="note" id="syncerr" style="color:var(--shu);margin-top:6px"></div>
        <button class="btn" data-act="syncNow">立即同步</button></div>
      <div class="card"><h3>我是誰</h3>
        <div class="seg" style="margin:0">${cfg.payers.map((p, i) => `<button class="${me === i ? 'on' : ''}" data-act="meIs" data-v="${i}">${p.name}</button>`).join('')}</div>
        <div class="note" style="margin-top:8px">用來預設「付款人」，記帳時仍可切換。</div></div>
      <div class="card"><h3>資料管理</h3>
        <button class="btn ghost" style="margin-top:0" data-act="goMerchants">商家管理（${Object.keys(store.merchantStats()).length} 家）　›</button>
        <button class="btn ghost" data-act="exportAll">分享全部資料（CSV，${count} 筆）</button>
        <div class="note" style="margin-top:10px">資料保存三層：本機 IndexedDB → GitHub 私有 repo（含歷史版本可還原）→ CSV 備份。離線時照常記帳，連線後自動同步。${App.db.persistent ? '' : '<br><b>這個瀏覽器無法使用本機資料庫，資料只在 GitHub 上，請勿關閉前未同步。</b>'}</div></div>`;
  }

  // 同步狀態更新時只改文字，不重繪整頁（避免打斷正在輸入的 Token）
  function paintInfo() {
    const i = App.sync.info();
    const set = (id, text) => { const el = $('#' + id); if (el) el.textContent = text; };
    set('lastsync', i.configured ? i.lastSync : STATUS_TEXT[false]);
    set('remotecount', i.configured ? fmt(i.remoteCount) : '—');
    set('localcount', fmt(store.state.data.length));
    set('pendingcount', i.pending ? `${fmt(i.pending)} 筆` : '無');
    set('syncerr', i.error);
  }

  App.register('click', {
    meIs(el) { store.setMe(+el.dataset.v); App.render(); },
    goMerchants() { App.go('mer'); },
    exportAll() { App.csv.download(store.state.data, 'expenses-all.csv'); },
  });
  App.register('input', {
    // 容許貼上完整網址或帶 .git：整理成「帳號/名稱」
    setRepo(el) { App.sync.settings.set({ repo: el.value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '') }); },
    setToken(el) { App.sync.settings.set({ token: el.value.trim() }); },
  });

  App.views.set = { title: '設定與同步', tab: 'set', render, mount: paintInfo, paintInfo };
})();
