<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { createChart, ColorType, LineSeries } from 'lightweight-charts';
import type { IChartApi, Time } from 'lightweight-charts';
import type { MarginData } from '../api';
import { useDarkMode } from '../composables/useDarkMode';

const props = defineProps<{
  data: MarginData[];
}>();

const chartContainerRef = ref<HTMLDivElement | null>(null);
const isDarkMode = useDarkMode();

let chart: IChartApi | null = null;

const handleResize = () => {
  if (chartContainerRef.value && chart) {
    chart.applyOptions({ width: chartContainerRef.value.clientWidth });
  }
};

const rebuildChart = () => {
  if (chart) {
    try {
      chart.remove();
    } catch {
      // ignore
    }
    chart = null;
  }

  if (!chartContainerRef.value || props.data.length === 0) return;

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
      fixRightEdge: true,
      rightOffset: 0,
    },
    rightPriceScale: {
      borderColor: dark ? '#333640' : '#e2e3ea',
    },
  });

  const marginLine = chart.addSeries(LineSeries, {
    color: '#f97316',
    lineWidth: 2,
    title: '融資',
  });

  const shortLine = chart.addSeries(LineSeries, {
    color: '#3b82f6',
    lineWidth: 2,
    title: '融券',
  });

  marginLine.setData(props.data.map((d) => ({ time: d.date as Time, value: d.marginBalance })));
  shortLine.setData(props.data.map((d) => ({ time: d.date as Time, value: d.shortBalance })));

  chart.timeScale().fitContent();
};

onMounted(() => {
  rebuildChart();
  window.addEventListener('resize', handleResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  if (chart) {
    try {
      chart.remove();
    } catch {
      // ignore
    }
    chart = null;
  }
});

watch(() => props.data, rebuildChart);

watch(isDarkMode, (dark) => {
  if (!chart) return;
  chart.applyOptions({
    layout: {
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
    },
  });
});
</script>

<template>
  <div ref="chartContainerRef" class="w-full" />
</template>
