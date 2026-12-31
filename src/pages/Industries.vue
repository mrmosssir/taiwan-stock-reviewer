<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Flame, LayoutGrid, RefreshCw, Search, Snowflake, Sparkles, Sun } from '@lucide/vue';
import AppShell from '../components/AppShell.vue';
import {
  fetchIndustries,
  fetchConcepts,
  type IndustryCategoryItem,
  type ConceptCategoryItem,
} from '../api';
import { useScrollRestoration, getPageCache, setPageCache } from '../composables/useNavigation';

interface CachedIndustriesData {
  industries: IndustryCategoryItem[];
  date: string;
}

interface CachedConceptsData {
  concepts: ConceptCategoryItem[];
  date: string;
}

const INDUSTRIES_CACHE_KEY = 'industries_overview';
const CONCEPTS_CACHE_KEY = 'concepts_overview';

type TabKey = 'industries' | 'concepts';
type SortKey = 'active' | 'flow' | 'change';
type ConceptKindFilter = 'all' | 'theme' | 'chain';

const route = useRoute();
const router = useRouter();

const initialTab: TabKey = route.query.tab === 'concepts' ? 'concepts' : 'industries';
const rawSort = typeof route.query.sort === 'string' ? route.query.sort : '';
const initialSort: SortKey = rawSort === 'change' || rawSort === 'flow' ? rawSort : 'active';
const rawKind = typeof route.query.kind === 'string' ? route.query.kind : '';
const initialKind: ConceptKindFilter =
  rawKind === 'theme' || rawKind === 'chain' ? rawKind : 'all';
const initialKeyword = typeof route.query.q === 'string' ? route.query.q : '';

const cachedIndustries = getPageCache<CachedIndustriesData>(INDUSTRIES_CACHE_KEY);
const cachedConcepts = getPageCache<CachedConceptsData>(CONCEPTS_CACHE_KEY);

const activeTab = ref<TabKey>(initialTab);
const industries = ref<IndustryCategoryItem[]>(cachedIndustries?.industries || []);
const concepts = ref<ConceptCategoryItem[]>(cachedConcepts?.concepts || []);
const industryDate = ref<string>(cachedIndustries?.date || '');
const conceptDate = ref<string>(cachedConcepts?.date || '');
const isLoadingIndustries = ref<boolean>(!cachedIndustries);
const isLoadingConcepts = ref<boolean>(false);
const conceptsLoaded = ref<boolean>(Boolean(cachedConcepts));
const error = ref<string | null>(null);
const sortBy = ref<SortKey>(initialSort);
const conceptKind = ref<ConceptKindFilter>(initialKind);
const keyword = ref<string>(initialKeyword);

const syncQueryParams = (next: {
  tab: TabKey;
  sort: SortKey;
  kind: ConceptKindFilter;
  q: string;
}) => {
  const query: Record<string, string> = {};
  if (next.tab === 'concepts') query.tab = 'concepts';
  if (next.sort !== 'active') query.sort = next.sort;
  if (next.tab === 'concepts' && next.kind !== 'all') query.kind = next.kind;
  if (next.q.trim()) query.q = next.q;
  void router.replace({ query });
};

const loadIndustries = async (forceRefresh = false) => {
  if (!forceRefresh) {
    const cached = getPageCache<CachedIndustriesData>(INDUSTRIES_CACHE_KEY);
    if (cached) {
      industries.value = cached.industries;
      industryDate.value = cached.date;
      isLoadingIndustries.value = false;
      return;
    }
  }

  isLoadingIndustries.value = true;
  error.value = null;
  try {
    const res = await fetchIndustries();
    setPageCache<CachedIndustriesData>(INDUSTRIES_CACHE_KEY, {
      industries: res.industries,
      date: res.date,
    });
    industries.value = res.industries;
    industryDate.value = res.date;
  } catch (e: unknown) {
    console.error('Failed to load industries:', e);
    error.value = '無法載入產業分類資料，請稍後重試';
  } finally {
    isLoadingIndustries.value = false;
  }
};

const loadConcepts = async (forceRefresh = false) => {
  if (!forceRefresh) {
    const cached = getPageCache<CachedConceptsData>(CONCEPTS_CACHE_KEY);
    if (cached) {
      concepts.value = cached.concepts;
      conceptDate.value = cached.date;
      conceptsLoaded.value = true;
      isLoadingConcepts.value = false;
      return;
    }
  }

  isLoadingConcepts.value = true;
  error.value = null;
  try {
    const res = await fetchConcepts();
    setPageCache<CachedConceptsData>(CONCEPTS_CACHE_KEY, {
      concepts: res.concepts,
      date: res.date,
    });
    concepts.value = res.concepts;
    conceptDate.value = res.date;
    conceptsLoaded.value = true;
  } catch (e: unknown) {
    console.error('Failed to load concepts:', e);
    error.value = '無法載入概念題材資料，請稍後重試';
  } finally {
    isLoadingConcepts.value = false;
  }
};

onMounted(() => {
  void loadIndustries(false);
});

watch(
  [activeTab, conceptsLoaded],
  ([tab, loaded]) => {
    if (tab === 'concepts' && !loaded) {
      void loadConcepts(false);
    }
  },
  { immediate: true }
);

const handleTabChange = (tab: TabKey) => {
  activeTab.value = tab;
  keyword.value = '';
  error.value = null;
  syncQueryParams({ tab, sort: sortBy.value, kind: conceptKind.value, q: '' });
};

const handleSortChange = (nextSort: SortKey) => {
  sortBy.value = nextSort;
  syncQueryParams({
    tab: activeTab.value,
    sort: nextSort,
    kind: conceptKind.value,
    q: keyword.value,
  });
};

const handleConceptKindChange = (nextKind: ConceptKindFilter) => {
  conceptKind.value = nextKind;
  syncQueryParams({
    tab: activeTab.value,
    sort: sortBy.value,
    kind: nextKind,
    q: keyword.value,
  });
};

const handleKeywordInput = (e: Event) => {
  const nextQ = (e.target as HTMLInputElement).value;
  keyword.value = nextQ;
  syncQueryParams({
    tab: activeTab.value,
    sort: sortBy.value,
    kind: conceptKind.value,
    q: nextQ,
  });
};

const handleRefresh = () => {
  if (activeTab.value === 'concepts') {
    void loadConcepts(true);
  } else {
    void loadIndustries(true);
  }
};

const isLoading = computed(() =>
  activeTab.value === 'concepts' ? isLoadingConcepts.value : isLoadingIndustries.value
);
const dataDate = computed(() =>
  activeTab.value === 'concepts' ? conceptDate.value : industryDate.value
);

useScrollRestoration(
  () => `industries:${activeTab.value}`,
  () =>
    !isLoading.value &&
    (activeTab.value === 'concepts' ? concepts.value.length > 0 : industries.value.length > 0)
);

const totalActiveCount = computed(() =>
  industries.value.reduce((sum, item) => sum + item.activeCount, 0)
);

const conceptKindCounts = computed(() => {
  let theme = 0;
  let chain = 0;
  for (const c of concepts.value) {
    if (c.kind === 'chain') chain++;
    else theme++;
  }
  return { all: concepts.value.length, theme, chain };
});

const displayedIndustries = computed(() => {
  const q = keyword.value.trim().toLowerCase();
  const filtered = q
    ? industries.value.filter((i) => i.industry.toLowerCase().includes(q))
    : industries.value;

  return [...filtered].sort((a, b) => {
    if (sortBy.value === 'flow') {
      return b.flowScore - a.flowScore || b.activeCount - a.activeCount;
    }
    if (sortBy.value === 'change') {
      return b.avgChangePct - a.avgChangePct || b.activeCount - a.activeCount;
    }
    return (
      b.activeCount - a.activeCount ||
      b.flowScore - a.flowScore ||
      a.industry.localeCompare(b.industry)
    );
  });
});

const displayedConcepts = computed(() => {
  const q = keyword.value.trim().toLowerCase();
  const filtered = concepts.value.filter((c) => {
    if (conceptKind.value !== 'all' && c.kind !== conceptKind.value) return false;
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.nameEn.toLowerCase().includes(q);
  });

  return [...filtered].sort((a, b) => {
    if (sortBy.value === 'flow') {
      return (b.flowScore ?? 0) - (a.flowScore ?? 0) || b.activeCount - a.activeCount;
    }
    if (sortBy.value === 'change') {
      return b.avgChangePct - a.avgChangePct || b.activeCount - a.activeCount;
    }
    return (
      b.activeCount - a.activeCount ||
      (b.flowScore ?? 0) - (a.flowScore ?? 0) ||
      b.avgChangePct - a.avgChangePct ||
      a.name.localeCompare(b.name)
    );
  });
});

const SORT_OPTIONS: { id: SortKey; label: string }[] = [
  { id: 'active', label: '啟動股數' },
  { id: 'flow', label: '資金強弱' },
  { id: 'change', label: '平均漲跌' },
];

const conceptFilterOptions = computed(() => [
  { id: 'all' as const, label: `全部 (${conceptKindCounts.value.all})` },
  { id: 'theme' as const, label: `熱門概念 (${conceptKindCounts.value.theme})` },
  { id: 'chain' as const, label: `產業鏈 (${conceptKindCounts.value.chain})` },
]);
</script>

<template>
  <AppShell active-nav="industries" max-width-class="max-w-6xl">
    <main class="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
          <LayoutGrid :size="20" :stroke-width="2.5" class="shrink-0" />
          <h1 class="text-lg sm:text-xl font-bold tracking-tight text-gray-900 dark:text-white">
            分類選股
          </h1>
        </div>
        <button
          type="button"
          :disabled="isLoading"
          title="重新整理"
          class="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
          @click="handleRefresh"
        >
          <RefreshCw :size="14" :class="isLoading ? 'animate-spin' : ''" />
          <span>重新整理</span>
        </button>
      </div>

      <!-- 主分頁切換：官方產業 vs 概念題材 -->
      <div class="flex items-center gap-2">
        <button
          type="button"
          :class="[
            'flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer border',
            activeTab === 'industries'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700',
          ]"
          @click="handleTabChange('industries')"
        >
          <LayoutGrid :size="15" />
          <span>官方產業</span>
        </button>
        <button
          type="button"
          :class="[
            'flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer border',
            activeTab === 'concepts'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700',
          ]"
          @click="handleTabChange('concepts')"
        >
          <Sparkles :size="15" />
          <span>概念題材</span>
        </button>
      </div>

      <!-- 圖例說明與統計摘要 -->
      <div class="bg-white dark:bg-gray-800 rounded-2xl p-3.5 sm:p-4 border border-gray-200 dark:border-gray-700 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          v-if="activeTab === 'industries'"
          class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-600 dark:text-gray-300"
        >
          <span class="inline-flex items-center gap-1 font-medium">
            <span class="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-500">
              <Sun :size="13" />
            </span>
            強勢資金湧入
          </span>
          <span class="inline-flex items-center gap-1 font-medium">
            <span class="inline-flex items-center justify-center w-5 h-5 rounded-full bg-sky-100 dark:bg-sky-900/50 text-sky-500">
              <Snowflake :size="13" />
            </span>
            弱勢資金流出
          </span>
          <span class="inline-flex items-center gap-1 font-medium">
            <Flame :size="14" class="text-orange-500 fill-orange-500" />
            全市場啟動中：<strong class="text-orange-600 dark:text-orange-400">{{ totalActiveCount }}</strong> 檔
          </span>
        </div>

        <div v-else class="flex flex-wrap items-center gap-2 text-xs">
          <button
            v-for="opt in conceptFilterOptions"
            :key="opt.id"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer border',
              conceptKind === opt.id
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60'
                : 'bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-700/50 dark:text-gray-400 dark:border-gray-700 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="handleConceptKindChange(opt.id)"
          >
            {{ opt.label }}
          </button>
        </div>

        <span v-if="dataDate" class="text-[11px] text-gray-400 dark:text-gray-500 shrink-0">
          收盤資料日期：{{ dataDate }}
        </span>
      </div>

      <!-- 搜尋與排序工具列 -->
      <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div class="relative flex-1 sm:max-w-xs">
          <Search :size="15" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            :value="keyword"
            :placeholder="activeTab === 'concepts' ? '搜尋概念股或產業鏈...' : '搜尋產業分類...'"
            class="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            @input="handleKeywordInput"
          />
        </div>

        <div class="flex items-center gap-1 bg-gray-200/70 dark:bg-gray-800 p-1 rounded-xl border border-gray-200/80 dark:border-gray-700 text-xs font-semibold self-start sm:self-auto">
          <button
            v-for="opt in SORT_OPTIONS"
            :key="opt.id"
            type="button"
            :class="[
              'px-3 py-1.5 rounded-lg transition-all cursor-pointer',
              sortBy === opt.id
                ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="handleSortChange(opt.id)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <!-- 分類按鈕網格 -->
      <div v-if="isLoading" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div
          v-for="i in 12"
          :key="i"
          class="h-28 rounded-2xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 animate-pulse p-4"
        />
      </div>

      <div
        v-else-if="error"
        class="bg-white dark:bg-gray-800 rounded-2xl p-10 text-center border border-red-200 dark:border-red-900/50 space-y-3"
      >
        <p class="text-sm text-red-500 font-medium">{{ error }}</p>
        <button
          type="button"
          class="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors cursor-pointer"
          @click="handleRefresh"
        >
          重新載入
        </button>
      </div>

      <template v-else-if="activeTab === 'industries'">
        <div
          v-if="displayedIndustries.length === 0"
          class="bg-white dark:bg-gray-800 rounded-2xl p-10 text-center text-sm text-gray-400 border border-gray-200 dark:border-gray-700"
        >
          找不到符合「{{ keyword }}」的產業分類
        </div>

        <div v-else class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <button
            v-for="item in displayedIndustries"
            :key="item.industry"
            type="button"
            :class="[
              'relative text-left rounded-2xl p-3.5 sm:p-4 bg-white dark:bg-gray-800 border transition-all cursor-pointer active:scale-[0.98] hover:shadow-md flex flex-col justify-between min-h-[108px] sm:min-h-[116px]',
              item.flowStatus === 'sun'
                ? 'border-amber-300/80 dark:border-amber-700/60 hover:border-amber-400'
                : item.flowStatus === 'snow'
                  ? 'border-sky-300/80 dark:border-sky-700/60 hover:border-sky-400'
                  : 'border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-600',
            ]"
            @click="router.push(`/industries/${encodeURIComponent(item.industry)}`)"
          >
            <span
              v-if="item.flowStatus === 'sun'"
              title="強勢資金湧入"
              class="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-500 flex items-center justify-center shadow-xs"
            >
              <Sun :size="16" :stroke-width="2.4" />
            </span>
            <span
              v-if="item.flowStatus === 'snow'"
              title="弱勢資金流出"
              class="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-sky-100 dark:bg-sky-900/50 text-sky-500 flex items-center justify-center shadow-xs"
            >
              <Snowflake :size="16" :stroke-width="2.4" />
            </span>

            <div :class="item.flowStatus === 'sun' || item.flowStatus === 'snow' ? 'pr-8' : 'pr-0'">
              <div class="font-bold text-sm sm:text-base text-gray-900 dark:text-white leading-snug line-clamp-2">
                {{ item.industry }}
              </div>
              <div class="flex items-center gap-2 mt-1 text-[11px] text-gray-400 dark:text-gray-500">
                <span>共 {{ item.totalCount }} 檔</span>
                <span
                  v-if="item.avgChangePct !== 0"
                  :class="[
                    'font-semibold',
                    item.avgChangePct > 0 && 'text-red-500',
                    item.avgChangePct < 0 && 'text-emerald-500',
                  ]"
                >
                  {{ item.avgChangePct > 0 ? '+' : '' }}{{ item.avgChangePct.toFixed(2) }}%
                </span>
              </div>
            </div>

            <div class="mt-3 flex items-center">
              <span
                :class="[
                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold',
                  item.activeCount > 0
                    ? 'bg-orange-50 text-orange-600 border border-orange-200 dark:bg-orange-950/50 dark:text-orange-400 dark:border-orange-800/60'
                    : 'bg-gray-100 text-gray-400 dark:bg-gray-700/60 dark:text-gray-500',
                ]"
              >
                <Flame
                  :size="12"
                  :class="item.activeCount > 0 ? 'text-orange-500 fill-orange-500' : 'text-gray-400'"
                />
                啟動 {{ item.activeCount }} 檔
              </span>
            </div>
          </button>
        </div>
      </template>

      <template v-else>
        <div
          v-if="displayedConcepts.length === 0"
          class="bg-white dark:bg-gray-800 rounded-2xl p-10 text-center text-sm text-gray-400 border border-gray-200 dark:border-gray-700"
        >
          {{
            concepts.length === 0
              ? '尚無概念題材資料（請確認後端已完成概念股同步）'
              : `找不到符合「${keyword}」的概念題材`
          }}
        </div>

        <div v-else class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <button
            v-for="item in displayedConcepts"
            :key="item.id"
            type="button"
            :class="[
              'relative text-left rounded-2xl p-3.5 sm:p-4 bg-white dark:bg-gray-800 border transition-all cursor-pointer active:scale-[0.98] hover:shadow-md flex flex-col justify-between min-h-[112px] sm:min-h-[120px]',
              item.flowStatus === 'sun'
                ? 'border-amber-300/80 dark:border-amber-700/70 hover:border-amber-400'
                : item.flowStatus === 'snow'
                  ? 'border-sky-300/80 dark:border-sky-700/70 hover:border-sky-400'
                  : 'border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-600',
            ]"
            @click="router.push(`/concepts/${encodeURIComponent(item.id)}`)"
          >
            <span
              v-if="item.flowStatus === 'sun'"
              title="強勢資金湧入"
              class="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-500 flex items-center justify-center shadow-xs"
            >
              <Sun :size="16" :stroke-width="2.4" />
            </span>
            <span
              v-if="item.flowStatus === 'snow'"
              title="弱勢資金流出"
              class="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-sky-100 dark:bg-sky-900/50 text-sky-500 flex items-center justify-center shadow-xs"
            >
              <Snowflake :size="16" :stroke-width="2.4" />
            </span>

            <div :class="item.flowStatus === 'sun' || item.flowStatus === 'snow' ? 'pr-8' : 'pr-0'">
              <div class="font-bold text-sm sm:text-base text-gray-900 dark:text-white leading-snug line-clamp-2">
                {{ item.name }}
              </div>
              <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1.5 text-[11px] text-gray-400 dark:text-gray-500">
                <span>共 {{ item.totalCount }} 檔</span>
                <span
                  v-if="item.avgChangePct !== 0"
                  :class="[
                    'font-semibold',
                    item.avgChangePct > 0 && 'text-red-500',
                    item.avgChangePct < 0 && 'text-emerald-500',
                  ]"
                >
                  {{ item.avgChangePct > 0 ? '+' : '' }}{{ item.avgChangePct.toFixed(2) }}%
                </span>
                <span
                  v-if="item.turnoverRatio !== undefined && item.turnoverRatio > 0"
                  class="text-gray-400 dark:text-gray-500"
                >
                  佔比 {{ item.turnoverRatio.toFixed(1) }}%
                </span>
              </div>
            </div>

            <div class="mt-3 flex items-center justify-between gap-1.5">
              <span
                :class="[
                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-semibold whitespace-nowrap',
                  item.activeCount > 0
                    ? 'bg-orange-50 text-orange-600 border border-orange-200 dark:bg-orange-950/50 dark:text-orange-400 dark:border-orange-800/60'
                    : 'bg-gray-100 text-gray-400 dark:bg-gray-700/60 dark:text-gray-500',
                ]"
              >
                <Flame
                  :size="12"
                  :class="item.activeCount > 0 ? 'text-orange-500 fill-orange-500' : 'text-gray-400'"
                />
                啟動 {{ item.activeCount }} 檔
              </span>
              <span
                :class="[
                  'text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0',
                  item.kind === 'theme'
                    ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-gray-300',
                ]"
              >
                {{ item.kind === 'theme' ? '概念' : '產業鏈' }}
              </span>
            </div>
          </button>
        </div>
      </template>
    </main>
  </AppShell>
</template>
