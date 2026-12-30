<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue';
import { useRoute } from 'vue-router';
import { storeToRefs } from 'pinia';
import {
  Star,
  Trophy,
  LayoutGrid,
  BarChart3,
  Search,
  LogIn,
  LogOut,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
} from '@lucide/vue';
import ThemeToggle from './ThemeToggle.vue';
import GlobalSearchModal from './GlobalSearchModal.vue';
import { useAuthStore } from '../stores/auth';
import { toggleDarkMode, useDarkMode } from '../composables/useDarkMode';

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

const SIDEBAR_STORAGE_KEY = 'stock_review_sidebar_collapsed';
const BRAND_LOGO_URL = `${import.meta.env.BASE_URL}favicon.svg`;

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

const isDark = useDarkMode();
const searchOpen = ref(false);

const readSidebarCollapsed = (): boolean => {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};

const isSidebarCollapsed = ref<boolean>(readSidebarCollapsed());
let resizeTimer: ReturnType<typeof setTimeout> | null = null;

const toggleSidebar = () => {
  isSidebarCollapsed.value = !isSidebarCollapsed.value;
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, isSidebarCollapsed.value ? '1' : '0');
  } catch {
    // 忽略儲存限制
  }
  // 觸發 Lightweight Charts 等監聽 window resize 的圖表平滑重算寬度
  window.dispatchEvent(new Event('resize'));
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    window.dispatchEvent(new Event('resize'));
  }, 220);
};

const userInitial = computed(() => {
  const name = user.value?.displayName?.trim() || '';
  return name ? name.slice(0, 1).toUpperCase() : 'U';
});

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
  if (resizeTimer) clearTimeout(resizeTimer);
});
</script>

<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 font-sans transition-colors duration-200 pb-20 sm:pb-12 lg:pb-10">
    <!-- 桌機版左側固定 Sidebar（僅登入後於 lg+ 顯示） -->
    <aside
      v-if="isAuthenticated"
      :class="[
        'hidden lg:flex fixed inset-y-0 left-0 z-30 flex-col bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700/80 transition-[width] duration-200 ease-out select-none',
        isSidebarCollapsed ? 'w-16' : 'w-56',
      ]"
      aria-label="主導覽側邊欄"
    >
      <!-- 品牌與收合按鈕 -->
      <div
        :class="[
          'h-16 flex items-center border-b border-gray-100 dark:border-gray-700/70 shrink-0',
          isSidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4',
        ]"
      >
        <RouterLink
          to="/"
          :title="isSidebarCollapsed ? '觀察K 首頁' : undefined"
          class="flex items-center gap-2.5 min-w-0"
        >
          <img
            :src="BRAND_LOGO_URL"
            alt="觀察K"
            class="w-7 h-7 rounded-lg shrink-0 shadow-xs"
          />
          <span
            v-if="!isSidebarCollapsed"
            class="text-base font-bold tracking-tight text-gray-900 dark:text-white truncate"
          >
            觀察K
          </span>
        </RouterLink>

        <button
          v-if="!isSidebarCollapsed"
          type="button"
          title="收合側邊欄"
          aria-label="收合側邊欄"
          class="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700/70 transition-colors cursor-pointer"
          @click="toggleSidebar"
        >
          <PanelLeftClose :size="16" />
        </button>
      </div>

      <!-- 全域搜尋按鈕 (⌘K) -->
      <div :class="['pt-3 pb-2 shrink-0', isSidebarCollapsed ? 'px-2.5' : 'px-3']">
        <button
          type="button"
          title="全域搜尋股票 (⌘K / Ctrl+K)"
          :class="[
            'w-full flex items-center rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/60 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-gray-300 dark:hover:border-gray-600 transition-colors text-xs cursor-pointer',
            isSidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2',
          ]"
          @click="searchOpen = true"
        >
          <span class="flex items-center gap-2 min-w-0">
            <Search :size="15" class="shrink-0" />
            <span v-if="!isSidebarCollapsed" class="truncate">搜尋代號 / 股名</span>
          </span>
          <kbd
            v-if="!isSidebarCollapsed"
            class="px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 text-gray-400 shrink-0"
          >
            ⌘K
          </kbd>
        </button>
      </div>

      <!-- 主導覽清單 -->
      <nav
        :class="[
          'flex-1 overflow-y-auto py-2 space-y-1',
          isSidebarCollapsed ? 'px-2.5' : 'px-3',
        ]"
        aria-label="頁面切換"
      >
        <div
          v-if="!isSidebarCollapsed"
          class="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-gray-400 dark:text-gray-500 uppercase"
        >
          台股分析
        </div>

        <RouterLink
          v-for="item in NAV_ITEMS"
          :key="item.key"
          :to="item.to"
          :title="isSidebarCollapsed ? item.label : undefined"
          :class="[
            'group flex items-center rounded-xl text-sm font-semibold transition-all whitespace-nowrap',
            isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2.5',
            activeNav === item.key
              ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 shadow-2xs ring-1 ring-blue-100 dark:ring-blue-900/60'
              : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100/80 dark:hover:bg-gray-700/60 hover:text-gray-900 dark:hover:text-white',
          ]"
        >
          <component
            :is="item.icon"
            :size="18"
            :stroke-width="activeNav === item.key ? 2.3 : 2"
            class="shrink-0"
          />
          <span v-if="!isSidebarCollapsed" class="truncate">{{ item.label }}</span>
        </RouterLink>
      </nav>

      <!-- 底部功能區：展開按鈕（收合時）、深淺色、帳號與登出 -->
      <div
        :class="[
          'mt-auto border-t border-gray-100 dark:border-gray-700/70 py-3 space-y-1.5 shrink-0',
          isSidebarCollapsed ? 'px-2.5' : 'px-3',
        ]"
      >
        <button
          v-if="isSidebarCollapsed"
          type="button"
          title="展開側邊欄"
          aria-label="展開側邊欄"
          class="w-full flex items-center justify-center p-2.5 rounded-xl text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700/70 hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer"
          @click="toggleSidebar"
        >
          <PanelLeftOpen :size="17" />
        </button>

        <button
          type="button"
          :title="isDark ? '切換為淺色模式' : '切換為深色模式'"
          :class="[
            'w-full flex items-center rounded-xl text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700/70 hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer',
            isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2',
          ]"
          @click="toggleDarkMode"
        >
          <Sun v-if="isDark" :size="16" class="shrink-0 text-amber-400" />
          <Moon v-else :size="16" class="shrink-0 text-gray-500" />
          <span v-if="!isSidebarCollapsed" class="truncate">
            {{ isDark ? '切換淺色模式' : '切換深色模式' }}
          </span>
        </button>

        <div
          v-if="user"
          :class="[
            'flex items-center rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70',
            isSidebarCollapsed ? 'justify-center p-1.5' : 'justify-between gap-2 px-2.5 py-2',
          ]"
        >
          <div v-if="!isSidebarCollapsed" class="flex items-center gap-2 min-w-0">
            <span class="w-7 h-7 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center shrink-0">
              {{ userInitial }}
            </span>
            <span class="text-xs font-semibold text-gray-700 dark:text-gray-200 truncate">
              {{ user.displayName }}
            </span>
          </div>

          <button
            type="button"
            title="登出"
            aria-label="登出"
            class="p-1.5 rounded-lg text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors shrink-0 cursor-pointer"
            @click="logout"
          >
            <LogOut :size="15" />
          </button>
        </div>
      </div>
    </aside>

    <!-- 頂部導覽列：未登入時全寬度顯示；登入後僅於 < lg（手機／平板）顯示 -->
    <nav
      :class="[
        'bg-white/95 dark:bg-gray-800/95 backdrop-blur-xs border-b border-gray-200 dark:border-gray-700 sticky top-0 z-20',
        isAuthenticated ? 'lg:hidden' : '',
      ]"
    >
      <div
        :class="[
          isAuthenticated ? 'max-w-6xl' : maxWidthClass,
          'mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2',
        ]"
      >
        <!-- 左側：品牌 Logo + 平板主導覽 (sm ~ md) -->
        <div class="flex items-center gap-3 sm:gap-4 min-w-0">
          <RouterLink
            to="/"
            class="flex items-center gap-2 shrink-0"
          >
            <img
              :src="BRAND_LOGO_URL"
              alt="觀察K"
              class="w-7 h-7 rounded-lg shrink-0 shadow-xs"
            />
            <span class="text-base sm:text-lg font-bold tracking-tight text-gray-900 dark:text-white">
              觀察K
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
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap',
                activeNav === item.key
                  ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white',
              ]"
            >
              <component :is="item.icon" :size="14" />
              <span>{{ item.shortLabel }}</span>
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
            <span class="hidden md:inline">搜尋</span>
          </button>

          <slot name="headerRightExtra" />

          <ThemeToggle />

          <div v-if="isAuthenticated && user" class="flex items-center gap-1.5">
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

    <!-- 主內容區：登入後於 lg+ 自動右移預留左側欄寬度 -->
    <div
      :class="[
        'transition-[padding] duration-200 ease-out',
        isAuthenticated ? (isSidebarCollapsed ? 'lg:pl-16' : 'lg:pl-56') : '',
      ]"
    >
      <slot />
    </div>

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
