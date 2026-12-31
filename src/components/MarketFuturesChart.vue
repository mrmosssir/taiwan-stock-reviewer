<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { createChart, ColorType, BaselineSeries, LineStyle } from 'lightweight-charts';
import type { IChartApi, ISeriesApi, LogicalRange, Time } from 'lightweight-charts';
import type { MarketDailyRecord } from '../api';
import { type ChartSyncController, UNIFIED_PRICE_SCALE_WIDTH } from '../utils/chartSync';
import {
  buildChartDatasetKey,
  classifyChartDatasetChange,
  computeNextVisibleRange,
} from '../utils/chartViewport';
import { useDarkMode } from '../composables/useDarkMode';

type FuturesIdentity = 'total' | 'foreign' | 'trust' | 'dealer';

const props = withDefaults(
  defineProps<{
    data: MarketDailyRecord[];
    initialVisibleBars?: number;
    syncController?: ChartSyncController;
    syncId?: string;
  }>(),
  {
    initialVisibleBars: 120,
    syncId: 'futures',
  }
);

const getFuturesValue = (d: MarketDailyRecord, identity: FuturesIdentity): number => {
  if (identity === 'foreign') return d.foreignFuturesOI ?? 0;
  if (identity === 'trust') return d.trustFuturesOI ?? 0;
  if (identity === 'dealer') return d.dealerFuturesOI ?? 0;
  return (
    d.totalFuturesOI ??
    (d.foreignFuturesOI ?? 0) + (d.trustFuturesOI ?? 0) + (d.dealerFuturesOI ?? 0)
  );
};

const chartContainerRef = ref<HTMLDivElement | null>(null);
const selectedIdentity = ref<FuturesIdentity>('foreign');
const hoveredData = shallowRef<MarketDailyRecord | null>(null);
const isDarkMode = useDarkMode();

let chart: IChartApi | null = null;
let series: ISeriesApi<'Baseline'> | null = null;
let dataMap = new Map<string, MarketDailyRecord>();
let prevDates: string[] = [];
let hasInitializedRange = false;
let isUpdatingSeries = false;
let unregisterSync: (() => void) | null = null;

const diffMap = computed(() => {
  const m = new Map<string, number>();
  for (let i = 0; i < props.data.length; i++) {
    const cur = getFuturesValue(props.data[i], selectedIdentity.value);
    const prev = i > 0 ? getFuturesValue(props.data[i - 1], selectedIdentity.value) : cur;
    m.set(props.data[i].date, cur - prev);
  }
  return m;
});

const handleResize = () => {
  if (chartContainerRef.value && chart) {
    chart.applyOptions({ width: chartContainerRef.value.clientWidth });
  }
};

const syncSeriesData = () => {
  if (!chart || !series || props.data.length === 0) return;

  const map = new Map<string, MarketDailyRecord>();
  for (const item of props.data) {
    map.set(item.date, item);
  }
  dataMap = map;

  const nextDates = props.data.map((d) => d.date);
  const oldDates = prevDates;
  const datasetKey = buildChartDatasetKey(nextDates);
  const change = classifyChartDatasetChange(oldDates, nextDates, hasInitializedRange);
  const prevRange = hasInitializedRange ? chart.timeScale().getVisibleLogicalRange() : null;

  prevDates = nextDates;

  isUpdatingSeries = true;
  try {
    series.setData(
      props.data.map((d) => ({
        time: d.date as Time,
        value: getFuturesValue(d, selectedIdentity.value),
      }))
    );

    const syncedRange = props.syncController?.getCurrentRange(datasetKey);
    const nextRange = computeNextVisibleRange({
      change,
      prevRange,
      prevLength: oldDates.length,
      nextLength: props.data.length,
      initialVisibleBars: props.initialVisibleBars,
      containerWidth: chartContainerRef.value?.clientWidth || 1024,
      syncedRange,
    });

    if (nextRange === 'keep') {
      const curRange = chart.timeScale().getVisibleLogicalRange();
      if (curRange) props.syncController?.setCurrentRange(curRange, datasetKey);
    } else if (nextRange === 'fit') {
      chart.timeScale().fitContent();
      const curRange = chart.timeScale().getVisibleLogicalRange();
      if (curRange) props.syncController?.setCurrentRange(curRange, datasetKey);
      hasInitializedRange = true;
    } else {
      chart.timeScale().setVisibleLogicalRange(nextRange as LogicalRange);
      props.syncController?.setCurrentRange(nextRange, datasetKey);
      hasInitializedRange = true;
    }
  } finally {
    isUpdatingSeries = false;
  }
};

const registerWithSync = () => {
  unregisterSync?.();
  unregisterSync = null;
  if (!props.syncController || !chart) return;
  unregisterSync = props.syncController.register({
    id: props.syncId,
    chart,
    getMainSeries: () => series,
    getValueAtTime: (timeStr) => {
      const record = dataMap.get(timeStr);
      if (!record) return undefined;
      return getFuturesValue(record, selectedIdentity.value);
    },
    onHoverTimeChange: (timeStr) => {
      hoveredData.value = timeStr ? dataMap.get(timeStr) || null : null;
    },
    isUpdatingSeries: () => isUpdatingSeries,
  });
};

onMounted(() => {
  if (!chartContainerRef.value) return;

  const dark = isDarkMode.value;
  chart = createChart(chartContainerRef.value, {
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: dark ? '#8e909c' : '#6c6f7c',
    },
    width: chartContainerRef.value.clientWidth,
    height: 200,
    grid: {
      vertLines: { color: dark ? '#2a2d35' : '#f1f2f6' },
      horzLines: { color: dark ? '#2a2d35' : '#f1f2f6' },
    },
    timeScale: {
      borderColor: dark ? '#333640' : '#e2e3ea',
      timeVisible: true,
      fixRightEdge: true,
      rightOffset: 0,
    },
    rightPriceScale: {
      borderColor: dark ? '#333640' : '#e2e3ea',
      minimumWidth: UNIFIED_PRICE_SCALE_WIDTH,
    },
  });

  series = chart.addSeries(BaselineSeries, {
    baseValue: { type: 'price', price: 0 },
    topLineColor: '#ef4444',
    topFillColor1: 'rgba(239, 68, 68, 0.28)',
    topFillColor2: 'rgba(239, 68, 68, 0.05)',
    bottomLineColor: '#10b981',
    bottomFillColor1: 'rgba(16, 185, 129, 0.05)',
    bottomFillColor2: 'rgba(16, 185, 129, 0.28)',
    lineWidth: 2,
    lastValueVisible: false,
    priceLineVisible: false,
    priceFormat: {
      type: 'custom',
      formatter: (val: number) => `${Math.round(val ?? 0).toLocaleString()}`,
    },
  });

  series.createPriceLine({
    price: 0,
    color: '#9ca3af',
    lineWidth: 1,
    lineStyle: LineStyle.Dotted,
    axisLabelVisible: false,
  });

  chart.subscribeCrosshairMove((param) => {
    if (props.syncController || !series) return;
    if (!param.time || !param.seriesData.get(series)) {
      hoveredData.value = null;
      return;
    }
    hoveredData.value = dataMap.get(String(param.time)) || null;
  });

  window.addEventListener('resize', handleResize);
  registerWithSync();
  syncSeriesData();
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  unregisterSync?.();
  unregisterSync = null;
  series = null;
  if (chart) {
    try {
      chart.remove();
    } catch {
      // ignore
    }
    chart = null;
  }
});

watch(() => [props.syncController, props.syncId] as const, registerWithSync);

watch(isDarkMode, (dark) => {
  if (!chart) return;
  chart.applyOptions({
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: dark ? '#8e909c' : '#6c6f7c',
    },
    grid: {
      vertLines: { color: dark ? '#2a2d35' : '#f1f2f6' },
      horzLines: { color: dark ? '#2a2d35' : '#f1f2f6' },
    },
    timeScale: {
      borderColor: dark ? '#333640' : '#e2e3ea',
    },
    rightPriceScale: {
      borderColor: dark ? '#333640' : '#e2e3ea',
      minimumWidth: UNIFIED_PRICE_SCALE_WIDTH,
    },
  });
});

watch(
  () => [props.data, selectedIdentity.value, props.initialVisibleBars, props.syncController] as const,
  syncSeriesData
);

const activeDisplay = computed(
  () => hoveredData.value || (props.data.length > 0 ? props.data[props.data.length - 1] : null)
);
const activeVal = computed(() =>
  activeDisplay.value ? getFuturesValue(activeDisplay.value, selectedIdentity.value) : 0
);
const activeDiff = computed(() =>
  activeDisplay.value ? (diffMap.value.get(activeDisplay.value.date) ?? 0) : 0
);

const IDENTITY_LABELS: Record<FuturesIdentity, string> = {
  total: '三大法人合計',
  foreign: '外資',
  trust: '投信',
  dealer: '自營商',
};

const IDENTITY_OPTIONS: { id: FuturesIdentity; label: string }[] = [
  { id: 'total', label: '合計' },
  { id: 'foreign', label: '外資' },
  { id: 'trust', label: '投信' },
  { id: 'dealer', label: '自營商' },
];
</script>

<template>
  <div class="flex flex-col bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700 shadow-sm">
    <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span class="font-semibold text-gray-900 dark:text-gray-100 text-sm">
          ⚡ 台指期未平倉口數 (Net OI)
        </span>

        <div class="flex items-center gap-1 bg-gray-100 dark:bg-gray-700 p-0.5 rounded-lg text-xs">
          <button
            v-for="opt in IDENTITY_OPTIONS"
            :key="opt.id"
            type="button"
            :class="[
              'px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer',
              selectedIdentity === opt.id
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="selectedIdentity = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>

        <div class="hidden sm:flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium bg-gray-50 dark:bg-gray-900/60 px-2.5 py-1 rounded-lg border border-gray-100 dark:border-gray-700/60">
          <span class="inline-flex items-center gap-1.5 text-red-500">
            <span class="inline-block w-2.5 h-0.5 rounded-full bg-red-500" />
            淨多單 (&gt;0口)
          </span>
          <span class="inline-flex items-center gap-1.5 text-emerald-500">
            <span class="inline-block w-2.5 h-0.5 rounded-full bg-emerald-500" />
            淨空單 (&lt;0口)
          </span>
        </div>
      </div>

      <div v-if="activeDisplay" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span class="font-semibold text-gray-600 dark:text-gray-300">{{ activeDisplay.date }}</span>
        <span>
          {{ IDENTITY_LABELS[selectedIdentity] }}：
          <strong :class="activeVal >= 0 ? 'text-red-500' : 'text-emerald-500'">
            {{ activeVal > 0 ? '+' : '' }}{{ activeVal.toLocaleString() }} 口
          </strong>
        </span>
        <span>
          增減：
          <strong :class="activeDiff >= 0 ? 'text-red-500' : 'text-emerald-500'">
            {{ activeDiff > 0 ? '+' : '' }}{{ activeDiff.toLocaleString() }} 口
          </strong>
        </span>
        <span class="text-[11px] text-gray-400 dark:text-gray-500">
          外 {{ (activeDisplay.foreignFuturesOI ?? 0).toLocaleString() }} |
          投 {{ (activeDisplay.trustFuturesOI ?? 0).toLocaleString() }} |
          自 {{ (activeDisplay.dealerFuturesOI ?? 0).toLocaleString() }}
        </span>
      </div>
    </div>

    <div ref="chartContainerRef" class="w-full relative" />
  </div>
</template>
