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

const props = withDefaults(
  defineProps<{
    data: MarketDailyRecord[];
    initialVisibleBars?: number;
    syncController?: ChartSyncController;
    syncId?: string;
  }>(),
  {
    initialVisibleBars: 120,
    syncId: 'score',
  }
);

const chartContainerRef = ref<HTMLDivElement | null>(null);
const hoveredData = shallowRef<MarketDailyRecord | null>(null);
const isDarkMode = useDarkMode();

let chart: IChartApi | null = null;
let series: ISeriesApi<'Baseline'> | null = null;
let dataMap = new Map<string, MarketDailyRecord>();
let prevDates: string[] = [];
let hasInitializedRange = false;
let isUpdatingSeries = false;
let unregisterSync: (() => void) | null = null;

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
        value: d.score,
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
    getValueAtTime: (timeStr) => dataMap.get(timeStr)?.score,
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
    height: 220,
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
      scaleMargins: {
        top: 0.1,
        bottom: 0.1,
      },
    },
  });

  series = chart.addSeries(BaselineSeries, {
    baseValue: { type: 'price', price: 50 },
    topLineColor: '#ef4444',
    topFillColor1: 'rgba(239, 68, 68, 0.32)',
    topFillColor2: 'rgba(239, 68, 68, 0.05)',
    bottomLineColor: '#10b981',
    bottomFillColor1: 'rgba(16, 185, 129, 0.05)',
    bottomFillColor2: 'rgba(16, 185, 129, 0.32)',
    lineWidth: 2,
    lastValueVisible: false,
    priceLineVisible: false,
    priceFormat: {
      type: 'custom',
      formatter: (price: number) => `${(price ?? 0).toFixed(0)}`,
    },
  });

  series.createPriceLine({
    price: 65,
    color: '#ef4444',
    lineWidth: 1,
    lineStyle: LineStyle.Dashed,
    axisLabelVisible: false,
  });
  series.createPriceLine({
    price: 50,
    color: '#9ca3af',
    lineWidth: 1,
    lineStyle: LineStyle.Dotted,
    axisLabelVisible: false,
  });
  series.createPriceLine({
    price: 35,
    color: '#10b981',
    lineWidth: 1,
    lineStyle: LineStyle.Dashed,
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

watch(() => [props.data, props.initialVisibleBars, props.syncController] as const, syncSeriesData);

const activeDisplay = computed(
  () => hoveredData.value || (props.data.length > 0 ? props.data[props.data.length - 1] : null)
);
</script>

<template>
  <div class="flex flex-col bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700 shadow-sm">
    <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span class="font-semibold text-gray-900 dark:text-gray-100 text-sm">
          🎯 自訂大盤多空分數走勢
        </span>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium bg-gray-50 dark:bg-gray-900/60 px-2.5 py-1 rounded-lg border border-gray-100 dark:border-gray-700/60">
          <span class="inline-flex items-center gap-1.5 text-red-500">
            <span class="inline-block w-3 border-b-2 border-dashed border-red-500" />
            多頭門檻: <strong>≥65分</strong>
          </span>
          <span class="inline-flex items-center gap-1.5 text-gray-500 dark:text-gray-400">
            <span class="inline-block w-3 border-b-2 border-dotted border-gray-400" />
            多空中線: <strong>50分</strong>
          </span>
          <span class="inline-flex items-center gap-1.5 text-emerald-500">
            <span class="inline-block w-3 border-b-2 border-dashed border-emerald-500" />
            空頭警戒: <strong>≤35分</strong>
          </span>
        </div>
      </div>

      <div v-if="activeDisplay" class="flex items-center gap-3 text-xs">
        <span class="font-semibold text-gray-600 dark:text-gray-300">{{ activeDisplay.date }}</span>
        <span
          :class="[
            'font-bold',
            activeDisplay.score >= 65
              ? 'text-red-500'
              : activeDisplay.score <= 35
                ? 'text-emerald-500'
                : 'text-amber-500',
          ]"
        >
          當期得分：{{ activeDisplay.score }} 分
        </span>
        <span
          :class="[
            'px-2 py-0.5 rounded font-medium text-white',
            activeDisplay.status === 'bull'
              ? 'bg-red-500'
              : activeDisplay.status === 'bear'
                ? 'bg-emerald-600'
                : 'bg-amber-500',
          ]"
        >
          {{ activeDisplay.statusText }}
        </span>
      </div>
    </div>

    <div ref="chartContainerRef" class="w-full relative" />

    <div
      v-if="activeDisplay?.summary"
      class="mt-2 text-xs text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-700/50 p-2 rounded-lg border border-gray-100 dark:border-gray-700"
    >
      💡 <span class="font-medium text-gray-800 dark:text-gray-200">當期因子評析：</span>
      {{ activeDisplay.summary }}
    </div>
  </div>
</template>
