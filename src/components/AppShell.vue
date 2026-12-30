<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue';
import { useRoute } from 'vue-router';
import { storeToRefs } from 'pinia';
import {
  LineChart,
  Star,
  Trophy,
  LayoutGrid,
  BarChart3,
  Search,
  LogIn,
  LogOut,
} from '@lucide/vue';
import ThemeToggle from './ThemeToggle.vue';
import GlobalSearchModal from './GlobalSearchModal.vue';
import { useAuthStore } from '../stores/auth';

export type PrimaryNavKey = 'watchlist' | 'rankings' | 'industries' | 'market';

withDefaults(
  defineProps<{
    activeNav: PrimaryNavKey;
    maxWidthClass?: string;
  }>(),
  {
    maxWidthClass: 'max-w-5xl',
  }
);

const NAV_ITEMS: {
  key: PrimaryNavKey;
  label: string;
  shortLabel: string;
  to: string;
  icon: Component;
}[] = [
  { key: 'watchlist', label: '自選股', shortLabel: '自選股', to: '/', icon: Star },
  { key: 'rankings', label: '選股榜單', shortLabel: '榜單', to: '/rankings', icon: Trophy },
  { key: 'industries', label: '分類選股', shortLabel: '分類', to: '/industries', icon: LayoutGrid },
  { key: 'market', label: '大盤總覽', shortLabel: '大盤', to: '/market', icon: BarChart3 },
];

const route = useRoute();
const authStore = useAuthStore();
const { user, isAuthenticated, isCheckingAuth } = storeToRefs(authStore);
const { openLoginModal, logout } = authStore;

const searchOpen = ref(false);

watch(
  () => route.path,
  () => {
    searchOpen.value = false;
  }
);

const onKeyDown = (e: KeyboardEvent) => {
  if (!isAuthenticated.value) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    searchOpen.value = !searchOpen.value;
  }
};

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
});
</script>

<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 font-sans transition-colors duration-200 pb-20 sm:pb-12">
    <!-- 共用頂部導覽列 -->
    <nav class="bg-white/95 dark:bg-gray-800/95 backdrop-blur-xs border-b border-gray-200 dark:border-gray-700 sticky top-0 z-20">
      <div :class="[maxWidthClass, 'mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2']">
        <!-- 左側：品牌 Logo + 桌機主導覽 -->
        <div class="flex items-center gap-3 sm:gap-5 min-w-0">
          <RouterLink
            to="/"
            class="flex items-center gap-1.5 sm:gap-2 text-blue-600 dark:text-blue-400 shrink-0"
          >
            <LineChart :size="22" :stroke-width="2.5" class="shrink-0 sm:w-6 sm:h-6" />
            <span class="text-base sm:text-lg font-bold tracking-tight text-gray-900 dark:text-white">
              StockReview
            </span>
          </RouterLink>

          <div
            v-if="isAuthenticated"
            class="hidden sm:flex items-center gap-1 bg-gray-100/90 dark:bg-gray-700/60 p-1 rounded-xl"
          >
            <RouterLink
              v-for="item in NAV_ITEMS"
              :key="item.key"
              :to="item.to"
              :class="[
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap',
                activeNav === item.key
                  ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white',
              ]"
            >
              <component :is="item.icon" :size="14" />
              <span>{{ item.label }}</span>
            </RouterLink>
          </div>
        </div>

        <!-- 右側：搜尋、頁面客製控制、主題與帳號 -->
        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            v-if="isAuthenticated"
            type="button"
            title="全域搜尋股票 (⌘K / Ctrl+K)"
            class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/60 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-gray-300 dark:hover:border-gray-600 transition-colors text-xs cursor-pointer"
            @click="searchOpen = true"
          >
            <Search :size="14" />
            <span class="hidden md:inline">搜尋代號/股名</span>
            <kbd class="hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 text-gray-400">
              ⌘K
            </kbd>
          </button>

          <slot name="headerRightExtra" />

          <ThemeToggle />

          <div v-if="isAuthenticated && user" class="flex items-center gap-1.5">
            <span class="hidden lg:inline-flex items-center px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-700/70 text-xs font-medium text-gray-700 dark:text-gray-200 max-w-[96px] truncate">
              {{ user.displayName }}
            </span>
            <button
              type="button"
              title="登出"
              class="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
              @click="logout"
            >
              <LogOut :size="14" />
              <span class="hidden sm:inline">登出</span>
            </button>
          </div>

          <button
            v-else-if="!isCheckingAuth"
            type="button"
            class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer"
            @click="openLoginModal"
          >
            <LogIn :size="14" />
            <span>登入</span>
          </button>
        </div>
      </div>
    </nav>

    <!-- 主內容區 -->
    <slot />

    <!-- 手機版底部固定導覽列（Bottom Tab Bar） -->
    <div
      v-if="isAuthenticated"
      class="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-gray-800/95 backdrop-blur-md border-t border-gray-200 dark:border-gray-700"
      style="padding-bottom: env(safe-area-inset-bottom)"
    >
      <div class="grid grid-cols-4 h-14">
        <RouterLink
          v-for="item in NAV_ITEMS"
          :key="item.key"
          :to="item.to"
          :class="[
            'flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors',
            activeNav === item.key
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200',
          ]"
        >
          <component :is="item.icon" :size="18" :stroke-width="activeNav === item.key ? 2.4 : 2" />
          <span>{{ item.shortLabel }}</span>
        </RouterLink>
      </div>
    </div>

    <!-- 全域搜尋彈窗 -->
    <GlobalSearchModal :is-open="searchOpen" @close="searchOpen = false" />
  </div>
</template>
