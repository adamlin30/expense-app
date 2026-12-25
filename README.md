# 家庭記帳 App（expense-app）

> **一句話摘要**：Adam 與 Evelyn 兩人共用的家庭支出記帳 PWA（只記支出），本機優先、資料同步到私有 GitHub repo；取代單人版的 Money Pro。

這個 repo 只放**程式**，不含任何帳務資料與 Access Token；資料放在私有 repo [`adamlin30/expense-data`](https://github.com/adamlin30/expense-data)。

## 重點摘要

- **兩人共享帳本**：同一份資料，記帳時選 Adam／Evelyn，圖表可看兩人各花多少。
- **本機＋雲端雙份保存**：手機本機（IndexedDB）與私有 GitHub repo 都有資料，離線可記帳，連線後自動同步。
- **單頁記帳**：金額（內建加減乘除）、日期、分類、子分類、商家、標籤，不用上下捲動。
- **分析**：圓餅圖、長條圖、趨勢；可依期間（年、月、自訂區間）、分類、子分類（可複選）、付款人與關鍵字篩選。
- **分享 CSV**：透過 iPhone 的分享面板傳到 LINE、AirDrop 或存到檔案。
- **日系介面**，安裝到 iPhone 主畫面後像一般 App。

## 目前進度

| 項目 | 狀態 |
|---|---|
| 互動式 mockup（`mockup/`） | ✅ 已完成，可用瀏覽器直接開啟 `mockup/index.html` |
| 正式版（IndexedDB、GitHub 同步、PWA 安裝） | 🔧 開發中 |
| Money Pro 歷史資料轉換工具（`tools/`） | ✅ 已完成 |

## 資料夾

| 路徑 | 內容 |
|---|---|
| [mockup/](mockup/) | 互動式 mockup：`index.html`＋`css/`＋`js/`（`js/views/` 是各個頁面）；`icons/` 是 App 圖示 |
| [tools/](tools/) | `convert_moneypro.py` 把 Money Pro 匯出的 CSV 轉成本 App 的格式；`extract_profile.py` 產生 mockup 的示範資料 |

## 試用 mockup

```bash
open mockup/index.html
```

mockup 的所有資料都是示意用，重新整理就會還原，不會寫入任何地方。

> 示範資料檔 `mockup/js/mock-profile.js` 是由作者自己的記帳資料統計出來的，**不會上傳**（已列入 `.gitignore`），缺少時 mockup 會改用內建的少量樣本。

## 隱私與安全

- 程式碼公開，帳務資料與 Access Token 都**不在**這個 repo。
- Access Token 只存在各支手機的本機，不寫進程式碼，也不會同步到 repo。
- 同步用的 token 是 GitHub fine-grained token，只授權單一資料 repo 的 Contents 讀寫。
