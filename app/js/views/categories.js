/* 分類管理：每個分類一個 TAB；分類與子分類都可新增、改名、刪除（刪除時需指定併入／移轉目標） */
(function () {
  const App = window.App;
  const { $, esc, fmt, toast } = App.util;
  const store = App.store;
  let target = null; // 正在編輯的子分類 { cat, sub }

  function render() {
    const cats = store.state.cats, cur = store.state.ui.catTab;
    const total = store.state.data.filter(e => e.cat === cur).length;
    return `<div class="seg compact">${Object.keys(cats).map(k =>
        `<button class="${cur === k ? 'on' : ''}" style="${cur === k ? `color:${store.catColor(k)}` : ''}" data-act="catTab" data-v="${k}">${k}</button>`).join('')}</div>
      <div class="card"><h3 style="color:${store.catColor(cur)}">${cur}　<span style="font-weight:400;color:var(--sub)">${cats[cur].length} 個子分類・${fmt(total)} 筆</span>
          <span class="chip sm" style="margin-left:auto" data-act="editCategory">編輯分類</span></h3>
        <div id="sublist">${cats[cur].map(s => `<div class="item subrow" data-sub="${esc(s)}" style="padding:8px 0">
          <span class="drag" aria-label="拖曳調整順序">≡</span><div class="mid"><b>${esc(s)}</b></div>
          <span class="note" style="margin-right:8px">${fmt(store.countSub(cur, s))} 筆</span>
          <span class="chip" style="padding:4px 10px" data-act="editSub" data-v="${esc(s)}">編輯</span></div>`).join('')}</div>
        <div class="addsub"><input type="text" id="ns"><button data-act="addSub">新增子分類</button></div></div>
      <div class="card"><h3>新增分類</h3>
        <div class="addsub" style="margin-top:0"><input type="text" id="nc" maxlength="2"><button data-act="addCategory">新增分類</button></div>
        <div class="note" style="margin-top:8px">請用 1～2 個字（例如「寵」），才排得進記帳頁的同一行。新增後會自動建立一個「${esc(App.config.newCategorySub)}」子分類。</div></div>
      <div class="note">分類與子分類都可以新增、改名、刪除，改名與刪除前會先請你確認。分類順序固定為「食衣住行育樂醫他」，新增的分類排在最後。子分類用左邊的「≡」按住拖曳來調整順序，記帳頁就照這個順序排列，位置不會自己改變；新增的子分類一律排在最後。</div>`;
  }

  function catSheet() {
    const cat = store.state.ui.catTab, cats = store.state.cats, n = store.state.data.filter(e => e.cat === cat).length;
    const targets = Object.keys(cats).filter(c => c !== cat);
    return `<div class="panel"><h3 class="title">編輯分類：${esc(cat)}</h3>
      <div class="note" style="margin-bottom:10px">${cats[cat].length} 個子分類・${fmt(n)} 筆明細</div>
      <div class="lbl first">名稱（1～2 個字）</div><input type="text" id="rnc" value="${esc(cat)}" maxlength="2">
      <div class="note" style="margin-top:6px">改名後，這 ${fmt(n)} 筆明細會一起顯示新名稱，子分類與顏色不變。</div>
      <button class="btn" data-act="catRename">儲存名稱</button>
      <div class="lbl" style="margin-top:18px">刪除</div>
      ${targets.length ? `<div class="note" style="margin-bottom:6px">「${esc(cat)}」的 ${cats[cat].length} 個子分類與 ${fmt(n)} 筆明細會一起併入：</div>
        <select id="mvc">${targets.map(c => `<option>${esc(c)}</option>`).join('')}</select>
        <div class="note" style="margin-top:6px">名稱相同的子分類會合併，其他子分類原樣移到對方底下。</div>
        <button class="btn red" data-act="catDelete">併入並刪除「${esc(cat)}」</button>` : '<div class="note">至少要保留一個分類。</div>'}
      <button class="btn ghost" data-act="sheetClose">取消</button></div>`;
  }

  function sheet() {
    const { cat, sub } = target, cats = store.state.cats, n = store.countSub(cat, sub);
    const options = Object.keys(cats).flatMap(c => cats[c].filter(s => !(c === cat && s === sub))
      .map(s => `<option value="${esc(c)}|${esc(s)}">${c}／${esc(s)}</option>`)).join('');
    return `<div class="panel"><h3 class="title">編輯子分類：${cat}／${esc(sub)}</h3>
      <div class="note" style="margin-bottom:10px">目前有 ${n} 筆明細</div>
      <div class="lbl first">名稱</div><input type="text" id="rn" value="${esc(sub)}">
      <div class="note" style="margin-top:6px">改名後，這 ${n} 筆明細會一起顯示新名稱（例如：早餐 → 早午餐）。</div>
      <button class="btn" data-act="subRename">儲存名稱</button>
      <div class="lbl" style="margin-top:18px">刪除</div>
      ${n ? `<div class="note" style="margin-bottom:6px">這 ${n} 筆明細要移到：</div><select id="mv">${options}</select>` : '<div class="note">沒有任何明細使用，可直接刪除。</div>'}
      <button class="btn red" data-act="subDelete">${n ? '移轉明細並刪除' : '刪除'}</button>
      <button class="btn ghost" data-act="sheetClose">取消</button></div>`;
  }

  App.register('click', {
    catTab(el) { store.state.ui.catTab = el.dataset.v; App.render(); },
    editCategory() { App.sheet.show(catSheet); },
    catRename() {
      const cat = store.state.ui.catTab, name = $('#rnc').value.trim();
      if (!name || name === cat) return App.sheet.hide();
      if (name.length > 2) return toast('分類請用 1～2 個字');
      if (store.state.cats[name]) return toast('已有相同名稱的分類');
      const n = store.state.data.filter(e => e.cat === cat).length;
      App.sheet.confirm({
        title: '確定改名？',
        body: `分類「${esc(cat)}」將改名為「${esc(name)}」，${fmt(n)} 筆明細會一起顯示新名稱。`,
        ok: '確定改名',
        onOk() {
          store.renameCategory(cat, name);
          App.render();
          toast(`已改名，${n} 筆明細同步更新`);
        },
      });
    },
    catDelete() {
      const cat = store.state.ui.catTab, to = $('#mvc').value;
      if (Object.keys(store.state.cats).length < 2) return toast('至少要保留一個分類');
      if (!to || to === cat) return toast('請選擇要併入的分類');
      const n = store.state.data.filter(e => e.cat === cat).length;
      App.sheet.confirm({
        title: '確定刪除分類？',
        body: `將刪除「${esc(cat)}」，它的 ${store.state.cats[cat].length} 個子分類與 ${fmt(n)} 筆明細會併入「${esc(to)}」。<br>此操作無法復原。`,
        ok: '確定刪除', danger: true,
        onOk() {
          const result = store.deleteCategory(cat, to);
          App.render();
          toast(`已刪除「${cat}」，${result.n} 筆明細併入「${to}」`);
        },
      });
    },
    addCategory() {
      const name = $('#nc').value.trim();
      if (!name) return;
      if (name.length > 2) return toast('分類請用 1～2 個字');
      if (!store.addCategory(name)) return toast('已存在');
      store.state.ui.catTab = name;
      App.render();
      toast(`已新增分類「${name}」`);
    },
    addSub() {
      const cat = store.state.ui.catTab, name = $('#ns').value.trim();
      if (!name) return;
      if (!store.addSub(cat, name)) return toast('已存在');
      App.render();
      toast(`已新增 ${cat}／${name}`);
    },
    editSub(el) { target = { cat: store.state.ui.catTab, sub: el.dataset.v }; App.sheet.show(sheet); },
    subRename() {
      const name = $('#rn').value.trim(), { cat, sub } = target;
      if (!name || name === sub) return App.sheet.hide();
      if (store.state.cats[cat].includes(name)) return toast('此分類下已有相同名稱');
      const n = store.countSub(cat, sub);
      App.sheet.confirm({
        title: '確定改名？',
        body: `「${esc(cat)}／${esc(sub)}」將改名為「${esc(name)}」，${fmt(n)} 筆明細會一起顯示新名稱。`,
        ok: '確定改名',
        onOk() {
          store.renameSub(cat, sub, name);
          App.render();
          toast(`已改名，${n} 筆明細同步更新`);
        },
      });
    },
    subDelete() {
      const { cat, sub } = target, mv = $('#mv'), to = mv && mv.value, n = store.countSub(cat, sub);
      if (store.state.cats[cat].length < 2) return toast('每個分類至少保留一個子分類');
      App.sheet.confirm({
        title: '確定刪除子分類？',
        body: n ? `將刪除「${esc(cat)}／${esc(sub)}」，${fmt(n)} 筆明細會移到「${esc(to.replace('|', '／'))}」。<br>此操作無法復原。`
          : `將刪除「${esc(cat)}／${esc(sub)}」，目前沒有任何明細使用它。`,
        ok: '確定刪除', danger: true,
        onOk() {
          const result = store.deleteSub(cat, sub, to);
          App.render();
          toast(result.n ? `已刪除，${result.n} 筆明細已移轉` : '已刪除');
        },
      });
    },
  });

  /* ---------- 拖曳排序 ---------- */
  // 用 Pointer Events（滑鼠、觸控、Apple Pencil 通用）；只有「≡」把手會開始拖曳，其他地方照常捲動
  const EDGE = 70;     // 手指離畫面上下緣多近時開始自動捲動
  let drag = null;

  function rowsOf(list) { return [...list.querySelectorAll('.subrow')]; }

  function dragStart(ev) {
    const handle = ev.target.closest('.drag');
    if (!handle || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    ev.preventDefault();
    const row = handle.closest('.subrow'), list = row.parentElement, main = $('#main');
    drag = { row, list, main, id: ev.pointerId, y: ev.clientY, timer: setInterval(autoScroll, 16) };
    row.classList.add('dragging');
    // 把手本身會在排序時被搬動位置（搬動就會失去 pointer capture），所以改由不會被搬動的清單容器接收事件
    list.setPointerCapture(ev.pointerId);
    list.addEventListener('pointermove', dragMove);
    list.addEventListener('pointerup', dragEnd);
    list.addEventListener('pointercancel', dragEnd);
  }

  // 依手指目前的位置，把被拖的那一列放到對應的位置
  function place() {
    const { row, list, y } = drag;
    const others = rowsOf(list).filter(r => r !== row);
    const next = others.find(r => { const b = r.getBoundingClientRect(); return y < b.top + b.height / 2; });
    if (next !== row.nextElementSibling) list.insertBefore(row, next || null);
  }

  function dragMove(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    drag.y = ev.clientY;
    place();
  }

  function autoScroll() {
    const { main, y } = drag, box = main.getBoundingClientRect();
    const speed = y < box.top + EDGE ? -(box.top + EDGE - y) / 5 : y > box.bottom - EDGE ? (y - (box.bottom - EDGE)) / 5 : 0;
    if (speed) { main.scrollTop += Math.max(-14, Math.min(14, speed)); place(); }
  }

  function dragEnd() {
    if (!drag) return;
    const { row, list, timer } = drag;
    clearInterval(timer);
    list.removeEventListener('pointermove', dragMove);
    list.removeEventListener('pointerup', dragEnd);
    list.removeEventListener('pointercancel', dragEnd);
    row.classList.remove('dragging');
    const order = rowsOf(list).map(r => r.dataset.sub);
    drag = null;
    if (store.setSubOrder(store.state.ui.catTab, order)) App.render();
  }

  function mount() {
    const list = $('#sublist');
    if (list) list.addEventListener('pointerdown', dragStart);
  }

  App.views.cats = { title: '分類管理', tab: 'cats', render, mount };
})();
