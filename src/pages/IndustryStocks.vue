<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowLeft, AlertCircle, Flame, RefreshCw, TrendingDown, TrendingUp } from '@lucide/vue';
import ThemeToggle from '../components/ThemeToggle.vue';
import { fetchIndustryStocks, fetchConceptStocks, type ConceptStockItem } from '../api';
import {
  useSmartBack,
  useScrollRestoration,
  getPageCache,
  setPageCache,
} from '../composables/useNavigation';

interface CachedCategoryStocks {
  title: string;
  stocks: ConceptStockItem[];
  lastDate: string;
  activeCount: number;
}

const PAGE_SIZE = 30;
const TIER_LABELS: Record<string, string> = {
  upstream: '上游',
  midstream: '中游',
  downstream: '下游',
};

const route = useRoute();

const rawIndustry = computed(() =>
  typeof route.params.industry === 'string' ? route.params.industry : ''
);
const rawConceptId = computed(() =>
  typeof route.params.conceptId === 'string' ? route.params.conceptId : ''
);
const isConceptMode = computed(() => Boolean(rawConceptId.value));
const industry = computed(() => (rawIndustry.value ? decodeURIComponent(rawIndustry.value) : ''));
const conceptId = computed(() =>
  rawConceptId.value ? decodeURIComponent(rawConceptId.value) : ''
);
const cacheKey = computed(() =>
  isConceptMode.value
    ? `category_stocks:concept:${conceptId.value}`
    : `category_stocks:industry:${industry.value}`
);
const visibleCountKey = computed(() => `visible_count:${cacheKey.value}`);
const handleBack = useSmartBack(
  isConceptMode.value ? '/industries?tab=concepts' : '/industries'
);

const readInitialVisibleCount = (key: string) => {
  try {
    const saved = Number(sessionStorage.getItem(key));
    if (Number.isFinite(saved) && saved >= PAGE_SIZE) return saved;
  } catch {
    // 忽略錯誤
  }
  return PAGE_SIZE;
};

const title = ref('');
const stocks = ref<ConceptStockItem[]>([]);
const lastDate = ref('');
const activeCount = ref(0);
const visibleCount = ref(readInitialVisibleCount(visibleCountKey.value));
const isLoading = ref(true);
const error = ref<string | null>(null);
const sentinelRef = ref<HTMLDivElement | null>(null);

let observer: IntersectionObserver | null = null;
let rafLocked = false;

const loadStocks = async (forceRefresh = false) => {
  if (isConceptMode.value && !conceptId.value) return;
  if (!isConceptMode.value && !industry.value) return;

  const key = cacheKey.value;
  if (!forceRefresh) {
    const cached = getPageCache<CachedCategoryStocks>(key);
    if (cached) {
      title.value = cached.title;
      stocks.value = cached.stocks;
      lastDate.value = cached.lastDate;
      activeCount.value = cached.activeCount;
      error.value = null;
      isLoading.value = false;
      return;
    }
  }

  isLoading.value = true;
  error.value = null;
  if (forceRefresh) {
    visibleCount.value = PAGE_SIZE;
  }

  try {
    if (isConceptMode.value) {
      const res = await fetchConceptStocks(conceptId.value);
      const payload: CachedCategoryStocks = {
        title: res.name || conceptId.value,
        stocks: res.data,
        lastDate: res.lastDate,
        activeCount: res.activeCount,
      };
      setPageCache(key, payload);
      title.value = payload.title;
      stocks.value = payload.stocks;
      lastDate.value = payload.lastDate;
      activeCount.value = payload.activeCount;
    } else {
      const res = await fetchIndustryStocks(industry.value);
      const payload: CachedCategoryStocks = {
        title: industry.value,
        stocks: res.data,
        lastDate: res.lastDate,
        activeCount: res.activeCount,
      };
      setPageCache(key, payload);
      title.value = payload.title;
      stocks.value = payload.stocks;
      lastDate.value = payload.lastDate;
      activeCount.value = payload.activeCount;
    }
  } catch (e) {
    console.error('Failed to load category stocks:', e);
    error.value = '載入分類個股失敗，請稍後重試';
  } finally {
    isLoading.value = false;
  }
};

watch(
  cacheKey,
  (key) => {
    visibleCount.value = readInitialVisibleCount(`visible_count:${key}`);
    void loadStocks(false);
  },
  { immediate: true }
);

watch([visibleCountKey, visibleCount], ([key, count]) => {
  try {
    sessionStorage.setItem(key, String(count));
  } catch {
    // 忽略錯誤
  }
});

useScrollRestoration(cacheKey, () => !isLoading.value && stocks.value.length > 0);

const hasMore = computed(() => visibleCount.value < stocks.value.length);
const visibleStocks = computed(() => stocks.value.slice(0, visibleCount.value));

const setupObserver = () => {
  observer?.disconnect();
  observer = null;
  const sentinel = sentinelRef.value;
  if (!sentinel || !hasMore.value || isLoading.value) return;

  observer = new IntersectionObserver(
    (entries) => {
      if (!entries[0]?.isIntersecting || rafLocked) return;
      rafLocked = true;
      requestAnimationFrame(() => {
        visibleCount.value = Math.min(visibleCount.value + PAGE_SIZE, stocks.value.length);
        rafLocked = false;
      });
    },
    { rootMargin: '200px 0px' }
  );
  observer.observe(sentinel);
};

watch([sentinelRef, hasMore, isLoading, () => stocks.value.length], setupObserver);

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
});

const getTierLabel = (tier?: string | null) => (tier ? TIER_LABELS[tier] || tier : null);
</script>

<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 font-sans transition-colors duration-200 pb-12">
    <nav class="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-20">
      <div class="max-w-4xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            class="p-1.5 sm:p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 transition-colors shrink-0 cursor-pointer"
            title="返回上一頁"
            @click="handleBack"
          >
            <ArrowLeft :size="20" />
          </button>
          <div class="min-w-0">
            <h1 class="text-base sm:text-xl font-bold tracking-tight text-gray-900 dark:text-white truncate">
              {{ title || '個股列表' }}
            </h1>
            <div
              v-if="!isLoading && !error"
              class="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400"
            >
              <span>共 {{ stocks.length }} 檔</span>
              <span class="inline-flex items-center gap-0.5 text-orange-600 dark:text-orange-400 font-semibold">
                <Flame :size="11" class="fill-orange-500 text-orange-500" />
                啟動 {{ activeCount }} 檔
              </span>
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            :disabled="isLoading"
            title="重新整理"
            class="p-2 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 cursor-pointer"
            @click="loadStocks(true)"
          >
            <RefreshCw :size="15" :class="isLoading ? 'animate-spin' : ''" />
          </button>
          <ThemeToggle />
        </div>
      </div>
    </nav>

    <main class="max-w-4xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-3 sm:space-y-4">
      <div class="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 text-xs sm:text-sm font-semibold">
        <AlertCircle :size="16" class="shrink-0" />
        <span>
          此資料非即時報價，為最後一筆收盤紀錄{{ lastDate ? `（${lastDate}）` : '' }}
        </span>
      </div>

      <div class="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
        <div v-if="isLoading" class="divide-y divide-gray-100 dark:divide-gray-700">
          <div v-for="idx in 10" :key="idx" class="animate-pulse flex items-center justify-between p-4">
            <div class="flex items-center gap-3">
              <div class="w-12 h-5 bg-gray-200 dark:bg-gray-700 rounded" />
              <div class="w-20 h-5 bg-gray-200 dark:bg-gray-700 rounded" />
            </div>
            <div class="w-20 h-6 bg-gray-200 dark:bg-gray-700 rounded" />
          </div>
        </div>

        <div v-else-if="error" class="p-10 text-center space-y-3">
          <p class="text-sm text-red-500 font-medium">{{ error }}</p>
          <button
            type="button"
            class="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors cursor-pointer"
            @click="loadStocks(true)"
          >
            重新載入
          </button>
        </div>

        <div
          v-else-if="visibleStocks.length === 0"
          class="p-10 text-center text-sm text-gray-400 dark:text-gray-500"
        >
          此分類目前尚無個股資料
        </div>

        <template v-else>
          <div class="divide-y divide-gray-100 dark:divide-gray-700">
            <RouterLink
              v-for="item in visibleStocks"
              :key="item.symbol"
              :to="`/stock/${item.symbol}`"
              :class="[
                'flex items-start sm:items-center justify-between gap-3 p-3.5 sm:p-4 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors',
                item.isActive && 'bg-orange-50/35 dark:bg-orange-950/15',
              ]"
            >
              <div class="flex flex-col min-w-0 flex-1 gap-0.5">
                <div class="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
                  <span class="font-bold text-gray-900 dark:text-white shrink-0">
                    {{ item.symbol }}
                  </span>
                  <span class="text-sm font-medium text-gray-700 dark:text-gray-300 truncate">
                    {{ item.name }}
                  </span>
                  <span
                    v-if="item.isActive"
                    :title="item.signalDate ? `波段啟動中（啟動日 ${item.signalDate}）` : '波段啟動中'"
                    class="inline-flex items-center shrink-0"
                  >
                    <Flame :size="15" class="text-orange-500 fill-orange-500" />
                  </span>
                  <span
                    v-if="isConceptMode && getTierLabel(item.tier)"
                    class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300 shrink-0"
                  >
                    {{ getTierLabel(item.tier) }}
                  </span>
                  <span
                    v-if="isConceptMode && item.stageRole === 'primary'"
                    class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 shrink-0"
                  >
                    主力
                  </span>
                </div>
                <span class="text-[11px] text-gray-400 dark:text-gray-500">
                  {{ item.type === 'tpex' ? '上櫃' : item.type === 'twse' ? '上市' : item.type }}{{ isConceptMode && item.industry ? ` · ${item.industry}` : '' }}{{ item.isActive && item.signalDate ? ` · 啟動日 ${item.signalDate}` : '' }}
                </span>
                <p
                  v-if="isConceptMode && item.detail"
                  class="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mt-0.5 leading-relaxed"
                >
                  {{ item.detail }}
                </p>
              </div>

              <div class="flex flex-col items-end shrink-0 min-w-[82px]">
                <span
                  :class="[
                    'text-base sm:text-lg font-semibold',
                    item.lastClose !== null && item.lastClose > 0 && (item.lastChange ?? 0) > 0 && 'text-red-600 dark:text-red-400',
                    item.lastClose !== null && item.lastClose > 0 && (item.lastChange ?? 0) < 0 && 'text-green-600 dark:text-green-400',
                    !(item.lastClose !== null && item.lastClose > 0 && (item.lastChange ?? 0) !== 0) && 'text-gray-900 dark:text-white',
                  ]"
                >
                  {{ item.lastClose !== null && item.lastClose > 0 ? item.lastClose.toFixed(2) : '-' }}
                </span>
                <div
                  :class="[
                    'flex items-center text-[11px] sm:text-xs font-medium whitespace-nowrap',
                    item.lastClose !== null && item.lastClose > 0 && (item.lastChange ?? 0) > 0 && 'text-red-600 dark:text-red-400',
                    item.lastClose !== null && item.lastClose > 0 && (item.lastChange ?? 0) < 0 && 'text-green-600 dark:text-green-400',
                    !(item.lastClose !== null && item.lastClose > 0 && (item.lastChange ?? 0) !== 0) && 'text-gray-500 dark:text-gray-400',
                  ]"
                >
                  <TrendingUp
                    v-if="item.lastClose !== null && item.lastClose > 0 && (item.lastChange ?? 0) > 0"
                    :size="12"
                    class="mr-0.5 shrink-0"
                  />
                  <TrendingDown
                    v-if="item.lastClose !== null && item.lastClose > 0 && (item.lastChange ?? 0) < 0"
                    :size="12"
                    class="mr-0.5 shrink-0"
                  />
                  <span>
                    {{
                      item.lastClose !== null && item.lastClose > 0
                        ? `${(item.lastChange ?? 0) > 0 ? '+' : ''}${(item.lastChange ?? 0).toFixed(2)} (${(item.lastChangePct ?? 0) > 0 ? '+' : ''}${(item.lastChangePct ?? 0).toFixed(2)}%)`
                        : '-'
                    }}
                  </span>
                </div>
              </div>
            </RouterLink>
          </div>

          <div ref="sentinelRef" class="py-4 text-center text-xs text-gray-400 dark:text-gray-500">
            {{
              hasMore
                ? `下滑載入更多（已顯示 ${visibleStocks.length} / ${stocks.length} 檔）...`
                : `已顯示全部 ${stocks.length} 檔個股`
            }}
          </div>
        </template>
      </div>
    </main>
  </div>
</template>
