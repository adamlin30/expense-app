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

## 安裝與使用

- 網址：https://adamlin30.github.io/expense-app/
- iPhone：用 **Safari** 開啟 →「分享」→「加入主畫面」。
- 第一次開啟：到「設定」頁貼上 Access Token（repo 已預設為 `adamlin30/expense-data`），按「立即同步」。Token 怎麼產生，見私有 repo 裡的使用說明書。

## 目前進度

| 項目 | 狀態 |
|---|---|
| 互動式 mockup（`mockup/`） | ✅ 示意用，資料是假的 |
| 正式版（`app/`）：本機資料庫、GitHub 同步、離線、PWA 安裝 | ✅ 已完成，已用模擬的 GitHub 測試；**尚未在 iPhone 實機驗證** |
| Money Pro 歷史資料轉換工具（`tools/`） | ✅ 已完成 |

## 資料夾

| 路徑 | 內容 |
|---|---|
| [app/](app/) | 正式版：`index.html`＋`css/`＋`js/`（`js/views/` 是各個頁面）＋`sw.js`（離線快取）＋`manifest.webmanifest`＋`icons/`；push 到 `main` 後由 GitHub Actions 自動發佈 |
| [mockup/](mockup/) | 互動式 mockup（示意資料） |
| [tools/](tools/) | `convert_moneypro.py`：Money Pro CSV → 本 App 的 CSV；`build_data.py`：CSV → 同步用資料檔；`fake_github.py`：本機假 GitHub API，測同步用；`extract_profile.py`：mockup 的示範資料 |

## 開發

```bash
# 本機預覽（Service Worker 需要 http://localhost，不能用 file://）
python3 -m http.server 8000 --directory app

# 測同步（不碰真的 repo）：先啟動假 GitHub，再在瀏覽器 console 設定 apiBase 與 token，說明見 tools/fake_github.py 開頭
python3 tools/fake_github.py
```

`app/sw.js` 的 `__BUILD__` 由 GitHub Actions 在發佈時換成 commit 編號，所以不用手動改版本；本機預覽時它是固定字串，修改程式後請在瀏覽器開發者工具的 Application → Service Workers 按 Unregister，或用無痕視窗測試。Service Worker 是「快取優先」：手機開 App 不等網路，新版在背景下載完成後，會在沒有輸入資料時自動重新載入。

> mockup 的示範資料檔 `mockup/js/mock-profile.js` 是由作者自己的記帳資料統計出來的，**不會上傳**（已列入 `.gitignore`），缺少時 mockup 會改用內建的少量樣本。

## 隱私與安全

- 程式碼公開，帳務資料與 Access Token 都**不在**這個 repo。
- Access Token 只存在各支手機的本機，不寫進程式碼，也不會同步到 repo。
- 同步用的 token 是 GitHub fine-grained token，只授權單一資料 repo 的 Contents 讀寫。
