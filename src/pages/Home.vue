<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import {
  Layout,
  FolderPlus,
  Edit2,
  Trash2,
  RefreshCw,
  Lock,
  LogIn,
  AlertCircle,
  TrendingUp,
  TrendingDown,
  Trophy,
  BarChart3,
  LayoutGrid,
} from '@lucide/vue';
import AddStock from '../components/AddStock.vue';
import StockRow from '../components/StockRow.vue';
import AppShell from '../components/AppShell.vue';
import FolderDialogModal, { type FolderDialogMode } from '../components/FolderDialogModal.vue';
import { useWatchlistStore } from '../stores/watchlist';
import { useAuthStore } from '../stores/auth';
import { fetchTickers, type StockTicker } from '../api';
import { getPageCache, setPageCache, useScrollRestoration } from '../composables/useNavigation';

const TICKERS_CACHE_KEY = 'watchlist_tickers_map';

const GUEST_MOCK_ROWS = [
  { rank: 1, symbol: '8801', name: '雲端光電', industry: '光電半導體', price: 248.5, changePct: 6.42, badge: '週增 +4.85%', sub: '52.10% → 56.95%' },
  { rank: 2, symbol: '8802', name: '智算科技', industry: 'AI 伺服器', price: 186.0, changePct: 4.18, badge: '週增 +3.92%', sub: '41.30% → 45.22%' },
  { rank: 3, symbol: '8803', name: '矽光子精密', industry: '通訊網路', price: 312.0, changePct: 3.65, badge: '週增 +3.40%', sub: '63.80% → 67.20%' },
  { rank: 4, symbol: '8804', name: '先進封測', industry: '半導體設備', price: 142.5, changePct: -1.04, badge: '週增 +2.98%', sub: '48.20% → 51.18%' },
  { rank: 5, symbol: '8805', name: '綠能儲電', industry: '重電儲能', price: 95.8, changePct: 2.35, badge: '週增 +2.61%', sub: '38.45% → 41.06%' },
  { rank: 6, symbol: '8806', name: '機電自動化', industry: '機器人概念', price: 164.0, changePct: 5.12, badge: '週增 +2.24%', sub: '44.90% → 47.14%' },
  { rank: 7, symbol: '8807', name: '低軌通訊', industry: '衛星通訊', price: 78.4, changePct: 1.82, badge: '週增 +1.95%', sub: '36.12% → 38.07%' },
  { rank: 8, symbol: '8808', name: '航太複材', industry: '軍工航太', price: 121.5, changePct: -0.41, badge: '週增 +1.78%', sub: '55.40% → 57.18%' },
];

const authStore = useAuthStore();
const { isAuthenticated, isCheckingAuth, authNotice } = storeToRefs(authStore);
const { openLoginModal } = authStore;

const watchlistStore = useWatchlistStore();
const { folders, activeFolderId } = storeToRefs(watchlistStore);
const {
  setActiveFolderId,
  createFolder,
  renameFolder,
  deleteFolder,
  addStockToFolder,
  removeStockFromFolder,
} = watchlistStore;

const tickersMap = ref<Record<string, StockTicker>>(
  getPageCache<Record<string, StockTicker>>(TICKERS_CACHE_KEY) || {}
);
const isRefreshing = ref(false);
const fetchError = ref<string | null>(null);
const dialogMode = ref<FolderDialogMode | null>(null);
const tabsScrollRef = ref<HTMLDivElement | null>(null);

const effectiveFolder = computed(
  () => folders.value.find((f) => f.id === activeFolderId.value) || folders.value[0]
);

watch(
  [effectiveFolder, activeFolderId],
  ([folder, activeId]) => {
    if (folder && folder.id !== activeId) {
      setActiveFolderId(folder.id);
    }
  },
  { immediate: true }
);

const handleWheel = (e: WheelEvent) => {
  const el = tabsScrollRef.value;
  if (!el || el.scrollWidth <= el.clientWidth) return;
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
    e.preventDefault();
    el.scrollLeft += e.deltaY;
  }
};

watch(tabsScrollRef, (el, prevEl) => {
  prevEl?.removeEventListener('wheel', handleWheel);
  el?.addEventListener('wheel', handleWheel, { passive: false });
});

onMounted(() => {
  tabsScrollRef.value?.addEventListener('wheel', handleWheel, { passive: false });
});

onBeforeUnmount(() => {
  tabsScrollRef.value?.removeEventListener('wheel', handleWheel);
});

watch(isAuthenticated, (authed) => {
  if (!authed) {
    tickersMap.value = {};
    fetchError.value = null;
  }
});

const currentStocks = computed(() => effectiveFolder.value?.stocks || []);
const stocksKey = computed(() => currentStocks.value.join(','));

const loadBatchData = async (symbols: string[], forceRefresh = false) => {
  if (symbols.length === 0) return;

  const cached = getPageCache<Record<string, StockTicker>>(TICKERS_CACHE_KEY) || {};
  const toFetch = forceRefresh ? symbols : symbols.filter((s) => !cached[s]);
  if (toFetch.length === 0) {
    tickersMap.value = { ...cached, ...tickersMap.value };
    return;
  }

  isRefreshing.value = true;
  fetchError.value = null;
  try {
    const newTickers = await fetchTickers(toFetch);
    const merged = { ...cached, ...tickersMap.value, ...newTickers };
    setPageCache(TICKERS_CACHE_KEY, merged, 3 * 60 * 1000);
    tickersMap.value = merged;
  } catch (e) {
    console.error('Batch fetch error:', e);
    fetchError.value = '無法取得自選股最新報價，請稍後重試';
  } finally {
    isRefreshing.value = false;
  }
};

watch(
  [isAuthenticated, stocksKey],
  ([authed, key]) => {
    if (!authed || !key) return;
    void loadBatchData(key.split(','), false);
  },
  { immediate: true }
);

useScrollRestoration(
  () => `watchlist:${effectiveFolder.value?.id || 'default'}`,
  () => isAuthenticated.value && !isRefreshing.value
);

const handleAddStock = (sym: string) => {
  if (effectiveFolder.value) {
    addStockToFolder(effectiveFolder.value.id, sym);
  }
};

const handleRemoveStock = (sym: string) => {
  if (effectiveFolder.value) {
    removeStockFromFolder(effectiveFolder.value.id, sym);
  }
};
</script>

<template>
  <AppShell active-nav="watchlist" max-width-class="max-w-4xl">
    <main class="max-w-4xl mx-auto px-3 sm:px-4 py-5 sm:py-7">
      <header class="mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 class="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            我的台股自選名單
          </h1>
          <p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            多資料夾追蹤自選股最新收盤行情，支援中文股名與 ETF 即時搜尋
          </p>
        </div>
        <div v-if="isAuthenticated" class="flex items-center gap-2 text-xs">
          <RouterLink
            to="/rankings"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-semibold transition-colors"
          >
            <Trophy :size="13" />
            <span>看盤後選股榜單</span>
          </RouterLink>
          <RouterLink
            to="/market"
            class="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200/60 dark:border-blue-800/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 font-semibold transition-colors"
          >
            <BarChart3 :size="13" />
            <span>大盤多空</span>
          </RouterLink>
        </div>
      </header>

      <div
        v-if="isCheckingAuth"
        class="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 p-14 text-center text-gray-400 dark:text-gray-500"
      >
        <span class="inline-block w-8 h-8 border-4 border-gray-200 dark:border-gray-700 border-t-blue-500 rounded-full animate-spin mb-3" />
        <p class="text-sm">確認登入狀態中...</p>
      </div>

      <template v-else-if="!isAuthenticated">
        <div class="flex items-center gap-2 mb-4 overflow-x-auto pb-2 scrollbar-hide select-none pointer-events-none opacity-75">
          <div class="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800/50 whitespace-nowrap shrink-0">
            預設名單
          </div>
          <div class="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 whitespace-nowrap shrink-0">
            <Trophy :size="15" />
            選股榜單
          </div>
          <div class="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 whitespace-nowrap shrink-0">
            <LayoutGrid :size="15" />
            分類選股
          </div>
        </div>

        <div class="relative bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
          <div
            aria-hidden="true"
            class="select-none pointer-events-none blur-[5px] opacity-80 divide-y divide-gray-100 dark:divide-gray-700"
          >
            <div class="p-4 sm:p-5 bg-gray-50/70 dark:bg-gray-800/70 flex items-center justify-between">
              <div class="space-y-1">
                <div class="text-sm font-bold text-gray-800 dark:text-gray-100">
                  全市場精選個股與法人重倉追蹤清單
                </div>
                <div class="text-xs text-gray-500 dark:text-gray-400">
                  即時同步波段啟動訊號、外投投入成本比與 400 張大戶持股變化
                </div>
              </div>
            </div>

            <div
              v-for="row in GUEST_MOCK_ROWS"
              :key="row.symbol"
              class="flex items-center justify-between gap-3 p-3.5 sm:p-4 bg-white dark:bg-gray-800"
            >
              <div class="flex items-center gap-3 min-w-0">
                <span
                  :class="[
                    'w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
                    row.rank === 1 && 'bg-amber-400 text-amber-950',
                    row.rank === 2 && 'bg-gray-300 text-gray-800 dark:bg-gray-600 dark:text-gray-100',
                    row.rank === 3 && 'bg-amber-700/80 text-white',
                    row.rank > 3 && 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
                  ]"
                >
                  {{ row.rank }}
                </span>
                <div class="min-w-0">
                  <div class="flex items-center gap-2">
                    <span class="font-bold text-gray-900 dark:text-white">{{ row.symbol }}</span>
                    <span class="text-sm font-medium text-gray-700 dark:text-gray-300 truncate">{{ row.name }}</span>
                  </div>
                  <span class="text-xs text-gray-400 dark:text-gray-500">{{ row.industry }}</span>
                </div>
              </div>

              <div class="hidden sm:flex flex-col items-end gap-1 text-xs">
                <span class="px-2 py-0.5 rounded-md font-bold border bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60">
                  {{ row.badge }}
                </span>
                <span class="text-[11px] text-gray-400">{{ row.sub }}</span>
              </div>

              <div class="text-right shrink-0">
                <div :class="['font-bold tabular-nums', row.changePct >= 0 ? 'text-red-500' : 'text-emerald-500']">
                  {{ row.price.toFixed(1) }}
                </div>
                <div
                  :class="[
                    'inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums',
                    row.changePct >= 0 ? 'text-red-500' : 'text-emerald-500',
                  ]"
                >
                  <TrendingUp v-if="row.changePct >= 0" :size="12" />
                  <TrendingDown v-else :size="12" />
                  {{ row.changePct >= 0 ? '+' : '' }}{{ row.changePct.toFixed(2) }}%
                </div>
              </div>
            </div>
          </div>

          <div class="absolute inset-0 flex items-center justify-center p-4 bg-gradient-to-b from-white/30 via-white/45 to-white/60 dark:from-gray-900/35 dark:via-gray-900/50 dark:to-gray-900/65">
            <div class="w-full max-w-md rounded-2xl bg-white/88 dark:bg-gray-800/88 backdrop-blur-md border border-gray-200/80 dark:border-gray-700/80 shadow-xl px-6 py-7 text-center space-y-4">
              <div class="mx-auto w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Lock :size="22" />
              </div>

              <div class="space-y-1.5">
                <h2 class="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                  請先登入以瀏覽完整行情與選股資料
                </h2>
                <p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
                  登入後即可解鎖大盤多空籌碼、產業與概念分類選股、400 張大戶排行，並於雲端同步您的自選股清單。
                </p>
              </div>

              <div
                v-if="authNotice"
                class="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 text-xs text-left"
              >
                <AlertCircle :size="15" class="shrink-0 mt-0.5" />
                <span>{{ authNotice }}</span>
              </div>

              <button
                type="button"
                class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                @click="openLoginModal"
              >
                <LogIn :size="16" />
                <span>立即登入</span>
              </button>

              <p class="text-[11px] text-gray-400 dark:text-gray-500">
                本系統採內部申請制，未開放公開註冊；如需帳號請聯繫管理員
              </p>
            </div>
          </div>
        </div>
      </template>

      <template v-else>
        <!-- 自選資料夾分頁列 -->
        <div
          ref="tabsScrollRef"
          class="flex items-center gap-2 mb-4 overflow-x-auto pb-2 scrollbar-thin-x"
        >
          <div
            v-for="folder in folders"
            :key="folder.id"
            :class="[
              'group flex items-center rounded-xl border shrink-0 transition-colors',
              effectiveFolder?.id === folder.id
                ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/50'
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700 dark:hover:bg-gray-700',
            ]"
          >
            <button
              type="button"
              class="px-3.5 py-2 text-sm font-medium whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
              @click="setActiveFolderId(folder.id)"
            >
              <span>{{ folder.name }}</span>
              <span
                :class="[
                  'text-[11px] px-1.5 py-0.5 rounded-full font-semibold',
                  effectiveFolder?.id === folder.id
                    ? 'bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400',
                ]"
              >
                {{ folder.stocks.length }}
              </span>
            </button>

            <div v-if="effectiveFolder?.id === folder.id" class="flex items-center gap-0.5 pr-2">
              <button
                type="button"
                class="p-1.5 sm:p-1 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer"
                title="重新命名資料夾"
                @click="
                  dialogMode = {
                    type: 'rename',
                    folderId: folder.id,
                    currentName: folder.name,
                  }
                "
              >
                <Edit2 :size="14" />
              </button>
              <button
                v-if="folders.length > 1"
                type="button"
                class="p-1.5 sm:p-1 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 cursor-pointer"
                title="刪除資料夾"
                @click="
                  dialogMode = {
                    type: 'delete',
                    folderId: folder.id,
                    currentName: folder.name,
                  }
                "
              >
                <Trash2 :size="14" />
              </button>
            </div>
          </div>

          <button
            type="button"
            class="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100 bg-white dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-xl hover:border-gray-400 dark:hover:border-gray-500 transition-colors shrink-0 cursor-pointer"
            title="新增自選資料夾"
            @click="dialogMode = { type: 'create' }"
          >
            <FolderPlus :size="15" />
            <span>新增資料夾</span>
          </button>
        </div>

        <!-- 自選清單主卡片 -->
        <div class="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-visible">
          <div class="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 rounded-t-2xl flex gap-2.5 sm:gap-3 items-start">
            <div class="flex-1 min-w-0">
              <AddStock
                :disabled="false"
                :existing-symbols="currentStocks"
                @add="handleAddStock"
              />
            </div>
            <button
              type="button"
              class="px-3 sm:px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300 disabled:opacity-50 shrink-0 cursor-pointer"
              title="重新整理報價"
              :disabled="isRefreshing || currentStocks.length === 0"
              @click="loadBatchData(currentStocks, true)"
            >
              <RefreshCw :size="16" :class="isRefreshing ? 'animate-spin' : ''" />
              <span class="hidden sm:inline">更新</span>
            </button>
          </div>

          <div
            v-if="fetchError"
            class="mx-4 mt-3 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300"
          >
            <div class="flex items-center gap-2">
              <AlertCircle :size="15" class="shrink-0" />
              <span>{{ fetchError }}</span>
            </div>
            <button
              type="button"
              class="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold shrink-0 cursor-pointer"
              @click="loadBatchData(currentStocks, true)"
            >
              重試
            </button>
          </div>

          <div class="flex flex-col rounded-b-2xl overflow-hidden">
            <template v-if="currentStocks.length > 0">
              <StockRow
                v-for="symbol in currentStocks"
                :key="`${effectiveFolder?.id || 'default'}-${symbol}`"
                :symbol="symbol"
                :ticker="tickersMap[symbol]"
                :loading="!tickersMap[symbol]"
                @remove="handleRemoveStock"
              />
            </template>
            <div v-else class="p-12 text-center text-gray-400 dark:text-gray-500 space-y-2">
              <Layout :size="44" class="mx-auto opacity-20" />
              <p class="text-sm font-medium text-gray-600 dark:text-gray-300">
                「{{ effectiveFolder?.name || '預設名單' }}」目前還沒有自選股
              </p>
              <p class="text-xs text-gray-400 dark:text-gray-500">
                可直接從上方搜尋輸入代號或中文股名加入，或前往「選股榜單」挑選標的收藏。
              </p>
            </div>
          </div>
        </div>
      </template>
    </main>

    <footer class="max-w-4xl mx-auto px-4 py-8 text-center text-gray-400 dark:text-gray-500 text-xs">
      <p>© 2026 StockReview • 資料來源：台灣證券交易所 / Cloud Stock Chooser</p>
    </footer>

    <FolderDialogModal
      :mode="dialogMode"
      @close="dialogMode = null"
      @confirm-create="createFolder"
      @confirm-rename="renameFolder"
      @confirm-delete="deleteFolder"
    />
  </AppShell>
</template>
