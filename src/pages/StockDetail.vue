<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import { storeToRefs } from 'pinia';
import { ArrowLeft, Star, ShieldAlert } from '@lucide/vue';
import {
  fetchTicker,
  fetchStockHistoryFull,
  fetchMarginTrading,
  fetchFinancialStatements,
  fetchDividends,
  fetchStockChipCleanliness,
  adjustCandles,
} from '../api';
import type {
  StockTicker,
  StockCandle,
  InstitutionalData,
  MarginData,
  ComprehensiveFinancials,
  DividendData,
  SingleStockChipCleanlinessResponse,
} from '../api';
import KLineChart from '../components/KLineChart.vue';
import StockDetailSkeleton from '../components/StockDetailSkeleton.vue';
import StockConceptsSection from '../components/stock/StockConceptsSection.vue';
import StockChipsSection from '../components/stock/StockChipsSection.vue';
import StockFinancialsSection from '../components/stock/StockFinancialsSection.vue';
import ThemeToggle from '../components/ThemeToggle.vue';
import { calculateSignalsWithExitHint } from '../utils/signals';
import { calculateMonthlyMacdSignals } from '../utils/monthlyMacdSignals';
import { aggregateCandles, aggregateInstitutional } from '../utils/resample';
import { useWatchlistStore } from '../stores/watchlist';
import { useSmartBack } from '../composables/useNavigation';

const CHART_PREFS_KEY = 'stock_review_chart_prefs_v1';

interface ChartIndicatorsState {
  ma: boolean;
  bollinger: boolean;
  macd: boolean;
  kd: boolean;
  instCost: boolean;
  supportResistance: boolean;
}

interface StoredChartPrefs {
  timeframe: string;
  isAdjusted: boolean;
  indicators: ChartIndicatorsState;
}

const DEFAULT_CHART_PREFS: StoredChartPrefs = {
  timeframe: 'D',
  isAdjusted: false,
  indicators: {
    ma: true,
    bollinger: false,
    macd: false,
    kd: false,
    instCost: true,
    supportResistance: true,
  },
};

const INDICATOR_TOGGLES: ReadonlyArray<{
  key: keyof ChartIndicatorsState;
  label: string;
}> = [
  { key: 'ma', label: '均線' },
  { key: 'instCost', label: '外投成本' },
  { key: 'bollinger', label: '布林' },
  { key: 'supportResistance', label: '支撐壓力' },
];

const EMPTY_FINANCIALS: ComprehensiveFinancials = {
  revenue: [],
  grossMargin: [],
  operatingMargin: [],
  netIncome: [],
  eps: [],
  debtRatio: [],
  roe: [],
  ocf: [],
};

function loadChartPrefs(): StoredChartPrefs {
  try {
    const raw = localStorage.getItem(CHART_PREFS_KEY);
    if (!raw) return DEFAULT_CHART_PREFS;
    const parsed = JSON.parse(raw) as Partial<StoredChartPrefs>;
    const tf = parsed.timeframe === 'W' || parsed.timeframe === 'M' ? parsed.timeframe : 'D';
    return {
      timeframe: tf,
      isAdjusted: Boolean(parsed.isAdjusted),
      indicators: {
        ...DEFAULT_CHART_PREFS.indicators,
        ...(parsed.indicators || {}),
      },
    };
  } catch {
    return DEFAULT_CHART_PREFS;
  }
}

const route = useRoute();
const handleBack = useSmartBack('/');

const watchlistStore = useWatchlistStore();
const { folders } = storeToRefs(watchlistStore);
const { getFoldersContainingStock, addStockToFolder, removeStockFromFolder } = watchlistStore;

const symbol = computed(() => (typeof route.params.symbol === 'string' ? route.params.symbol : ''));

const ticker = shallowRef<StockTicker | null>(null);
const rawCandles = shallowRef<StockCandle[]>([]);
const dividends = shallowRef<DividendData[]>([]);
const institutional = shallowRef<InstitutionalData[]>([]);
const margin = shallowRef<MarginData[]>([]);
const chipCleanliness = shallowRef<SingleStockChipCleanlinessResponse | null>(null);
const financials = shallowRef<ComprehensiveFinancials>(EMPTY_FINANCIALS);

const loading = ref(true);
const chipLoading = ref(true);
const marginLoading = ref(true);
const finLoading = ref(true);
const watchlistMenuOpen = ref(false);

const initialPrefs = loadChartPrefs();
const timeframe = ref<string>(initialPrefs.timeframe);
const isAdjusted = ref<boolean>(initialPrefs.isAdjusted);
const indicators = ref<ChartIndicatorsState>({ ...initialPrefs.indicators });

watch(
  [timeframe, isAdjusted, indicators],
  () => {
    try {
      localStorage.setItem(
        CHART_PREFS_KEY,
        JSON.stringify({
          timeframe: timeframe.value,
          isAdjusted: isAdjusted.value,
          indicators: indicators.value,
        })
      );
    } catch {
      // 忽略 storage 限制
    }
  },
  { deep: true }
);

const baseCandles = computed(() =>
  isAdjusted.value ? adjustCandles(rawCandles.value, dividends.value) : rawCandles.value
);

const displayCandles = computed(() => aggregateCandles(baseCandles.value, timeframe.value));

const displayInstitutional = computed(() =>
  aggregateInstitutional(institutional.value, timeframe.value)
);

const signalBundle = computed(() => {
  if (timeframe.value === 'M') {
    const mRes = calculateMonthlyMacdSignals(displayCandles.value);
    return {
      markers: mRes.markers,
      exitHint: null,
      monthlyMacdState: mRes.state,
    };
  }
  const base = calculateSignalsWithExitHint(
    'trend_v1',
    displayCandles.value,
    displayInstitutional.value,
    ticker.value,
    financials.value,
    timeframe.value === 'D'
  );
  return {
    markers: base.markers,
    exitHint: base.exitHint,
    monthlyMacdState: null,
  };
});

const initialVisibleBars = computed(() =>
  timeframe.value === 'M' ? 36 : timeframe.value === 'W' ? 60 : 120
);

const latestClose = computed(() =>
  rawCandles.value.length > 0
    ? rawCandles.value[rawCandles.value.length - 1].close
    : (ticker.value?.lastClose ?? null)
);

const inFolders = computed(() =>
  ticker.value ? getFoldersContainingStock(ticker.value.symbol) : []
);
const isStarred = computed(() => inFolders.value.length > 0);

const toggleFolderStock = (folderId: string) => {
  const sym = ticker.value?.symbol;
  if (!sym) return;
  if (inFolders.value.includes(folderId)) {
    removeStockFromFolder(folderId, sym);
  } else {
    addStockToFolder(folderId, sym);
  }
};

let loadSeq = 0;

watch(
  symbol,
  (sym) => {
    const mySeq = ++loadSeq;
    watchlistMenuOpen.value = false;

    if (!sym) {
      loading.value = false;
      return;
    }

    loading.value = true;
    chipLoading.value = true;
    marginLoading.value = true;
    finLoading.value = true;
    chipCleanliness.value = null;
    margin.value = [];
    financials.value = EMPTY_FINANCIALS;

    // 兩階段並行請求：第一階段秒開 K 線主圖，第二階段背景補齊籌碼、融資與財報
    const corePromise = Promise.all([
      fetchTicker(sym),
      fetchStockHistoryFull(sym),
      fetchDividends(sym),
    ]);

    void fetchMarginTrading(sym, 360)
      .then((marginData) => {
        if (mySeq === loadSeq) margin.value = marginData;
      })
      .catch((err) => {
        if (mySeq === loadSeq) console.error('Error fetching margin trading:', err);
      })
      .finally(() => {
        if (mySeq === loadSeq) marginLoading.value = false;
      });

    void fetchFinancialStatements(sym)
      .then((finData) => {
        if (mySeq === loadSeq) financials.value = finData;
      })
      .catch((err) => {
        if (mySeq === loadSeq) console.error('Error fetching financials:', err);
      })
      .finally(() => {
        if (mySeq === loadSeq) finLoading.value = false;
      });

    void fetchStockChipCleanliness(sym)
      .then((chipData) => {
        if (mySeq === loadSeq) chipCleanliness.value = chipData;
      })
      .catch((err) => {
        if (mySeq === loadSeq) console.error('Error fetching chip cleanliness:', err);
      })
      .finally(() => {
        if (mySeq === loadSeq) chipLoading.value = false;
      });

    corePromise
      .then(([tickerData, historyData, divs]) => {
        if (mySeq !== loadSeq) return;
        ticker.value = tickerData;
        rawCandles.value = historyData.candles;
        dividends.value = divs;
        institutional.value = historyData.institutional;
      })
      .catch((error) => {
        if (mySeq === loadSeq) {
          console.error('Error fetching core stock data:', error);
        }
      })
      .finally(() => {
        if (mySeq === loadSeq) {
          loading.value = false;
        }
      });
  },
  { immediate: true }
);

const TIMEFRAMES = ['D', 'W', 'M'] as const;

const toggleIndicator = (key: keyof ChartIndicatorsState, checked: boolean) => {
  indicators.value = { ...indicators.value, [key]: checked };
};
</script>

<template>
  <StockDetailSkeleton v-if="loading" :symbol="symbol" @back="handleBack" />

  <div
    v-else
    class="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 pb-20 transition-colors duration-200"
  >
    <nav class="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-10">
      <div class="max-w-6xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        <div class="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            title="返回上一頁"
            class="p-1.5 sm:p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full transition-colors shrink-0 cursor-pointer"
            @click="handleBack"
          >
            <ArrowLeft :size="22" />
          </button>
          <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <h1 class="text-base sm:text-xl font-bold dark:text-white truncate">
              {{ ticker?.symbol }} {{ ticker?.name }}
            </h1>
            <span class="hidden sm:inline-block text-xs font-normal text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded shrink-0">
              {{ ticker?.market }} {{ ticker?.type }}
            </span>

            <!-- 自選股資料夾下拉選單 -->
            <div v-if="ticker" class="relative inline-block shrink-0">
              <button
                type="button"
                class="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors flex items-center cursor-pointer"
                title="加入/移除自選股"
                @click="watchlistMenuOpen = !watchlistMenuOpen"
              >
                <Star
                  :size="20"
                  :class="isStarred ? 'fill-yellow-400 text-yellow-400' : 'text-gray-400 dark:text-gray-500'"
                />
              </button>

              <template v-if="watchlistMenuOpen">
                <div class="fixed inset-0 z-20" @click="watchlistMenuOpen = false" />
                <div class="absolute right-0 sm:left-0 sm:right-auto mt-2 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-100 dark:border-gray-700 z-30 py-1">
                  <div class="px-3 py-2 text-xs text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-700 font-normal">
                    加入至資料夾
                  </div>
                  <button
                    v-for="folder in folders"
                    :key="folder.id"
                    type="button"
                    class="w-full text-left px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center justify-between font-normal cursor-pointer"
                    @click="toggleFolderStock(folder.id)"
                  >
                    <span class="text-gray-700 dark:text-gray-200 truncate pr-2">
                      {{ folder.name }}
                    </span>
                    <span v-if="inFolders.includes(folder.id)" class="text-blue-500 shrink-0">✓</span>
                  </button>
                </div>
              </template>
            </div>
          </div>
        </div>
        <div class="shrink-0">
          <ThemeToggle />
        </div>
      </div>
    </nav>

    <main class="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
      <!-- 所屬概念題材標籤 -->
      <div
        v-if="ticker?.concepts && ticker.concepts.length > 0"
        class="mb-3 sm:mb-4 flex items-center gap-1.5 sm:gap-2 overflow-x-auto sm:overflow-visible sm:flex-wrap pb-1 sm:pb-0 scrollbar-hide"
      >
        <span class="text-[11px] sm:text-xs font-medium text-gray-400 dark:text-gray-500 mr-0.5 shrink-0">
          概念題材：
        </span>
        <RouterLink
          v-for="c in ticker.concepts"
          :key="c.id"
          :to="`/concepts/${encodeURIComponent(c.id)}`"
          :title="c.detail || c.name"
          :class="[
            'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-medium border transition-colors whitespace-nowrap shrink-0',
            c.kind === 'theme'
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60 dark:hover:bg-indigo-900/50'
              : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700 dark:hover:bg-gray-700',
          ]"
        >
          <span>#{{ c.name }}</span>
        </RouterLink>
      </div>

      <!-- K-Line Chart Controls -->
      <div class="bg-white dark:bg-gray-800 p-3 sm:p-4 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 mb-4 sm:mb-6 flex flex-wrap gap-3 sm:gap-4 items-center justify-between">
        <div class="flex items-center gap-1.5 sm:gap-2 bg-gray-100 dark:bg-gray-700 p-1 rounded-lg">
          <button
            v-for="t in TIMEFRAMES"
            :key="t"
            type="button"
            :class="[
              'px-3 sm:px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-all cursor-pointer',
              timeframe === t
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200',
            ]"
            @click="timeframe = t"
          >
            {{ t === 'D' ? '日線' : t === 'W' ? '週線' : '月線' }}
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2 w-full sm:w-auto">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <label class="flex items-center gap-1.5 text-xs sm:text-sm cursor-pointer dark:text-gray-300 font-medium">
              <input
                v-model="isAdjusted"
                type="checkbox"
                class="rounded text-purple-600"
              />
              還原K線
            </label>
            <div class="hidden sm:block h-4 w-px bg-gray-300 dark:bg-gray-600 mx-1" />
            <label
              v-for="item in INDICATOR_TOGGLES"
              :key="item.key"
              :title="item.key === 'instCost' && timeframe !== 'D' ? '外投成本線僅支援日線顯示' : undefined"
              :class="[
                'flex items-center gap-1.5 text-xs sm:text-sm dark:text-gray-300',
                item.key === 'instCost' && timeframe !== 'D'
                  ? 'opacity-45 cursor-not-allowed'
                  : 'cursor-pointer',
              ]"
            >
              <input
                type="checkbox"
                :checked="indicators[item.key]"
                :disabled="item.key === 'instCost' && timeframe !== 'D'"
                class="rounded text-blue-600"
                @change="toggleIndicator(item.key, ($event.target as HTMLInputElement).checked)"
              />
              {{ item.label }}
            </label>
          </div>
        </div>
      </div>

      <!-- 啟動／加碼持倉中：顯示下一期平倉價量條件 -->
      <div
        v-if="signalBundle.exitHint"
        :class="[
          'mb-4 sm:mb-6 p-3.5 sm:p-4 rounded-2xl border shadow-xs text-xs transition-colors',
          signalBundle.exitHint.urgency === 'watch'
            ? 'bg-amber-50/85 dark:bg-amber-950/35 border-amber-300 dark:border-amber-700/80'
            : 'bg-orange-50/50 dark:bg-orange-950/20 border-orange-200/80 dark:border-orange-900/50',
        ]"
      >
        <div class="flex flex-wrap items-center gap-2 mb-2">
          <ShieldAlert
            :size="16"
            :class="
              signalBundle.exitHint.urgency === 'watch'
                ? 'text-amber-600 dark:text-amber-400 shrink-0'
                : 'text-orange-500 shrink-0'
            "
          />
          <span class="font-bold text-gray-900 dark:text-gray-100">
            {{ timeframe === 'W' ? '下週' : timeframe === 'M' ? '下月' : '明日' }}平倉條件預告
          </span>
          <span class="px-2 py-0.5 rounded-md bg-orange-500/15 text-orange-700 dark:text-orange-300 font-semibold">
            {{ signalBundle.exitHint.positionLabel }}
          </span>
          <span class="text-[11px] text-gray-500 dark:text-gray-400">
            ({{ signalBundle.exitHint.stageLabel }}，滿足任一條件即觸發平倉)
          </span>
        </div>
        <div class="flex flex-wrap gap-2">
          <div
            v-for="(cond, idx) in signalBundle.exitHint.conditions"
            :key="idx"
            :class="[
              'inline-flex items-baseline gap-1.5 px-2.5 py-1.5 rounded-xl border leading-snug',
              cond.highlight
                ? 'bg-red-50/90 dark:bg-red-950/45 border-red-200 dark:border-red-800/70 text-red-700 dark:text-red-300 font-semibold'
                : 'bg-white/80 dark:bg-gray-800/75 border-gray-200/80 dark:border-gray-700/80 text-gray-700 dark:text-gray-200',
            ]"
          >
            <span class="font-bold shrink-0">{{ cond.label }}：</span>
            <span class="tabular-nums">{{ cond.detail }}</span>
          </div>
        </div>
      </div>

      <!-- 月 K 專屬策略狀態卡 -->
      <div
        v-if="timeframe === 'M' && signalBundle.monthlyMacdState"
        class="mb-4 px-4 py-3 rounded-2xl border bg-pink-50/60 dark:bg-pink-950/20 border-pink-200/80 dark:border-pink-900/50 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-2 py-0.5 rounded-md font-bold bg-pink-100 text-pink-700 dark:bg-pink-900/50 dark:text-pink-300">
            月K MACD 策略
          </span>
          <span
            v-if="signalBundle.monthlyMacdState.status === 'flat'"
            class="text-gray-600 dark:text-gray-300"
          >
            目前空手（進場：連綠 ≥ 3 月後第一根小紅柱 0~20% 且站上 12 月線；出場：50% 紅柱縮 1 根 ＋ 50% 等月紅柱翻綠）
          </span>
          <span v-else class="font-semibold text-gray-800 dark:text-gray-100">
            {{
              signalBundle.monthlyMacdState.status === 'holding'
                ? `波段持倉中 (100%) · ${signalBundle.monthlyMacdState.entryDate?.slice(0, 7)} 進場`
                : '已減碼 50%（不補倉）· 剩餘 50% 等待月紅柱翻綠清倉'
            }}
          </span>
        </div>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600 dark:text-gray-300 tabular-nums">
          <span v-if="signalBundle.monthlyMacdState.entryLow !== undefined">
            防守低點
            <strong class="text-red-600 dark:text-red-400">
              {{ signalBundle.monthlyMacdState.entryLow.toFixed(2) }}
            </strong>
          </span>
          <span
            v-if="
              signalBundle.monthlyMacdState.ma12 !== null &&
                signalBundle.monthlyMacdState.ma12 !== undefined
            "
          >
            12月線
            <strong class="text-indigo-600 dark:text-indigo-400">
              {{ signalBundle.monthlyMacdState.ma12.toFixed(2) }}
            </strong>
          </span>
          <span
            v-if="
              signalBundle.monthlyMacdState.ma5 !== null &&
                signalBundle.monthlyMacdState.ma5 !== undefined
            "
          >
            5月線
            <strong class="text-amber-600 dark:text-amber-400">
              {{ signalBundle.monthlyMacdState.ma5.toFixed(2) }}
            </strong>
          </span>
          <span
            v-if="
              signalBundle.monthlyMacdState.currentHist !== null &&
                signalBundle.monthlyMacdState.currentHist !== undefined
            "
          >
            月MACD柱
            <strong
              :class="
                signalBundle.monthlyMacdState.currentHist > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              "
            >
              {{ signalBundle.monthlyMacdState.currentHist > 0 ? '+' : '' }}{{ signalBundle.monthlyMacdState.currentHist.toFixed(2) }}
            </strong>
          </span>
        </div>
      </div>

      <div class="bg-white dark:bg-gray-800 p-2.5 sm:p-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-6 sm:mb-8">
        <KLineChart
          :data="displayCandles"
          :institutional="timeframe === 'D' ? displayInstitutional : undefined"
          :indicators="indicators"
          :markers="signalBundle.markers"
          :initial-visible-bars="initialVisibleBars"
        />
      </div>

      <!-- 概念題材與產業定位說明 -->
      <StockConceptsSection
        v-if="ticker?.concepts && ticker.concepts.length > 0"
        :concepts="ticker.concepts"
      />

      <!-- 籌碼潔淨度 + 三大法人 + 融資融券 -->
      <StockChipsSection
        :chip-cleanliness="chipCleanliness"
        :chip-loading="chipLoading"
        :institutional="institutional"
        :margin="margin"
        :margin-loading="marginLoading"
      />

      <!-- 基本面與財務分析 -->
      <StockFinancialsSection
        :financials="financials"
        :fin-loading="finLoading"
        :latest-close="latestClose"
      />
    </main>
  </div>
</template>
