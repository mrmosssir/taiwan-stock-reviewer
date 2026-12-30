<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import {
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Activity,
  ShieldAlert,
  BarChart3,
  Layers,
  BookOpen,
  PieChart,
  Zap,
} from '@lucide/vue';
import AppShell from '../components/AppShell.vue';
import MarketStrategyModals from '../components/MarketStrategyModals.vue';
import KLineChart from '../components/KLineChart.vue';
import MarketScoreChart from '../components/MarketScoreChart.vue';
import MarketInstChart from '../components/MarketInstChart.vue';
import MarketFuturesChart from '../components/MarketFuturesChart.vue';
import MarketMarginBalanceChart from '../components/MarketMarginBalanceChart.vue';
import MarketSectorFlow from '../components/MarketSectorFlow.vue';
import {
  fetchMarketHistoryPage,
  fetchMarketLatest,
  fetchQuote,
  fetchSectorFlow,
  fetchConceptFlow,
} from '../api';
import type {
  MarketDailyRecord,
  StockCandle,
  StockQuote,
  SectorFlowItem,
  ConceptFlowItem,
} from '../api';
import { calculateMarketStrategySignals, type MarketStrategyMode } from '../utils/signals';
import { aggregateMarketRecords } from '../utils/resample';
import { calculateMarketSignals } from '../utils/marketEngine';
import { ChartSyncController } from '../utils/chartSync';
import { getTaiwanMarketSession, verifyQuoteIsTodayOrLockHoliday } from '../utils/tradingHours';

function recalculateTailSignalOnly(records: MarketDailyRecord[]): MarketDailyRecord[] {
  if (records.length === 0) return records;
  const computed = calculateMarketSignals(records);
  const lastIdx = records.length - 1;
  const next = records.slice();
  next[lastIdx] = computed[lastIdx];
  return next;
}

function mergeIntradayMarketQuote(
  records: MarketDailyRecord[],
  quote: StockQuote | null
): MarketDailyRecord[] {
  if (!quote || quote.lastPrice <= 0 || quote.hasLiveTick === false || records.length === 0) {
    return records;
  }

  const ts = quote.lastUpdated ? new Date(quote.lastUpdated).getTime() : NaN;
  if (Number.isNaN(ts)) return records;

  const twDate = new Date(ts + 8 * 3600 * 1000);
  const quoteDate = twDate.toISOString().split('T')[0];

  const next = [...records];
  const lastIdx = next.length - 1;
  const last = next[lastIdx];
  const estimatedTradeValue = (quote.volume || 0) * 1000;

  if (last.date === quoteDate) {
    const prevClose = lastIdx > 0 ? next[lastIdx - 1].close : last.open;
    const newHigh = Math.max(last.high, quote.high || quote.lastPrice);
    const newLow =
      last.low > 0 ? Math.min(last.low, quote.low || quote.lastPrice) : quote.low || quote.lastPrice;
    const newChange =
      quote.change !== undefined && quote.change !== 0
        ? quote.change
        : Number((quote.lastPrice - prevClose).toFixed(2));

    const isStillIntraday =
      Boolean(last.isIntraday) ||
      (last.foreignNet === 0 && last.trustNet === 0 && last.dealerNet === 0);
    const newTradeValue =
      isStillIntraday && estimatedTradeValue > 0 ? estimatedTradeValue : last.tradeValue;

    if (
      last.close === quote.lastPrice &&
      last.high === newHigh &&
      last.low === newLow &&
      last.change === newChange &&
      last.tradeValue === newTradeValue
    ) {
      return records;
    }

    next[lastIdx] = {
      ...last,
      open: last.open || quote.open || quote.lastPrice,
      high: newHigh,
      low: newLow,
      close: quote.lastPrice,
      change: newChange,
      tradeValue: newTradeValue,
      isIntraday: isStillIntraday,
    };
    return recalculateTailSignalOnly(next);
  } else if (last.date < quoteDate) {
    const newChange =
      quote.change !== undefined && quote.change !== 0
        ? quote.change
        : Number((quote.lastPrice - last.close).toFixed(2));

    const intradayRecord: MarketDailyRecord = {
      date: quoteDate,
      open: quote.open || quote.lastPrice,
      high: quote.high || quote.lastPrice,
      low: quote.low || quote.lastPrice,
      close: quote.lastPrice,
      volume: 0,
      tradeValue: estimatedTradeValue > 0 ? estimatedTradeValue : 0,
      change: newChange,
      foreignNet: 0,
      trustNet: 0,
      dealerNet: 0,
      totalInstNet: 0,
      foreignFuturesOI: last.foreignFuturesOI,
      trustFuturesOI: last.trustFuturesOI ?? 0,
      dealerFuturesOI: last.dealerFuturesOI ?? 0,
      totalFuturesOI:
        last.totalFuturesOI ??
        (last.foreignFuturesOI || 0) + (last.trustFuturesOI || 0) + (last.dealerFuturesOI || 0),
      marginBalance: last.marginBalance,
      marginDiff: 0,
      shortBalance: last.shortBalance,
      shortDiff: 0,
      score: last.score,
      status: last.status,
      statusText: last.statusText,
      summary: '',
      isIntraday: true,
    };

    next.push(intradayRecord);
    return recalculateTailSignalOnly(next);
  }

  return records;
}

const historyData = shallowRef<MarketDailyRecord[]>([]);
const latestData = shallowRef<MarketDailyRecord | null>(null);
const intradayUpdatedAt = ref<string | null>(null);
const isFetchingIntraday = ref(false);
const timeframe = ref<'D' | 'W' | 'M'>('D');
const isLoading = ref(true);
const isLoadingMore = ref(false);
const hasMoreHistory = ref(true);
const activeTab = ref<'all' | 'score' | 'inst' | 'futures' | 'margin' | 'sector'>('all');
const sectorFlowDate = ref('');
const sectorFlowList = shallowRef<SectorFlowItem[]>([]);
const isSectorLoading = ref(false);
const conceptFlowDate = ref('');
const conceptFlowList = shallowRef<ConceptFlowItem[]>([]);
const isConceptLoading = ref(false);
const strategyMode = ref<MarketStrategyMode>('advanced_3x');
const showSRZones = ref(true);
const showLogicModal = ref(false);
const showAllocationModal = ref(false);

// 非響應式控制器與請求追蹤變數
const syncController = new ChartSyncController();
let sectorLoaded = false;
let oldestDate: string | null = null;
let hasMore = true;
let loadingMoreFlag = false;
let loadRequestId = 0;
let intradayAbort: AbortController | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;

const formatQuoteTime = (isoStr?: string) => {
  const d = isoStr ? new Date(isoStr) : new Date();
  const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
  return validDate.toLocaleTimeString('zh-TW', { hour12: false });
};

const loadSectorFlowData = async (rebuild = false) => {
  isSectorLoading.value = true;
  try {
    const res = await fetchSectorFlow(rebuild);
    sectorFlowDate.value = res.date;
    sectorFlowList.value = res.sectors;
    sectorLoaded = true;
  } catch (e) {
    console.error('Failed to load sector money flow:', e);
  } finally {
    isSectorLoading.value = false;
  }
};

const loadConceptFlowData = async (rebuild = false) => {
  isConceptLoading.value = true;
  try {
    const res = await fetchConceptFlow(rebuild);
    conceptFlowDate.value = res.date;
    conceptFlowList.value = res.concepts;
  } catch (e) {
    console.error('Failed to load concept money flow:', e);
  } finally {
    isConceptLoading.value = false;
  }
};

const handleMoneyFlowGroupChange = (mode: 'concepts' | 'sectors') => {
  if (mode === 'sectors' && !sectorLoaded) {
    void loadSectorFlowData(false);
  }
};

const applyIntradayQuoteInBackground = async (requestId: number, todayStr: string) => {
  intradayAbort?.abort();
  const controller = new AbortController();
  intradayAbort = controller;
  isFetchingIntraday.value = true;
  try {
    const t00Quote = await fetchQuote('t00', {
      timeoutMs: 6000,
      signal: controller.signal,
    });
    if (controller.signal.aborted || loadRequestId !== requestId) return;
    if (!t00Quote || t00Quote.lastPrice <= 0 || t00Quote.hasLiveTick === false) return;

    if (!verifyQuoteIsTodayOrLockHoliday(t00Quote.lastUpdated)) {
      intradayUpdatedAt.value = null;
      return;
    }

    intradayUpdatedAt.value = formatQuoteTime(t00Quote.lastUpdated);
    const prev = historyData.value;
    if (prev.length === 0) return;
    const last = prev[prev.length - 1];
    if (
      last.date === todayStr &&
      !last.isIntraday &&
      (last.foreignNet !== 0 || last.foreignFuturesOI !== 0)
    ) {
      return;
    }
    historyData.value = mergeIntradayMarketQuote(prev, t00Quote);
  } catch {
    // 剛開盤 API 逾時或暫時抓不到時不阻塞畫面
  } finally {
    if (loadRequestId === requestId) {
      isFetchingIntraday.value = false;
    }
  }
};

const loadData = async () => {
  const requestId = ++loadRequestId;
  intradayAbort?.abort();
  isLoading.value = true;
  isFetchingIntraday.value = false;
  intradayUpdatedAt.value = null;
  void loadConceptFlowData(false);
  try {
    const sessionInfo = getTaiwanMarketSession();

    const [historyPage, latest] = await Promise.all([
      fetchMarketHistoryPage(720),
      fetchMarketLatest(),
    ]);
    if (loadRequestId !== requestId) return;

    const history = historyPage.data;
    const baseHistory =
      history.length > 0 && history[0].ma60 !== undefined
        ? history
        : calculateMarketSignals(history);

    const lastDbRecord = baseHistory.length > 0 ? baseHistory[baseHistory.length - 1] : null;
    const hasTodaySettledInDb = Boolean(
      lastDbRecord &&
        lastDbRecord.date === sessionInfo.todayStr &&
        (lastDbRecord.foreignNet !== 0 || lastDbRecord.foreignFuturesOI !== 0)
    );

    syncController.setCurrentRange(null);
    historyData.value = baseHistory;
    oldestDate = baseHistory.length > 0 ? baseHistory[0].date : null;
    hasMore = historyPage.hasMore;
    hasMoreHistory.value = historyPage.hasMore;
    syncController.setHasMore(historyPage.hasMore);

    const newestRecord = baseHistory.length > 0 ? baseHistory[baseHistory.length - 1] : null;
    latestData.value =
      newestRecord && (!latest || newestRecord.date >= latest.date) ? newestRecord : latest;

    isLoading.value = false;

    if (sessionInfo.shouldFetchMarketInitialQuote && !hasTodaySettledInDb && baseHistory.length > 0) {
      void applyIntradayQuoteInBackground(requestId, sessionInfo.todayStr);
    }
  } catch (e) {
    console.error('Failed to load market data:', e);
    if (loadRequestId === requestId) {
      isLoading.value = false;
    }
  }
};

const handleLoadMoreHistory = async () => {
  if (loadingMoreFlag || !hasMore || !oldestDate) return;
  loadingMoreFlag = true;
  isLoadingMore.value = true;
  const requestId = loadRequestId;
  try {
    const page = await fetchMarketHistoryPage(480, oldestDate);
    if (loadRequestId !== requestId) return;

    const olderRecords = page.data;
    if (olderRecords.length === 0) {
      hasMore = false;
      hasMoreHistory.value = false;
      syncController.setHasMore(false);
      return;
    }
    if (!page.hasMore) {
      hasMore = false;
      hasMoreHistory.value = false;
      syncController.setHasMore(false);
    }
    const nextOldest = olderRecords[0]?.date;
    if (nextOldest && (!oldestDate || nextOldest < oldestDate)) {
      oldestDate = nextOldest;
    }

    const prev = historyData.value;
    const existingDates = new Set(prev.map((d) => d.date));
    const uniqueOlder = olderRecords.filter((d) => !existingDates.has(d.date));
    if (uniqueOlder.length === 0) {
      hasMore = false;
      hasMoreHistory.value = false;
      syncController.setHasMore(false);
      return;
    }
    historyData.value = [...uniqueOlder, ...prev].sort((a, b) => a.date.localeCompare(b.date));
  } catch (e) {
    console.error('Failed to load older market history:', e);
  } finally {
    loadingMoreFlag = false;
    isLoadingMore.value = false;
  }
};

onMounted(() => {
  syncController.setOnLoadMore(handleLoadMoreHistory);
  void loadData();

  pollTimer = setInterval(() => {
    const sessionInfo = getTaiwanMarketSession();
    if (!sessionInfo.shouldPollRealtime) return;
    void applyIntradayQuoteInBackground(loadRequestId, sessionInfo.todayStr);
  }, 15000);
});

onBeforeUnmount(() => {
  intradayAbort?.abort();
  if (pollTimer) clearInterval(pollTimer);
});

const initialVisibleBars = computed(() =>
  timeframe.value === 'M' ? 36 : timeframe.value === 'W' ? 60 : 120
);

const activeMarketData = computed(() => {
  if (timeframe.value === 'D') return historyData.value;
  const resampled = aggregateMarketRecords(historyData.value, timeframe.value);
  return calculateMarketSignals(resampled);
});

const strategyResult = computed(() =>
  calculateMarketStrategySignals(activeMarketData.value, strategyMode.value)
);

const visibleMarkers = computed(() => {
  if (strategyMode.value === 'off' || activeMarketData.value.length === 0) return [];
  const startDate = activeMarketData.value[0].date;
  return strategyResult.value.markers.filter((m) => String(m.time) >= startDate);
});

const candles = computed<StockCandle[]>(() =>
  activeMarketData.value.map((d) => ({
    date: d.date,
    open: d.open,
    high: d.high,
    low: d.low,
    close: d.close,
    volume: d.tradeValue,
  }))
);

const current = computed(() => {
  if (timeframe.value === 'D') {
    const lastActive =
      activeMarketData.value.length > 0
        ? activeMarketData.value[activeMarketData.value.length - 1]
        : null;
    if (lastActive && (!latestData.value || lastActive.date >= latestData.value.date)) {
      return lastActive;
    }
    return latestData.value || lastActive;
  }
  return activeMarketData.value.length > 0
    ? activeMarketData.value[activeMarketData.value.length - 1]
    : null;
});

const pos = computed(() => strategyResult.value.currentPosition);
const isTodaySignalTriggered = computed(() =>
  Boolean(strategyMode.value !== 'off' && current.value && pos.value.lastSignalDate === current.value.date)
);

const periodWord = computed(() =>
  timeframe.value === 'W' ? '下週' : timeframe.value === 'M' ? '下月' : '明日'
);

const totalFuturesOI = computed(() => {
  const c = current.value;
  if (!c) return 0;
  return (
    c.totalFuturesOI ??
    (c.foreignFuturesOI ?? 0) + (c.trustFuturesOI ?? 0) + (c.dealerFuturesOI ?? 0)
  );
});

const klineIndicators = computed(() => ({
  ma: true,
  bollinger: false,
  macd: false,
  kd: false,
  supportResistance: showSRZones.value,
}));

const getStatusColor = (status?: string) => {
  if (status === 'bull') return 'bg-red-500 text-white';
  if (status === 'bear') return 'bg-emerald-600 text-white';
  return 'bg-amber-500 text-white';
};

const getStatusBorder = (status?: string) => {
  if (status === 'bull') return 'border-red-500/40 dark:border-red-500/30';
  if (status === 'bear') return 'border-emerald-500/40 dark:border-emerald-500/30';
  return 'border-amber-500/40 dark:border-amber-500/30';
};

const TIMEFRAMES = ['D', 'W', 'M'] as const;
const STRATEGY_OPTIONS: { id: MarketStrategyMode; label: string }[] = [
  { id: 'advanced_3x', label: '🔥 3.0x 進階版' },
  { id: 'steady_2_5x', label: '🛡️ 2.5x 穩健版' },
  { id: 'off', label: '隱藏訊號' },
];
</script>

<template>
  <AppShell active-nav="market" max-width-class="max-w-6xl">
    <main class="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-6">
      <!-- 頁面標題與日/週/月線切換列 -->
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex items-center gap-2 text-blue-600 dark:text-blue-400 min-w-0">
          <BarChart3 :size="20" :stroke-width="2.5" class="shrink-0 sm:w-6 sm:h-6" />
          <h1 class="text-lg sm:text-xl font-bold tracking-tight text-gray-900 dark:text-white truncate">
            <span class="sm:hidden">大盤總覽</span>
            <span class="hidden sm:inline">台股大盤走勢與多空籌碼總覽</span>
          </h1>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <div class="flex items-center gap-0.5 sm:gap-1 bg-gray-200/70 dark:bg-gray-700 p-0.5 sm:p-1 rounded-lg">
            <button
              v-for="t in TIMEFRAMES"
              :key="t"
              type="button"
              :class="[
                'px-2.5 sm:px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer',
                timeframe === t
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white',
              ]"
              @click="timeframe = t"
            >
              {{ t === 'D' ? '日線' : t === 'W' ? '週線' : '月線' }}
            </button>
          </div>

          <button
            type="button"
            :disabled="isLoading"
            title="重新整理"
            class="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 cursor-pointer"
            @click="loadData"
          >
            <RefreshCw :size="14" :class="isLoading ? 'animate-spin' : ''" />
            <span class="hidden sm:inline">重新整理</span>
          </button>
        </div>
      </div>

      <!-- 頂部大盤體質與多空狀態卡 -->
      <div
        v-if="current"
        :class="['bg-white dark:bg-gray-800 rounded-2xl p-4 sm:p-6 border-2 shadow-sm', getStatusBorder(current.status)]"
      >
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gray-100 dark:border-gray-700">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2 sm:gap-3">
              <span class="text-lg sm:text-2xl font-black tracking-tight text-gray-900 dark:text-white">
                發行量加權股價指數 (TAIEX)
              </span>
              <span :class="['px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full text-xs font-bold tracking-wide uppercase shadow-xs', getStatusColor(current.status)]">
                {{ current.statusText }}
              </span>
              <span
                v-if="intradayUpdatedAt"
                class="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70"
              >
                <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {{ current.isIntraday ? '盤中即時試算中' : '即時報價已連線' }} ({{ intradayUpdatedAt }})
              </span>
              <span
                v-else-if="isFetchingIntraday"
                class="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:py-1 rounded-full text-xs font-medium bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60"
              >
                <RefreshCw :size="12" class="animate-spin" />
                同步盤中報價中...
              </span>
            </div>
            <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span class="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
                {{ (current.close ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }}
              </span>
              <span
                :class="[
                  'flex items-center text-sm sm:text-base font-bold',
                  (current.change || 0) >= 0 ? 'text-red-500' : 'text-emerald-500',
                ]"
              >
                <TrendingUp v-if="(current.change || 0) >= 0" :size="18" class="mr-0.5" />
                <TrendingDown v-else :size="18" class="mr-0.5" />
                {{ (current.change || 0) > 0 ? '+' : '' }}{{ (current.change || 0).toFixed(2) }}
                ({{
                  current.close > 0 && current.change
                    ? `${((current.change / (current.close - current.change)) * 100).toFixed(2)}%`
                    : '0.00%'
                }})
              </span>
              <span class="text-xs text-gray-400 dark:text-gray-500">
                {{ timeframe === 'D' ? '成交金額' : timeframe === 'W' ? '週累計金額' : '月累計金額' }}：{{ Math.round((current.tradeValue ?? 0) / 1e8).toLocaleString() }} 億元
              </span>
              <span class="text-xs text-gray-400 dark:text-gray-500">
                統計{{ timeframe === 'D' ? '日期' : timeframe === 'W' ? '週期' : '月份' }}：{{ current.date }}
              </span>
            </div>
          </div>

          <div class="flex items-center gap-4 bg-gray-50 dark:bg-gray-900/60 p-3 rounded-xl border border-gray-200 dark:border-gray-700">
            <div class="text-right">
              <div class="text-xs text-gray-500 dark:text-gray-400 font-medium">
                {{ timeframe === 'D' ? '日' : timeframe === 'W' ? '週' : '月' }}線多空指標評分
              </div>
              <div class="text-2xl font-black text-gray-900 dark:text-gray-100">
                {{ current.score }} <span class="text-xs font-normal text-gray-500">/ 100</span>
              </div>
            </div>
            <div class="w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg text-white shadow-md bg-linear-to-tr from-gray-700 to-gray-900 dark:from-gray-600 dark:to-gray-800">
              <Activity
                :size="22"
                :class="current.score >= 65 ? 'text-red-400' : current.score <= 35 ? 'text-emerald-400' : 'text-amber-400'"
              />
            </div>
          </div>
        </div>

        <!-- 當期/盤中即時觸發策略訊號橫幅 -->
        <div
          v-if="isTodaySignalTriggered"
          class="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 text-xs"
        >
          <div class="flex items-start sm:items-center gap-2">
            <Zap :size="18" class="text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <span class="font-bold text-amber-900 dark:text-amber-200">
                {{ current.isIntraday ? '⚡ 盤中即時觸發波段訊號：' : '🔔 本期觸發波段策略訊號：' }}
              </span>
              <span class="ml-1 px-2 py-0.5 rounded bg-amber-500 text-white font-mono font-bold">
                {{ pos.lastSignalText }}
              </span>
              <span class="ml-2 text-gray-700 dark:text-gray-200 font-medium">
                {{ pos.lastSignalReason }}
              </span>
            </div>
          </div>
          <div class="text-amber-800 dark:text-amber-300 font-bold shrink-0">
            建議目標：{{ pos.tierName }} ({{ pos.allocationText }})
          </div>
        </div>

        <!-- 下一期買進／加碼 與 減碼／平倉 觸發條件預告 -->
        <div
          v-if="strategyMode !== 'off' && (strategyResult.nextDayHints.upgrade || strategyResult.nextDayHints.downgrade)"
          class="mt-3 space-y-2"
        >
          <div
            v-if="strategyResult.nextDayHints.upgrade"
            :class="[
              'flex items-start gap-2 p-3 rounded-xl border text-xs',
              strategyResult.nextDayHints.upgrade.urgency === 'watch'
                ? 'bg-rose-50/80 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70'
                : 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-100 dark:border-rose-900/50',
            ]"
          >
            <TrendingUp :size="16" class="text-rose-500 shrink-0 mt-0.5" />
            <div class="leading-relaxed text-gray-700 dark:text-gray-300">
              <span class="font-bold text-rose-700 dark:text-rose-300">
                {{ periodWord }}買進／加碼條件：
              </span>
              <span class="ml-1 mr-1.5 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 font-mono font-bold">
                {{ strategyResult.nextDayHints.upgrade.targetLabel }}
              </span>
              <span>{{ strategyResult.nextDayHints.upgrade.conditionText }}</span>
            </div>
          </div>

          <div
            v-if="strategyResult.nextDayHints.downgrade"
            :class="[
              'flex items-start gap-2 p-3 rounded-xl border text-xs',
              strategyResult.nextDayHints.downgrade.urgency === 'watch'
                ? 'bg-emerald-50/85 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700/80'
                : 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-900/50',
            ]"
          >
            <TrendingDown :size="16" class="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div class="leading-relaxed text-gray-700 dark:text-gray-300">
              <span class="font-bold text-emerald-700 dark:text-emerald-300">
                {{ periodWord }}減碼／平倉警戒：
              </span>
              <span class="ml-1 mr-1.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
                {{ strategyResult.nextDayHints.downgrade.targetLabel }}
              </span>
              <span>{{ strategyResult.nextDayHints.downgrade.conditionText }}</span>
            </div>
          </div>
        </div>

        <!-- 關鍵訊號摘要卡 -->
        <div
          v-if="current.summary"
          class="mt-4 flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300 bg-blue-50/60 dark:bg-blue-950/20 p-3 rounded-xl border border-blue-100 dark:border-blue-900/40"
        >
          <ShieldAlert :size="16" class="text-blue-500 shrink-0 mt-0.5" />
          <div>
            <span class="font-semibold text-blue-900 dark:text-blue-300">
              {{ current.isIntraday ? '⚡ 盤中即時多因子訊號診斷：' : '盤後多因子訊號診斷：' }}
            </span>
            {{ current.summary }}
          </div>
        </div>

        <!-- 四大核心指標 KPI 網格 -->
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
          <div class="bg-gray-50 dark:bg-gray-700/40 p-3 rounded-xl border border-gray-100 dark:border-gray-700">
            <div class="text-xs text-gray-500 dark:text-gray-400">三大法人現貨合計</div>
            <div :class="['text-lg font-bold mt-1', (current.totalInstNet ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500']">
              {{ (current.totalInstNet ?? 0) >= 0 ? '+' : '' }}{{ ((current.totalInstNet ?? 0) / 1e8).toFixed(1) }} 億
            </div>
            <div class="text-[11px] text-gray-400 mt-0.5">
              外資 {{ ((current.foreignNet ?? 0) / 1e8).toFixed(1) }} | 投信 {{ ((current.trustNet ?? 0) / 1e8).toFixed(1) }}
            </div>
          </div>

          <div class="bg-gray-50 dark:bg-gray-700/40 p-3 rounded-xl border border-gray-100 dark:border-gray-700">
            <div class="text-xs text-gray-500 dark:text-gray-400">三大法人台指期合計</div>
            <div :class="['text-lg font-bold mt-1', totalFuturesOI >= 0 ? 'text-red-500' : 'text-emerald-500']">
              {{ totalFuturesOI > 0 ? '+' : '' }}{{ totalFuturesOI.toLocaleString() }} 口
            </div>
            <div class="text-[11px] text-gray-400 mt-0.5">
              外資 {{ (current.foreignFuturesOI ?? 0).toLocaleString() }} | 投信 {{ (current.trustFuturesOI ?? 0).toLocaleString() }}
            </div>
          </div>

          <div class="bg-gray-50 dark:bg-gray-700/40 p-3 rounded-xl border border-gray-100 dark:border-gray-700">
            <div class="text-xs text-gray-500 dark:text-gray-400">大盤融資餘額</div>
            <div class="text-lg font-bold mt-1 text-gray-900 dark:text-gray-100">
              {{ ((current.marginBalance ?? 0) / 1e5).toFixed(1) }} 億
            </div>
            <div class="text-[11px] text-gray-400 mt-0.5">
              今日增減：
              <span :class="(current.marginDiff ?? 0) >= 0 ? 'text-red-500 font-semibold' : 'text-emerald-500 font-semibold'">
                {{ (current.marginDiff ?? 0) >= 0 ? '+' : '' }}{{ ((current.marginDiff ?? 0) / 1e5).toFixed(2) }} 億
              </span>
            </div>
          </div>

          <div class="bg-gray-50 dark:bg-gray-700/40 p-3 rounded-xl border border-gray-100 dark:border-gray-700">
            <div class="text-xs text-gray-500 dark:text-gray-400">融券餘額 (張)</div>
            <div class="text-lg font-bold mt-1 text-gray-900 dark:text-gray-100">
              {{ (current.shortBalance ?? 0).toLocaleString() }} 張
            </div>
            <div class="text-[11px] text-gray-400 mt-0.5">
              今日增減：
              <span :class="(current.shortDiff ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500'">
                {{ (current.shortDiff ?? 0) >= 0 ? '+' : '' }}{{ (current.shortDiff ?? 0).toLocaleString() }} 張
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- 圖表篩選與動態歷史載入列 -->
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 bg-white dark:bg-gray-800 p-2.5 sm:p-3 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs">
        <div class="flex items-center gap-1 bg-gray-100 dark:bg-gray-700 p-1 rounded-lg text-xs overflow-x-auto scrollbar-hide whitespace-nowrap">
          <button
            type="button"
            :class="[
              'flex items-center gap-1 px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors cursor-pointer',
              activeTab === 'all'
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="activeTab = 'all'"
          >
            <Layers :size="14" /> 全部綜合圖表
          </button>
          <button
            type="button"
            :class="[
              'px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors cursor-pointer',
              activeTab === 'score'
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="activeTab = 'score'"
          >
            🎯 自訂多空指標
          </button>
          <button
            type="button"
            :class="[
              'px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors cursor-pointer',
              activeTab === 'inst'
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="activeTab = 'inst'"
          >
            🏢 法人現貨
          </button>
          <button
            type="button"
            :class="[
              'px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors cursor-pointer',
              activeTab === 'futures'
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="activeTab = 'futures'"
          >
            ⚡ 期貨未平倉
          </button>
          <button
            type="button"
            :class="[
              'px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors cursor-pointer',
              activeTab === 'margin'
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="activeTab = 'margin'"
          >
            👥 融資融券
          </button>
          <button
            type="button"
            :class="[
              'px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors cursor-pointer',
              activeTab === 'sector'
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="activeTab = 'sector'"
          >
            💰 族群資金流向
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
          <span
            v-if="isLoadingMore"
            class="flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium"
          >
            <RefreshCw :size="12" class="animate-spin" />
            正在載入更早 2 年歷史...
          </span>
          <span v-if="activeMarketData.length > 0">
            {{
              hasMoreHistory
                ? timeframe === 'D'
                  ? '預設顯示近半年 K 線 · 往左滑動可看更早歷史'
                  : '往左滑動可載入更早歷史'
                : '已載入全部歷史資料'
            }}（<strong class="text-gray-700 dark:text-gray-300">{{ activeMarketData[0].date }}</strong> ~
            <strong class="text-gray-700 dark:text-gray-300">{{ activeMarketData[activeMarketData.length - 1].date }}</strong>，共
            {{ activeMarketData.length }} {{ timeframe === 'D' ? '日' : timeframe === 'W' ? '週' : '月' }}）
          </span>
          <button
            v-if="hasMoreHistory && !isLoadingMore && activeMarketData.length > 0"
            type="button"
            class="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 font-medium transition-colors cursor-pointer"
            @click="handleLoadMoreHistory"
          >
            載入更早歷史
          </button>
        </div>
      </div>

      <!-- 圖表展示區塊 -->
      <div
        v-if="isLoading"
        class="bg-white dark:bg-gray-800 rounded-2xl p-12 text-center text-gray-400 border border-gray-200 dark:border-gray-700 shadow-sm"
      >
        <RefreshCw :size="28" class="animate-spin mx-auto mb-3 text-blue-500" />
        正在載入大盤走勢與指標資料...
      </div>

      <div
        v-else-if="activeMarketData.length === 0"
        class="bg-white dark:bg-gray-800 rounded-2xl p-12 text-center text-gray-500 border border-gray-200 dark:border-gray-700 shadow-sm space-y-3"
      >
        <BarChart3 :size="40" class="mx-auto text-gray-400" />
        <h3 class="text-base font-semibold text-gray-800 dark:text-gray-200">尚無大盤歷史資料</h3>
        <p class="text-xs text-gray-400 max-w-md mx-auto">
          請先於後端執行歷史回補腳本 (例如：<code>npm run backfill-market</code>) 或呼叫 <code>/api/market/sync</code> 進行同步。
        </p>
      </div>

      <div v-else class="space-y-6">
        <!-- 1. 加權指數 K 線走勢圖 -->
        <div class="bg-white dark:bg-gray-800 rounded-2xl p-4 border border-gray-200 dark:border-gray-700 shadow-sm space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-bold text-gray-900 dark:text-gray-100 text-sm">
                📈 加權指數 K 線走勢與策略訊號
              </span>
              <span class="text-xs text-gray-400">
                (MA5 黃 / MA10 粉 / MA20 紫 / MA60 藍)
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <label class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-700/80 text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer select-none">
                <input v-model="showSRZones" type="checkbox" class="rounded text-blue-600" />
                支撐壓力
              </label>

              <div class="flex items-center bg-gray-100 dark:bg-gray-700/80 p-1 rounded-lg text-xs">
                <button
                  v-for="opt in STRATEGY_OPTIONS"
                  :key="opt.id"
                  type="button"
                  :class="[
                    'px-2.5 py-1 rounded-md transition-colors cursor-pointer',
                    strategyMode === opt.id
                      ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                      : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white',
                  ]"
                  @click="strategyMode = opt.id"
                >
                  {{ opt.label }}
                </button>
              </div>

              <button
                type="button"
                class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-semibold transition-colors cursor-pointer"
                @click="showLogicModal = true"
              >
                <BookOpen :size="14" />
                策略邏輯說明
              </button>

              <button
                type="button"
                class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-xs font-semibold transition-colors cursor-pointer"
                @click="showAllocationModal = true"
              >
                <PieChart :size="14" />
                訊號與配比對照
              </button>
            </div>
          </div>

          <div
            v-if="strategyMode !== 'off'"
            class="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3 rounded-xl bg-gray-50 dark:bg-gray-900/60 border border-gray-200/80 dark:border-gray-700/80 text-xs"
          >
            <div class="flex flex-wrap items-center gap-2.5">
              <span class="text-gray-500 dark:text-gray-400 font-medium">目前策略檔位：</span>
              <span
                :class="[
                  'px-2.5 py-1 rounded-md font-bold text-white shadow-xs',
                  pos.exposure >= 2.5
                    ? 'bg-purple-600'
                    : pos.exposure === 2.0
                      ? 'bg-red-500'
                      : pos.exposure === 1.5
                        ? 'bg-orange-500'
                        : pos.exposure === 1.0
                          ? 'bg-pink-500'
                          : 'bg-emerald-600',
                ]"
              >
                {{ pos.tierName }}
              </span>
              <span class="font-bold text-gray-800 dark:text-gray-100">
                建議配比：{{ pos.allocationText }}
              </span>
              <span class="text-gray-400 dark:text-gray-500 hidden sm:inline">
                ({{ pos.altAllocationText }})
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-3 text-[11px] text-gray-500 dark:text-gray-400">
              <span>
                最近觸發：<strong class="text-gray-700 dark:text-gray-200">{{ pos.lastSignalDate }}</strong>
                <span class="ml-1 px-1.5 py-0.5 rounded bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 font-mono font-semibold">
                  {{ pos.lastSignalText }}
                </span>
              </span>
              <span>
                MA20：<strong class="text-gray-700 dark:text-gray-200">{{ Math.round(pos.ma20).toLocaleString() }}</strong>
                <span :class="['ml-1 font-semibold', pos.bias20Pct >= 0 ? 'text-red-500' : 'text-emerald-500']">
                  ({{ pos.bias20Pct >= 0 ? '+' : '' }}{{ pos.bias20Pct }}%)
                </span>
              </span>
              <span>
                5日均分：<strong class="text-gray-700 dark:text-gray-200">{{ pos.scoreMa5.toFixed(1) }}</strong>
              </span>
            </div>
          </div>

          <KLineChart
            :data="candles"
            :markers="visibleMarkers"
            :indicators="klineIndicators"
            :initial-visible-bars="initialVisibleBars"
            :sync-controller="syncController"
            sync-id="market-kline"
            volume-mode="value"
          />
        </div>

        <MarketScoreChart
          v-if="activeTab === 'all' || activeTab === 'score'"
          :data="activeMarketData"
          :initial-visible-bars="initialVisibleBars"
          :sync-controller="syncController"
          sync-id="market-score"
        />

        <MarketInstChart
          v-if="activeTab === 'all' || activeTab === 'inst'"
          :data="activeMarketData"
          :initial-visible-bars="initialVisibleBars"
          :sync-controller="syncController"
          sync-id="market-inst"
        />

        <MarketFuturesChart
          v-if="activeTab === 'all' || activeTab === 'futures'"
          :data="activeMarketData"
          :initial-visible-bars="initialVisibleBars"
          :sync-controller="syncController"
          sync-id="market-futures"
        />

        <MarketMarginBalanceChart
          v-if="activeTab === 'all' || activeTab === 'margin'"
          :data="activeMarketData"
          :initial-visible-bars="initialVisibleBars"
          :sync-controller="syncController"
          sync-id="market-margin"
        />

        <MarketSectorFlow
          v-if="activeTab === 'all' || activeTab === 'sector'"
          :date="sectorFlowDate"
          :sectors="sectorFlowList"
          :is-loading="isSectorLoading"
          :concept-date="conceptFlowDate"
          :concepts="conceptFlowList"
          :is-concept-loading="isConceptLoading"
          @refresh="loadSectorFlowData"
          @refresh-concepts="loadConceptFlowData"
          @group-mode-change="handleMoneyFlowGroupChange"
        />
      </div>
    </main>

    <MarketStrategyModals
      :show-logic-modal="showLogicModal"
      :show-allocation-modal="showAllocationModal"
      :strategy-result="strategyResult"
      @close-logic-modal="showLogicModal = false"
      @close-allocation-modal="showAllocationModal = false"
    />
  </AppShell>
</template>
