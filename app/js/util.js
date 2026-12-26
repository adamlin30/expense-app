/* 共用小工具 */
(function () {
  const App = window.App;

  const $ = (sel, root = document) => root.querySelector(sel);
  // 整數不顯示小數；日圓換算後可能有小數，最多顯示 2 位（與 Money Pro 的金額一致）
  const fmt = n => (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  // 月曆小格子用的簡短金額：850、1.2k、18k
  const fmtShort = n => n < 1000 ? String(Math.round(n)) : n < 10000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : Math.round(n / 1000) + 'k';
  const pad = n => String(n).padStart(2, '0');
  const sum = list => list.reduce((s, e) => s + e.amt, 0);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
  }

  const icons = {
    search: '<svg class="sico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#8b857a" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    enter: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 5v7a3 3 0 0 1-3 3H5"/><path d="M9 11l-4 4 4 4"/></svg>',
    lockOn: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    lockOff: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/></svg>',
    // 退格鍵：自己畫，不用文字符號（各裝置字型不同，大小與樣子會不一致）
    backspace: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><path d="M17 9.5l-5 5M12 9.5l5 5"/></svg>',
    // 底部導覽：雙色線條圖示（線條用 currentColor，淡色底用 currentColor 的 18% 透明度），顏色由按鈕的 --c 決定
    tab: {
      add: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1-4.2L16.3 4.5a2.1 2.1 0 0 1 3 3L8 18.8z" fill="currentColor" fill-opacity=".18"/><path d="M14.5 6.3l3.2 3.2"/><path d="M4 20.5h16"/></svg>',
      list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4" width="17" height="16" rx="3" fill="currentColor" fill-opacity=".18"/><path d="M8 9h8M8 12.5h8M8 16h5"/></svg>',
      chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5V12h8.5" fill="currentColor" fill-opacity=".28"/></svg>',
      cats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8" fill="currentColor" fill-opacity=".18"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8" fill="currentColor" fill-opacity=".18"/></svg>',
      set: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.6 2.3 2.7-.6.9 2.7 2.6 1-.6 2.7L20.5 12l-1.8 1.9.6 2.7-2.6 1-.9 2.7-2.7-.6L12 21l-1.6-2.3-2.7.6-.9-2.7-2.6-1 .6-2.7L3.5 12l1.8-1.9-.6-2.7 2.6-1 .9-2.7 2.7.6z" fill="currentColor" fill-opacity=".18"/><circle cx="12" cy="12" r="3"/></svg>',
    },
  };

  App.util = { $, fmt, fmtShort, pad, sum, esc, toast, icons };
})();
