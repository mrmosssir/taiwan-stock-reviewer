<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  createChart,
  ColorType,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  createSeriesMarkers,
} from 'lightweight-charts';
import type {
  IChartApi,
  ISeriesApi,
  SeriesType,
  LogicalRange,
  Time,
  SeriesMarker,
  ISeriesMarkersPluginApi,
} from 'lightweight-charts';
import type { StockCandle, InstitutionalData } from '../api';
import { SMA, BollingerBands, MACD } from 'technicalindicators';
import { type ChartSyncController, UNIFIED_PRICE_SCALE_WIDTH } from '../utils/chartSync';
import {
  buildChartDatasetKey,
  classifyChartDatasetChange,
  computeNextVisibleRange,
} from '../utils/chartViewport';
import { computeRollingInstFifoSeries } from '../core/instFifo';
import { computeSupportResistanceZones } from '../utils/supportResistance';
import { SRZonesPrimitive } from '../utils/srZonesPrimitive';
import { useDarkMode } from '../composables/useDarkMode';

export type SubPaneIndicator = 'volume' | 'macd' | 'kd';

interface KLineIndicatorsProp {
  ma: boolean;
  bollinger: boolean;
  macd?: boolean;
  kd?: boolean;
  instCost?: boolean;
  supportResistance?: boolean;
}

const props = withDefaults(
  defineProps<{
    data: StockCandle[];
    institutional?: InstitutionalData[];
    indicators: KLineIndicatorsProp;
    markers?: SeriesMarker<Time>[];
    onLoadMore?: () => void;
    initialVisibleBars?: number;
    syncController?: ChartSyncController;
    syncId?: string;
    volumeMode?: 'shares' | 'value';
    defaultSubPane?: SubPaneIndicator;
  }>(),
  {
    initialVisibleBars: 120,
    syncId: 'kline',
    volumeMode: 'shares',
    defaultSubPane: 'volume',
  }
);

interface BarIndicatorSnapshot {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  change: number;
  changePct: number;
  ma5?: number;
  ma10?: number;
  ma20?: number;
  ma60?: number;
  bbUpper?: number;
  bbMiddle?: number;
  bbLower?: number;
  macd?: number;
  macdSignal?: number;
  macdHist?: number;
  kdK?: number;
  kdD?: number;
  instCost12?: number;
  instCost60?: number;
}

const formatNum = (val?: number) => {
  if (val === undefined || Number.isNaN(val)) return '-';
  return val >= 1000
    ? val.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    : val.toFixed(2);
};

const formatVol = (vol: number, mode: 'shares' | 'value' = 'shares') => {
  if (!vol) return '0';
  if (mode === 'value') {
    if (vol >= 1e12) return `${(vol / 1e12).toFixed(2)}兆`;
    if (vol >= 1e8) return `${(vol / 1e8).toLocaleString(undefined, { maximumFractionDigits: 1 })}億`;
    if (vol >= 1e4) return `${Math.round(vol / 1e4).toLocaleString()}萬`;
    return `${vol.toLocaleString()}元`;
  }
  const lots = Math.round(vol / 1000);
  if (lots >= 10000) return `${(lots / 10000).toFixed(1)}萬張`;
  return `${lots.toLocaleString()}張`;
};

const chartContainerRef = ref<HTMLDivElement | null>(null);
const hoveredDate = ref<string | null>(null);
const subPane = ref<SubPaneIndicator>(props.defaultSubPane);

const effectiveDarkMode = useDarkMode();

// 非響應式圖表實例，避免 Vue Proxy 破壞 Lightweight Charts 物件
let chart: IChartApi | null = null;
let candlestickSeries: ISeriesApi<'Candlestick'> | null = null;
let markersPlugin: ISeriesMarkersPluginApi<Time> | null = null;
let srZonesPrimitive: SRZonesPrimitive | null = null;
let maSeries: ISeriesApi<'Line'>[] = [];
let bbSeries: ISeriesApi<'Line'>[] = [];
let instCostSeries: ISeriesApi<'Line'>[] = [];
let subPaneSeries: ISeriesApi<SeriesType>[] = [];
let activeSubPaneType: SubPaneIndicator | null = null;
let dataMap = new Map<string, StockCandle>();
let isLoadingMore = false;
let prevDates: string[] = [];
let hasInitializedRange = false;
let isUpdatingSeries = false;
let unregisterSync: (() => void) | null = null;

const instCostSeriesData = computed(() =>
  computeRollingInstFifoSeries(props.data, props.institutional || [])
);

const srZones = computed(() => {
  if (!props.indicators.supportResistance || props.data.length < 15) return [];
  return computeSupportResistanceZones(props.data, { maxResistance: 2, maxSupport: 2 });
});

const kdSeriesData = computed(() => {
  const kArr: (number | undefined)[] = [];
  const dArr: (number | undefined)[] = [];
  if (!props.data || props.data.length === 0) return { kArr, dArr };

  let prevK = 50;
  let prevD = 50;
  for (let i = 0; i < props.data.length; i++) {
    if (i < 8) {
      kArr.push(undefined);
      dArr.push(undefined);
      continue;
    }
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = i - 8; j <= i; j++) {
      if (props.data[j].high > highest) highest = props.data[j].high;
      if (props.data[j].low < lowest) lowest = props.data[j].low;
    }
    const rsv =
      highest > lowest ? ((props.data[i].close - lowest) / (highest - lowest)) * 100 : 50;
    const k = (2 / 3) * prevK + (1 / 3) * rsv;
    const d = (2 / 3) * prevD + (1 / 3) * k;
    prevK = k;
    prevD = d;
    kArr.push(Number(k.toFixed(2)));
    dArr.push(Number(d.toFixed(2)));
  }
  return { kArr, dArr };
});

const computedIndicators = computed(() => {
  if (!props.data || props.data.length === 0) {
    return {
      ma5: [] as number[],
      ma10: [] as number[],
      ma20: [] as number[],
      ma60: [] as number[],
      bb: [] as { upper: number; middle: number; lower: number }[],
      macd: [] as { MACD?: number; signal?: number; histogram?: number }[],
    };
  }
  const closePrices = props.data.map((d) => d.close);
  return {
    ma5: SMA.calculate({ period: 5, values: closePrices }),
    ma10: SMA.calculate({ period: 10, values: closePrices }),
    ma20: SMA.calculate({ period: 20, values: closePrices }),
    ma60: SMA.calculate({ period: 60, values: closePrices }),
    bb: BollingerBands.calculate({ period: 20, stdDev: 2, values: closePrices }),
    macd:
      closePrices.length >= 26
        ? MACD.calculate({
            values: closePrices,
            fastPeriod: 12,
            slowPeriod: 26,
            signalPeriod: 9,
            SimpleMAOscillator: false,
            SimpleMASignal: false,
          })
        : [],
  };
});

const snapshotMap = computed(() => {
  const map = new Map<string, BarIndicatorSnapshot>();
  if (!props.data || props.data.length === 0) return map;

  const { ma5: ma5Arr, ma10: ma10Arr, ma20: ma20Arr, ma60: ma60Arr, bb: bbArr, macd: macdArr } =
    computedIndicators.value;

  const len = props.data.length;
  const d5 = len - ma5Arr.length;
  const d10 = len - ma10Arr.length;
  const d20 = len - ma20Arr.length;
  const d60 = len - ma60Arr.length;
  const dBb = len - bbArr.length;
  const dMacd = len - macdArr.length;

  for (let i = 0; i < len; i++) {
    const item = props.data[i];
    const prevClose = i > 0 ? props.data[i - 1].close : item.open;
    const change = item.close - prevClose;
    const changePct = prevClose > 0 ? (change / prevClose) * 100 : 0;

    const bbItem = i >= dBb ? bbArr[i - dBb] : undefined;
    const macdItem = i >= dMacd ? macdArr[i - dMacd] : undefined;

    map.set(item.date, {
      date: item.date,
      open: item.open,
      high: item.high,
      low: item.low,
      close: item.close,
      volume: item.volume,
      change,
      changePct,
      ma5: i >= d5 ? ma5Arr[i - d5] : undefined,
      ma10: i >= d10 ? ma10Arr[i - d10] : undefined,
      ma20: i >= d20 ? ma20Arr[i - d20] : undefined,
      ma60: i >= d60 ? ma60Arr[i - d60] : undefined,
      bbUpper: bbItem?.upper,
      bbMiddle: bbItem?.middle,
      bbLower: bbItem?.lower,
      macd: macdItem?.MACD,
      macdSignal: macdItem?.signal,
      macdHist: macdItem?.histogram,
      kdK: kdSeriesData.value.kArr[i],
      kdD: kdSeriesData.value.dArr[i],
      instCost12: instCostSeriesData.value.cost12[i],
      instCost60: instCostSeriesData.value.cost60[i],
    });
  }

  return map;
});

const getResponsiveHeight = (width: number) => (width < 640 ? 380 : 500);

const handleResize = () => {
  if (chartContainerRef.value && chart) {
    const w = chartContainerRef.value.clientWidth;
    chart.applyOptions({ width: w, height: getResponsiveHeight(w) });
  }
};

// A: 主圖 K 線資料與可視時間軸區間
const updateCandlesticks = () => {
  if (!chart || !candlestickSeries || props.data.length === 0) return;

  const map = new Map<string, StockCandle>();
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
    candlestickSeries.setData(
      props.data.map((d) => ({
        time: d.date as Time,
        open: d.open,
        high: d.high,
        low: d.low,
        close: d.close,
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
  } catch (e) {
    console.error('Error updating candlestick series:', e);
  } finally {
    isUpdatingSeries = false;
  }
};

// B: 主圖疊加指標（MA / 布林 / 外投成本）
const updateOverlays = () => {
  if (!chart || props.data.length === 0) return;

  isUpdatingSeries = true;
  try {
    if (props.indicators.ma) {
      const maArrays = [
        computedIndicators.value.ma5,
        computedIndicators.value.ma10,
        computedIndicators.value.ma20,
        computedIndicators.value.ma60,
      ];
      const colors = ['#f59e0b', '#ec4899', '#8b5cf6', '#3b82f6'];
      if (maSeries.length === 0) {
        maSeries = colors.map((color) =>
          chart!.addSeries(LineSeries, {
            color,
            lineWidth: 1,
            lastValueVisible: false,
            priceLineVisible: false,
          })
        );
      }
      maArrays.forEach((maValues, idx) => {
        const s = maSeries[idx];
        if (!s) return;
        if (maValues.length > 0) {
          const diff = props.data.length - maValues.length;
          s.setData(maValues.map((v, i) => ({ time: props.data[i + diff].date as Time, value: v })));
        } else {
          s.setData([]);
        }
      });
    } else if (maSeries.length > 0) {
      maSeries.forEach((s) => {
        try {
          chart!.removeSeries(s);
        } catch {
          // ignore
        }
      });
      maSeries = [];
    }

    if (props.indicators.bollinger) {
      const bb = computedIndicators.value.bb;
      if (bb.length > 0) {
        if (bbSeries.length === 0) {
          const u = chart.addSeries(LineSeries, {
            color: 'rgba(4, 111, 232, 0.35)',
            lineWidth: 1,
            lastValueVisible: false,
            priceLineVisible: false,
          });
          const l = chart.addSeries(LineSeries, {
            color: 'rgba(4, 111, 232, 0.35)',
            lineWidth: 1,
            lastValueVisible: false,
            priceLineVisible: false,
          });
          const m = chart.addSeries(LineSeries, {
            color: 'rgba(4, 111, 232, 0.55)',
            lineWidth: 1,
            lineStyle: 2,
            lastValueVisible: false,
            priceLineVisible: false,
          });
          bbSeries = [u, l, m];
        }
        const diff = props.data.length - bb.length;
        bbSeries[0].setData(bb.map((v, i) => ({ time: props.data[i + diff].date as Time, value: v.upper })));
        bbSeries[1].setData(bb.map((v, i) => ({ time: props.data[i + diff].date as Time, value: v.lower })));
        bbSeries[2].setData(bb.map((v, i) => ({ time: props.data[i + diff].date as Time, value: v.middle })));
      }
    } else if (bbSeries.length > 0) {
      bbSeries.forEach((s) => {
        try {
          chart!.removeSeries(s);
        } catch {
          // ignore
        }
      });
      bbSeries = [];
    }

    if (props.indicators.instCost && props.institutional && props.institutional.length > 0) {
      if (instCostSeries.length === 0) {
        const line12 = chart.addSeries(LineSeries, {
          color: '#06b6d4',
          lineWidth: 2,
          lineStyle: 2,
          lastValueVisible: false,
          priceLineVisible: false,
        });
        const line60 = chart.addSeries(LineSeries, {
          color: '#f97316',
          lineWidth: 2,
          lineStyle: 2,
          lastValueVisible: false,
          priceLineVisible: false,
        });
        instCostSeries = [line12, line60];
      }
      instCostSeries[0].setData(
        props.data.map((d, i) =>
          instCostSeriesData.value.cost12[i] !== undefined
            ? { time: d.date as Time, value: instCostSeriesData.value.cost12[i]! }
            : { time: d.date as Time }
        )
      );
      instCostSeries[1].setData(
        props.data.map((d, i) =>
          instCostSeriesData.value.cost60[i] !== undefined
            ? { time: d.date as Time, value: instCostSeriesData.value.cost60[i]! }
            : { time: d.date as Time }
        )
      );
    } else if (instCostSeries.length > 0) {
      instCostSeries.forEach((s) => {
        try {
          chart!.removeSeries(s);
        } catch {
          // ignore
        }
      });
      instCostSeries = [];
    }
  } catch (e) {
    console.error('Error updating overlay series:', e);
  } finally {
    isUpdatingSeries = false;
  }
};

// C: 獨立副圖窗格（Pane 1：成交量 / MACD / KD）
const updateSubPane = () => {
  if (!chart || props.data.length === 0) return;

  isUpdatingSeries = true;
  try {
    if (activeSubPaneType !== subPane.value) {
      subPaneSeries.forEach((s) => {
        try {
          chart!.removeSeries(s);
        } catch {
          // ignore
        }
      });
      subPaneSeries = [];
      activeSubPaneType = subPane.value;
    }

    if (subPane.value === 'volume') {
      if (subPaneSeries.length === 0) {
        const volSeries = chart.addSeries(
          HistogramSeries,
          {
            color: '#26a69a',
            priceFormat: { type: 'volume' },
            lastValueVisible: false,
            priceLineVisible: false,
          },
          1
        );
        subPaneSeries = [volSeries];
      }
      subPaneSeries[0].setData(
        props.data.map((d) => ({
          time: d.date as Time,
          value: d.volume,
          color: d.close >= d.open ? 'rgba(239, 68, 68, 0.65)' : 'rgba(34, 197, 94, 0.65)',
        }))
      );
    } else if (subPane.value === 'macd') {
      if (subPaneSeries.length === 0) {
        const oscSeries = chart.addSeries(
          HistogramSeries,
          { lastValueVisible: false, priceLineVisible: false },
          1
        );
        const difSeries = chart.addSeries(
          LineSeries,
          { color: '#2962FF', lineWidth: 1, lastValueVisible: false, priceLineVisible: false },
          1
        );
        const deaSeries = chart.addSeries(
          LineSeries,
          { color: '#FF6D00', lineWidth: 1, lastValueVisible: false, priceLineVisible: false },
          1
        );
        subPaneSeries = [oscSeries, difSeries, deaSeries];
      }

      const macdData = computedIndicators.value.macd;
      if (macdData.length > 0) {
        const diff = props.data.length - macdData.length;
        subPaneSeries[0].setData(
          macdData.map((v, i) => ({
            time: props.data[i + diff].date as Time,
            value: v.histogram ?? 0,
            color: (v.histogram ?? 0) >= 0 ? 'rgba(239, 68, 68, 0.75)' : 'rgba(34, 197, 94, 0.75)',
          }))
        );
        subPaneSeries[1].setData(
          macdData.map((v, i) =>
            v.MACD !== undefined
              ? { time: props.data[i + diff].date as Time, value: v.MACD }
              : { time: props.data[i + diff].date as Time }
          )
        );
        subPaneSeries[2].setData(
          macdData.map((v, i) =>
            v.signal !== undefined
              ? { time: props.data[i + diff].date as Time, value: v.signal }
              : { time: props.data[i + diff].date as Time }
          )
        );
      } else {
        subPaneSeries.forEach((s) => s.setData([]));
      }
    } else if (subPane.value === 'kd') {
      if (subPaneSeries.length === 0) {
        const kSeries = chart.addSeries(
          LineSeries,
          { color: '#f59e0b', lineWidth: 2, lastValueVisible: false, priceLineVisible: false },
          1
        );
        kSeries.createPriceLine({
          price: 80,
          color: 'rgba(239, 68, 68, 0.45)',
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: false,
          title: '',
        });
        kSeries.createPriceLine({
          price: 20,
          color: 'rgba(34, 197, 94, 0.45)',
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: false,
          title: '',
        });
        const dSeries = chart.addSeries(
          LineSeries,
          { color: '#a855f7', lineWidth: 2, lastValueVisible: false, priceLineVisible: false },
          1
        );
        subPaneSeries = [kSeries, dSeries];
      }

      subPaneSeries[0].setData(
        props.data.map((d, i) =>
          kdSeriesData.value.kArr[i] !== undefined
            ? { time: d.date as Time, value: kdSeriesData.value.kArr[i]! }
            : { time: d.date as Time }
        )
      );
      subPaneSeries[1].setData(
        props.data.map((d, i) =>
          kdSeriesData.value.dArr[i] !== undefined
            ? { time: d.date as Time, value: kdSeriesData.value.dArr[i]! }
            : { time: d.date as Time }
        )
      );
    }

    const panes = chart.panes();
    if (panes.length > 1) {
      panes[0].setStretchFactor(0.72);
      panes[1].setStretchFactor(0.28);
      chart.priceScale('right', 1).applyOptions({
        borderColor: effectiveDarkMode.value ? '#374151' : '#e2e8f0',
        minimumWidth: UNIFIED_PRICE_SCALE_WIDTH,
        scaleMargins: { top: 0.12, bottom: 0.08 },
      });
    }
  } catch (e) {
    console.error('Error updating sub-pane series:', e);
  } finally {
    isUpdatingSeries = false;
  }
};

// D: 訊號標記與支撐壓力區間
const updateMarkersAndZones = () => {
  if (props.data.length === 0) return;
  if (markersPlugin) {
    markersPlugin.setMarkers(props.markers && props.markers.length > 0 ? props.markers : []);
  }
  if (srZonesPrimitive) {
    srZonesPrimitive.setZones(srZones.value);
  }
};

const registerWithSync = () => {
  unregisterSync?.();
  unregisterSync = null;
  if (!props.syncController || !chart) return;
  unregisterSync = props.syncController.register({
    id: props.syncId,
    chart,
    getMainSeries: () => candlestickSeries,
    getValueAtTime: (timeStr) => dataMap.get(timeStr)?.close,
    onHoverTimeChange: (timeStr) => {
      hoveredDate.value = timeStr;
    },
    isUpdatingSeries: () => isUpdatingSeries,
  });
};

onMounted(() => {
  if (!chartContainerRef.value) return;

  const initialWidth = chartContainerRef.value.clientWidth;
  const dark = effectiveDarkMode.value;

  chart = createChart(chartContainerRef.value, {
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: dark ? '#9ca3af' : '#64748b',
      panes: {
        separatorColor: dark ? '#374151' : '#e2e8f0',
        separatorHoverColor: dark ? '#4b5563' : '#cbd5e1',
        enableResize: true,
      },
    },
    width: initialWidth,
    height: getResponsiveHeight(initialWidth),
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

  candlestickSeries = chart.addSeries(
    CandlestickSeries,
    {
      upColor: '#ef4444',
      downColor: '#22c55e',
      borderVisible: false,
      wickUpColor: '#ef4444',
      wickDownColor: '#22c55e',
      priceLineVisible: false,
    },
    0
  );
  candlestickSeries.priceScale().applyOptions({
    scaleMargins: { top: 0.06, bottom: 0.06 },
  });
  markersPlugin = createSeriesMarkers(candlestickSeries, []);
  srZonesPrimitive = new SRZonesPrimitive();
  srZonesPrimitive.setDarkMode(dark);
  candlestickSeries.attachPrimitive(srZonesPrimitive);

  chart.subscribeCrosshairMove((param) => {
    if (props.syncController) return;
    if (!param.time || !param.point || param.point.x < 0 || param.point.y < 0) {
      hoveredDate.value = null;
      return;
    }
    hoveredDate.value = String(param.time);
  });

  chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
    if (props.syncController || isUpdatingSeries || !range) return;
    if (range.from <= 10 && !isLoadingMore && props.onLoadMore) {
      isLoadingMore = true;
      Promise.resolve(props.onLoadMore()).finally(() => {
        setTimeout(() => {
          isLoadingMore = false;
        }, 500);
      });
    }
  });

  window.addEventListener('resize', handleResize);
  registerWithSync();
  updateCandlesticks();
  updateOverlays();
  updateSubPane();
  updateMarkersAndZones();
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  unregisterSync?.();
  unregisterSync = null;
  if (candlestickSeries && srZonesPrimitive) {
    try {
      candlestickSeries.detachPrimitive(srZonesPrimitive);
    } catch {
      // ignore
    }
  }
  srZonesPrimitive = null;
  candlestickSeries = null;
  markersPlugin = null;
  maSeries = [];
  bbSeries = [];
  instCostSeries = [];
  subPaneSeries = [];
  activeSubPaneType = null;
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

watch(effectiveDarkMode, (dark) => {
  if (!chart) return;
  chart.applyOptions({
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: dark ? '#9ca3af' : '#64748b',
      panes: {
        separatorColor: dark ? '#374151' : '#e2e8f0',
        separatorHoverColor: dark ? '#4b5563' : '#cbd5e1',
        enableResize: true,
      },
    },
    grid: {
      vertLines: { color: dark ? '#1f2937' : '#f1f5f9' },
      horzLines: { color: dark ? '#1f2937' : '#f1f5f9' },
    },
    timeScale: { borderColor: dark ? '#374151' : '#e2e8f0' },
    rightPriceScale: {
      borderColor: dark ? '#374151' : '#e2e8f0',
      minimumWidth: UNIFIED_PRICE_SCALE_WIDTH,
    },
  });
  if (chart.panes().length > 1) {
    chart.priceScale('right', 1).applyOptions({
      borderColor: dark ? '#374151' : '#e2e8f0',
      minimumWidth: UNIFIED_PRICE_SCALE_WIDTH,
    });
  }
  srZonesPrimitive?.setDarkMode(dark);
});

watch(
  () => [props.data, props.initialVisibleBars, props.syncController] as const,
  updateCandlesticks
);

watch(
  () =>
    [
      props.data,
      computedIndicators.value,
      props.indicators.ma,
      props.indicators.bollinger,
      props.indicators.instCost,
      props.institutional,
      instCostSeriesData.value,
    ] as const,
  updateOverlays
);

watch(
  () => [props.data, computedIndicators.value, kdSeriesData.value, subPane.value, effectiveDarkMode.value] as const,
  updateSubPane
);

watch(() => [props.data, props.markers, srZones.value] as const, updateMarkersAndZones);

const activeSnap = computed(() => {
  const activeDate = hoveredDate.value || (props.data.length > 0 ? props.data[props.data.length - 1].date : null);
  return activeDate ? snapshotMap.value.get(activeDate) || null : null;
});

const formatBias = (close: number, cost?: number) => {
  if (!cost || cost <= 0) return '';
  const pct = ((close - cost) / cost) * 100;
  return ` (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
};

const subPaneTabs = computed(() => [
  { id: 'volume' as const, label: props.volumeMode === 'value' ? '成交額' : '成交量' },
  { id: 'macd' as const, label: 'MACD' },
  { id: 'kd' as const, label: 'KD' },
]);
</script>

<template>
  <div class="w-full flex flex-col">
    <!-- 頂部彩色動態指標與行情資訊列 -->
    <div
      v-if="activeSnap"
      class="flex flex-wrap items-center justify-between gap-x-3 sm:gap-x-4 gap-y-1 sm:gap-y-1.5 px-2 py-1.5 mb-1 rounded-lg bg-gray-50/90 dark:bg-gray-900/60 border border-gray-100 dark:border-gray-700/60 text-[11px] sm:text-xs"
    >
      <div class="flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-0.5 sm:gap-y-1">
        <span class="font-semibold text-gray-600 dark:text-gray-300">{{ activeSnap.date }}</span>
        <span class="text-gray-500 dark:text-gray-400">
          開 <strong class="text-gray-800 dark:text-gray-200">{{ formatNum(activeSnap.open) }}</strong>
        </span>
        <span class="text-gray-500 dark:text-gray-400">
          高 <strong class="text-red-500">{{ formatNum(activeSnap.high) }}</strong>
        </span>
        <span class="text-gray-500 dark:text-gray-400">
          低 <strong class="text-emerald-500">{{ formatNum(activeSnap.low) }}</strong>
        </span>
        <span class="text-gray-500 dark:text-gray-400">
          收
          <strong :class="activeSnap.change >= 0 ? 'text-red-500' : 'text-emerald-500'">
            {{ formatNum(activeSnap.close) }}
          </strong>
        </span>
        <span :class="['font-semibold', activeSnap.change >= 0 ? 'text-red-500' : 'text-emerald-500']">
          {{ activeSnap.change >= 0 ? '+' : '' }}{{ activeSnap.change.toFixed(2) }}
          ({{ activeSnap.change >= 0 ? '+' : '' }}{{ activeSnap.changePct.toFixed(2) }}%)
        </span>
        <span class="text-gray-500 dark:text-gray-400">
          {{ volumeMode === 'value' ? '額' : '量' }}
          <strong class="text-gray-700 dark:text-gray-300">{{ formatVol(activeSnap.volume, volumeMode) }}</strong>
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 font-medium">
        <template v-if="indicators.ma">
          <span class="inline-flex items-center gap-1" style="color: #f59e0b">
            <span class="inline-block w-2.5 h-0.5 rounded-full" style="background-color: #f59e0b" />
            MA5: <strong>{{ formatNum(activeSnap.ma5) }}</strong>
          </span>
          <span class="inline-flex items-center gap-1" style="color: #ec4899">
            <span class="inline-block w-2.5 h-0.5 rounded-full" style="background-color: #ec4899" />
            MA10: <strong>{{ formatNum(activeSnap.ma10) }}</strong>
          </span>
          <span class="inline-flex items-center gap-1" style="color: #8b5cf6">
            <span class="inline-block w-2.5 h-0.5 rounded-full" style="background-color: #8b5cf6" />
            MA20: <strong>{{ formatNum(activeSnap.ma20) }}</strong>
          </span>
          <span class="inline-flex items-center gap-1" style="color: #3b82f6">
            <span class="inline-block w-2.5 h-0.5 rounded-full" style="background-color: #3b82f6" />
            MA60: <strong>{{ formatNum(activeSnap.ma60) }}</strong>
          </span>
        </template>

        <template v-if="indicators.instCost && institutional && institutional.length > 0">
          <span class="inline-flex items-center gap-1" style="color: #06b6d4">
            <span class="inline-block w-3 h-0 border-b-2 border-dashed" style="border-color: #06b6d4" />
            外投12日:
            <strong>{{ formatNum(activeSnap.instCost12) }}{{ formatBias(activeSnap.close, activeSnap.instCost12) }}</strong>
          </span>
          <span class="inline-flex items-center gap-1" style="color: #f97316">
            <span class="inline-block w-3 h-0 border-b-2 border-dashed" style="border-color: #f97316" />
            外投60日:
            <strong>{{ formatNum(activeSnap.instCost60) }}{{ formatBias(activeSnap.close, activeSnap.instCost60) }}</strong>
          </span>
        </template>

        <span
          v-if="indicators.bollinger"
          class="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400"
        >
          <span class="inline-block w-2.5 h-0.5 border-b border-dashed border-sky-500" />
          BB(20,2) 上:<strong>{{ formatNum(activeSnap.bbUpper) }}</strong>
          中:<strong>{{ formatNum(activeSnap.bbMiddle) }}</strong>
          下:<strong>{{ formatNum(activeSnap.bbLower) }}</strong>
        </span>

        <span
          v-if="indicators.supportResistance && srZones.length > 0"
          class="inline-flex items-center gap-2"
        >
          <span class="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
            <span class="inline-block w-2.5 h-2 rounded-[2px] bg-red-500/25 border border-red-500/60" />
            壓力區
          </span>
          <span class="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <span class="inline-block w-2.5 h-2 rounded-[2px] bg-emerald-500/25 border border-emerald-500/60" />
            支撐區
          </span>
        </span>
      </div>
    </div>

    <!-- 副圖切換列（成交量 / MACD / KD）＋ 當前副圖即時數值 -->
    <div class="flex flex-wrap items-center justify-between gap-2 px-2 py-1 mb-1 text-[11px] sm:text-xs">
      <div class="flex items-center gap-1 bg-gray-100 dark:bg-gray-700/80 p-0.5 rounded-lg">
        <button
          v-for="tab in subPaneTabs"
          :key="tab.id"
          type="button"
          :class="[
            'px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer',
            subPane === tab.id
              ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 shadow-xs'
              : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200',
          ]"
          @click="subPane = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>

      <div v-if="activeSnap" class="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-medium">
        <span v-if="subPane === 'volume'" class="text-gray-500 dark:text-gray-400">
          {{ volumeMode === 'value' ? '成交額' : '成交量' }}：
          <strong class="text-gray-800 dark:text-gray-200">
            {{ formatVol(activeSnap.volume, volumeMode) }}
          </strong>
        </span>
        <template v-else-if="subPane === 'macd'">
          <span style="color: #2962ff">
            DIF: <strong>{{ activeSnap.macd !== undefined ? activeSnap.macd.toFixed(2) : '-' }}</strong>
          </span>
          <span style="color: #ff6d00">
            DEA: <strong>{{ activeSnap.macdSignal !== undefined ? activeSnap.macdSignal.toFixed(2) : '-' }}</strong>
          </span>
          <span :class="(activeSnap.macdHist ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500'">
            OSC: <strong>{{ activeSnap.macdHist !== undefined ? activeSnap.macdHist.toFixed(2) : '-' }}</strong>
          </span>
        </template>
        <template v-else-if="subPane === 'kd'">
          <span style="color: #f59e0b">
            K(9): <strong>{{ activeSnap.kdK !== undefined ? activeSnap.kdK.toFixed(2) : '-' }}</strong>
          </span>
          <span style="color: #a855f7">
            D(9): <strong>{{ activeSnap.kdD !== undefined ? activeSnap.kdD.toFixed(2) : '-' }}</strong>
          </span>
        </template>
      </div>
    </div>

    <div ref="chartContainerRef" class="w-full" />
  </div>
</template>
