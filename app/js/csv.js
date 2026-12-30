/*
 * CSV 匯出。手機（iPhone）的網頁 App 不能直接存檔，所以優先叫出系統分享面板
 * （Web Share API：LINE、AirDrop、郵件、「存到檔案」…），不支援時才退回一般下載。
 * Web Share 需要 https 與使用者點按；file:// 開啟時會自動退回下載。
 */
(function () {
  const App = window.App;
  const { toast, pad } = App.util;
  const PAYERS = App.config.payers;

  function build(entries) {
    const q = s => `"${String(s).replace(/"/g, '""')}"`;
    // 由舊到新（Excel 慣用）：先依日期，同一天再依建立時間
    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.ct - b.ct);
    const lines = ['日期,金額,分類,子分類,付款人,商家,標籤,建立時間',
      ...sorted.map(e => [e.date, e.amt, q(e.cat), q(e.sub), PAYERS[e.payer].name, q(e.mer), q(e.tags.join(' ')), e.createdAt].join(','))];
    return '\ufeff' + lines.join('\n'); // BOM：Excel 開啟中文才不會亂碼
  }

  // 檔名依目前篩選條件命名：關鍵字 → expenses-202701.csv；整月 → expenses-2026-12.csv
  function filterFileName() {
    const f = App.store.state.filter;
    let label;
    if (f.kw.trim()) label = f.kw.trim().replace(/\s+/g, '_');
    else if (f.year === 'custom') label = `${f.from || 'start'}_${f.to || 'end'}`;
    else if (f.year === 'all') label = 'all';
    else label = f.month === 'all' ? f.year : `${f.year}-${pad(f.month)}`;
    return `expenses-${label.replace(/[\\/:*?"<>|]/g, '_')}.csv`;
  }

  async function download(entries, filename) {
    const text = build(entries);
    const file = new File([text], filename, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename });
        return 'shared';
      } catch (err) {
        if (err.name === 'AbortError') return 'cancelled'; // 使用者關掉分享面板
        // 其他錯誤：退回一般下載
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = filename;
    a.click();
    toast(`已匯出 ${entries.length} 筆（${filename}）`);
    return 'downloaded';
  }

  App.csv = { download, build, filterFileName };
})();
