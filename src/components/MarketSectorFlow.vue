<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Flame,
  Building2,
  PieChart,
  Zap,
  Sparkles,
  LayoutGrid,
} from '@lucide/vue';
import type { SectorFlowItem, ConceptFlowItem, SectorStockRepresentative } from '../api';
import { formatBillion } from '../utils/formatters';

const props = defineProps<{
  date: string;
  sectors: SectorFlowItem[];
  isLoading: boolean;
  conceptDate: string;
  concepts: ConceptFlowItem[];
  isConceptLoading: boolean;
}>();

const emit = defineEmits<{
  refresh: [rebuild?: boolean];
  refreshConcepts: [rebuild?: boolean];
  groupModeChange: [mode: 'concepts' | 'sectors'];
}>();

interface UnifiedFlowItem {
  id: string;
  label: string;
  kind?: 'theme' | 'chain';
  navigateTo: string;
  stockCount: number;
  upCount: number;
  downCount: number;
  avgChangePct: number;
  turnover: number;
  turnoverRatio: number;
  ratioDiff1d: number;
  ratioDiff5d: number;
  instNetAmount: number;
  foreignNetAmount: number;
  trustNetAmount: number;
  topInflowStocks: SectorStockRepresentative[];
  topOutflowStocks: SectorStockRepresentative[];
}

const BAR_COLORS = [
  'bg-blue-500',
  'bg-indigo-500',
  'bg-purple-500',
  'bg-pink-500',
  'bg-rose-500',
  'bg-orange-500',
  'bg-amber-500',
  'bg-teal-500',
];

const router = useRouter();
const groupMode = ref<'concepts' | 'sectors'>('concepts');
const conceptKind = ref<'all' | 'theme' | 'chain'>('all');
const flowMode = ref<'composite' | 'inst' | 'turnover'>('composite');

const handleGroupSwitch = (next: 'concepts' | 'sectors') => {
  groupMode.value = next;
  emit('groupModeChange', next);
};

const activeDate = computed(() => (groupMode.value === 'concepts' ? props.conceptDate : props.date));
const activeLoading = computed(() =>
  groupMode.value === 'concepts' ? props.isConceptLoading : props.isLoading
);

const activeItems = computed<UnifiedFlowItem[]>(() => {
  if (groupMode.value === 'concepts') {
    return props.concepts
      .filter((c) => conceptKind.value === 'all' || c.kind === conceptKind.value)
      .map((c) => ({
        id: c.conceptId,
        label: c.conceptName,
        kind: c.kind,
        navigateTo: `/concepts/${encodeURIComponent(c.conceptId)}`,
        stockCount: c.stockCount,
        upCount: c.upCount,
        downCount: c.downCount,
        avgChangePct: c.avgChangePct,
        turnover: c.turnover,
        turnoverRatio: c.turnoverRatio,
        ratioDiff1d: c.ratioDiff1d,
        ratioDiff5d: c.ratioDiff5d,
        instNetAmount: c.instNetAmount,
        foreignNetAmount: c.foreignNetAmount,
        trustNetAmount: c.trustNetAmount,
        topInflowStocks: c.topInflowStocks,
        topOutflowStocks: c.topOutflowStocks,
      }));
  }
  return props.sectors.map((s) => ({
    id: s.industry,
    label: s.industry,
    navigateTo: `/industries/${encodeURIComponent(s.industry)}`,
    stockCount: s.stockCount,
    upCount: s.upCount,
    downCount: s.downCount,
    avgChangePct: s.avgChangePct,
    turnover: s.turnover,
    turnoverRatio: s.turnoverRatio,
    ratioDiff1d: s.ratioDiff1d,
    ratioDiff5d: s.ratioDiff5d,
    instNetAmount: s.instNetAmount,
    foreignNetAmount: s.foreignNetAmount,
    trustNetAmount: s.trustNetAmount,
    topInflowStocks: s.topInflowStocks,
    topOutflowStocks: s.topOutflowStocks,
  }));
});

const topShareItems = computed(() =>
  [...activeItems.value].sort((a, b) => b.turnoverRatio - a.turnoverRatio).slice(0, 8)
);

const maxTopShareRatio = computed(() =>
  topShareItems.value.length > 0 ? Math.max(1, topShareItems.value[0].turnoverRatio) : 1
);

const otherShareRatio = computed(() => {
  if (groupMode.value !== 'sectors') return 0;
  const topSum = topShareItems.value.reduce((acc, s) => acc + s.turnoverRatio, 0);
  return Math.max(0, Number((100 - topSum).toFixed(2)));
});

const getDiff = (s: UnifiedFlowItem) => (s.ratioDiff5d !== 0 ? s.ratioDiff5d : s.ratioDiff1d);

const flowLists = computed(() => {
  const items = activeItems.value;

  const calcInflowStrength = (s: UnifiedFlowItem) => {
    const diff = getDiff(s);
    const instBillion = s.instNetAmount / 1e8;
    const instToTurnoverPct = s.turnover > 0 ? (s.instNetAmount / s.turnover) * 100 : 0;
    const breadthRatio = s.stockCount > 0 ? (s.upCount - s.downCount) / s.stockCount : 0;

    return (
      s.avgChangePct * 12 +
      breadthRatio * 18 +
      Math.max(-15, Math.min(25, instBillion * 1.2)) +
      Math.max(-15, Math.min(20, instToTurnoverPct * 1.5)) +
      diff * 6
    );
  };

  const calcOutflowWeakness = (s: UnifiedFlowItem) => {
    const diff = getDiff(s);
    const instBillion = s.instNetAmount / 1e8;
    const instToTurnoverPct = s.turnover > 0 ? (s.instNetAmount / s.turnover) * 100 : 0;
    const breadthRatio = s.stockCount > 0 ? (s.upCount - s.downCount) / s.stockCount : 0;

    const panicVolumePenalty = s.avgChangePct < -0.5 && diff > 0 ? -diff * 5 : diff * 4;
    return (
      s.avgChangePct * 12 +
      breadthRatio * 18 +
      Math.max(-25, Math.min(15, instBillion * 1.2)) +
      Math.max(-20, Math.min(15, instToTurnoverPct * 1.5)) +
      panicVolumePenalty
    );
  };

  if (flowMode.value === 'composite') {
    const inflow = [...items]
      .filter(
        (s) =>
          (s.avgChangePct > -0.3 &&
            (s.instNetAmount > 0 || getDiff(s) > 0 || s.avgChangePct > 0.3)) ||
          calcInflowStrength(s) > 0
      )
      .sort((a, b) => calcInflowStrength(b) - calcInflowStrength(a))
      .slice(0, 10);

    const inflowSet = new Set(inflow.map((s) => s.id));
    const outflow = [...items]
      .filter(
        (s) =>
          !inflowSet.has(s.id) && (s.avgChangePct < 0 || s.instNetAmount < 0 || getDiff(s) < 0)
      )
      .sort((a, b) => calcOutflowWeakness(a) - calcOutflowWeakness(b))
      .slice(0, 10);

    return { inflowList: inflow, outflowList: outflow };
  }

  if (flowMode.value === 'inst') {
    const inflow = [...items]
      .filter((s) => s.instNetAmount > 0)
      .sort((a, b) => b.instNetAmount / 1e8 + b.avgChangePct * 3 - (a.instNetAmount / 1e8 + a.avgChangePct * 3))
      .slice(0, 10);

    const outflow = [...items]
      .filter((s) => s.instNetAmount < 0)
      .sort((a, b) => a.instNetAmount / 1e8 + a.avgChangePct * 3 - (b.instNetAmount / 1e8 + b.avgChangePct * 3))
      .slice(0, 10);

    return { inflowList: inflow, outflowList: outflow };
  }

  const inflow = [...items]
    .filter((s) => getDiff(s) > 0 && (s.avgChangePct >= -0.3 || s.upCount >= s.downCount))
    .sort((a, b) => getDiff(b) * 4 + b.avgChangePct * 1.5 - (getDiff(a) * 4 + a.avgChangePct * 1.5))
    .slice(0, 10);

  const inflowSet = new Set(inflow.map((s) => s.id));
  const outflow = [...items]
    .filter(
      (s) => !inflowSet.has(s.id) && (getDiff(s) < 0 || (getDiff(s) > 0 && s.avgChangePct < -0.5))
    )
    .sort((a, b) => getDiff(a) * 3 + a.avgChangePct * 2 - (getDiff(b) * 3 + b.avgChangePct * 2))
    .slice(0, 10);

  return { inflowList: inflow, outflowList: outflow };
});

const unitLabel = computed(() => (groupMode.value === 'concepts' ? '概念' : '族群'));

const CONCEPT_KIND_OPTIONS = [
  { key: 'all', label: '全部概念' },
  { key: 'theme', label: '熱門題材' },
  { key: 'chain', label: '產業鏈' },
] as const;

const handleRefresh = () => {
  if (groupMode.value === 'concepts') {
    emit('refreshConcepts', true);
  } else {
    emit('refresh', true);
  }
};
</script>

<template>
  <div class="bg-white dark:bg-gray-800 rounded-2xl p-5 border border-gray-200 dark:border-gray-700 shadow-sm space-y-5">
    <!-- 標題與控制列 -->
    <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100 dark:border-gray-700">
      <div class="flex flex-wrap items-center gap-2.5">
        <div class="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
          <PieChart :size="20" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base font-bold text-gray-900 dark:text-white">
              大盤資金流向佔比與流入／流出排行
            </h2>
            <span
              v-if="activeDate"
              class="px-2 py-0.5 rounded-md text-[11px] font-mono bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300"
            >
              統計日：{{ activeDate }}
            </span>
          </div>
          <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            結合全市場「加權漲跌幅 ＋ 漲跌家數比 ＋ 成交比重變化 ＋ 外投買賣超」綜合排序，過濾假流入與冷門雜訊
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="flex items-center bg-gray-100 dark:bg-gray-700/80 p-1 rounded-lg text-xs">
          <button
            type="button"
            :class="[
              'flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer',
              groupMode === 'concepts'
                ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="handleGroupSwitch('concepts')"
          >
            <Sparkles :size="13" />
            概念題材
          </button>
          <button
            type="button"
            :class="[
              'flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer',
              groupMode === 'sectors'
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="handleGroupSwitch('sectors')"
          >
            <LayoutGrid :size="13" />
            官方產業
          </button>
        </div>

        <div class="flex items-center bg-gray-100 dark:bg-gray-700/80 p-1 rounded-lg text-xs">
          <button
            type="button"
            :class="[
              'flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer',
              flowMode === 'composite'
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="flowMode = 'composite'"
          >
            <Zap :size="13" />
            價量籌碼綜合
          </button>
          <button
            type="button"
            :class="[
              'flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer',
              flowMode === 'inst'
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="flowMode = 'inst'"
          >
            <Building2 :size="13" />
            外投主力＋漲跌
          </button>
          <button
            type="button"
            :class="[
              'flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer',
              flowMode === 'turnover'
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="flowMode = 'turnover'"
          >
            <Flame :size="13" />
            成交佔比＋價向
          </button>
        </div>

        <button
          type="button"
          :disabled="activeLoading"
          :title="`從 R2 最新選股快照重新計算${unitLabel}流向`"
          class="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 cursor-pointer"
          @click="handleRefresh"
        >
          <RefreshCw :size="13" :class="activeLoading ? 'animate-spin' : ''" />
          重算流向
        </button>
      </div>
    </div>

    <!-- 概念模式次篩選 -->
    <div v-if="groupMode === 'concepts'" class="flex flex-wrap items-center justify-between gap-2 -mt-2">
      <div class="flex items-center gap-1.5 text-xs">
        <button
          v-for="opt in CONCEPT_KIND_OPTIONS"
          :key="opt.key"
          type="button"
          :class="[
            'px-2.5 py-1 rounded-lg border transition-colors cursor-pointer',
            conceptKind === opt.key
              ? 'bg-purple-50 dark:bg-purple-950/50 border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-300 font-bold'
              : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700/50',
          ]"
          @click="conceptKind = opt.key"
        >
          {{ opt.label }}
        </button>
      </div>
      <span class="text-[11px] text-gray-400">
        已自動過濾成分股 &lt; 3 檔之概念（共 {{ activeItems.length }} 個）
      </span>
    </div>

    <div v-if="activeLoading && activeItems.length === 0" class="py-10 text-center text-gray-400 text-xs">
      <RefreshCw :size="22" class="animate-spin mx-auto mb-2 text-blue-500" />
      正在統計全市場{{ groupMode === 'concepts' ? '概念題材' : '產業族群' }}資金流向...
    </div>

    <div v-else-if="activeItems.length === 0" class="py-8 text-center text-gray-400 text-xs">
      尚無當日{{ unitLabel }}資金流向資料，請點擊右上角「重算流向」從選股快照生成。
    </div>

    <template v-else>
      <!-- 1. 前 8 大主流資金佔比區塊 -->
      <div class="space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-1 text-xs">
          <span class="font-bold text-gray-800 dark:text-gray-200">
            {{
              groupMode === 'concepts'
                ? '📊 當日最吸金概念題材 Top 8（佔全市場成交比重）'
                : '📊 當日大盤成交資金佔比結構（前 8 大主流族群）'
            }}
          </span>
          <span class="text-gray-400 text-[11px]">
            {{
              groupMode === 'concepts'
                ? '個股可跨題材重疊，佔比總和可 > 100%；括號為較近 5 日均佔比增減 (Δ%)'
                : '括號內為較近 5 日平均成交佔比之增減 (Δ%)'
            }}
          </span>
        </div>

        <div
          v-if="groupMode === 'sectors'"
          class="w-full h-3.5 rounded-full overflow-hidden flex bg-gray-100 dark:bg-gray-700"
        >
          <div
            v-for="(s, idx) in topShareItems"
            :key="s.id"
            :style="{ width: `${Math.max(1.5, s.turnoverRatio)}%` }"
            :class="[BAR_COLORS[idx % BAR_COLORS.length], 'h-full transition-all border-r border-white/20']"
            :title="`${s.label}: ${s.turnoverRatio.toFixed(1)}% (成交 ${(s.turnover / 1e8).toFixed(0)} 億)`"
          />
          <div
            v-if="otherShareRatio > 0"
            :style="{ width: `${otherShareRatio}%` }"
            class="bg-gray-300 dark:bg-gray-600 h-full"
            :title="`其他族群合計: ${otherShareRatio}%`"
          />
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          <button
            v-for="(s, idx) in topShareItems"
            :key="s.id"
            type="button"
            class="text-left p-2.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 hover:bg-blue-50/60 dark:hover:bg-blue-950/30 border border-gray-200/70 dark:border-gray-700/70 flex flex-col justify-between text-xs transition-colors cursor-pointer"
            @click="router.push(s.navigateTo)"
          >
            <div class="flex items-center justify-between gap-1 w-full">
              <span class="inline-flex items-center gap-1.5 font-bold text-gray-800 dark:text-gray-100 truncate">
                <span :class="['w-2.5 h-2.5 rounded-full shrink-0', BAR_COLORS[idx % BAR_COLORS.length]]" />
                {{ s.label }}
              </span>
              <span
                :class="[
                  'text-[11px] font-bold shrink-0',
                  s.avgChangePct >= 0 ? 'text-red-500' : 'text-emerald-500',
                ]"
              >
                {{ s.avgChangePct >= 0 ? '+' : '' }}{{ s.avgChangePct.toFixed(2) }}%
              </span>
            </div>

            <div class="flex items-baseline justify-between mt-1.5 w-full">
              <div>
                <span class="text-base font-black text-gray-900 dark:text-white">
                  {{ s.turnoverRatio.toFixed(1) }}%
                </span>
                <span
                  :class="[
                    'ml-1 text-[11px] font-semibold',
                    getDiff(s) > 0
                      ? 'text-red-500'
                      : getDiff(s) < 0
                        ? 'text-emerald-500'
                        : 'text-gray-400',
                  ]"
                >
                  ({{ getDiff(s) > 0 ? '+' : '' }}{{ getDiff(s).toFixed(1) }}%)
                </span>
              </div>
              <span class="text-[11px] text-gray-400">{{ (s.turnover / 1e8).toFixed(0) }}億</span>
            </div>

            <div
              v-if="groupMode === 'concepts'"
              class="w-full h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden mt-1.5"
            >
              <div
                :style="{ width: `${Math.min(100, Math.max(8, (s.turnoverRatio / maxTopShareRatio) * 100))}%` }"
                :class="['h-full rounded-full', BAR_COLORS[idx % BAR_COLORS.length]]"
              />
            </div>
          </button>
        </div>
      </div>

      <!-- 2. 資金流入 vs 資金流出 雙欄對照排行榜 -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
        <!-- 左欄：資金流入排行 -->
        <div class="rounded-xl border border-red-200/70 dark:border-red-900/50 bg-red-50/20 dark:bg-red-950/10 p-3.5 space-y-2.5">
          <div class="flex items-center justify-between pb-2 border-b border-red-100 dark:border-red-900/40">
            <div class="flex items-center gap-1.5 font-bold text-red-600 dark:text-red-400 text-sm">
              <ArrowUpRight :size="18" />
              {{
                flowMode === 'composite'
                  ? `強勢資金流入${unitLabel} Top 10 (價漲＋量增＋外投買)`
                  : flowMode === 'inst'
                    ? `主力資金淨流入${unitLabel} Top 10 (外投買超＋漲幅加權)`
                    : `人氣資金湧入${unitLabel} Top 10 (佔比擴張＋價強)`
              }}
            </div>
            <span class="text-[11px] text-gray-400">漲跌家數 / 加權均漲幅</span>
          </div>

          <div class="space-y-2">
            <div
              v-if="flowLists.inflowList.length === 0"
              class="py-6 text-center text-xs text-gray-400"
            >
              無明顯強勢流入{{ unitLabel }}
            </div>
            <div
              v-for="(item, idx) in flowLists.inflowList"
              :key="item.id"
              class="p-3 rounded-xl bg-white dark:bg-gray-800/90 border border-gray-200/80 dark:border-gray-700/80 shadow-2xs"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-5 h-5 rounded-full bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-400 text-xs font-bold flex items-center justify-center shrink-0">
                    {{ idx + 1 }}
                  </span>
                  <button
                    type="button"
                    class="font-bold text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400 text-sm truncate cursor-pointer text-left"
                    :title="`點擊查看 ${item.label} 成分股`"
                    @click="router.push(item.navigateTo)"
                  >
                    {{ item.label }}
                  </button>
                  <span
                    v-if="item.kind"
                    :class="[
                      'text-[10px] px-1.5 py-0.5 rounded shrink-0',
                      item.kind === 'chain'
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
                        : 'bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300',
                    ]"
                  >
                    {{ item.kind === 'chain' ? '鏈' : '題材' }}
                  </span>
                  <span class="text-xs font-bold text-red-500 shrink-0">
                    {{
                      flowMode === 'turnover'
                        ? `佔比 ${item.turnoverRatio.toFixed(1)}% (${getDiff(item) >= 0 ? '+' : ''}${getDiff(item).toFixed(2)}%)`
                        : `外投 ${formatBillion(item.instNetAmount)}`
                    }}
                  </span>
                </div>

                <div class="flex items-center gap-2 text-xs shrink-0">
                  <span class="text-[11px] text-gray-400">
                    <strong class="text-red-500">{{ item.upCount }}</strong>漲 /
                    <strong class="text-emerald-500">{{ item.downCount }}</strong>跌
                  </span>
                  <span
                    :class="[
                      'font-bold px-1.5 py-0.5 rounded text-[11px]',
                      item.avgChangePct >= 0
                        ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400',
                    ]"
                  >
                    {{ item.avgChangePct >= 0 ? '+' : '' }}{{ item.avgChangePct.toFixed(2) }}%
                  </span>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                <span>
                  成交佔比：<strong>{{ item.turnoverRatio.toFixed(1) }}%</strong>
                  ({{ getDiff(item) >= 0 ? '+' : '' }}{{ getDiff(item).toFixed(2) }}%)
                </span>
                <span>
                  外資：
                  <strong :class="item.foreignNetAmount >= 0 ? 'text-red-500' : 'text-emerald-500'">
                    {{ formatBillion(item.foreignNetAmount) }}
                  </strong>
                </span>
                <span>
                  投信：
                  <strong :class="item.trustNetAmount >= 0 ? 'text-red-500' : 'text-emerald-500'">
                    {{ formatBillion(item.trustNetAmount) }}
                  </strong>
                </span>
              </div>

              <div
                v-if="item.topInflowStocks && item.topInflowStocks.length > 0"
                class="flex flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-gray-100 dark:border-gray-700/60"
              >
                <span class="text-[11px] text-gray-400 dark:text-gray-500">領漲吸金：</span>
                <button
                  v-for="st in item.topInflowStocks.slice(0, 3)"
                  :key="st.symbol"
                  type="button"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-white dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-gray-200 dark:border-gray-700 transition-colors cursor-pointer"
                  :title="`點擊查看 ${st.symbol} ${st.name} K線 | 漲跌 ${st.changePct >= 0 ? '+' : ''}${st.changePct.toFixed(2)}% | 外投 ${formatBillion(st.instNetAmount)}`"
                  @click="router.push(`/stock/${st.symbol}`)"
                >
                  <span class="font-semibold text-gray-800 dark:text-gray-200">{{ st.name }}</span>
                  <span class="text-gray-400 font-mono">{{ st.symbol }}</span>
                  <span :class="['font-bold', st.changePct >= 0 ? 'text-red-500' : 'text-emerald-500']">
                    {{ st.changePct >= 0 ? '+' : '' }}{{ st.changePct.toFixed(1) }}%
                  </span>
                  <span
                    v-if="Math.abs(st.instNetAmount / 1e8) >= 0.1"
                    class="text-[10px] text-gray-400 dark:text-gray-500"
                  >
                    ({{ st.instNetAmount > 0 ? '+' : '' }}{{ (st.instNetAmount / 1e8).toFixed(1) }}億)
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 右欄：資金流出排行 -->
        <div class="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/20 dark:bg-emerald-950/10 p-3.5 space-y-2.5">
          <div class="flex items-center justify-between pb-2 border-b border-emerald-100 dark:border-emerald-900/40">
            <div class="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400 text-sm">
              <ArrowDownRight :size="18" />
              {{
                flowMode === 'composite'
                  ? `弱勢資金流出${unitLabel} Top 10 (價跌＋外投賣／退潮)`
                  : flowMode === 'inst'
                    ? `主力資金淨流出${unitLabel} Top 10 (外投賣超＋跌幅加權)`
                    : `人氣資金退潮${unitLabel} Top 10 (佔比萎縮／爆量跌)`
              }}
            </div>
            <span class="text-[11px] text-gray-400">漲跌家數 / 加權均漲幅</span>
          </div>

          <div class="space-y-2">
            <div
              v-if="flowLists.outflowList.length === 0"
              class="py-6 text-center text-xs text-gray-400"
            >
              無明顯弱勢流出{{ unitLabel }}
            </div>
            <div
              v-for="(item, idx) in flowLists.outflowList"
              :key="item.id"
              class="p-3 rounded-xl bg-white dark:bg-gray-800/90 border border-gray-200/80 dark:border-gray-700/80 shadow-2xs"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center justify-center shrink-0">
                    {{ idx + 1 }}
                  </span>
                  <button
                    type="button"
                    class="font-bold text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400 text-sm truncate cursor-pointer text-left"
                    :title="`點擊查看 ${item.label} 成分股`"
                    @click="router.push(item.navigateTo)"
                  >
                    {{ item.label }}
                  </button>
                  <span
                    v-if="item.kind"
                    :class="[
                      'text-[10px] px-1.5 py-0.5 rounded shrink-0',
                      item.kind === 'chain'
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
                        : 'bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300',
                    ]"
                  >
                    {{ item.kind === 'chain' ? '鏈' : '題材' }}
                  </span>
                  <span class="text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                    {{
                      flowMode === 'turnover'
                        ? `佔比 ${item.turnoverRatio.toFixed(1)}% (${getDiff(item) >= 0 ? '+' : ''}${getDiff(item).toFixed(2)}%)`
                        : `外投 ${formatBillion(item.instNetAmount)}`
                    }}
                  </span>
                </div>

                <div class="flex items-center gap-2 text-xs shrink-0">
                  <span class="text-[11px] text-gray-400">
                    <strong class="text-red-500">{{ item.upCount }}</strong>漲 /
                    <strong class="text-emerald-500">{{ item.downCount }}</strong>跌
                  </span>
                  <span
                    :class="[
                      'font-bold px-1.5 py-0.5 rounded text-[11px]',
                      item.avgChangePct >= 0
                        ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400',
                    ]"
                  >
                    {{ item.avgChangePct >= 0 ? '+' : '' }}{{ item.avgChangePct.toFixed(2) }}%
                  </span>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                <span>
                  成交佔比：<strong>{{ item.turnoverRatio.toFixed(1) }}%</strong>
                  ({{ getDiff(item) >= 0 ? '+' : '' }}{{ getDiff(item).toFixed(2) }}%)
                </span>
                <span>
                  外資：
                  <strong :class="item.foreignNetAmount >= 0 ? 'text-red-500' : 'text-emerald-500'">
                    {{ formatBillion(item.foreignNetAmount) }}
                  </strong>
                </span>
                <span>
                  投信：
                  <strong :class="item.trustNetAmount >= 0 ? 'text-red-500' : 'text-emerald-500'">
                    {{ formatBillion(item.trustNetAmount) }}
                  </strong>
                </span>
              </div>

              <div
                v-if="item.topOutflowStocks && item.topOutflowStocks.length > 0"
                class="flex flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-gray-100 dark:border-gray-700/60"
              >
                <span class="text-[11px] text-gray-400 dark:text-gray-500">領跌調節：</span>
                <button
                  v-for="st in item.topOutflowStocks.slice(0, 3)"
                  :key="st.symbol"
                  type="button"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-white dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-gray-200 dark:border-gray-700 transition-colors cursor-pointer"
                  :title="`點擊查看 ${st.symbol} ${st.name} K線 | 漲跌 ${st.changePct >= 0 ? '+' : ''}${st.changePct.toFixed(2)}% | 外投 ${formatBillion(st.instNetAmount)}`"
                  @click="router.push(`/stock/${st.symbol}`)"
                >
                  <span class="font-semibold text-gray-800 dark:text-gray-200">{{ st.name }}</span>
                  <span class="text-gray-400 font-mono">{{ st.symbol }}</span>
                  <span :class="['font-bold', st.changePct >= 0 ? 'text-red-500' : 'text-emerald-500']">
                    {{ st.changePct >= 0 ? '+' : '' }}{{ st.changePct.toFixed(1) }}%
                  </span>
                  <span
                    v-if="Math.abs(st.instNetAmount / 1e8) >= 0.1"
                    class="text-[10px] text-gray-400 dark:text-gray-500"
                  >
                    ({{ st.instNetAmount > 0 ? '+' : '' }}{{ (st.instNetAmount / 1e8).toFixed(1) }}億)
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
