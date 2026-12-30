<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import { Search, X, Star, ArrowRight } from '@lucide/vue';
import {
  loadStockDirectory,
  searchStockDirectory,
  type StockDirectoryItem,
} from '../utils/stockDirectory';
import { fetchTicker } from '../api';
import { useWatchlistStore } from '../stores/watchlist';
import { useAuthStore } from '../stores/auth';

const props = defineProps<{
  isOpen: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();

const router = useRouter();
const authStore = useAuthStore();
const watchlistStore = useWatchlistStore();
const { isAuthenticated } = storeToRefs(authStore);
const { folders, activeFolderId } = storeToRefs(watchlistStore);
const { addStockToFolder, removeStockFromFolder, getFoldersContainingStock } = watchlistStore;

const query = ref('');
const directory = shallowRef<StockDirectoryItem[]>([]);
const isLoadingDir = ref(false);
const activeIdx = ref(0);
const fallbackError = ref<string | null>(null);
const isDirectChecking = ref(false);
const inputRef = ref<HTMLInputElement | null>(null);

watch(
  () => props.isOpen,
  (open) => {
    if (!open) return;
    query.value = '';
    activeIdx.value = 0;
    fallbackError.value = null;
    void nextTick(() => {
      setTimeout(() => inputRef.value?.focus(), 30);
    });

    if (isAuthenticated.value && directory.value.length === 0) {
      isLoadingDir.value = true;
      void loadStockDirectory()
        .then((list) => {
          directory.value = list;
        })
        .finally(() => {
          isLoadingDir.value = false;
        });
    }
  }
);

watch(query, () => {
  activeIdx.value = 0;
  fallbackError.value = null;
});

const results = computed(() => searchStockDirectory(directory.value, query.value, 12));

const targetFolderId = computed(() =>
  folders.value.some((f) => f.id === activeFolderId.value)
    ? activeFolderId.value
    : folders.value[0]?.id || 'default'
);

const canDirectLookup = computed(() => /^[0-9A-Za-z]{4,6}$/.test(query.value.trim()));

const handleSelectSymbol = (symbol: string) => {
  emit('close');
  void router.push(`/stock/${symbol}`);
};

const handleDirectLookup = async () => {
  const trimmed = query.value.trim().toUpperCase();
  if (!trimmed) return;
  if (results.value.length > 0) {
    handleSelectSymbol(results.value[Math.min(activeIdx.value, results.value.length - 1)].symbol);
    return;
  }

  if (!/^[0-9A-Z]{4,6}$/.test(trimmed)) {
    fallbackError.value = '找不到相符個股，請輸入股票代號（如 2330、0050）或中文股名';
    return;
  }

  isDirectChecking.value = true;
  fallbackError.value = null;
  try {
    const ticker = await fetchTicker(trimmed);
    if (ticker && ticker.name) {
      handleSelectSymbol(trimmed);
    } else {
      fallbackError.value = `找不到股票代號 ${trimmed} 的資料`;
    }
  } catch {
    fallbackError.value = '查詢失敗，請稍後再試';
  } finally {
    isDirectChecking.value = false;
  }
};

const handleKeyDown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    emit('close');
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (results.value.length > 0) activeIdx.value = (activeIdx.value + 1) % results.value.length;
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (results.value.length > 0) {
      activeIdx.value = (activeIdx.value - 1 + results.value.length) % results.value.length;
    }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    void handleDirectLookup();
  }
};

const toggleStar = (symbol: string) => {
  const inFolders = getFoldersContainingStock(symbol);
  if (inFolders.length > 0) {
    inFolders.forEach((fid) => removeStockFromFolder(fid, symbol));
  } else {
    addStockToFolder(targetFolderId.value, symbol);
  }
};
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-start justify-center pt-12 sm:pt-20 px-3 sm:px-4 bg-black/50 backdrop-blur-xs"
    @click="emit('close')"
  >
    <div
      class="w-full max-w-lg rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden"
      @click.stop
    >
      <div class="flex items-center gap-2.5 px-4 py-3 border-b border-gray-100 dark:border-gray-700">
        <Search :size="18" class="text-gray-400 shrink-0" />
        <input
          ref="inputRef"
          v-model="query"
          type="text"
          placeholder="輸入股票代號、ETF 或中文股名（如 2330、台積電、0050）"
          class="flex-1 bg-transparent text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none"
          @keydown="handleKeyDown"
        />
        <button
          v-if="query"
          type="button"
          class="p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
          aria-label="清除搜尋"
          @click="query = ''"
        >
          <X :size="15" />
        </button>
        <button
          type="button"
          class="px-2 py-1 rounded-md bg-gray-100 dark:bg-gray-700 text-[11px] font-medium text-gray-500 dark:text-gray-300 cursor-pointer"
          @click="emit('close')"
        >
          ESC
        </button>
      </div>

      <div class="max-h-[60vh] overflow-y-auto divide-y divide-gray-100 dark:divide-gray-700/70">
        <div
          v-if="isLoadingDir && directory.length === 0"
          class="p-8 text-center text-xs text-gray-400"
        >
          載入全市場股票目錄中...
        </div>

        <div
          v-else-if="query.trim() === ''"
          class="p-6 text-center text-xs text-gray-400 dark:text-gray-500 space-y-1"
        >
          <p>支援搜尋台股上市櫃代號、ETF 與中文股名（共 {{ directory.length.toLocaleString() }} 檔）</p>
          <p class="text-[11px]">提示：可用 ↑ / ↓ 選擇，Enter 前往個股詳情，點星號快速收藏</p>
        </div>

        <template v-else-if="results.length > 0">
          <div
            v-for="(item, idx) in results"
            :key="item.symbol"
            :class="[
              'flex items-center justify-between gap-2 px-4 py-2.5 transition-colors',
              idx === activeIdx
                ? 'bg-blue-50/80 dark:bg-blue-950/40'
                : 'hover:bg-gray-50 dark:hover:bg-gray-700/40',
            ]"
            @mouseenter="activeIdx = idx"
          >
            <button
              type="button"
              class="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
              @click="handleSelectSymbol(item.symbol)"
            >
              <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 shrink-0">
                TW
              </span>
              <span class="font-mono font-bold text-sm text-gray-900 dark:text-white shrink-0">
                {{ item.symbol }}
              </span>
              <span class="text-sm font-medium text-gray-700 dark:text-gray-200 truncate">
                {{ item.name }}
              </span>
              <span
                v-if="item.industry"
                class="text-[11px] text-gray-400 dark:text-gray-500 truncate hidden sm:inline"
              >
                {{ item.industry }}
              </span>
            </button>

            <div class="flex items-center gap-1 shrink-0">
              <button
                type="button"
                :title="getFoldersContainingStock(item.symbol).length > 0 ? '移出自選股' : '加入目前自選資料夾'"
                class="p-1.5 rounded-lg hover:bg-gray-200/70 dark:hover:bg-gray-700 transition-colors cursor-pointer"
                @click.stop="toggleStar(item.symbol)"
              >
                <Star
                  :size="16"
                  :class="
                    getFoldersContainingStock(item.symbol).length > 0
                      ? 'fill-yellow-400 text-yellow-400'
                      : 'text-gray-400 dark:text-gray-500'
                  "
                />
              </button>
              <button
                type="button"
                :aria-label="`前往 ${item.symbol}`"
                class="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                @click="handleSelectSymbol(item.symbol)"
              >
                <ArrowRight :size="15" />
              </button>
            </div>
          </div>
        </template>

        <div v-else class="p-6 text-center space-y-2">
          <p class="text-xs text-gray-500 dark:text-gray-400">
            {{ fallbackError || `找不到包含「${query.trim()}」的個股` }}
          </p>
          <button
            v-if="canDirectLookup"
            type="button"
            :disabled="isDirectChecking"
            class="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            @click="handleDirectLookup"
          >
            {{ isDirectChecking ? '查詢中...' : `直接嘗試查詢 ${query.trim().toUpperCase()}` }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
