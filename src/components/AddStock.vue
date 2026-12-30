<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Search, Plus, ArrowRight, X } from '@lucide/vue';
import { fetchTicker } from '../api';
import {
  loadStockDirectory,
  searchStockDirectory,
  type StockDirectoryItem,
} from '../utils/stockDirectory';

const props = withDefaults(
  defineProps<{
    disabled?: boolean;
    existingSymbols?: string[];
    showQuickAdd?: boolean;
  }>(),
  {
    disabled: false,
    existingSymbols: () => [],
    showQuickAdd: true,
  }
);

const emit = defineEmits<{
  add: [symbol: string];
}>();

const router = useRouter();
const query = ref('');
const isLoading = ref(false);
const directory = shallowRef<StockDirectoryItem[]>([]);
const isOpen = ref(false);
const activeIdx = ref(0);
const errorMsg = ref<string | null>(null);
const containerRef = ref<HTMLDivElement | null>(null);

const existingSet = computed(() => new Set(props.existingSymbols));
const suggestions = computed(() => searchStockDirectory(directory.value, query.value, 10));

watch(
  () => props.disabled,
  (isDisabled) => {
    if (isDisabled) return;
    void loadStockDirectory().then((list) => {
      directory.value = list;
    });
  },
  { immediate: true }
);

watch(query, () => {
  activeIdx.value = 0;
  errorMsg.value = null;
});

const onOutsideClick = (e: MouseEvent) => {
  if (containerRef.value && !containerRef.value.contains(e.target as Node)) {
    isOpen.value = false;
  }
};

onMounted(() => {
  document.addEventListener('mousedown', onOutsideClick);
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onOutsideClick);
});

const handleGoToStock = (sym: string) => {
  isOpen.value = false;
  query.value = '';
  void router.push(`/stock/${sym}`);
};

const handleQuickAdd = (sym: string) => {
  emit('add', sym);
  query.value = '';
  isOpen.value = false;
};

const handleSubmit = async () => {
  const target = query.value.trim().toUpperCase();
  if (!target) return;

  if (suggestions.value.length > 0) {
    const picked = suggestions.value[Math.min(activeIdx.value, suggestions.value.length - 1)];
    handleGoToStock(picked.symbol);
    return;
  }

  if (!/^[0-9A-Z]{4,6}$/.test(target)) {
    errorMsg.value = '找不到相符個股，請輸入代號（如 2330、0050）或中文股名';
    return;
  }

  isLoading.value = true;
  errorMsg.value = null;
  try {
    const ticker = await fetchTicker(target);
    if (ticker && ticker.name) {
      handleGoToStock(target);
    } else {
      errorMsg.value = `找不到股票代號 ${target} 的資料`;
    }
  } catch {
    errorMsg.value = '搜尋發生錯誤，請稍後再試';
  } finally {
    isLoading.value = false;
  }
};

const handleKeyDown = (e: KeyboardEvent) => {
  if (!isOpen.value || suggestions.value.length === 0) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    activeIdx.value = (activeIdx.value + 1) % suggestions.value.length;
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    activeIdx.value = (activeIdx.value - 1 + suggestions.value.length) % suggestions.value.length;
  } else if (e.key === 'Escape') {
    isOpen.value = false;
  }
};
</script>

<template>
  <div ref="containerRef" class="relative w-full">
    <form class="flex gap-2 w-full" @submit.prevent="handleSubmit">
      <div class="relative flex-1">
        <Search
          class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500"
          :size="18"
        />
        <input
          v-model="query"
          type="text"
          placeholder="搜尋代號、ETF 或股名（如 2330、台積電、0050）"
          :disabled="disabled || isLoading"
          class="w-full pl-10 pr-8 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-50 dark:disabled:bg-gray-800 disabled:cursor-not-allowed transition-all"
          @focus="isOpen = true"
          @input="isOpen = true"
          @keydown="handleKeyDown"
        />
        <button
          v-if="query"
          type="button"
          class="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
          aria-label="清除搜尋文字"
          @click="query = ''; errorMsg = null"
        >
          <X :size="15" />
        </button>
      </div>
      <button
        type="submit"
        :disabled="disabled || !query.trim() || isLoading"
        class="flex items-center justify-center min-w-[80px] sm:min-w-[96px] gap-1.5 px-4 sm:px-5 py-2 bg-gray-900 dark:bg-gray-700 text-white text-sm font-medium rounded-lg hover:bg-black dark:hover:bg-gray-600 transition-colors disabled:bg-gray-300 dark:disabled:bg-gray-800 dark:disabled:text-gray-500 cursor-pointer"
      >
        <span
          v-if="isLoading"
          class="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"
        />
        <template v-else>
          <Search :size="16" />
          <span>搜尋</span>
        </template>
      </button>
    </form>

    <p v-if="errorMsg" class="mt-1.5 text-xs text-red-500 dark:text-red-400">
      {{ errorMsg }}
    </p>

    <div
      v-if="isOpen && query.trim().length > 0 && suggestions.length > 0"
      class="absolute left-0 right-0 mt-1.5 z-30 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-xl overflow-hidden max-h-72 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-700/70"
    >
      <div
        v-for="(item, idx) in suggestions"
        :key="item.symbol"
        :class="[
          'flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm transition-colors',
          idx === activeIdx
            ? 'bg-blue-50/80 dark:bg-blue-950/40'
            : 'hover:bg-gray-50 dark:hover:bg-gray-700/40',
        ]"
        @mouseenter="activeIdx = idx"
      >
        <button
          type="button"
          class="flex-1 flex items-center gap-2 text-left min-w-0 cursor-pointer"
          @click="handleGoToStock(item.symbol)"
        >
          <span class="font-mono font-bold text-gray-900 dark:text-white shrink-0">
            {{ item.symbol }}
          </span>
          <span class="font-medium text-gray-700 dark:text-gray-200 truncate">
            {{ item.name }}
          </span>
          <span
            v-if="item.industry"
            class="text-xs text-gray-400 dark:text-gray-500 truncate hidden sm:inline"
          >
            {{ item.industry }}
          </span>
        </button>

        <div class="flex items-center gap-1.5 shrink-0">
          <button
            v-if="showQuickAdd"
            type="button"
            :disabled="existingSet.has(item.symbol)"
            :class="[
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors',
              existingSet.has(item.symbol)
                ? 'bg-gray-100 dark:bg-gray-700 text-gray-400 cursor-default'
                : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer',
            ]"
            @click="handleQuickAdd(item.symbol)"
          >
            <Plus :size="12" />
            <span>{{ existingSet.has(item.symbol) ? '已在清單' : '加入' }}</span>
          </button>
          <button
            type="button"
            class="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
            title="前往個股詳情"
            @click="handleGoToStock(item.symbol)"
          >
            <ArrowRight :size="14" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
