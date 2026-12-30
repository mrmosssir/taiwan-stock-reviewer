<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Sparkles,
  Trophy,
  Users,
  ShieldCheck,
  CalendarCheck,
  RefreshCw,
  BookOpen,
  Layout,
  AlertCircle,
} from '@lucide/vue';
import AppShell from '../components/AppShell.vue';
import StockRow from '../components/StockRow.vue';
import MonthlyMacdGuideModal from '../components/MonthlyMacdGuideModal.vue';
import {
  fetchLatestPicks,
  fetchInstRankings,
  fetchMajorHolderRankings,
  fetchChipCleanlinessRankings,
  fetchMonthlyMacdPicks,
  fetchTickers,
  type StockTicker,
  type InstRankingsResponse,
  type InstCostRankingItem,
  type MajorHolderRankingsResponse,
  type MajorHolderRankingItem,
  type ChipCleanlinessRankingsResponse,
  type ChipCleanlinessItem,
  type MonthlyMacdPicksResponse,
  type MonthlyMacdPickItem,
} from '../api';
import { getPageCache, setPageCache, useScrollRestoration } from '../composables/useNavigation';

type RankingTabKey =
  | 'daily_picks'
  | 'inst_rankings'
  | 'major_holder_rankings'
  | 'chip_cleanliness'
  | 'monthly_macd_picks';

const VALID_TABS: RankingTabKey[] = [
  'daily_picks',
  'inst_rankings',
  'major_holder_rankings',
  'chip_cleanliness',
  'monthly_macd_picks',
];

const CACHE_KEY_PREFIX = 'rankings_page:';
const TICKERS_CACHE_KEY = 'watchlist_tickers_map';

const route = useRoute();
const router = useRouter();

const activeTab = computed<RankingTabKey>(() => {
  const raw = typeof route.query.tab === 'string' ? (route.query.tab as RankingTabKey) : null;
  return raw && VALID_TABS.includes(raw) ? raw : 'daily_picks';
});

const setActiveTab = (tab: RankingTabKey) => {
  void router.replace({ query: tab === 'daily_picks' ? {} : { tab } });
};

const dailyPicks = ref<string[]>(
  getPageCache<string[]>(`${CACHE_KEY_PREFIX}daily_picks`) || []
);
const isLoadingPicks = ref(false);

const instRankings = ref<InstRankingsResponse>(
  getPageCache<InstRankingsResponse>(`${CACHE_KEY_PREFIX}inst_rankings`) || {
    date: '',
    top1d: [],
    top6d: [],
    top12d: [],
  }
);
const instPeriod = ref<'1d' | '6d' | '12d'>('1d');
const isLoadingInst = ref(false);

const majorHolderRankings = ref<MajorHolderRankingsResponse>(
  getPageCache<MajorHolderRankingsResponse>(`${CACHE_KEY_PREFIX}major_holder_rankings`) || {
    latestDate: '',
    prevDate: '',
    count: 0,
    data: [],
  }
);
const isLoadingMajorHolders = ref(false);

const chipCleanlinessRankings = ref<ChipCleanlinessRankingsResponse>(
  getPageCache<ChipCleanlinessRankingsResponse>(`${CACHE_KEY_PREFIX}chip_cleanliness`) || {
    tdccDate: '',
    tdccPrevDate: '',
    marginDate: '',
    marginPrevDate: '',
    cleanTop: [],
    alertTop: [],
  }
);
const chipCleanlinessMode = ref<'clean' | 'alert'>('clean');
const isLoadingChipCleanliness = ref(false);

const monthlyMacdPicks = ref<MonthlyMacdPicksResponse>(
  getPageCache<MonthlyMacdPicksResponse>(`${CACHE_KEY_PREFIX}monthly_macd_picks`) || {
    scanMonth: '',
    scanDate: '',
    count: 0,
    data: [],
  }
);
const isLoadingMonthlyMacd = ref(false);
const showMonthlyMacdGuide = ref(false);

const tickersMap = ref<Record<string, StockTicker>>(
  getPageCache<Record<string, StockTicker>>(TICKERS_CACHE_KEY) || {}
);
const isRefreshingTickers = ref(false);
const errorMsg = ref<string | null>(null);
const tabsScrollRef = ref<HTMLDivElement | null>(null);

const handleWheel = (e: WheelEvent) => {
  const el = tabsScrollRef.value;
  if (!el || el.scrollWidth <= el.clientWidth) return;
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
    e.preventDefault();
    el.scrollLeft += e.deltaY;
  }
};

onMounted(() => {
  tabsScrollRef.value?.addEventListener('wheel', handleWheel, { passive: false });
});

onBeforeUnmount(() => {
  tabsScrollRef.value?.removeEventListener('wheel', handleWheel);
});

const loadTab = async (tab: RankingTabKey, forceRefresh = false) => {
  errorMsg.value = null;
  if (tab === 'daily_picks') {
    if (!forceRefresh && getPageCache<string[]>(`${CACHE_KEY_PREFIX}daily_picks`)) return;
    isLoadingPicks.value = true;
    try {
      const picks = await fetchLatestPicks();
      const symbols = picks.map((p) => p.symbol);
      dailyPicks.value = symbols;
      setPageCache(`${CACHE_KEY_PREFIX}daily_picks`, symbols);
    } catch {
      errorMsg.value = '無法載入每日推薦名單，請重試';
    } finally {
      isLoadingPicks.value = false;
    }
    return;
  }

  if (tab === 'inst_rankings') {
    if (!forceRefresh && getPageCache<InstRankingsResponse>(`${CACHE_KEY_PREFIX}inst_rankings`)) return;
    isLoadingInst.value = true;
    try {
      const res = await fetchInstRankings();
      instRankings.value = res;
      setPageCache(`${CACHE_KEY_PREFIX}inst_rankings`, res);
    } catch {
      errorMsg.value = '無法載入外投成本排行，請重試';
    } finally {
      isLoadingInst.value = false;
    }
    return;
  }

  if (tab === 'major_holder_rankings') {
    if (
      !forceRefresh &&
      getPageCache<MajorHolderRankingsResponse>(`${CACHE_KEY_PREFIX}major_holder_rankings`)
    ) {
      return;
    }
    isLoadingMajorHolders.value = true;
    try {
      const res = await fetchMajorHolderRankings(20);
      majorHolderRankings.value = res;
      setPageCache(`${CACHE_KEY_PREFIX}major_holder_rankings`, res);
    } catch {
      errorMsg.value = '無法載入 400 張大戶排行，請重試';
    } finally {
      isLoadingMajorHolders.value = false;
    }
    return;
  }

  if (tab === 'chip_cleanliness') {
    if (
      !forceRefresh &&
      getPageCache<ChipCleanlinessRankingsResponse>(`${CACHE_KEY_PREFIX}chip_cleanliness`)
    ) {
      return;
    }
    isLoadingChipCleanliness.value = true;
    try {
      const res = await fetchChipCleanlinessRankings(20);
      chipCleanlinessRankings.value = res;
      setPageCache(`${CACHE_KEY_PREFIX}chip_cleanliness`, res);
    } catch {
      errorMsg.value = '無法載入籌碼潔淨度排行，請重試';
    } finally {
      isLoadingChipCleanliness.value = false;
    }
    return;
  }

  if (tab === 'monthly_macd_picks') {
    if (
      !forceRefresh &&
      getPageCache<MonthlyMacdPicksResponse>(`${CACHE_KEY_PREFIX}monthly_macd_picks`)
    ) {
      return;
    }
    isLoadingMonthlyMacd.value = true;
    try {
      const res = await fetchMonthlyMacdPicks();
      monthlyMacdPicks.value = res;
      setPageCache(`${CACHE_KEY_PREFIX}monthly_macd_picks`, res);
    } catch {
      errorMsg.value = '無法載入月 K MACD 選股清單，請重試';
    } finally {
      isLoadingMonthlyMacd.value = false;
    }
  }
};

watch(
  activeTab,
  (tab) => {
    void loadTab(tab, false);
  },
  { immediate: true }
);

const activeInstList = computed<InstCostRankingItem[]>(() =>
  instPeriod.value === '1d'
    ? instRankings.value.top1d
    : instPeriod.value === '6d'
      ? instRankings.value.top6d
      : instRankings.value.top12d
);

const activeChipList = computed<ChipCleanlinessItem[]>(() =>
  chipCleanlinessMode.value === 'clean'
    ? chipCleanlinessRankings.value.cleanTop
    : chipCleanlinessRankings.value.alertTop
);

const instRankingMap = computed(() => {
  const map: Record<string, InstCostRankingItem> = {};
  for (const item of activeInstList.value) map[item.symbol] = item;
  return map;
});

const majorHolderMap = computed(() => {
  const map: Record<string, MajorHolderRankingItem> = {};
  for (const item of majorHolderRankings.value.data) map[item.symbol] = item;
  return map;
});

const chipCleanlinessMap = computed(() => {
  const map: Record<string, ChipCleanlinessItem> = {};
  for (const item of activeChipList.value) map[item.symbol] = item;
  return map;
});

const monthlyMacdMap = computed(() => {
  const map: Record<string, MonthlyMacdPickItem> = {};
  for (const item of monthlyMacdPicks.value.data) map[item.symbol] = item;
  return map;
});

const currentStocks = computed(() => {
  if (activeTab.value === 'daily_picks') return dailyPicks.value;
  if (activeTab.value === 'inst_rankings') return activeInstList.value.map((i) => i.symbol);
  if (activeTab.value === 'major_holder_rankings')
    return majorHolderRankings.value.data.map((i) => i.symbol);
  if (activeTab.value === 'chip_cleanliness') return activeChipList.value.map((i) => i.symbol);
  return monthlyMacdPicks.value.data.map((i) => i.symbol);
});

const stocksKey = computed(() => currentStocks.value.join(','));

const loadBatchTickers = async (symbols: string[], forceRefresh = false) => {
  if (symbols.length === 0) return;
  const cached = getPageCache<Record<string, StockTicker>>(TICKERS_CACHE_KEY) || {};
  const toFetch = forceRefresh ? symbols : symbols.filter((s) => !cached[s]);
  if (toFetch.length === 0) {
    tickersMap.value = { ...cached, ...tickersMap.value };
    return;
  }

  isRefreshingTickers.value = true;
  try {
    const fresh = await fetchTickers(toFetch);
    const merged = { ...cached, ...tickersMap.value, ...fresh };
    setPageCache(TICKERS_CACHE_KEY, merged, 3 * 60 * 1000);
    tickersMap.value = merged;
  } catch (e) {
    console.error('Rankings batch ticker fetch error:', e);
  } finally {
    isRefreshingTickers.value = false;
  }
};

watch(
  stocksKey,
  (key) => {
    if (!key) return;
    void loadBatchTickers(key.split(','), false);
  },
  { immediate: true }
);

const isTabLoading = computed(
  () =>
    (activeTab.value === 'daily_picks' && isLoadingPicks.value) ||
    (activeTab.value === 'inst_rankings' && isLoadingInst.value) ||
    (activeTab.value === 'major_holder_rankings' && isLoadingMajorHolders.value) ||
    (activeTab.value === 'chip_cleanliness' && isLoadingChipCleanliness.value) ||
    (activeTab.value === 'monthly_macd_picks' && isLoadingMonthlyMacd.value)
);

useScrollRestoration(
  () => `rankings:${activeTab.value}`,
  () => !isTabLoading.value
);

const handleRefreshCurrent = () => {
  void loadTab(activeTab.value, true);
  if (currentStocks.value.length > 0) {
    void loadBatchTickers(currentStocks.value, true);
  }
};

const INST_PERIODS = ['1d', '6d', '12d'] as const;
</script>

<template>
  <AppShell active-nav="rankings" max-width-class="max-w-4xl">
    <main class="max-w-4xl mx-auto px-3 sm:px-4 py-5 sm:py-7">
      <header class="mb-5 sm:mb-6">
        <h1 class="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
          盤後量化選股與籌碼榜單
        </h1>
        <p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
          每日盤後自動掃描波段啟動、外投重倉成本、400 張大戶、籌碼潔淨度與月 K MACD 翻紅標的
        </p>
      </header>

      <!-- 5 大系統榜單切換列 -->
      <div
        ref="tabsScrollRef"
        class="flex items-center gap-2 mb-4 overflow-x-auto sm:overflow-visible sm:flex-wrap pb-2 sm:pb-0 scrollbar-thin-x"
      >
        <button
          type="button"
          :class="[
            'flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer',
            activeTab === 'daily_picks'
              ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border border-amber-200 dark:border-amber-800/50'
              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700',
          ]"
          @click="setActiveTab('daily_picks')"
        >
          <Sparkles :size="15" />
          每日推薦
        </button>

        <button
          type="button"
          :class="[
            'flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer',
            activeTab === 'inst_rankings'
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400 border border-rose-200 dark:border-rose-800/50'
              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700',
          ]"
          @click="setActiveTab('inst_rankings')"
        >
          <Trophy :size="15" />
          外投成本排行 (Top 20)
        </button>

        <button
          type="button"
          :class="[
            'flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer',
            activeTab === 'major_holder_rankings'
              ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 border border-violet-200 dark:border-violet-800/50'
              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700',
          ]"
          @click="setActiveTab('major_holder_rankings')"
        >
          <Users :size="15" />
          400張大戶增持 (Top 20)
        </button>

        <button
          type="button"
          :class="[
            'flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer',
            activeTab === 'chip_cleanliness'
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50'
              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700',
          ]"
          @click="setActiveTab('chip_cleanliness')"
        >
          <ShieldCheck :size="15" />
          籌碼潔淨度 (Top 20)
        </button>

        <button
          type="button"
          :class="[
            'flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer',
            activeTab === 'monthly_macd_picks'
              ? 'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300 border border-pink-200 dark:border-pink-800/50'
              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700',
          ]"
          @click="setActiveTab('monthly_macd_picks')"
        >
          <CalendarCheck :size="15" />
          月K翻紅 (MACD)
        </button>
      </div>

      <!-- 榜單內容主卡片 -->
      <div class="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
        <div
          v-if="activeTab === 'daily_picks'"
          class="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex flex-wrap items-center justify-between gap-3"
        >
          <div class="space-y-1">
            <span class="font-bold text-gray-900 dark:text-white text-sm">
              ✨ 最新交易日波段啟動選股（共 {{ dailyPicks.length }} 檔）
            </span>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              篩選當日觸發多方波段趨勢啟動訊號（評分 ≥ 60、量能與法人籌碼同步共振）之標的，依評分由高至低排序
            </p>
          </div>
          <button
            type="button"
            :disabled="isTabLoading || isRefreshingTickers"
            class="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs text-gray-600 dark:text-gray-300 disabled:opacity-50 shrink-0 cursor-pointer"
            title="重新整理每日推薦"
            @click="handleRefreshCurrent"
          >
            <RefreshCw :size="16" :class="isTabLoading || isRefreshingTickers ? 'animate-spin' : ''" />
          </button>
        </div>

        <div
          v-else-if="activeTab === 'inst_rankings'"
          class="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
        >
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-bold text-gray-900 dark:text-white text-sm">
                🏦 全市場「外資＋投信」投入成本佔總市值比 Top 20
              </span>
              <span v-if="instRankings.date" class="text-xs text-gray-400 dark:text-gray-500">
                (資料日期：{{ instRankings.date }})
              </span>
            </div>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              公式：期間外資與投信累積投入成本總金額 (買賣超股數 × 當日均價) ÷ 該檔股票總市值，由高往低取前 20 名
            </p>
          </div>

          <div class="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
            <div class="flex items-center gap-1 bg-gray-200/70 dark:bg-gray-700 p-1 rounded-lg text-xs font-semibold flex-1 sm:flex-none">
              <button
                v-for="p in INST_PERIODS"
                :key="p"
                type="button"
                :class="[
                  'flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-md transition-all whitespace-nowrap cursor-pointer',
                  instPeriod === p
                    ? 'bg-white dark:bg-gray-600 text-rose-600 dark:text-rose-400 shadow-xs'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
                ]"
                @click="instPeriod = p"
              >
                <span class="sm:hidden">{{ p === '1d' ? '1日佔比' : p === '6d' ? '6日佔比' : '12日佔比' }}</span>
                <span class="hidden sm:inline">{{ p === '1d' ? '1日佔比 Top 20' : p === '6d' ? '6日佔比 Top 20' : '12日佔比 Top 20' }}</span>
              </button>
            </div>

            <button
              type="button"
              class="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs text-gray-600 dark:text-gray-300 disabled:opacity-50 cursor-pointer"
              title="重新整理排行與報價"
              :disabled="isTabLoading || isRefreshingTickers"
              @click="handleRefreshCurrent"
            >
              <RefreshCw :size="16" :class="isTabLoading || isRefreshingTickers ? 'animate-spin' : ''" />
            </button>
          </div>
        </div>

        <div
          v-else-if="activeTab === 'major_holder_rankings'"
          class="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
        >
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-bold text-gray-900 dark:text-white text-sm">
                🐋 集保 400 張以上大戶週增持比例 Top 20
              </span>
              <span
                v-if="majorHolderRankings.latestDate && majorHolderRankings.prevDate"
                class="text-xs text-gray-400 dark:text-gray-500"
              >
                (基準日：{{ majorHolderRankings.prevDate }} → {{ majorHolderRankings.latestDate }})
              </span>
            </div>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              統計每週集保股權分散表 400 張以上級距持股佔比，依最新一週較上一週增加百分點由高至低取前 20 名（已排除近 5 日均量 &lt; 200 張個股）
            </p>
          </div>

          <button
            type="button"
            class="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs text-gray-600 dark:text-gray-300 disabled:opacity-50 shrink-0 cursor-pointer"
            title="重新整理大戶排行"
            :disabled="isTabLoading || isRefreshingTickers"
            @click="handleRefreshCurrent"
          >
            <RefreshCw :size="16" :class="isTabLoading || isRefreshingTickers ? 'animate-spin' : ''" />
          </button>
        </div>

        <div
          v-else-if="activeTab === 'chip_cleanliness'"
          class="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
        >
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-bold text-gray-900 dark:text-white text-sm">
                {{
                  chipCleanlinessMode === 'clean'
                    ? '🛡️ 全市場「籌碼潔淨度」0~100 評分 Top 20'
                    : '🚨 全市場「大戶偷烙跑 / 籌碼凌亂」警訊 Top 20'
                }}
              </span>
              <span v-if="chipCleanlinessRankings.tdccDate" class="text-xs text-gray-400 dark:text-gray-500">
                (集保：{{ chipCleanlinessRankings.tdccPrevDate }} → {{ chipCleanlinessRankings.tdccDate }}{{ chipCleanlinessRankings.marginDate ? `｜融資：${chipCleanlinessRankings.marginDate}` : '' }})
              </span>
            </div>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              綜合 400 張大戶集中與動向 (35分)、總股東人數清洗 (25分)、融資使用率與 5 日增減 (25分)、外投 6 日買賣超 (15分) 評分（已排除日均量 &lt; 200 張個股）
            </p>
          </div>

          <div class="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
            <div class="flex items-center gap-1 bg-gray-200/70 dark:bg-gray-700 p-1 rounded-lg text-xs font-semibold flex-1 sm:flex-none">
              <button
                type="button"
                :class="[
                  'flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-md transition-all whitespace-nowrap cursor-pointer',
                  chipCleanlinessMode === 'clean'
                    ? 'bg-white dark:bg-gray-600 text-emerald-600 dark:text-emerald-300 shadow-xs'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
                ]"
                @click="chipCleanlinessMode = 'clean'"
              >
                最乾淨 Top 20
              </button>
              <button
                type="button"
                :class="[
                  'flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-md transition-all whitespace-nowrap cursor-pointer',
                  chipCleanlinessMode === 'alert'
                    ? 'bg-white dark:bg-gray-600 text-red-600 dark:text-red-400 shadow-xs'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
                ]"
                @click="chipCleanlinessMode = 'alert'"
              >
                大戶烙跑 / 凌亂
              </button>
            </div>

            <button
              type="button"
              class="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs text-gray-600 dark:text-gray-300 disabled:opacity-50 shrink-0 cursor-pointer"
              title="重新整理籌碼潔淨度排行"
              :disabled="isTabLoading || isRefreshingTickers"
              @click="handleRefreshCurrent"
            >
              <RefreshCw :size="16" :class="isTabLoading || isRefreshingTickers ? 'animate-spin' : ''" />
            </button>
          </div>
        </div>

        <div
          v-else-if="activeTab === 'monthly_macd_picks'"
          class="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
        >
          <div class="space-y-1 flex-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-bold text-gray-900 dark:text-white text-sm">
                📅 月 K MACD 第一根小紅柱選股（共 {{ monthlyMacdPicks.count }} 檔）
              </span>
              <span v-if="monthlyMacdPicks.scanMonth" class="text-xs text-gray-400 dark:text-gray-500">
                (掃描月份：{{ monthlyMacdPicks.scanMonth }}｜更新日：{{ monthlyMacdPicks.scanDate }})
              </span>
            </div>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              連綠 ≥ 3 月後第一根小紅柱（0~20%、站上 12 月線、日均量 ≥ 200 張），依日均張數由高至低排序；出場採策略 G（50% 縮 1 根 ＋ 50% 翻綠）
            </p>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-3 py-2 bg-pink-50 dark:bg-pink-950/40 border border-pink-200 dark:border-pink-800/60 rounded-lg hover:bg-pink-100 dark:hover:bg-pink-900/50 transition-colors shadow-xs text-pink-700 dark:text-pink-300 text-xs font-semibold cursor-pointer"
              @click="showMonthlyMacdGuide = true"
            >
              <BookOpen :size="15" />
              <span>策略說明</span>
            </button>

            <button
              type="button"
              class="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs text-gray-600 dark:text-gray-300 disabled:opacity-50 shrink-0 cursor-pointer"
              title="重新整理月K翻紅清單"
              :disabled="isTabLoading || isRefreshingTickers"
              @click="handleRefreshCurrent"
            >
              <RefreshCw :size="16" :class="isTabLoading || isRefreshingTickers ? 'animate-spin' : ''" />
            </button>
          </div>
        </div>

        <div
          v-if="errorMsg"
          class="m-4 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300"
        >
          <div class="flex items-center gap-2">
            <AlertCircle :size="15" class="shrink-0" />
            <span>{{ errorMsg }}</span>
          </div>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold shrink-0 cursor-pointer"
            @click="handleRefreshCurrent"
          >
            重試
          </button>
        </div>

        <div class="flex flex-col">
          <div v-if="isTabLoading" class="p-12 text-center text-gray-400 dark:text-gray-500">
            <span class="inline-block w-8 h-8 border-4 border-gray-200 dark:border-gray-700 border-t-blue-500 rounded-full animate-spin mb-4" />
            <p class="text-sm">
              {{
                activeTab === 'inst_rankings'
                  ? '載入全市場外投成本佔市值 Top 20 中...'
                  : activeTab === 'major_holder_rankings'
                    ? '載入集保 400 張大戶週增持 Top 20 中...'
                    : activeTab === 'chip_cleanliness'
                      ? '載入全市場籌碼潔淨度 0~100 評分中...'
                      : activeTab === 'monthly_macd_picks'
                        ? '載入月 K MACD 翻紅選股清單中...'
                        : '載入每日波段啟動名單中...'
              }}
            </p>
          </div>

          <template v-else-if="currentStocks.length > 0">
            <StockRow
              v-for="(symbol, idx) in currentStocks"
              :key="`${activeTab}-${instPeriod}-${chipCleanlinessMode}-${symbol}`"
              :symbol="symbol"
              :ticker="tickersMap[symbol]"
              :loading="
                !tickersMap[symbol] &&
                  !instRankingMap[symbol] &&
                  !majorHolderMap[symbol] &&
                  !chipCleanlinessMap[symbol] &&
                  !monthlyMacdMap[symbol]
              "
              read-only
              :rank="activeTab === 'daily_picks' ? undefined : idx + 1"
              :inst-ranking="activeTab === 'inst_rankings' ? instRankingMap[symbol] : undefined"
              :active-inst-period="activeTab === 'inst_rankings' ? instPeriod : undefined"
              :major-holder-ranking="
                activeTab === 'major_holder_rankings' ? majorHolderMap[symbol] : undefined
              "
              :chip-cleanliness="
                activeTab === 'chip_cleanliness' ? chipCleanlinessMap[symbol] : undefined
              "
              :monthly-macd-pick="
                activeTab === 'monthly_macd_picks' ? monthlyMacdMap[symbol] : undefined
              "
            />
          </template>

          <div v-else class="p-12 text-center text-gray-400 dark:text-gray-500">
            <Layout :size="44" class="mx-auto mb-3 opacity-20" />
            <p class="text-sm">
              {{
                activeTab === 'daily_picks'
                  ? '目前沒有每日推薦資料'
                  : activeTab === 'inst_rankings'
                    ? '目前尚無外投成本排行資料'
                    : activeTab === 'major_holder_rankings'
                      ? majorHolderRankings.latestDate
                        ? `目前已記錄 ${majorHolderRankings.latestDate} 集保資料，需累積至少兩週才可計算週增減排行`
                        : '目前尚無集保 400 張大戶資料'
                      : activeTab === 'chip_cleanliness'
                        ? '目前尚無足夠的集保與融資資料可計算籌碼潔淨度排行'
                        : '尚未執行月 K MACD 掃描，或本月目前無符合條件之個股'
              }}
            </p>
          </div>
        </div>
      </div>
    </main>

    <MonthlyMacdGuideModal
      :is-open="showMonthlyMacdGuide"
      @close="showMonthlyMacdGuide = false"
    />
  </AppShell>
</template>
