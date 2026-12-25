/* 示範資料（2022-01-01 起的隨機支出），只用於 mockup，正式版移除 */
(function () {
  const App = window.App;
  const cfg = App.config;
  const { pad } = App.util;
  const [TY, TM, TD] = cfg.today.split('-').map(Number);

  function rng(seed) {
    return () => {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const R = rng(7);

  // 由真實的 Money Pro 彙總（js/mock-profile.js）決定各子分類的出現頻率、金額與常用商家；
  // 檔案不存在時退回內建的少量樣本，mockup 仍可運作
  const FALLBACK = { '食|午餐': { n: 10, median: 150, merchants: [['便當店', 5]] }, '食|晚餐': { n: 10, median: 260, merchants: [['小吃店', 5]] }, '行|捷運': { n: 5, median: 40, merchants: [] } };
  const PROFILE = App.mockProfile || FALLBACK;
  const TPL = Object.entries(PROFILE).map(([key, p]) => ({
    cat: key.split('|')[0], sub: key.split('|')[1], median: p.median, n: p.n,
    merchants: p.merchants, noteRate: p.noteRate || 0, notes: p.notes || [],
  }));
  const totalWeight = TPL.reduce((s, t) => s + t.n, 0);
  const pick = () => { let r = R() * totalWeight; for (const t of TPL) { r -= t.n; if (r < 0) return t; } return TPL[0]; };
  const weighted = (list, sum) => {
    let r = R() * sum;
    for (const [value, n] of list) { r -= n; if (r < 0) return value; }
    return list[0][0];
  };
  // 真實資料只有部分明細填了商家，所以依「有填商家的比例」決定要不要帶商家，再依次數加權挑選
  const pickMerchant = t => {
    const sum = t.merchants.reduce((s, m) => s + m[1], 0);
    return !sum || R() > sum / t.n ? '' : weighted(t.merchants, sum);
  };
  // 敘述 → 標籤：依空白切成多個標籤（例如「防風夾 窗簾扣」→ 防風夾、窗簾扣）
  const pickNoteTags = t => {
    const sum = t.notes.reduce((s, m) => s + m[1], 0);
    return !sum || R() > t.noteRate ? [] : weighted(t.notes, sum).split(/\s+/).filter(Boolean);
  };
  // 旅程關鍵字（如 202607）只出現在真實資料裡有用到它的那些日子，並依當天的比例決定是否帶上
  const TRIP_DAYS = {};
  (App.mockTrips || []).forEach(trip => trip.days.forEach(([date, p]) => { TRIP_DAYS[date] = { kw: trip.kw, p }; }));
  const rows = [];
  for (let d = new Date(cfg.firstYear, 0, 1); d <= new Date(TY, TM - 1, TD); d.setDate(d.getDate() + 1)) {
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const add = (cat, sub, amt, mer = '', tags = []) =>
      rows.push({ date, amt: Math.round(amt), cat, sub, payer: R() < .5 ? 0 : 1, mer, tags });

    const trip = TRIP_DAYS[date];
    const count = trip && trip.p >= .8 ? 4 + Math.floor(R() * 5) : Math.floor(R() * 4); // 旅途中那幾天花費筆數較多
    for (let i = count; i > 0; i--) {
      const t = pick(), tags = pickNoteTags(t);
      if (trip && R() < trip.p) tags.unshift(trip.kw);
      add(t.cat, t.sub, t.median * (.7 + R() * .7), pickMerchant(t), tags);
    }
  }

  // 黑五（示範「同一個關鍵字跨年出現」）
  [['2025-11-28', 7600], ['2026-11-27', 8800]]
    .forEach(([date, amt]) => rows.push({ date, cat: '食', sub: '食材', amt, mer: '好市多', payer: 0, tags: ['黑五'] }));

  App.store.seed(rows);
})();
