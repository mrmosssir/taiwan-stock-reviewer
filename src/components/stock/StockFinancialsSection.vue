<script setup lang="ts">
import { computed, ref } from 'vue';
import { PieChart, BarChart3, TrendingUp, Wallet } from '@lucide/vue';
import type { ComprehensiveFinancials } from '../../api';

const props = defineProps<{
  financials: ComprehensiveFinancials;
  finLoading: boolean;
  latestClose: number | null;
}>();

const finTab = ref<'monthly' | 'profit' | 'health'>('monthly');

const formatMoney = (val: number | null | undefined): string => {
  if (val === null || val === undefined || !Number.isFinite(val)) return '-';
  const abs = Math.abs(val);
  if (abs >= 1e8) return `${(val / 1e8).toFixed(2)} 億`;
  return `${(val / 1e6).toLocaleString(undefined, { maximumFractionDigits: 1 })} 百萬`;
};

const formatPctText = (pct: number | null | undefined, suffix = '%'): string => {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return '-';
  return `${pct > 0 ? '+' : ''}${pct.toFixed(2)}${suffix}`;
};

const pctClass = (pct: number | null | undefined): string => {
  if (pct === null || pct === undefined || !Number.isFinite(pct))
    return 'text-gray-400 dark:text-gray-500';
  if (pct > 0) return 'text-red-500 font-semibold';
  if (pct < 0) return 'text-emerald-600 dark:text-emerald-400 font-semibold';
  return 'text-gray-500 dark:text-gray-400';
};

const summary = computed(() => props.financials.summary);
const monthlyRev = computed(() => props.financials.monthlyRevenue || []);
const quarterly = computed(() => props.financials.quarterly || []);
const reversedMonthlyRev = computed(() => monthlyRev.value.slice().reverse());
const reversedQuarterly = computed(() => quarterly.value.slice().reverse());

const peRatio = computed(() =>
  props.latestClose &&
  props.latestClose > 0 &&
  summary.value?.ttmEps &&
  summary.value.ttmEps > 0
    ? props.latestClose / summary.value.ttmEps
    : null
);

const recent12Months = computed(() => monthlyRev.value.slice(-12));
const maxMonthRev = computed(() =>
  recent12Months.value.reduce((m, r) => Math.max(m, r.revenue || 0), 0)
);
</script>

<template>
  <div
    v-if="finLoading"
    class="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 animate-pulse space-y-4"
  >
    <div class="h-5 w-48 rounded bg-gray-200 dark:bg-gray-700" />
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <div v-for="i in 4" :key="i" class="h-20 rounded-xl bg-gray-100 dark:bg-gray-900/50" />
    </div>
  </div>

  <div
    v-else
    class="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-5"
  >
    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
      <div class="flex items-center gap-2 text-gray-700 dark:text-gray-200 font-bold border-l-4 border-purple-500 pl-3">
        <PieChart :size="20" class="text-purple-500" />
        <h3>基本面與財務分析</h3>
      </div>
      <div class="flex bg-gray-100 dark:bg-gray-700 p-1 rounded-lg self-start max-w-full overflow-x-auto scrollbar-hide whitespace-nowrap">
        <button
          type="button"
          :class="[
            'px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1 shrink-0 cursor-pointer',
            finTab === 'monthly'
              ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 shadow-sm'
              : 'text-gray-500 dark:text-gray-400',
          ]"
          @click="finTab = 'monthly'"
        >
          <BarChart3 :size="14" /> 月營收動能
        </button>
        <button
          type="button"
          :class="[
            'px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1 shrink-0 cursor-pointer',
            finTab === 'profit'
              ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 shadow-sm'
              : 'text-gray-500 dark:text-gray-400',
          ]"
          @click="finTab = 'profit'"
        >
          <TrendingUp :size="14" /> 獲利與三率
        </button>
        <button
          type="button"
          :class="[
            'px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1 shrink-0 cursor-pointer',
            finTab === 'health'
              ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 shadow-sm'
              : 'text-gray-500 dark:text-gray-400',
          ]"
          @click="finTab = 'health'"
        >
          <Wallet :size="14" /> 體質與現金流
        </button>
      </div>
    </div>

    <!-- 核心基本面摘要卡 (4 格) -->
    <div v-if="summary" class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
      <div class="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
        <div class="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
          <span>最新月營收</span>
          <span v-if="summary.latestRevenuePeriod" class="font-mono text-[10px]">
            {{ summary.latestRevenuePeriod }}
          </span>
        </div>
        <div class="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
          {{ formatMoney(summary.latestRevenue) }}
        </div>
        <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
          <span class="text-gray-500 dark:text-gray-400">
            YoY <span :class="pctClass(summary.latestRevenueYoyPct)">{{ formatPctText(summary.latestRevenueYoyPct) }}</span>
          </span>
          <span class="text-gray-500 dark:text-gray-400">
            MoM <span :class="pctClass(summary.latestRevenueMomPct)">{{ formatPctText(summary.latestRevenueMomPct) }}</span>
          </span>
        </div>
      </div>

      <div class="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
        <div class="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
          <span>本益比 (PE)</span>
          <span v-if="summary.latestQuarter" class="font-mono text-[10px]">
            {{ summary.latestQuarter }}
          </span>
        </div>
        <div class="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
          {{ peRatio !== null ? `${peRatio.toFixed(1)} 倍` : '-' }}
        </div>
        <div class="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
          近四季 EPS：
          <strong class="text-gray-700 dark:text-gray-200">
            {{ summary.ttmEps !== null && summary.ttmEps !== undefined ? `${summary.ttmEps.toFixed(2)} 元` : '-' }}
          </strong>
        </div>
      </div>

      <div class="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
        <div class="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
          <span>毛利率 / 營益率</span>
          <span
            v-if="summary.grossMarginQoqDiff !== null && summary.grossMarginQoqDiff !== undefined"
            class="text-[10px]"
          >
            季 <span :class="pctClass(summary.grossMarginQoqDiff)">{{ formatPctText(summary.grossMarginQoqDiff, 'pt') }}</span>
          </span>
        </div>
        <div class="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
          {{ summary.latestGrossMargin !== null && summary.latestGrossMargin !== undefined ? `${summary.latestGrossMargin.toFixed(1)}%` : '-' }}
          <span class="text-xs font-normal text-gray-400 mx-1">/</span>
          <span class="text-sm sm:text-base font-semibold text-gray-700 dark:text-gray-200">
            {{ summary.latestOperatingMargin !== null && summary.latestOperatingMargin !== undefined ? `${summary.latestOperatingMargin.toFixed(1)}%` : '-' }}
          </span>
        </div>
        <div class="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
          淨利率：
          <strong class="text-gray-700 dark:text-gray-200">
            {{ summary.latestNetMargin !== null && summary.latestNetMargin !== undefined ? `${summary.latestNetMargin.toFixed(1)}%` : '-' }}
          </strong>
        </div>
      </div>

      <div class="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
        <div class="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
          <span>年化 ROE</span>
          <span class="text-[10px]">近4季推算</span>
        </div>
        <div
          :class="[
            'text-base sm:text-lg font-bold',
            summary.annualizedRoe !== null && summary.annualizedRoe !== undefined && summary.annualizedRoe >= 15
              ? 'text-red-500'
              : 'text-gray-900 dark:text-white',
          ]"
        >
          {{ summary.annualizedRoe !== null && summary.annualizedRoe !== undefined ? `${summary.annualizedRoe.toFixed(1)}%` : '-' }}
        </div>
        <div class="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
          負債比：
          <strong
            :class="
              summary.latestDebtRatio !== null && summary.latestDebtRatio !== undefined && summary.latestDebtRatio > 60
                ? 'text-red-500'
                : 'text-gray-700 dark:text-gray-200'
            "
          >
            {{ summary.latestDebtRatio !== null && summary.latestDebtRatio !== undefined ? `${summary.latestDebtRatio.toFixed(1)}%` : '-' }}
          </strong>
        </div>
      </div>
    </div>

    <!-- Tab 1: 月營收動能 -->
    <div v-if="finTab === 'monthly'" class="space-y-4">
      <template v-if="recent12Months.length > 0">
        <div class="p-3 sm:p-4 rounded-xl bg-gray-50/70 dark:bg-gray-900/40 border border-gray-100 dark:border-gray-700/60">
          <div class="flex items-center justify-between mb-3 text-xs text-gray-500 dark:text-gray-400">
            <span class="font-medium">近 12 個月營收趨勢（紅柱：YoY 成長／綠柱：YoY 衰退）</span>
            <span v-if="summary?.latestYtdYoyPct !== null && summary?.latestYtdYoyPct !== undefined">
              今年累計 YoY <span :class="pctClass(summary.latestYtdYoyPct)">{{ formatPctText(summary.latestYtdYoyPct) }}</span>
            </span>
          </div>
          <div class="flex items-end gap-1.5 sm:gap-2 h-28 sm:h-32 pt-4">
            <div
              v-for="m in recent12Months"
              :key="m.period"
              class="flex-1 flex flex-col items-center gap-1 min-w-0 h-full justify-end group"
            >
              <div
                :title="`${m.period}：${formatMoney(m.revenue)}（YoY ${m.yoyPct !== null ? `${m.yoyPct > 0 ? '+' : ''}${m.yoyPct.toFixed(1)}%` : '-'}）`"
                :style="{ height: `${maxMonthRev > 0 ? Math.max(8, (m.revenue / maxMonthRev) * 100) : 8}%` }"
                :class="[
                  'w-full max-w-[28px] rounded-t-md transition-all',
                  (m.yoyPct ?? 0) >= 0
                    ? 'bg-red-400/85 dark:bg-red-500/80 group-hover:bg-red-500'
                    : 'bg-emerald-400/85 dark:bg-emerald-500/80 group-hover:bg-emerald-500',
                ]"
              />
              <span class="text-[10px] text-gray-400 dark:text-gray-500 font-mono truncate">
                {{ m.period.slice(5) }}月
              </span>
            </div>
          </div>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-xs sm:text-sm text-left whitespace-nowrap">
            <thead class="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400">
              <tr>
                <th class="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-3 sm:px-4 py-2.5 rounded-l-lg">月份</th>
                <th class="px-3 sm:px-4 py-2.5 text-purple-600 dark:text-purple-400 font-bold">單月營收</th>
                <th class="px-3 sm:px-4 py-2.5">月增率 (MoM)</th>
                <th class="px-3 sm:px-4 py-2.5">年增率 (YoY)</th>
                <th class="px-3 sm:px-4 py-2.5 rounded-r-lg">累計年增率</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-50 dark:divide-gray-700">
              <tr
                v-for="m in reversedMonthlyRev"
                :key="m.period"
                class="hover:bg-gray-50 dark:hover:bg-gray-700/50 group"
              >
                <td class="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-3 sm:px-4 py-2.5 font-mono font-medium text-gray-900 dark:text-white">
                  {{ m.period }}
                </td>
                <td class="px-3 sm:px-4 py-2.5 font-mono font-semibold text-gray-900 dark:text-gray-100">
                  {{ formatMoney(m.revenue) }}
                </td>
                <td class="px-3 sm:px-4 py-2.5 font-mono">
                  <span :class="pctClass(m.momPct)">{{ formatPctText(m.momPct) }}</span>
                </td>
                <td class="px-3 sm:px-4 py-2.5 font-mono">
                  <span :class="pctClass(m.yoyPct)">{{ formatPctText(m.yoyPct) }}</span>
                </td>
                <td class="px-3 sm:px-4 py-2.5 font-mono">
                  <span :class="pctClass(m.ytdYoyPct)">{{ formatPctText(m.ytdYoyPct) }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <div v-else class="text-center py-12 text-gray-400 dark:text-gray-500 text-sm">
        暫無月營收資料
      </div>
    </div>

    <!-- Tab 2: 獲利與三率 -->
    <div v-else-if="finTab === 'profit'" class="overflow-x-auto">
      <table v-if="reversedQuarterly.length > 0" class="w-full text-xs sm:text-sm text-left whitespace-nowrap">
        <thead class="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400">
          <tr>
            <th class="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-3 sm:px-4 py-2.5 rounded-l-lg">季度</th>
            <th class="px-3 sm:px-4 py-2.5 text-purple-600 dark:text-purple-400 font-bold">單季營收</th>
            <th class="px-3 sm:px-4 py-2.5">營收 YoY</th>
            <th class="px-3 sm:px-4 py-2.5">EPS (元)</th>
            <th class="px-3 sm:px-4 py-2.5">EPS YoY</th>
            <th class="px-3 sm:px-4 py-2.5">毛利率</th>
            <th class="px-3 sm:px-4 py-2.5">營益率</th>
            <th class="px-3 sm:px-4 py-2.5 rounded-r-lg">淨利率</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-50 dark:divide-gray-700">
          <tr
            v-for="q in reversedQuarterly"
            :key="q.date"
            class="hover:bg-gray-50 dark:hover:bg-gray-700/50 group"
          >
            <td class="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-3 sm:px-4 py-2.5 font-mono font-medium text-gray-900 dark:text-white">
              {{ q.quarter }}
            </td>
            <td class="px-3 sm:px-4 py-2.5 font-mono text-gray-900 dark:text-gray-100">
              {{ formatMoney(q.revenue) }}
            </td>
            <td class="px-3 sm:px-4 py-2.5 font-mono">
              <span :class="pctClass(q.revenueYoyPct)">{{ formatPctText(q.revenueYoyPct) }}</span>
            </td>
            <td
              :class="[
                'px-3 sm:px-4 py-2.5 font-mono font-bold',
                q.eps !== null && q.eps < 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-900 dark:text-gray-100',
              ]"
            >
              {{ q.eps !== null ? q.eps.toFixed(2) : '-' }}
            </td>
            <td class="px-3 sm:px-4 py-2.5 font-mono">
              <span :class="pctClass(q.epsYoyPct)">{{ formatPctText(q.epsYoyPct) }}</span>
            </td>
            <td class="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
              {{ q.grossMargin !== null ? `${q.grossMargin.toFixed(2)}%` : '-' }}
            </td>
            <td class="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
              {{ q.operatingMargin !== null ? `${q.operatingMargin.toFixed(2)}%` : '-' }}
            </td>
            <td class="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
              {{ q.netMargin !== null ? `${q.netMargin.toFixed(2)}%` : '-' }}
            </td>
          </tr>
        </tbody>
      </table>
      <div v-else class="text-center py-12 text-gray-400 dark:text-gray-500 text-sm">
        暫無季度獲利資料
      </div>
    </div>

    <!-- Tab 3: 體質與現金流 -->
    <div v-else class="overflow-x-auto">
      <table v-if="reversedQuarterly.length > 0" class="w-full text-xs sm:text-sm text-left whitespace-nowrap">
        <thead class="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400">
          <tr>
            <th class="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-3 sm:px-4 py-2.5 rounded-l-lg">季度</th>
            <th class="px-3 sm:px-4 py-2.5">年化 ROE</th>
            <th class="px-3 sm:px-4 py-2.5">負債比率</th>
            <th class="px-3 sm:px-4 py-2.5">本期淨利</th>
            <th class="px-3 sm:px-4 py-2.5">營業現金流 (OCF)</th>
            <th class="px-3 sm:px-4 py-2.5 rounded-r-lg">獲利含金量 (OCF/淨利)</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-50 dark:divide-gray-700">
          <tr
            v-for="q in reversedQuarterly"
            :key="q.date"
            class="hover:bg-gray-50 dark:hover:bg-gray-700/50 group"
          >
            <td class="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-3 sm:px-4 py-2.5 font-mono font-medium text-gray-900 dark:text-white">
              {{ q.quarter }}
            </td>
            <td class="px-3 sm:px-4 py-2.5 font-mono font-semibold text-gray-900 dark:text-gray-100">
              {{ q.annualizedRoe !== null ? `${q.annualizedRoe.toFixed(2)}%` : '-' }}
            </td>
            <td
              :class="[
                'px-3 sm:px-4 py-2.5 font-mono',
                q.debtRatio !== null && q.debtRatio > 60 ? 'text-red-500 font-bold' : 'text-gray-600 dark:text-gray-400',
              ]"
            >
              {{ q.debtRatio !== null ? `${q.debtRatio.toFixed(2)}%` : '-' }}
            </td>
            <td class="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
              {{ formatMoney(q.netIncome) }}
            </td>
            <td
              :class="[
                'px-3 sm:px-4 py-2.5 font-mono font-medium',
                q.ocf !== null && q.ocf < 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-900 dark:text-gray-100',
              ]"
            >
              {{ formatMoney(q.ocf) }}
            </td>
            <td
              :class="[
                'px-3 sm:px-4 py-2.5 font-mono font-semibold',
                q.ocfToNetIncome !== null && q.ocfToNetIncome >= 100
                  ? 'text-red-500'
                  : q.ocfToNetIncome !== null && q.ocfToNetIncome < 50
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-gray-700 dark:text-gray-300',
              ]"
            >
              {{ q.ocfToNetIncome !== null ? `${q.ocfToNetIncome.toFixed(0)}%` : '-' }}
            </td>
          </tr>
        </tbody>
      </table>
      <div v-else class="text-center py-12 text-gray-400 dark:text-gray-500 text-sm">
        暫無財務結構與現金流資料
      </div>
    </div>
  </div>
</template>
