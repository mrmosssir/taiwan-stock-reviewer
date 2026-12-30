<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { useAuthStore } from './stores/auth';
import LoginModal from './components/LoginModal.vue';
import WatchlistImportModal from './components/WatchlistImportModal.vue';

const authStore = useAuthStore();
const { isCheckingAuth } = storeToRefs(authStore);
</script>

<template>
  <div
    v-if="isCheckingAuth"
    class="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center"
  >
    <div
      class="flex items-center gap-3 px-5 py-3.5 rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm text-sm text-gray-600 dark:text-gray-300"
    >
      <span
        class="w-5 h-5 border-2 border-blue-600 dark:border-blue-400 border-t-transparent rounded-full animate-spin"
      />
      <span>驗證登入狀態中...</span>
    </div>
  </div>
  <RouterView v-else />
  <LoginModal />
  <WatchlistImportModal />
</template>
