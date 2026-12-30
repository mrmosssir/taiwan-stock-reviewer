# HANDOFF.md — 觀察K (Frontend)

本文件為開發者與 AI Agent 交接手冊，整理目前系統架構、重要約定、常見坑點、驗證指令，以及**下一階段美股引入待辦清單**。

---

## 1. 現況架構與技術棧

* **Framework**: Vue 3.5 (`<script setup lang="ts">`) + TypeScript 5.9 + Vite 8 (Rolldown / Oxc)
* **State & Routing**: Pinia 4 (`src/stores/auth.ts`、`src/stores/watchlist.ts`) + Vue Router 5 (`src/router/index.ts`)
* **Styling**: Tailwind CSS v4 (`@tailwindcss/postcss`，無 `tailwind.config.js`，深色模式採 `@variant dark (&:where(.dark, .dark *));`)
* **Charts**: TradingView Lightweight Charts v5 (`lightweight-charts`)
* **Icons**: `@lucide/vue`（請勿使用已棄用的 `lucide-vue-next`）
* **Backend**: 串接 sibling repo `../cloud-stock-chooser`（Cloudflare Workers + D1 + R2）

### 核心目錄結構
* `src/core/`：**演算法單一事實來源（SSOT）副本**，由 `../cloud-stock-chooser/src/core/` 同步而來，**切勿在前端直接修改**（`npm run predev` / `prebuild` / `check-core` 會比對）。
* `src/api/`：分模組 API client（`stock.ts`、`market.ts`、`rankings.ts`、`categories.ts`、`watchlist.ts`），統一由 `src/api.ts` re-export。
* `src/stores/`：Pinia Setup Stores（`useAuthStore`、`useWatchlistStore`）。
* `src/composables/`：`useDarkMode.ts`（全域深淺色響應式狀態）、`useNavigation.ts`（智慧返回與捲動還原）。
* `src/components/AppShell.vue`：統一導覽殼（桌機 `lg+` 為左側固定可收合 Sidebar，含 ⌘K 搜尋、4 主線、深淺色與帳號；平板為精簡頂部列；手機 `<640px` 維持底部 Tab Bar）。
* `src/components/KLineChart.vue`：Lightweight Charts v5 K 線與副圖元件（支援 `chartViewport.ts` 視窗位置保留與 `chartSync.ts` 多圖聯動）。
* `src/pages/`：`Home.vue`（自選股主頁 `/`）、`Rankings.vue`（`/rankings`）、`Industries.vue`（`/industries`）、`IndustryStocks.vue`、`MarketOverview.vue`（`/market`）、`StockDetail.vue`（`/stock/:symbol`）。

---

## 2. 關鍵開發約定與踩坑備忘

1. **Dark Mode 單一來源（重要）**：
   * `index.html` `<head>` 內有同步執行腳本，會在 Vue 掛載前先套用 `html.dark`（搭配 `src/index.css` 的 `html.dark { color-scheme: dark; background-color: #111827; }`），避免初次驗證載入畫面閃白。
   * 所有圖表元件（`KLineChart.vue`、`MarketOverview.vue` 等）一律直接透過 `useDarkMode()` 取得響應式 `isDarkMode`，**不要**再傳 optional `isDarkMode?: boolean` prop（Vue 3 會將未傳的 boolean prop 轉成 `false`）。
2. **Chart 效能與視窗位置**：
   * `KLineChart.vue` 已將指標計算抽共用並拆分 watcher（主圖資料 / 疊加指標 / 副圖 / Markers 與支撐壓力），切副圖或切策略時不應重灌主圖或重置時間軸視窗。
   * 往前載入歷史（`beforeDate`）與盤中即時 K 棒更新必須透過 `src/utils/chartViewport.ts` 保留使用者當前視窗區間。
3. **非阻塞載入**：
   * `MarketOverview.vue`：優先載入歷史 K 線秒開畫面，盤中即時報價改於背景抓取補上（透過 `src/utils/tradingHours.ts` 處理 09:00–09:20 開盤寬限期與 2 次過期才鎖休市）。
   * `StockDetail.vue`：第一段優先載入基本資料、歷史 K 線與除權息秒開主圖；第二段背景並行補齊融資融券、財報與籌碼潔淨度，各區塊獨立骨架與重試。
4. **CI 與本地測試差異**：
   * GitHub Actions (`.github/workflows/deploy.yml`) 執行：`npm run lint`、3 個獨立單元測試、`npm run build`。
   * `npm run test:core` 會讀取本機 sibling 目錄 `../cloud-stock-chooser/data/stocks_10y/{2330,3035}.json.gz`，因此**僅於本機驗證**，刻意不放入前端 CI（亦不將 `.json.gz` 放進前端 repo）。

---

## 3. 常用驗證指令

```bash
npm run lint
npm run typecheck
npm run check-core
npm run test:core
node scripts/test_support_resistance.mjs
node scripts/test_market_realtime_and_viewport.mjs
node scripts/test_search_and_formatters.mjs
npm run build
```

---

## 4. 未來規劃：美股引入待辦清單（US Market Expansion）

> **策略方向**：第一階段先聚焦美股 **4 大指數**（S&P 500 `^GSPC`、NASDAQ `^IXIC`、道瓊 `^DJI`、費半 `^SOX`）及其**成分股**（去重後約 500–600 檔），與後端 `cloud-stock-chooser/HANDOFF.md` 同步推進。

### 4.1 已鋪好的前端地基（可直接沿用）
* [x] `AppShell.vue` 已統一全站導覽殼與手機底部 Tab Bar，主分頁已拆出「自選股 (`/`)」與「選股榜單 (`/rankings`)」。
* [x] `src/utils/formatters.ts` 已預留 `MarketCode` (`'TW' | 'US'`) 與跨市場價格／成交量／漲跌幅格式化。
* [x] `src/utils/marketColors.ts` 已建立台股（紅漲綠跌）與美股（綠漲紅跌）漲跌色票與 K 線配色抽象層（目前尚未在元件內全面接線）。
* [x] `GlobalSearchModal.vue` 與 `src/utils/stockDirectory.ts` 已支援輕量全市場目錄模糊搜尋架構。
* [x] `src/utils/signals.ts` 的 `calculateSignalsWithExitHint` 已預留 `enforceDailyLimit` 參數（美股無 10% 漲跌停，可傳 `false`）。

### 4.2 前端待辦項目（依建議實作順序）
* [ ] **市場狀態管理與切換器（`useMarketStore`）**
  * 新增 `src/stores/market.ts`（管理當前市場 `'TW' | 'US'`、漲跌配色偏好 `'tw' | 'us'` 並持久化至 `localStorage`）。
  * 在 `AppShell.vue` 左側 Sidebar 上方（與手機版頂部列）啟用 `[🇹🇼 台股 | 🇺🇸 美股]` 膠囊切換，並在底部設定／帳號區提供「美股漲跌配色切換（沿用台股紅漲綠跌／切換美股綠漲紅跌）」。
* [ ] **路由與快取多市場隔離**
  * 規劃美股路由命名空間（例如 `/us/rankings`、`/us/industries`、`/us/market`、`/us/stock/:symbol`，或於共頁支援 `market` 參數），避免台美股代號衝突（如純數字 vs 英文字母 ticker）與 `pageCache` 互相覆蓋。
* [ ] **接線 `marketColors.ts` 與 `formatters.ts`**
  * 將 `KLineChart.vue`、`Home.vue`、`Rankings.vue`、`MarketOverview.vue`、`StockDetail.vue` 中寫死的 `text-red-* / text-green-*` 與台幣單位，逐步改由 `marketColors.ts` 與 `formatters.ts` 依市場與使用者配色偏好決定（USD `$`、股數 `K / M / B` 成交量）。
* [ ] **自選股跨市場混放與篩選（`Home.vue` + `useWatchlistStore`）**
  * 擴充自選股項目結構（支援 `market: 'TW' | 'US'` 或由代號格式自動判別，並維持既有純代號資料向後相容）。
  * 在自選股資料夾上方加入 `[全部 | 🇹🇼 台股 | 🇺🇸 美股]` 篩選膠囊，列表項目顯示市場小標籤，並分市場批次拉取報價。
* [ ] **全域搜尋支援跨市場（`GlobalSearchModal.vue`）**
  * 整合 `/api/us/stock-directory`（支援 ticker 如 `NVDA`、`AAPL`、`TSM` 與英文／常見中文公司名搜尋），結果列標註 `TW` / `US` 標籤並導向對應個股頁。
* [ ] **美股大盤總覽頁（4 大指數）**
  * 新增或擴充大盤總覽以支援 **S&P 500 / NASDAQ / 道瓊 / 費半** 4 指數總覽卡片與切換主圖 K 線（含均線、量價、相對強弱／多空評分；不顯示台股專屬的三大法人／台指期／融資融券副圖）。
  * 補上美東交易時段（ET，含夏令／冬令日光節約時間）判斷工具，取代台股 `tradingHours.ts` 邏輯。
* [ ] **美股個股詳情頁與榜單適配**
  * **個股頁 (`StockDetail.vue`)**：依市場隱藏台股專屬區塊（三大法人明細、融資融券、集保大戶、籌碼潔淨度），改顯示美股對應指標（如相對 S&P 500 強弱 RS、52 週高低點位階、季報營收／EPS／毛利率／現金流、所屬指數成分股標籤如 `S&P 500` / `SOX`）。
  * **榜單頁 (`Rankings.vue`)**：美股模式僅顯示適用之量化榜單（如波段趨勢啟動、月 K MACD、相對強弱 RS 排行、量能突破），隱藏台股籌碼榜單（外投成本、400 張大戶、籌碼潔淨度）。
  * **分類頁 (`Industries.vue`)**：改對接美股 GICS 11 大板塊與 4 大指數成分股清單。
