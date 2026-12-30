<script setup lang="ts">
import { computed } from 'vue';
import { Trash2, TrendingUp, TrendingDown } from '@lucide/vue';
import type {
  StockTicker,
  InstCostRankingItem,
  MajorHolderRankingItem,
  ChipCleanlinessItem,
  MonthlyMacdPickItem,
} from '../api';

const props = withDefaults(
  defineProps<{
    symbol: string;
    ticker?: StockTicker;
    error?: string;
    loading?: boolean;
    readOnly?: boolean;
    rank?: number;
    instRanking?: InstCostRankingItem;
    activeInstPeriod?: '1d' | '6d' | '12d';
    majorHolderRanking?: MajorHolderRankingItem;
    chipCleanliness?: ChipCleanlinessItem;
    monthlyMacdPick?: MonthlyMacdPickItem;
  }>(),
  {
    activeInstPeriod: '1d',
    readOnly: false,
    loading: false,
  }
);

const emit = defineEmits<{
  remove: [symbol: string];
}>();

const showSkeleton = computed(
  () =>
    props.loading &&
    !props.ticker &&
    !props.instRanking &&
    !props.majorHolderRanking &&
    !props.chipCleanliness &&
    !props.monthlyMacdPick
);

const displayName = computed(
  () =>
    props.ticker?.name ||
    props.instRanking?.name ||
    props.majorHolderRanking?.name ||
    props.chipCleanliness?.name ||
    props.monthlyMacdPick?.name ||
    ''
);

const displaySub = computed(
  () =>
    props.ticker?.exchange ||
    props.ticker?.market ||
    props.instRanking?.industry ||
    props.majorHolderRanking?.industry ||
    props.chipCleanliness?.industry ||
    props.monthlyMacdPick?.industry ||
    ''
);

const displayPrice = computed(() =>
  props.ticker?.lastClose !== undefined &&
  props.ticker?.lastClose !== null &&
  props.ticker.lastClose > 0
    ? props.ticker.lastClose
    : props.instRanking?.close ||
      props.majorHolderRanking?.close ||
      props.chipCleanliness?.close ||
      props.monthlyMacdPick?.close
);

const hasChange = computed(
  () =>
    (props.ticker?.lastChange !== undefined &&
      props.ticker?.lastChange !== null &&
      props.ticker?.lastChangePct !== undefined &&
      props.ticker?.lastChangePct !== null) ||
    (props.majorHolderRanking !== undefined && props.majorHolderRanking.close > 0) ||
    (props.chipCleanliness !== undefined && props.chipCleanliness.close > 0) ||
    (props.monthlyMacdPick !== undefined && props.monthlyMacdPick.close > 0)
);

const lastChange = computed(() =>
  props.ticker?.lastChange !== undefined && props.ticker?.lastChange !== null
    ? props.ticker.lastChange
    : (props.majorHolderRanking?.change ??
      props.chipCleanliness?.change ??
      props.monthlyMacdPick?.change ??
      0)
);

const lastChangePct = computed(() =>
  props.ticker?.lastChangePct !== undefined && props.ticker?.lastChangePct !== null
    ? props.ticker.lastChangePct
    : (props.majorHolderRanking?.changePct ??
      props.chipCleanliness?.changePct ??
      props.monthlyMacdPick?.changePct ??
      0)
);

const isUp = computed(() => hasChange.value && lastChange.value > 0);
const isDown = computed(() => hasChange.value && lastChange.value < 0);

const refCostPrice = computed(() =>
  props.activeInstPeriod === '12d' ? props.instRanking?.avgCost12d : props.instRanking?.avgCost6d
);

const costBiasPct = computed(() =>
  refCostPrice.value && refCostPrice.value > 0 && displayPrice.value
    ? ((displayPrice.value - refCostPrice.value) / refCostPrice.value) * 100
    : null
);
</script>

<template>
  <div
    v-if="showSkeleton"
    class="animate-pulse flex items-center justify-between p-4 bg-white dark:bg-gray-800 border-b border-gray-100 dark:border-gray-700"
  >
    <div class="flex gap-4">
      <div class="w-12 h-6 bg-gray-200 dark:bg-gray-700 rounded" />
      <div class="w-24 h-6 bg-gray-200 dark:bg-gray-700 rounded" />
    </div>
    <div class="w-20 h-6 bg-gray-200 dark:bg-gray-700 rounded" />
  </div>

  <div
    v-else-if="error"
    class="flex items-center justify-between p-4 bg-red-50 dark:bg-red-900/10 border-b border-red-100 dark:border-red-900/20 text-red-600 dark:text-red-400 text-sm"
  >
    <span>{{ symbol }}: {{ error }}</span>
    <button
      v-if="!readOnly"
      type="button"
      class="p-1 hover:bg-red-100 dark:bg-red-900/20 rounded cursor-pointer"
      @click="emit('remove', symbol)"
    >
      <Trash2 :size="16" />
    </button>
  </div>

  <div
    v-else
    class="group flex flex-wrap items-center justify-between gap-x-3 gap-y-2 p-3.5 sm:p-4 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700/50 border-b border-gray-100 dark:border-gray-700 transition-colors"
  >
    <RouterLink
      :to="`/stock/${symbol}`"
      class="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0 hover:opacity-80 transition-opacity"
    >
      <span
        v-if="rank !== undefined"
        :class="[
          'w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
          rank === 1 && 'bg-amber-400 text-amber-950 shadow-xs',
          rank === 2 && 'bg-gray-300 text-gray-800 dark:bg-gray-600 dark:text-gray-100',
          rank === 3 && 'bg-amber-700/80 text-white',
          rank > 3 && 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
        ]"
      >
        {{ rank }}
      </span>

      <div class="flex flex-col min-w-0">
        <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <span class="font-bold text-gray-900 dark:text-white shrink-0">{{ symbol }}</span>
          <span class="text-sm font-medium text-gray-700 dark:text-gray-300 truncate">
            {{ displayName }}
          </span>
        </div>
        <span class="text-xs text-gray-400 dark:text-gray-500 truncate">{{ displaySub }}</span>
      </div>
    </RouterLink>

    <!-- 外資 + 投信 1 / 6 / 12 日投入成本佔總市值比與推估成本價 -->
    <div
      v-if="instRanking"
      class="order-last sm:order-none w-full sm:w-auto flex flex-col items-start sm:items-end gap-1 text-xs pt-1 sm:pt-0 border-t sm:border-t-0 border-gray-100 dark:border-gray-700/60"
    >
      <div class="flex flex-wrap items-center gap-1.5">
        <span
          :class="[
            'px-2 py-0.5 rounded-md font-medium border transition-colors',
            activeInstPeriod === '1d'
              ? 'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800/60 font-bold'
              : 'bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-900/50 dark:text-gray-400 dark:border-gray-700',
          ]"
        >
          1日: {{ instRanking.ratio1d >= 0 ? '+' : '' }}{{ instRanking.ratio1d.toFixed(2) }}%
        </span>
        <span
          :class="[
            'px-2 py-0.5 rounded-md font-medium border transition-colors',
            activeInstPeriod === '6d'
              ? 'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800/60 font-bold'
              : 'bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-900/50 dark:text-gray-400 dark:border-gray-700',
          ]"
        >
          6日: {{ instRanking.ratio6d >= 0 ? '+' : '' }}{{ instRanking.ratio6d.toFixed(2) }}%
        </span>
        <span
          :class="[
            'px-2 py-0.5 rounded-md font-medium border transition-colors',
            activeInstPeriod === '12d'
              ? 'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800/60 font-bold'
              : 'bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-900/50 dark:text-gray-400 dark:border-gray-700',
          ]"
        >
          12日: {{ instRanking.ratio12d >= 0 ? '+' : '' }}{{ instRanking.ratio12d.toFixed(2) }}%
        </span>
      </div>

      <div v-if="refCostPrice && refCostPrice > 0" class="text-[11px] text-gray-500 dark:text-gray-400">
        外投成本約 <strong class="text-gray-700 dark:text-gray-200">{{ refCostPrice.toFixed(2) }}</strong> 元
        <span
          v-if="costBiasPct !== null"
          :class="['ml-1 font-medium', costBiasPct >= 0 ? 'text-red-500' : 'text-emerald-500']"
        >
          (距現價 {{ costBiasPct >= 0 ? '+' : '' }}{{ costBiasPct.toFixed(1) }}%)
        </span>
      </div>
    </div>

    <!-- 400 張以上大戶持股比例週增持資訊 -->
    <div
      v-if="majorHolderRanking"
      class="order-last sm:order-none w-full sm:w-auto flex flex-col items-start sm:items-end gap-1 text-xs pt-1 sm:pt-0 border-t sm:border-t-0 border-gray-100 dark:border-gray-700/60"
    >
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="px-2 py-0.5 rounded-md font-bold border bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60">
          週增 {{ majorHolderRanking.diff400 >= 0 ? '+' : '' }}{{ majorHolderRanking.diff400.toFixed(2) }}%
        </span>
        <span class="px-2 py-0.5 rounded-md font-medium border bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-900/50 dark:text-gray-300 dark:border-gray-700">
          {{ majorHolderRanking.prevRatio400.toFixed(2) }}% → {{ majorHolderRanking.latestRatio400.toFixed(2) }}%
        </span>
      </div>
      <div class="text-[11px] text-gray-500 dark:text-gray-400">
        400張大戶
        <strong class="text-gray-700 dark:text-gray-200">
          {{ majorHolderRanking.latestHolders400.toLocaleString() }}
        </strong>
        人
        <span
          v-if="majorHolderRanking.holdersDiff400 !== 0"
          :class="[
            'ml-1 font-medium',
            majorHolderRanking.holdersDiff400 > 0 ? 'text-red-500' : 'text-emerald-500',
          ]"
        >
          ({{ majorHolderRanking.holdersDiff400 > 0 ? '+' : '' }}{{ majorHolderRanking.holdersDiff400 }} 人)
        </span>
      </div>
    </div>

    <!-- 籌碼潔淨度 0~100 評分與核心指標 -->
    <div
      v-if="chipCleanliness"
      class="order-last sm:order-none w-full sm:w-auto flex flex-col items-start sm:items-end gap-1 text-xs pt-1 sm:pt-0 border-t sm:border-t-0 border-gray-100 dark:border-gray-700/60"
    >
      <div class="flex flex-wrap items-center gap-1.5">
        <span
          :class="[
            'px-2 py-0.5 rounded-md font-bold border',
            chipCleanliness.status === 'ultra_clean' &&
              'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
            chipCleanliness.status === 'clean' &&
              'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60',
            chipCleanliness.status === 'neutral' &&
              'bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-900/50 dark:text-gray-300 dark:border-gray-700',
            chipCleanliness.status === 'messy' &&
              'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
            chipCleanliness.status === 'dump_alert' &&
              'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/60',
          ]"
        >
          {{ chipCleanliness.score }} 分 · {{ chipCleanliness.statusLabel }}
        </span>
        <span
          v-for="tag in chipCleanliness.tags.slice(0, 2)"
          :key="tag"
          class="px-1.5 py-0.5 rounded text-[11px] bg-gray-100 text-gray-600 dark:bg-gray-700/70 dark:text-gray-300"
        >
          {{ tag }}
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-gray-500 dark:text-gray-400">
        <span>
          大戶 {{ chipCleanliness.latestRatio400.toFixed(1) }}%
          <strong
            :class="[
              'ml-0.5',
              chipCleanliness.diff400 > 0
                ? 'text-red-500'
                : chipCleanliness.diff400 < 0
                  ? 'text-emerald-500'
                  : '',
            ]"
          >
            ({{ chipCleanliness.diff400 >= 0 ? '+' : '' }}{{ chipCleanliness.diff400.toFixed(1) }}%)
          </strong>
        </span>
        <span>
          股東
          <strong
            :class="[
              'ml-0.5',
              chipCleanliness.holdersChangePct < 0
                ? 'text-red-500'
                : chipCleanliness.holdersChangePct > 0
                  ? 'text-emerald-500'
                  : '',
            ]"
          >
            {{ chipCleanliness.holdersChangePct >= 0 ? '+' : '' }}{{ chipCleanliness.holdersChangePct.toFixed(1) }}%
          </strong>
        </span>
        <span v-if="chipCleanliness.hasMarginData">
          融資 {{ chipCleanliness.marginUsagePct.toFixed(0) }}%
          <strong
            :class="[
              'ml-0.5',
              chipCleanliness.marginDiff5d < 0
                ? 'text-red-500'
                : chipCleanliness.marginDiff5d > 0
                  ? 'text-emerald-500'
                  : '',
            ]"
          >
            ({{ chipCleanliness.marginDiff5d >= 0 ? '+' : '' }}{{ chipCleanliness.marginDiff5d.toLocaleString() }}張)
          </strong>
        </span>
      </div>
    </div>

    <!-- 月 K MACD 第一根小紅柱選股明細 -->
    <div
      v-if="monthlyMacdPick"
      class="order-last sm:order-none w-full sm:w-auto flex flex-col items-start sm:items-end gap-1 text-xs pt-1 sm:pt-0 border-t sm:border-t-0 border-gray-100 dark:border-gray-700/60"
    >
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="px-2 py-0.5 rounded-md font-bold border bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60">
          連綠 {{ monthlyMacdPick.prevGreenMonths }} 月翻紅
        </span>
        <span class="px-2 py-0.5 rounded-md font-medium border bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-900/50 dark:text-gray-300 dark:border-gray-700">
          本月 {{ monthlyMacdPick.monthGainPct >= 0 ? '+' : '' }}{{ monthlyMacdPick.monthGainPct.toFixed(1) }}%
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-gray-500 dark:text-gray-400">
        <span>
          防守低點 <strong class="text-gray-700 dark:text-gray-200">{{ monthlyMacdPick.entryLow.toFixed(2) }}</strong>
        </span>
        <span>
          5月線 <strong class="text-gray-700 dark:text-gray-200">{{ monthlyMacdPick.ma5.toFixed(2) }}</strong>
        </span>
        <span>
          日均量 <strong class="text-gray-700 dark:text-gray-200">{{ monthlyMacdPick.avgDailyLots.toLocaleString() }}</strong> 張
        </span>
      </div>
    </div>

    <div class="flex items-center gap-2 sm:gap-5 shrink-0">
      <div class="flex flex-col items-end min-w-[76px] sm:min-w-[85px]">
        <span
          :class="[
            'text-base sm:text-lg font-semibold',
            isUp && 'text-red-600 dark:text-red-400',
            isDown && 'text-green-600 dark:text-green-400',
            !isUp && !isDown && 'text-gray-900 dark:text-white',
          ]"
        >
          {{ displayPrice !== undefined ? displayPrice.toFixed(2) : '-' }}
        </span>
        <div
          :class="[
            'flex items-center text-[11px] sm:text-xs font-medium whitespace-nowrap',
            isUp && 'text-red-600 dark:text-red-400',
            isDown && 'text-green-600 dark:text-green-400',
            !isUp && !isDown && 'text-gray-500 dark:text-gray-400',
          ]"
        >
          <TrendingUp v-if="isUp" :size="12" class="mr-0.5 sm:mr-1 shrink-0" />
          <TrendingDown v-if="isDown" :size="12" class="mr-0.5 sm:mr-1 shrink-0" />
          <span v-if="hasChange">
            {{ lastChange > 0 ? '+' : '' }}{{ lastChange.toFixed(2) }} ({{ lastChangePct.toFixed(2) }}%)
          </span>
          <span v-else>-</span>
        </div>
      </div>

      <div
        v-if="!readOnly"
        class="flex items-center sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
      >
        <button
          type="button"
          class="p-2 text-gray-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-full transition-all cursor-pointer"
          title="刪除"
          @click="emit('remove', symbol)"
        >
          <Trash2 :size="17" />
        </button>
      </div>
    </div>
  </div>
</template>
