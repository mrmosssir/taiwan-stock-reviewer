<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { createChart, ColorType, HistogramSeries } from 'lightweight-charts';
import type { IChartApi, ISeriesApi, LogicalRange, Time } from 'lightweight-charts';
import type { MarketDailyRecord } from '../api';
import { type ChartSyncController, UNIFIED_PRICE_SCALE_WIDTH } from '../utils/chartSync';
import {
  buildChartDatasetKey,
  classifyChartDatasetChange,
  computeNextVisibleRange,
} from '../utils/chartViewport';
import { useDarkMode } from '../composables/useDarkMode';

type InstType = 'foreign' | 'trust' | 'dealer' | 'total';

const props = withDefaults(
  defineProps<{
    data: MarketDailyRecord[];
    initialVisibleBars?: number;
    syncController?: ChartSyncController;
    syncId?: string;
  }>(),
  {
    initialVisibleBars: 120,
    syncId: 'inst',
  }
);

const chartContainerRef = ref<HTMLDivElement | null>(null);
const selectedInst = ref<InstType>('total');
const hoveredData = shallowRef<MarketDailyRecord | null>(null);
const isDarkMode = useDarkMode();

let chart: IChartApi | null = null;
let series: ISeriesApi<'Histogram'> | null = null;
let dataMap = new Map<string, MarketDailyRecord>();
let prevDates: string[] = [];
let hasInitializedRange = false;
let isUpdatingSeries = false;
let unregisterSync: (() => void) | null = null;

const getInstValueInBillion = (d: MarketDailyRecord, instType: InstType) => {
  let val = d.totalInstNet;
  if (instType === 'foreign') val = d.foreignNet;
  if (instType === 'trust') val = d.trustNet;
  if (instType === 'dealer') val = d.dealerNet;
  return val / 1e8;
};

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
      props.data.map((d) => {
        const valInBillion = getInstValueInBillion(d, selectedInst.value);
        return {
          time: d.date as Time,
          value: valInBillion,
          color: valInBillion >= 0 ? '#ef4444' : '#10b981',
        };
      })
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
      return getInstValueInBillion(record, selectedInst.value);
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

  series = chart.addSeries(HistogramSeries, {
    lastValueVisible: false,
    priceLineVisible: false,
    priceFormat: {
      type: 'custom',
      formatter: (val: number) => `${(val ?? 0).toFixed(0)}`,
    },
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
  () => [props.data, selectedInst.value, props.initialVisibleBars, props.syncController] as const,
  syncSeriesData
);

const activeDisplay = computed(
  () => hoveredData.value || (props.data.length > 0 ? props.data[props.data.length - 1] : null)
);

const INST_OPTIONS: { id: InstType; label: string }[] = [
  { id: 'total', label: '合計' },
  { id: 'foreign', label: '外資' },
  { id: 'trust', label: '投信' },
  { id: 'dealer', label: '自營商' },
];
</script>

<template>
  <div class="flex flex-col bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700 shadow-sm">
    <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span class="font-semibold text-gray-900 dark:text-gray-100 text-sm">
          🏢 三大法人買賣超 (億元)
        </span>
        <div class="flex items-center gap-1 bg-gray-100 dark:bg-gray-700 p-0.5 rounded-lg text-xs">
          <button
            v-for="opt in INST_OPTIONS"
            :key="opt.id"
            type="button"
            :class="[
              'px-2 py-1 rounded-md transition-colors cursor-pointer',
              selectedInst === opt.id
                ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white',
            ]"
            @click="selectedInst = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>

        <div class="flex items-center gap-x-2.5 text-xs font-medium bg-gray-50 dark:bg-gray-900/60 px-2.5 py-1 rounded-lg border border-gray-100 dark:border-gray-700/60">
          <span class="inline-flex items-center gap-1 text-red-500">
            <span class="inline-block w-2 h-2 rounded-xs bg-red-500" />
            買超 (&gt;0)
          </span>
          <span class="inline-flex items-center gap-1 text-emerald-500">
            <span class="inline-block w-2 h-2 rounded-xs bg-emerald-500" />
            賣超 (&lt;0)
          </span>
        </div>
      </div>

      <div v-if="activeDisplay" class="flex flex-wrap items-center gap-3 text-xs">
        <span class="font-semibold text-gray-600 dark:text-gray-300">{{ activeDisplay.date }}</span>
        <span>
          合計
          <strong :class="(activeDisplay.totalInstNet ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500'">
            {{ (activeDisplay.totalInstNet ?? 0) >= 0 ? '+' : '' }}{{ ((activeDisplay.totalInstNet ?? 0) / 1e8).toFixed(1) }}億
          </strong>
        </span>
        <span>
          外資
          <strong :class="(activeDisplay.foreignNet ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500'">
            {{ (activeDisplay.foreignNet ?? 0) >= 0 ? '+' : '' }}{{ ((activeDisplay.foreignNet ?? 0) / 1e8).toFixed(1) }}億
          </strong>
        </span>
        <span>
          投信
          <strong :class="(activeDisplay.trustNet ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500'">
            {{ (activeDisplay.trustNet ?? 0) >= 0 ? '+' : '' }}{{ ((activeDisplay.trustNet ?? 0) / 1e8).toFixed(1) }}億
          </strong>
        </span>
        <span>
          自營
          <strong :class="(activeDisplay.dealerNet ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500'">
            {{ (activeDisplay.dealerNet ?? 0) >= 0 ? '+' : '' }}{{ ((activeDisplay.dealerNet ?? 0) / 1e8).toFixed(1) }}億
          </strong>
        </span>
      </div>
    </div>

    <div ref="chartContainerRef" class="w-full relative" />
  </div>
</template>
