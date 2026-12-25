/* 商家管理：商家由記帳自動產生，這裡負責搜尋、改名／合併、刪除 */
(function () {
  const App = window.App;
  const { $, esc, fmt, toast, icons } = App.util;
  const store = App.store;
  let names = [];       // 目前清單的商家名稱（依索引取用，避免把名稱塞進屬性）
  let editing = null;

  function listHtml() {
    const q = store.state.ui.merQ.trim().toLowerCase();
    const stats = Object.values(store.merchantStats()).filter(o => !q || o.name.toLowerCase().includes(q)).sort((a, b) => b.n - a.n);
    names = stats.map(o => o.name);
    return `<div class="card" style="padding:4px 14px">${stats.slice(0, 100).map((o, i) =>
        `<div class="item"><div class="mid"><b>${esc(o.name)}</b><div>${o.n} 筆・$${fmt(o.sum)}・常用 ${esc(o.top.replace('|', '／'))}</div></div>
         <span class="chip" style="padding:4px 10px" data-act="editMer" data-i="${i}">編輯</span></div>`).join('')
        || '<div class="note" style="padding:24px;text-align:center">沒有商家</div>'}</div>
      <div class="note">商家不需要事先建立：記帳時輸入過一次就會自動加入清單，之後輸入前幾個字就能選。這裡可以改名、合併重複的商家（例如「50嵐」與「五十嵐」）或刪除。</div>`;
  }

  function render() {
    return `<div class="row" style="margin-bottom:10px"><span class="chip" data-act="goSettings">‹ 返回設定</span></div>
      <div class="sbox"><input type="text" id="mq" value="${esc(store.state.ui.merQ)}">${icons.search}</div>
      <div id="mres">${listHtml()}</div>`;
  }

  function mount() {
    App.ime.watch($('#mq'), () => store.state.ui.merQ, value => {
      store.state.ui.merQ = value;
      $('#mres').innerHTML = listHtml();
    });
  }

  function sheet() {
    const stat = store.merchantStats()[editing];
    return `<div class="panel"><h3 class="title">編輯商家：${esc(editing)}</h3>
      <div class="note" style="margin-bottom:10px">共 ${stat.n} 筆明細</div>
      <div class="lbl first">名稱</div><input type="text" id="rn" value="${esc(editing)}">
      <div class="note" style="margin-top:6px">改名後，這 ${stat.n} 筆明細會一起更新；若改成已存在的商家名稱，兩者會合併。</div>
      <button class="btn" data-act="merRename">儲存名稱</button>
      <div class="lbl" style="margin-top:18px">刪除</div><div class="note">明細會保留，只是商家欄位會清空。</div>
      <button class="btn red" data-act="merDelete">刪除商家</button>
      <button class="btn ghost" data-act="sheetClose">取消</button></div>`;
  }

  App.register('click', {
    goSettings() { App.go('set'); },
    editMer(el) { editing = names[+el.dataset.i]; App.sheet.show(sheet); },
    merRename() {
      const name = $('#rn').value.trim(), old = editing;
      if (!name || name === old) return App.sheet.hide();
      const n = store.merchantStats()[old].n, merged = !!store.merchantStats()[name];
      App.sheet.confirm({
        title: merged ? '確定合併商家？' : '確定改名？',
        body: merged ? `「${esc(old)}」的 ${n} 筆明細會併入既有的商家「${esc(name)}」，「${esc(old)}」這個名稱將不再存在。`
          : `商家「${esc(old)}」將改名為「${esc(name)}」，${n} 筆明細會一起更新。`,
        ok: merged ? '確定合併' : '確定改名',
        onOk() {
          store.renameMerchant(old, name);
          App.render();
          toast(merged ? `已合併，${n} 筆併入「${name}」` : `已改名，${n} 筆明細同步更新`);
        },
      });
    },
    merDelete() {
      const name = editing, n = store.merchantStats()[name].n;
      App.sheet.confirm({
        title: '確定刪除商家？',
        body: `將刪除商家「${esc(name)}」。${n} 筆明細會保留，只是商家欄位會變成空白。<br>此操作無法復原。`,
        ok: '確定刪除', danger: true,
        onOk() {
          store.deleteMerchant(name);
          App.render();
          toast(`已刪除商家，${n} 筆明細保留`);
        },
      });
    },
  });

  App.views.mer = { title: '商家管理', tab: 'set', render, mount };
})();
