# 觀察K - 台股盤後選股、籌碼分析與大盤儀表板

觀察K 是一個現代化的台股分析 Web PWA 應用程式，搭配 **Cloud Stock Chooser (Cloudflare Workers + D1 + R2)** 後端，整合雲端多資料夾自選股、5 大盤後選股榜單、全域 `⌘K` 模糊搜尋、官方產業與概念題材分類、大盤多空量化儀表板，以及專業 K 線、籌碼潔淨度與基本面財報分析。

---

## 🚀 功能特色

### 1. 統一導覽殼與手機底部導覽列 (`AppShell`)
*   **桌機左側固定 Sidebar ＋ 手機底部 Tab Bar (`< 640px`)**：桌機 (`lg+`) 採左側可收合導覽欄（整合品牌、`⌘K` 全域搜尋、四大主線、深淺色與帳號管理，釋放完整上方看盤高度），手機維持精簡頂部列＋底部四格 Tab Bar——**自選股 (`/`)**、**選股榜單 (`/rankings`)**、**分類選股 (`/industries`)**、**大盤總覽 (`/market`)**。
*   **全域模糊搜尋 (`⌘K` / `Ctrl+K`)**：載入後端 `/api/stock-directory` 全市場輕量目錄，支援輸入股票代號、ETF（如 `0050`）或中文股名（如 `台積電`）即時模糊搜尋、鍵盤上下選擇與一鍵星號收藏。
*   **跨市場格式化與色彩抽象層**：內建 `formatters.ts` 與 `marketColors.ts`，預先抽離台股（紅漲綠跌）與未來美股（綠漲紅跌）的價格、成交量、漲跌幅與色票規則。

### 2. 自選股主頁 (`/`)
*   **多資料夾雲端自選股管理**：支援新增、重新命名、刪除資料夾（採用 `FolderDialogModal` 自訂對話框，全面移除原生 `prompt`/`confirm`/`alert`），並透過 Pinia `useAuthStore` + `useWatchlistStore` 自動同步至後端 D1。
*   **內嵌即時搜尋加入**：輸入中文股名或代號即可於下拉選單快速加入當前資料夾。
*   **增量報價抓取與頁面快取**：切換資料夾僅補抓缺少的 ticker，並保留捲動位置與錯誤重試機制。

### 3. 選股榜單 (`/rankings`)
整合 5 大盤後量化篩選榜單並支援 URL 查詢參數（`?tab=...`）與返回快取：
*   **每日推薦**：符合多方波段啟動訊號的個股。
*   **外投成本排行 (1 / 6 / 12 日)**：外資＋投信累積投入成本佔總市值比 Top 20 與推估均價乖離率。
*   **大戶買超排行**：集保 400 張大戶週增幅排行。
*   **籌碼潔淨度**：0~100 籌碼潔淨 Top 榜與拉高出貨警示榜。
*   **月 K MACD 選股**：連綠 ≥ 3 月後第一根小紅柱選股名單（內附策略說明彈窗）。

### 4. 分類選股：官方產業 ＋ 概念題材 (`/industries`、`/industries/:industry`、`/concepts/:conceptId`)
*   **官方產業分類**：顯示各產業總股數、波段啟動股數、平均漲跌幅與資金流向太陽／雪花動能指標。
*   **概念題材與產業鏈**：整合熱門概念題材與上/中/下游產業鏈，支援類型篩選與關鍵字搜尋。

### 5. 大盤多空總覽 (`/market`)
*   **非阻塞即時報價與開休市守門員**：優先秒開歷史 K 線與四大副圖（多空分數、三大法人現貨、台指期未平倉、融資餘額），盤中即時報價改於背景抓取並自動補上（含 09:00–09:20 開盤寬限期與 2 次連續過期才鎖休市機制）。
*   **視窗位置精準保留**：歷史游標往前載入 (`beforeDate`)、盤中即時 K 棒追加與週期切換時均透過 `chartViewport.ts` 保留使用者當前瀏覽位置不跳動。
*   **族群資金流向**：同時呈現官方產業與概念題材資金輪動排行。

### 6. 個股詳情頁 (`/stock/:symbol`)
*   **兩階段非阻塞載入**：第一階段優先載入基本資料、R2 歷史 K 線與除權息秒開主圖；第二階段在背景並行補齊融資融券、財務報表與籌碼潔淨度評分。
*   **專業 K 線圖 (`KLineChart`)**：採用 **TradingView Lightweight Charts v5**，支援日／週／月線、還原 K 線、均線、外投真實 FIFO 成本線、布林通道、支撐壓力區間、成交量 / MACD / KD 副圖，並將偏好的週期與指標持久化至 `localStorage`。
*   **籌碼與基本面**：包含 0~100 籌碼潔淨度四維度評分卡、三大法人近 30 日明細與連買連賣統計、融資融券走勢，以及月營收動能、季度獲利三率與現金流分析。

---

## 🛠️ 技術棧

*   **Frontend**: [Vue 3.5](https://vuejs.org/) (`<script setup lang="ts">`) + [TypeScript](https://www.typescriptlang.org/) + [Vite 8](https://vite.dev/) (Rolldown / Oxc)
*   **State & Routing**: [Pinia 4](https://pinia.vuejs.org/) + [Vue Router 5](https://router.vuejs.org/)
*   **Styling**: [Tailwind CSS v4](https://tailwindcss.com/)（Class-based Dark Mode 與 RWD 響應式設計）
*   **Charts**: [Lightweight Charts v5](https://tradingview.github.io/lightweight-charts/) (TradingView)
*   **Icons**: [@lucide/vue](https://lucide.dev/)
*   **PWA**: Service Worker (`public/sw.js`，僅針對 hashed `/assets/*` 採 Cache-First，HTML 與 API 一律 Network-Only)

---

## 📦 安裝、測試與建置

```bash
# 1. 安裝套件
npm install

# 2. 啟動本地開發伺服器
npm run dev

# 3. 程式碼檢查與核心引擎同步驗證
npm run lint
npm run check-core

# 4. 執行單元測試與 Golden Snapshot 測試
npm run test:core
node scripts/test_support_resistance.mjs
node scripts/test_market_realtime_and_viewport.mjs
node scripts/test_search_and_formatters.mjs

# 5. 型別檢查與正式建置
npm run build
```

---

## 📂 專案結構

```text
src/
├── api.ts                        # API barrel 匯出入口
├── api/                          # 分模組 API 客戶端（stock / market / rankings / categories / watchlist）
├── core/                         # 由 cloud-stock-chooser/src/core/ 同步之演算法引擎（不可直接修改）
├── stores/
│   ├── auth.ts                   # Pinia 會員認證與 Session 失效監聽
│   └── watchlist.ts              # Pinia 雲端多資料夾自選股狀態管理
├── composables/
│   ├── useDarkMode.ts            # 深淺色主題狀態 composable
│   └── useNavigation.ts          # 智慧返回與捲動位置還原 composable
├── router/
│   └── index.ts                  # Vue Router 路由與權限守衛
├── utils/
│   ├── chartViewport.ts          # K 線與副圖視窗區間保留引擎
│   ├── chartSync.ts              # 多圖表十字線與時間軸同步控制器
│   ├── formatters.ts             # 跨市場價格、金額、漲跌幅格式化
│   ├── marketColors.ts           # 台/美股漲跌色票抽象層
│   ├── stockDirectory.ts         # 全市場輕量目錄快取與模糊搜尋
│   ├── supportResistance.ts      # 支撐壓力區間演算法
│   ├── tradingHours.ts           # 台股開休市時段與開盤寬限期守門員
│   └── navigation.ts             # 記憶體頁面快取工具
├── components/
│   ├── AppShell.vue              # 統一導覽列與手機底部 Tab Bar
│   ├── GlobalSearchModal.vue     # 全域 ⌘K 模糊搜尋彈窗
│   ├── FolderDialogModal.vue     # 自選股資料夾新增/改名/刪除對話框
│   ├── KLineChart.vue            # TradingView K 線主圖與副圖元件
│   ├── MarketStrategyModals.vue  # 大盤策略說明彈窗
│   ├── StockDetailSkeleton.vue   # 個股詳情頁骨架畫面
│   └── stock/                    # 個股詳情頁模組（概念、籌碼、財報）
├── pages/
│   ├── Home.vue                  # 自選股主頁 (/)
│   ├── Rankings.vue              # 5 大選股榜單 (/rankings)
│   ├── Industries.vue            # 分類選股主頁 (/industries)
│   ├── IndustryStocks.vue        # 單一產業／概念成分股清單
│   ├── MarketOverview.vue        # 大盤多空總覽 (/market)
│   └── StockDetail.vue           # 個股詳情頁 (/stock/:symbol)
└── App.vue                       # 根元件與全域彈窗
```
