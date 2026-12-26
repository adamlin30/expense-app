/* 全域設定：分類預設值、付款人、顏色、統計參數 */
(function () {
  const App = (window.App = window.App || {});

  App.config = {
    title: '家庭記帳',
    dataRepo: 'adamlin30/expense-data',  // 私有資料 repo（帳號/名稱）；Access Token 是機密，只能由使用者在手機上貼，不寫進任何檔案
    // 今天的日期（YYYY-MM-DD，本機時區）；用 getter，App 開著跨過午夜也不會過期
    get today() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },
    seedAt: '2026-12-25T00:00:00.000Z', // 預設分類的時間戳；使用者之後的任何修改都會比它新
    tombstoneDays: 180,  // 已刪除的明細（墓碑）保留幾天；超過就從資料檔與本機清掉。兩支手機都會在這段時間內同步，所以不會讓已刪除的資料復活
    firstYear: 2022,
    suggestLimit: 8,       // 商家建議佔固定一行，超出的可左右滑動
    maxPins: 3,            // 搜尋框下方最多可釘選幾個關鍵字
    newCategorySub: '雜項', // 新增分類時自動建立的第一個子分類
    payers: [
      { name: 'Adam', color: '#4a6a8a' },
      { name: 'Evelyn', color: '#c98a8f' },
    ],
    // 預設分類與子分類順序。分類順序固定為 食衣住行育樂醫他，新增的分類排在最後；
    // 子分類的順序就是記帳頁的顯示順序（以下是 2026-12-25 使用者在分類頁排好的順序），之後仍可在分類頁拖曳調整
    categories: {
      食: { color: '#d98a4a', subs: ['食材', '早餐', '午餐', '晚餐', '水果', '飲料冰品', '零食甜點'] },
      衣: { color: '#d9a0ab', subs: ['上衣', '褲子', '外套', '鞋子', '襪子', '內衣褲', '配件', '剪髮', '化粧品', '清潔用品', '情趣用品'] },
      住: { color: '#5b8aa3', subs: ['房貸', '管理費', '網路費', '電費', '水費', '瓦斯費', '維修保養', '家具', '餐具', '家電', '居家用品', '3C用品', '行動電話費', '寢具', '稅金', '保險'] },
      行: { color: '#8aa57c', subs: ['汽油', '停車費', '維修保養', '洗車', '高鐵火車', '公車', '捷運', '計程車', '客運', '飛機', '渡輪', '稅金', '保險', '通行費', '罰單', '汽車配件', '車貸'] },
      育: { color: '#9b8bb4', subs: ['補習', '書籍', '文具', '學雜費', '學習用品'] },
      樂: { color: '#d1ae4a', subs: ['活動', '門票', '紀念品', '遊樂場', '玩具', '住宿', '運動'] },
      醫: { color: '#6aa6a0', subs: ['就醫', '藥物', '保險'] },
      他: { color: '#8c8a84', subs: ['雜項', '郵資', '股票投資', '紅包禮金', '所得稅', '捐款'] },
    },
    extraColors: ['#b08a6a', '#7a8fb0', '#a08fa8', '#8aa08a', '#c9a27a'], // 使用者新增分類時依序取用
    pieColors: ['#d98a4a', '#5b8aa3', '#8aa57c', '#9b8bb4', '#d1ae4a', '#d9a0ab', '#6aa6a0'],
  };
  App.views = {}; // 各頁面在 js/views/*.js 註冊：{ title, tab, render, mount?, paintResults? }
})();
