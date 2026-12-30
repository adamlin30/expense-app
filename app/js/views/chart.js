/* 圖表與分析頁：圓餅／長條／趨勢 + 分析重點 */
(function () {
  const App = window.App;
  const { esc, fmt, pad, sum } = App.util;
  const cfg = App.config, store = App.store;
  const MODES = [['pie', '圓餅圖'], ['bar', '長條圖'], ['trend', '趨勢']];

  const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return isoOf(d); };
  const dayDiff = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5); // b - a

  /* ---------- 圖表 ---------- */
  // 沒選分類 → 依分類；選了分類 → 依子分類；再選了單一子分類 → 依商家
  function pieCard(entries) {
    const f = store.state.filter, totals = {};
    let title, colorOf;
    if (f.cat === 'all') { title = '各分類佔比'; colorOf = (_, k) => store.catColor(k); }
    else if (f.subs.length !== 1) { title = `${f.cat} 的子分類佔比`; }
    else { title = `${f.cat}／${f.subs[0]} 的商家佔比`; }
    const keyOf = e => f.cat === 'all' ? e.cat : f.subs.length !== 1 ? e.sub : (e.mer || '（未填商家）');
    entries.forEach(e => { const k = keyOf(e); totals[k] = (totals[k] || 0) + e.amt; });
    const items = Object.entries(totals).sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({ label, value, color: colorOf ? colorOf(i, label) : cfg.pieColors[i % cfg.pieColors.length] }));
    return `<div class="card"><h3>${esc(title)}</h3>${App.charts.pie(items)}</div>`;
  }

  // 依期間長度決定長條的粒度：≤62 天 → 每日；≤800 天 → 每月；否則每年
  function barBuckets() {
    let { from, to } = store.periodBounds();
    const dates = store.state.data.map(e => e.date).sort();
    if (!from) from = dates[0] || cfg.today;
    if (!to) to = dates.at(-1) > cfg.today ? dates.at(-1) : cfg.today;
    const span = dayDiff(from, to) + 1;
    const gran = span <= 62 ? 'day' : span <= 800 ? 'month' : 'year';
    const keys = [];
    if (gran === 'year') for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) keys.push(String(y));
    else if (gran === 'month') {
      let y = +from.slice(0, 4), m = +from.slice(5, 7);
      while (y < +to.slice(0, 4) || (y === +to.slice(0, 4) && m <= +to.slice(5, 7))) { keys.push(`${y}-${pad(m)}`); if (++m > 12) { m = 1; y++; } }
    } else for (let d = from; d <= to; d = addDays(d, 1)) keys.push(d);
    if (!keys.length) return { gran, keys, labels: [], slot: () => '' };
    const sameYear = keys[0].slice(0, 4) === keys.at(-1).slice(0, 4), sameMonth = keys[0].slice(0, 7) === keys.at(-1).slice(0, 7);
    const label = k => gran === 'year' ? k
      : gran === 'month' ? (sameYear ? +k.slice(5) + '月' : k.slice(2).replace('-', '/'))
      : (sameMonth ? +k.slice(8) : `${+k.slice(5, 7)}/${+k.slice(8)}`);
    const sliceLen = gran === 'year' ? 4 : gran === 'month' ? 7 : 10;
    return { gran, keys, labels: keys.map(label), slot: e => e.date.slice(0, sliceLen) };
  }

  function barCard(entries) {
    const { gran, keys, labels, slot } = barBuckets();
    if (!keys.length) return '<div class="card"><div class="note" style="text-align:center;padding:20px">期間設定有誤（起日晚於迄日）</div></div>';
    const index = Object.fromEntries(keys.map((k, i) => [k, i]));
    const stacks = keys.map(() => [0, 0]);
    entries.forEach(e => { const i = index[slot(e)]; if (i !== undefined) stacks[i][e.payer] += e.amt; });
    const title = { year: '每年支出', month: '每月支出', day: '每日支出' }[gran];
    return `<div class="card"><h3>${title}（依付款人堆疊）</h3>${App.charts.bar(labels, stacks, Math.max(1, Math.ceil(keys.length / 8)))}</div>`;
  }

  function trendCard() {
    const f = store.state.filter, totals = {};
    store.filtered({ ignoreMonth: true }).forEach(e => { const k = e.date.slice(0, 7); totals[k] = (totals[k] || 0) + e.amt; });
    const keys = Object.keys(totals).sort();
    if (!keys.length) return '<div class="card"><div class="note" style="text-align:center;padding:20px">沒有資料</div></div>';
    const step = keys.length > 14 ? 6 : keys.length > 8 ? 2 : 1;
    const scope = f.subs.length ? `（${f.cat}／${f.subs.join('、')}）` : f.cat !== 'all' ? `（${f.cat}）` : '';
    return `<div class="card"><h3>每月支出趨勢${esc(scope)}</h3>${App.charts.line(keys.map(k => k.slice(2).replace('-', '/')), keys.map(k => totals[k]), step)}</div>`;
  }

  /* ---------- 分析重點 ---------- */
  function daysInPeriod() {
    const { from, to } = store.periodBounds();
    const start = from || cfg.firstYear + '-01-01';
    const end = !to || to > cfg.today ? cfg.today : to;
    return start > end ? 1 : dayDiff(start, end) + 1;
  }

  // 與上一期比較：自訂區間 → 緊接在前、天數相同的一段；年／月 → 去年同期／上月同期
  function previousPeriod() {
    const f = store.state.filter, { TY, TM } = store;
    const same = e => (f.cat === 'all' || e.cat === f.cat) && (!f.subs.length || f.subs.includes(e.sub)) && (f.payer === 'all' || e.payer == f.payer);
    const [, , todayDay] = cfg.today.split('-').map(Number), data = store.state.data;
    if (f.year === 'custom') {
      if (!f.from) return [];
      const end = !f.to || f.to > cfg.today ? cfg.today : f.to, len = Math.max(1, dayDiff(f.from, end) + 1);
      const prevEnd = addDays(f.from, -1), prevStart = addDays(prevEnd, -(len - 1));
      return data.filter(e => e.date >= prevStart && e.date <= prevEnd && same(e));
    }
    if (f.month === 'all') {
      return data.filter(e => e.date.startsWith(String(f.year - 1)) && same(e) && (+f.year !== TY || e.date.slice(5) <= cfg.today.slice(5)));
    }
    const d = new Date(+f.year, +f.month - 2, 1), key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    return data.filter(e => e.date.startsWith(key) && same(e) && (!(+f.year === TY && +f.month === TM) || +e.date.slice(8) <= todayDay));
  }

  function topBy(entries, keyFn) {
    const totals = {};
    entries.forEach(e => { const k = keyFn(e); if (k) totals[k] = (totals[k] || 0) + e.amt; });
    return Object.entries(totals).sort((a, b) => b[1] - a[1])[0];
  }

  function insights(entries) {
    if (!entries.length) return '';
    const f = store.state.filter, total = sum(entries), lines = [];
    const dates = entries.map(e => e.date).sort();
    if (!total) return `<div class="card"><h3>分析重點</h3><div class="insight">・合計 <b>$0</b>，共 ${entries.length} 筆</div></div>`; // 例如只符合金額為 0 的舊資料
    lines.push(f.kw
      ? `關鍵字「${esc(f.kw)}」合計 <b>$${fmt(total)}</b>，共 ${entries.length} 筆，期間 ${dates[0]} ～ ${dates.at(-1)}`
      : `合計 <b>$${fmt(total)}</b>，日均 <b>$${fmt(total / daysInPeriod())}</b>，共 ${entries.length} 筆`);
    if (f.year !== 'all' && !f.kw) {
      const prev = sum(previousPeriod());
      if (prev) {
        const change = (total - prev) / prev * 100;
        const label = f.year === 'custom' ? '前一期（同天數）' : f.month === 'all' ? '去年同期' : '上個月同期';
        lines.push(`比${label} <b class="${change > 0 ? 'up' : 'down'}">${change > 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(1)}%</b>（$${fmt(prev)}）`);
      }
    }
    if (f.cat === 'all') {
      const [cat, v] = topBy(entries, e => e.cat);
      lines.push(`最大支出類別：<b style="color:${store.catColor(cat)}">${esc(cat)}</b>，佔 ${(v / total * 100).toFixed(0)}%`);
    }
    if (f.subs.length !== 1) {
      const [sub, subTotal] = topBy(entries, e => e.sub);
      lines.push(`最大子分類：<b>${esc(sub)}</b>（$${fmt(subTotal)}）`);
    }
    const merchant = topBy(entries, e => e.mer);
    if (merchant) lines.push(`花最多的商家：<b>${esc(merchant[0])}</b>（$${fmt(merchant[1])}）`);
    const big = entries.reduce((a, b) => b.amt > a.amt ? b : a);
    lines.push(`最大單筆：${big.date} ${esc(big.mer || big.sub)} <b>$${fmt(big.amt)}</b>`);

    const [p0, p1] = cfg.payers.map((_, i) => sum(entries.filter(e => e.payer === i)));
    const split = f.payer === 'all'
      ? `<div class="bar2"><div style="width:${p0 / total * 100}%;background:${cfg.payers[0].color}"></div><div style="flex:1;background:${cfg.payers[1].color}"></div></div>
         <div style="display:flex;justify-content:space-between;font-size:12px">
           <span>${cfg.payers[0].name} $${fmt(p0)}（${(p0 / total * 100).toFixed(0)}%）</span>
           <span>${cfg.payers[1].name} $${fmt(p1)}（${(p1 / total * 100).toFixed(0)}%）</span></div>` : '';
    return `<div class="card"><h3>分析重點</h3>${lines.map(l => `<div class="insight">・${l}</div>`).join('')}${split}</div>`;
  }

  /* ---------- 組合 ---------- */
  function body() {
    const mode = store.state.ui.chartMode, entries = store.filtered();
    const chart = mode === 'pie' ? pieCard(entries) : mode === 'bar' ? barCard(entries) : trendCard();
    return `<div class="seg">${MODES.map(([k, label]) => `<button class="${mode === k ? 'on' : ''}" data-act="chartMode" data-v="${k}">${label}</button>`).join('')}</div>` +
      chart + insights(entries);
  }

  const render = () => App.filterbar.html() + `<div id="res">${body()}</div>`;
  const paintResults = () => { document.getElementById('res').innerHTML = body(); };

  App.register('click', { chartMode(el) { store.state.ui.chartMode = el.dataset.v; App.render(); } });
  App.views.chart = { title: '圖表與分析', tab: 'chart', render, mount: App.filterbar.mount, paintResults };
})();
