<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { createChart, ColorType, LineSeries } from 'lightweight-charts';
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
    syncId: 'margin',
  }
);

const chartContainerRef = ref<HTMLDivElement | null>(null);
const hoveredData = shallowRef<MarketDailyRecord | null>(null);
const isDarkMode = useDarkMode();

let chart: IChartApi | null = null;
let series: ISeriesApi<'Line'> | null = null;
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
        value: d.marginBalance / 1e5,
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
      return record !== undefined ? record.marginBalance / 1e5 : undefined;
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
      textColor: dark ? '#9ca3af' : '#64748b',
    },
    width: chartContainerRef.value.clientWidth,
    height: 200,
    grid: {
      vertLines: { color: dark ? '#1f2937' : '#f1f5f9' },
      horzLines: { color: dark ? '#1f2937' : '#f1f5f9' },
    },
    timeScale: {
      borderColor: dark ? '#374151' : '#e2e8f0',
      timeVisible: true,
      fixRightEdge: true,
      rightOffset: 0,
    },
    rightPriceScale: {
      borderColor: dark ? '#374151' : '#e2e8f0',
      minimumWidth: UNIFIED_PRICE_SCALE_WIDTH,
    },
  });

  series = chart.addSeries(LineSeries, {
    color: '#f97316',
    lineWidth: 2,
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
      textColor: dark ? '#9ca3af' : '#64748b',
    },
    grid: {
      vertLines: { color: dark ? '#1f2937' : '#f1f5f9' },
      horzLines: { color: dark ? '#1f2937' : '#f1f5f9' },
    },
    timeScale: {
      borderColor: dark ? '#374151' : '#e2e8f0',
    },
    rightPriceScale: {
      borderColor: dark ? '#374151' : '#e2e8f0',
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
          👥 大盤融資餘額趨勢 (散戶動向)
        </span>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium bg-gray-50 dark:bg-gray-900/60 px-2.5 py-1 rounded-lg border border-gray-100 dark:border-gray-700/60">
          <span class="inline-flex items-center gap-1.5" style="color: #f97316">
            <span class="inline-block w-2.5 h-0.5 rounded-full" style="background-color: #f97316" />
            融資餘額 (億元)
          </span>
          <span class="text-red-500">▲ 資增 (注意過熱)</span>
          <span class="text-emerald-500">▼ 資減 (浮額清洗)</span>
        </div>
      </div>

      <div v-if="activeDisplay" class="flex flex-wrap items-center gap-3 text-xs">
        <span class="font-semibold text-gray-600 dark:text-gray-300">{{ activeDisplay.date }}</span>
        <span style="color: #f97316">
          融資餘額：<strong>{{ ((activeDisplay.marginBalance ?? 0) / 1e5).toFixed(1) }} 億</strong>
        </span>
        <span>
          當期增減：
          <strong :class="(activeDisplay.marginDiff ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500'">
            {{ (activeDisplay.marginDiff ?? 0) >= 0 ? '+' : '' }}{{ ((activeDisplay.marginDiff ?? 0) / 1e5).toFixed(2) }} 億
          </strong>
        </span>
        <span>
          融券餘額：<strong>{{ (activeDisplay.shortBalance ?? 0).toLocaleString() }} 張</strong>
        </span>
      </div>
    </div>

    <div ref="chartContainerRef" class="w-full relative" />
  </div>
</template>
