# 台股 ETF 動能 — TW ETF Flow (GitHub Pages)
**v1.0.0-pages.1**

將原始 Colab 的 ETF 動能、排行及 Excel 報告改為純靜態 GitHub Pages 儀表板。GitHub Actions 更新官方資料；瀏覽器計算區間資料，不需要 Colab 登入或伺服器。

## 功能

- 指數型 ETF、收益型 ETF、台股主動成長型 ETF、個別 ETF：互動 Plotly 圖表，包含加權指數、個別 ETF 價格/NAV（個別模式）、每日多空資金差、每日申購－贖回、累積資金差。點擊圖例切換、縮放、拖曳、滑鼠提示、PNG 匯出。
- 期間 ETF 淨流入／淨流出 Top 10：依每日金額的**淨額**排名，而非單純申購/贖回總額；預設本月 1 日至今日。
- 每日 Excel 報告：selected_etf / all_etf / amount_summary。
- 兩日期比較 Excel：compare_report / amount_summary。輸入 ETF 代碼可篩選。
- 各動能 Excel：daily_flow / etf_detail / summary；Top10 Excel：流入流出排行、所有 ETF 彙總、每日明細及覆蓋率。
- 資料表搜尋、點選欄名排序、分頁。正值綠色、負值紅色（資金流出排行顯示為正絕對值）。
- 全部 Excel 在瀏覽器即時計算，無外部 Excel 函式庫；互動圖表使用 Plotly.js 2.35.2 CDN。CDN 載入失敗時仍可使用表格、Excel。

## GitHub Pages 設定

1. 在 GitHub 建立新的空 Repository `tw-etf-flow-dashboard`（公開 Repository 可免費使用 Pages）。
2. 將此專案全部檔案放入 `main`，包含隱藏的 `.github` 目錄。
3. Repository → Settings → Pages → Build and deployment → Source 選 **GitHub Actions**。
4. Actions → Update TW ETF snapshots → Run workflow → main，執行後自動發布；也可單獨執行 Deploy TW ETF dashboard。
5. 網址依 Repository Pages Settings 顯示為準（典型形式 `https://<帳號>.github.io/tw-etf-flow-dashboard/`）。

## 更新排程

使用者指定：台灣時間週一至週五 **16:10**。UTC cron `10 8 * * 1-5`。
GitHub 排程可能延遲；16:10 尚有部分發行商未更新時，報告顯示涵蓋率／日期警告。工作流程另支援手動更新，不在此版本私自增加其他排程。

- Update TW ETF snapshots：取得 TWSE MIS 和 TAIEX → 日期檢查 → 同日合併 → 保存至 Git → 更新索引和 last-run。
- Deploy TW ETF dashboard：驗證存檔完整性，發布 docs/。Update 完成後觸發，包含擷取失敗時可發布已保存的錯誤狀態及舊資料；不重新抓資料。

## 資料儲存

| 路徑 | 內容 |
|---|---|
| `docs/data/raw/all_etf_raw_YYYYMMDD.json` | TWSE MIS 原始欄位（依實際交易日篩選；同日跨次更新合併，不同日期不混入） |
| `docs/data/daily/YYYYMMDD.json` | 清理後明細與原 Colab 計算欄位 |
| `docs/data/taiex.json` | TWSE MI_5MINS_HIST 交易日與收盤指數 |
| `docs/data/index.json` | 可用快照日期、筆數、價格來源欄、來源排除日期、SHA-256 |
| `docs/data/last-run.json` | 本次更新台灣時間、狀態、實際來源日期、警告/錯誤 |

原始來源：TWSE MIS `https://mis.twse.com.tw/stock/data/all_etf.txt`、
TWSE `MI_5MINS_HIST`。
MIS 為即時快照，**不能查詢任意歷史日期**。每日原始資料應長期存檔。

### 匯入原 Google Drive 歷史資料

原始 Google Drive 的歷史快照尚未取得，不能用最新資料逆推或填造。
請將原有 `all_etf_raw_YYYYMMDD.json` 檔案下載為資料夾或 ZIP。
在專案目錄執行一次：

```bash
python scripts/import_history.py path/to/folder_or_zip
python scripts/verify.py
```

匯入時以檔名日期同源資料內 `i` 欄日期及 TWSE 交易日交叉驗證，保留原始欄位、去重、更新索引；同日不完整資料不得降低既有品質。原 Google Drive 不被修改或刪除。
將新增的 `docs/data/` 檔案提交 Git 後，自動發布。
若有未匯入檔案，指令會列出原因，請檢查報告。
目前初始快照為 2026/12/24，共 347 筆；來源另含 20 筆 12/25 資料，因加權指數未有該交易日而排除，不製造休市快照。
初始加權指數資料為 2026/03 至 2026/12 已存在的交易日；ETF 歷史僅以實際存檔為準。

## 原始公式與資料安全

- 每日：amount = units_change × price；change_pct = units_change / units_outstanding × 100。
- 比較：amount = (units_outstanding_today − units_outstanding_base) × price_today。
- 比較 change_pct 採原版分母：units_outstanding_today。
- 多空動能：sum(long amount) − sum(inverse amount)；非反向的類別只加總 long。
- 申購－贖回：sum(amount>0) − abs(sum(amount<0))。
- 排名：期間每日 amount 加總，僅淨額正值或負值分別排名。
- 多方／反向代碼照原始程式常數（含收益型 00940）。個別 ETF 可輸入代碼或唯一名稱。
- 價格欄以原 Colab 的數值分布評分取得；限制只接受 e、f、h 等原價格候選欄，拒絕誤選 g（折溢價）或 k（種類）。目前真實來源選中 e；保留 price_source_col。
- 缺失價格/單位數保留 null，不補 0；比較日 ETF 不存在不填 0，避免錯判全部申購或清倉。
- 以 TWSE 指數實際交易日驗證 MIS 的 i 欄日期，不把非交易日或其他日期的資料算入目標快照。同日按 ETF 代碼、欄位完整度及來源時間合併。
- 動能缺檔日不算 0；累積只加總有效日，對於未上市、缺資料的 ETF 標示部分完整度。報告與排名是可用資料期間金額，不代表完整真實市場資金流。
- 台灣時間 16:10 可能早於部分基金公告，請留意部分資料狀態。
- 台灣市場資料為公開行情；請不要將券商帳戶資訊、Google Drive 權杖或個人資料放入公開 Repo。

## 本機驗證與預覽

```bash
pip install -r requirements.txt
python -m playwright install chromium  # MIS HTTP 讀取失敗時的備援
python -m unittest discover -s tests -p 'test_*.py'
node --test tests/test_analysis.cjs
python scripts/verify.py
python -m http.server 8000 --directory docs
```

瀏覽 `http://localhost:8000/`。立即抓取新資料可執行 `python scripts/collector.py`。
