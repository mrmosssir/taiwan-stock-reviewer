<script setup lang="ts">
import { Sun, Moon } from '@lucide/vue';
import { toggleDarkMode, useDarkMode } from '../composables/useDarkMode';

const isDark = useDarkMode();
</script>

<template>
  <button
    type="button"
    class="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors text-gray-500 dark:text-gray-400 cursor-pointer"
    aria-label="切換深淺色主題"
    :title="isDark ? '切換為淺色模式' : '切換為深色模式'"
    @click="toggleDarkMode"
  >
    <Sun v-if="isDark" :size="20" />
    <Moon v-else :size="20" />
  </button>
</template>
