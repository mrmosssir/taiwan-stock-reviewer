<script setup lang="ts">
import { computed, ref } from 'vue';
import { Sparkles, ChevronDown, ChevronUp } from '@lucide/vue';
import type { StockConceptTag } from '../../api';

const TIER_LABELS: Record<string, string> = {
  upstream: '上游',
  midstream: '中游',
  downstream: '下游',
};

const props = defineProps<{
  concepts: StockConceptTag[];
}>();

const showAllConcepts = ref(false);
const visibleConcepts = computed(() =>
  showAllConcepts.value ? props.concepts : props.concepts.slice(0, 3)
);
const hasMoreConcepts = computed(() => props.concepts.length > 3);
const getTierLabel = (tier?: string | null) => (tier ? TIER_LABELS[tier] || tier : null);
</script>

<template>
  <div
    v-if="concepts.length > 0"
    class="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-6 sm:mb-8"
  >
    <div class="flex items-center justify-between mb-4 border-l-4 border-indigo-500 pl-3">
      <div class="flex items-center gap-2 text-gray-700 dark:text-gray-200 font-bold">
        <Sparkles :size="19" class="text-indigo-500" />
        <h3>概念題材與產業定位</h3>
        <span class="text-xs font-normal text-gray-400 dark:text-gray-500">
          ({{ concepts.length }})
        </span>
      </div>
      <button
        v-if="hasMoreConcepts"
        type="button"
        class="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
        @click="showAllConcepts = !showAllConcepts"
      >
        <span>{{ showAllConcepts ? '收合' : `展開全部 ${concepts.length} 項` }}</span>
        <ChevronUp v-if="showAllConcepts" :size="14" />
        <ChevronDown v-else :size="14" />
      </button>
    </div>

    <div class="divide-y divide-gray-100 dark:divide-gray-700/70">
      <div v-for="c in visibleConcepts" :key="c.id" class="py-3 first:pt-0 last:pb-0">
        <div class="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-1">
          <RouterLink
            :to="`/concepts/${encodeURIComponent(c.id)}`"
            class="text-sm font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            #{{ c.name }}
          </RouterLink>
          <span
            :class="[
              'text-[10px] font-semibold px-1.5 py-0.5 rounded',
              c.kind === 'theme'
                ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300'
                : 'bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-gray-300',
            ]"
          >
            {{ c.kind === 'theme' ? '概念' : '產業鏈' }}
          </span>
          <span
            v-if="getTierLabel(c.tier)"
            class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300"
          >
            {{ getTierLabel(c.tier) }}
          </span>
          <span
            v-if="c.stageRole === 'primary'"
            class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            主力
          </span>
        </div>
        <p v-if="c.detail" class="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
          {{ c.detail }}
        </p>
        <p v-else class="text-xs text-gray-400 dark:text-gray-500">尚無詳細產業說明</p>
      </div>
    </div>

    <button
      v-if="hasMoreConcepts && !showAllConcepts"
      type="button"
      class="mt-3 w-full py-2 rounded-xl text-xs font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/40 transition-colors cursor-pointer flex items-center justify-center gap-1"
      @click="showAllConcepts = true"
    >
      <span>顯示其餘 {{ concepts.length - 3 }} 項概念與產業說明</span>
      <ChevronDown :size="14" />
    </button>
  </div>
</template>
