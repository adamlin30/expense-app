/* 設定與同步 */
(function () {
  const App = window.App;
  const { fmt } = App.util;
  const cfg = App.config, store = App.store;

  function render() {
    const draft = store.state.draft, count = fmt(store.state.data.length);
    return `<div class="card"><h3>GitHub 同步</h3>
        <div class="lbl first">私有資料 repo（帳號/名稱）</div><input type="text" value="${cfg.dataRepo}">
        <div class="lbl">Access Token（僅存在本機，兩人共用）</div><input type="password">
        <div class="note" style="margin-top:6px">Token 要你自己在 GitHub 產生後貼在這裡（只存在這支手機），做法見使用說明書 14.4。</div>
        <div class="kv" style="margin-top:10px"><span>最近同步</span><span id="lastsync">剛剛</span></div>
        <div class="kv"><span>本機筆數</span><span>${count}</span></div>
        <div class="kv"><span>Repo 筆數</span><span>${count}</span></div>
        <button class="btn" data-act="syncNow">立即同步</button></div>
      <div class="card"><h3>我是誰</h3>
        <div class="seg" style="margin:0">${cfg.payers.map((p, i) => `<button class="${draft.payer === i ? 'on' : ''}" data-act="meIs" data-v="${i}">${p.name}</button>`).join('')}</div>
        <div class="note" style="margin-top:8px">用來預設「付款人」，記帳時仍可切換。</div></div>
      <div class="card"><h3>資料管理</h3>
        <button class="btn ghost" style="margin-top:0" data-act="goMerchants">商家管理（${Object.keys(store.merchantStats()).length} 家）　›</button>
        <button class="btn ghost" data-act="exportAll">分享全部資料（CSV，${count} 筆）</button>
        <div class="note" style="margin-top:10px">資料保存三層：本機 IndexedDB → GitHub 私有 repo（含歷史版本可還原）→ CSV 備份。離線時照常記帳，連線後自動同步。</div></div>`;
  }

  App.register('click', {
    meIs(el) { store.state.draft.payer = +el.dataset.v; App.render(); },
    goMerchants() { App.go('mer'); },
    exportAll() { App.csv.download(store.state.data, 'expenses-all.csv'); },
  });

  App.views.set = { title: '設定與同步', tab: 'set', render };
})();
