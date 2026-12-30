<script setup lang="ts">
import { ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { Lock, User, KeyRound, X, AlertCircle, LogIn } from '@lucide/vue';
import { useAuthStore } from '../stores/auth';

const authStore = useAuthStore();
const { loginModalOpen, authNotice } = storeToRefs(authStore);
const { closeLoginModal, login, clearAuthNotice } = authStore;

const username = ref('');
const password = ref('');
const error = ref<string | null>(null);
const submitting = ref(false);

watch(loginModalOpen, (open) => {
  if (open) {
    username.value = '';
    password.value = '';
    error.value = null;
    submitting.value = false;
  }
});

const handleSubmit = async () => {
  if (!username.value.trim() || !password.value) {
    error.value = '請輸入帳號與密碼';
    return;
  }
  submitting.value = true;
  error.value = null;
  clearAuthNotice();
  const res = await login(username.value, password.value);
  submitting.value = false;
  if (!res.ok) {
    error.value = res.error || '登入失敗';
  } else {
    username.value = '';
    password.value = '';
  }
};
</script>

<template>
  <div
    v-if="loginModalOpen"
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
    @click="closeLoginModal"
  >
    <div
      class="w-full max-w-sm rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden"
      @click.stop
    >
      <div class="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-700">
        <div class="flex items-center gap-2 text-gray-900 dark:text-white font-bold">
          <div class="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Lock :size="16" />
          </div>
          <span>會員登入</span>
        </div>
        <button
          type="button"
          class="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
          aria-label="關閉"
          @click="closeLoginModal"
        >
          <X :size="18" />
        </button>
      </div>

      <form class="p-5 space-y-4" @submit.prevent="handleSubmit">
        <div
          v-if="authNotice"
          class="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 text-xs"
        >
          <AlertCircle :size="15" class="shrink-0 mt-0.5" />
          <span>{{ authNotice }}</span>
        </div>

        <div
          v-if="error"
          class="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-600 dark:text-red-400 text-xs"
        >
          <AlertCircle :size="15" class="shrink-0 mt-0.5" />
          <span>{{ error }}</span>
        </div>

        <div class="space-y-1.5">
          <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300">
            帳號
          </label>
          <div class="relative">
            <User :size="15" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              v-model="username"
              type="text"
              autocomplete="username"
              autofocus
              placeholder="請輸入內部配發帳號"
              class="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-gray-50 dark:bg-gray-900/60 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
            />
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300">
            密碼
          </label>
          <div class="relative">
            <KeyRound :size="15" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              v-model="password"
              type="password"
              autocomplete="current-password"
              placeholder="請輸入密碼"
              class="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-gray-50 dark:bg-gray-900/60 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
            />
          </div>
        </div>

        <button
          type="submit"
          :disabled="submitting"
          class="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <template v-if="submitting">
            <span class="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            <span>驗證中...</span>
          </template>
          <template v-else>
            <LogIn :size="16" />
            <span>登入系統</span>
          </template>
        </button>

        <p class="text-[11px] text-center text-gray-400 dark:text-gray-500 pt-1">
          本系統採內部申請制，同一帳號最多同時登入 5 台裝置（超過將自動登出最早登入的裝置）
        </p>
      </form>
    </div>
  </div>
</template>
