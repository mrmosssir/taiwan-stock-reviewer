<script setup lang="ts">
import { ref, watch } from 'vue';
import { Sun, Moon } from '@lucide/vue';

function getInitialDark(): boolean {
  if (typeof window === 'undefined') return false;
  const saved = localStorage.getItem('theme');
  if (saved) return saved === 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

const isDark = ref<boolean>(getInitialDark());

watch(
  isDark,
  (val) => {
    const root = document.documentElement;
    if (val) {
      root.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
    window.dispatchEvent(new Event('theme-change'));
  },
  { immediate: true }
);
</script>

<template>
  <button
    type="button"
    class="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors text-gray-500 dark:text-gray-400 cursor-pointer"
    aria-label="Toggle theme"
    @click="isDark = !isDark"
  >
    <Sun v-if="isDark" :size="20" />
    <Moon v-else :size="20" />
  </button>
</template>
