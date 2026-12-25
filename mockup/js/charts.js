/* 純 SVG 圖表：圓餅、堆疊長條、折線。輸入資料、輸出 HTML 字串，不依賴任何套件 */
(function () {
  const App = window.App;
  const { fmt, esc } = App.util;
  const payers = App.config.payers;
  const GRID = '#e4ddd0', MUTED = '#8b857a';

  function niceMax(max) {
    const m = Math.pow(10, Math.floor(Math.log10(max)));
    return Math.ceil(max / m * 2) / 2 * m;
  }

  function yAxis(left, right, top, bottom, nice, fmtTick) {
    let s = '';
    for (let i = 0; i <= 4; i++) {
      const y = top + (bottom - top) * (1 - i / 4);
      s += `<line x1="${left}" x2="${right}" y1="${y}" y2="${y}" stroke="${GRID}"/>` +
           `<text x="${left - 4}" y="${y + 3}" text-anchor="end" font-size="9" fill="${MUTED}">${fmtTick(nice * i / 4)}</text>`;
    }
    return s;
  }

  const legendDots = items => items.map(([color, label]) => `<i class="dot" style="background:${color}"></i>${label}`).join('　');

  // items: [{ label, value, color }]
  function pie(items) {
    const total = items.reduce((s, i) => s + i.value, 0);
    if (!total) return '<div class="note" style="text-align:center;padding:30px">沒有資料</div>';
    const cx = 100, cy = 100, r = 90, ri = 58;
    const point = (rad, a) => [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
    let a0 = -Math.PI / 2, paths = '';
    for (const it of items) {
      const frac = it.value / total;
      if (frac >= .9999) {
        paths += `<circle cx="${cx}" cy="${cy}" r="${(r + ri) / 2}" fill="none" stroke="${it.color}" stroke-width="${r - ri}"/>`;
        break;
      }
      const a1 = a0 + frac * Math.PI * 2, large = frac > .5 ? 1 : 0;
      const [x0, y0] = point(r, a0), [x1, y1] = point(r, a1), [x2, y2] = point(ri, a1), [x3, y3] = point(ri, a0);
      paths += `<path d="M${x0},${y0}A${r},${r} 0 ${large} 1 ${x1},${y1}L${x2},${y2}A${ri},${ri} 0 ${large} 0 ${x3},${y3}Z" fill="${it.color}" stroke="#fffdf8" stroke-width="1.5"/>`;
      a0 = a1;
    }
    return `<svg viewBox="0 0 200 200" style="width:200px;display:block;margin:0 auto">${paths}
      <text x="100" y="95" text-anchor="middle" font-size="11" fill="${MUTED}">總計</text>
      <text x="100" y="116" text-anchor="middle" font-size="17" font-weight="600" fill="#3b3a36">$${fmt(total)}</text></svg>
      <div class="legend">${items.map(i => `<span><i class="dot" style="background:${i.color}"></i>${esc(i.label)}</span><span>$${fmt(i.value)}</span><span>${(i.value / total * 100).toFixed(1)}%</span>`).join('')}</div>`;
  }

  // stacks: [[付款人0金額, 付款人1金額], …]
  function bar(labels, stacks, labelStep) {
    const W = 340, H = 190, left = 36, bottom = H - 22, top = 8, n = labels.length;
    const nice = niceMax(Math.max(1, ...stacks.map(s => s[0] + s[1])));
    const slot = (W - left) / n, bw = Math.max(2, slot * .7);
    let s = yAxis(left, W, top, bottom, nice, v => v >= 1000 ? Math.round(v / 1000) + 'k' : Math.round(v));
    stacks.forEach((stack, i) => {
      const x = left + i * slot + (slot - bw) / 2;
      let y = bottom;
      stack.forEach((v, k) => {
        const h = v / nice * (bottom - top);
        y -= h;
        s += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="${payers[k].color}"/>`;
      });
      if (i % labelStep === 0) s += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="9" fill="${MUTED}">${labels[i]}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%">${s}</svg>
      <div style="font-size:12px;text-align:center">${legendDots(payers.map(p => [p.color, p.name]))}</div>`;
  }

  function line(labels, values, labelStep) {
    const W = 340, H = 190, left = 36, bottom = H - 22, top = 10, n = values.length;
    const avg = values.map((_, i) => { const w = values.slice(Math.max(0, i - 2), i + 1); return w.reduce((a, b) => a + b, 0) / w.length; });
    const nice = niceMax(Math.max(1, ...values));
    const X = i => left + (n === 1 ? 0 : i * (W - left - 6) / (n - 1));
    const Y = v => top + (bottom - top) * (1 - v / nice);
    const pts = arr => arr.map((v, i) => X(i) + ',' + Y(v)).join(' ');
    let s = yAxis(left, W, top, bottom, nice, v => Math.round(v / 1000) + 'k');
    s += `<polygon points="${X(0)},${bottom} ${pts(values)} ${X(n - 1)},${bottom}" fill="#3f5b7322"/>`;
    s += `<polyline fill="none" stroke="#3f5b73" stroke-width="2" points="${pts(values)}"/>`;
    s += `<polyline fill="none" stroke="#d98a4a" stroke-width="2" stroke-dasharray="4 3" points="${pts(avg)}"/>`;
    labels.forEach((l, i) => { if (i % labelStep === 0) s += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="${MUTED}">${l}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%">${s}</svg>
      <div style="font-size:12px;text-align:center">${legendDots([['#3f5b73', '每月支出'], ['#d98a4a', '3 個月移動平均']])}</div>`;
  }

  App.charts = { pie, bar, line };
})();
