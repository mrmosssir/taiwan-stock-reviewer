import React, { useEffect, useMemo, useRef, useState } from 'react';
import { 
  createChart, 
  ColorType,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  createSeriesMarkers
} from 'lightweight-charts';
import type { IChartApi, ISeriesApi, Time, SeriesMarker, ISeriesMarkersPluginApi } from 'lightweight-charts';
import type { StockCandle, InstitutionalData } from '../api';
import { SMA, BollingerBands, MACD } from 'technicalindicators';
import { type ChartSyncController, UNIFIED_PRICE_SCALE_WIDTH } from '../utils/chartSync';

export type SubPaneIndicator = 'volume' | 'macd' | 'kd';

interface KLineChartProps {
  data: StockCandle[];
  institutional?: InstitutionalData[];
  indicators: {
    ma: boolean;
    bollinger: boolean;
    macd?: boolean;
    kd?: boolean;
    instCost?: boolean;
  };
  markers?: SeriesMarker<Time>[];
  onLoadMore?: () => void;
  isDarkMode?: boolean;
  initialVisibleBars?: number;
  syncController?: ChartSyncController;
  syncId?: string;
  volumeMode?: 'shares' | 'value';
  defaultSubPane?: SubPaneIndicator;
}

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
  if (vol >= 1e8) return `${(vol / 1e8).toFixed(1)}億`;
  if (vol >= 1000) return `${Math.round(vol / 1000).toLocaleString()}張`;
  return vol.toLocaleString();
};

export const KLineChart: React.FC<KLineChartProps> = ({ 
  data, 
  institutional,
  indicators, 
  markers, 
  onLoadMore, 
  isDarkMode: propDarkMode,
  initialVisibleBars,
  syncController,
  syncId = 'kline',
  volumeMode = 'shares',
  defaultSubPane = 'volume',
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candlestickSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const maSeriesRefs = useRef<ISeriesApi<'Line'>[]>([]);
  const bbSeriesRefs = useRef<ISeriesApi<'Line'>[]>([]);
  const instCostSeriesRefs = useRef<ISeriesApi<'Line'>[]>([]);
  const subPaneSeriesRefs = useRef<ISeriesApi<any>[]>([]);
  const activeSubPaneTypeRef = useRef<SubPaneIndicator | null>(null);
  const dataMapRef = useRef<Map<string, StockCandle>>(new Map());
  const isLoadingMoreRef = useRef(false);
  const onLoadMoreRef = useRef(onLoadMore);
  const prevDataLenRef = useRef<number>(0);
  const prevFirstDateRef = useRef<string>('');
  const prevLastDateRef = useRef<string>('');
  const hasInitializedRangeRef = useRef<boolean>(false);
  const isUpdatingSeriesRef = useRef<boolean>(false);

  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [subPane, setSubPane] = useState<SubPaneIndicator>(defaultSubPane);

  useEffect(() => {
    onLoadMoreRef.current = onLoadMore;
  }, [onLoadMore]);

  const [internalDarkMode, setInternalDarkMode] = useState(() => 
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  useEffect(() => {
    const updateTheme = () => {
      setInternalDarkMode(document.documentElement.classList.contains('dark'));
    };
    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('theme-change', updateTheme);
    return () => {
      observer.disconnect();
      window.removeEventListener('theme-change', updateTheme);
    };
  }, []);

  const isDarkMode = propDarkMode !== undefined ? propDarkMode : internalDarkMode;

  // 計算外資＋投信 12 日 / 60 日滾動真實持倉成本線（真實日均價 VWAP + 外資/投信獨立 FIFO 先進先出庫存，與後端公式完全對齊）
  const instCostSeriesData = useMemo(() => {
    const cost12: (number | undefined)[] = [];
    const cost60: (number | undefined)[] = [];
    if (!data || data.length === 0 || !institutional || institutional.length === 0) {
      return { cost12, cost60 };
    }

    const instMap = new Map<string, { foreign: number; trust: number }>();
    for (const item of institutional) {
      instMap.set(item.date, {
        foreign: Number(item.netForeign) || 0,
        trust: Number(item.netTrust) || 0,
      });
    }

    const getAvgPrice = (c: StockCandle) => {
      const tv = Number(c.tradeValue) || 0;
      const vol = Number(c.volume) || 0;
      if (tv > 0 && vol > 0) {
        const vwap = tv / vol;
        if (c.low > 0 && c.high > 0) {
          if (vwap >= c.low * 0.99 && vwap <= c.high * 1.01) return vwap;
        } else if (vwap > 0) {
          return vwap;
        }
      }
      return c.open > 0 && c.high > 0 && c.low > 0 ? (c.open + c.high + c.low + c.close) / 4 : c.close;
    };

    const applyFifoFlow = (queue: { shares: number; price: number }[], shares: number, price: number) => {
      if (shares > 0) {
        queue.push({ shares, price });
      } else if (shares < 0) {
        let rem = -shares;
        while (rem > 0 && queue.length > 0) {
          const front = queue[0];
          if (front.shares <= rem) {
            rem -= front.shares;
            queue.shift();
          } else {
            front.shares -= rem;
            rem = 0;
          }
        }
      }
    };

    const calcRollingFifo = (endIdx: number, windowSize: number): number | undefined => {
      const foreignLots: { shares: number; price: number }[] = [];
      const trustLots: { shares: number; price: number }[] = [];
      const startIdx = Math.max(0, endIdx - windowSize + 1);
      for (let j = startIdx; j <= endIdx; j++) {
        const flow = instMap.get(data[j].date);
        if (!flow) continue;
        const avgP = getAvgPrice(data[j]);
        if (avgP <= 0) continue;
        applyFifoFlow(foreignLots, flow.foreign, avgP);
        applyFifoFlow(trustLots, flow.trust, avgP);
      }
      let totalShares = 0;
      let totalAmount = 0;
      for (const lot of foreignLots) {
        totalShares += lot.shares;
        totalAmount += lot.shares * lot.price;
      }
      for (const lot of trustLots) {
        totalShares += lot.shares;
        totalAmount += lot.shares * lot.price;
      }
      return totalShares > 0 ? Number((totalAmount / totalShares).toFixed(2)) : undefined;
    };

    for (let i = 0; i < data.length; i++) {
      cost12.push(calcRollingFifo(i, 12));
      cost60.push(calcRollingFifo(i, 60));
    }

    return { cost12, cost60 };
  }, [data, institutional]);

  // 計算台灣標準 KD(9, 3, 3) 指標數列（K = 2/3 前K + 1/3 RSV，D = 2/3 前D + 1/3 K）
  const kdSeriesData = useMemo(() => {
    const kArr: (number | undefined)[] = [];
    const dArr: (number | undefined)[] = [];
    if (!data || data.length === 0) return { kArr, dArr };

    let prevK = 50;
    let prevD = 50;
    for (let i = 0; i < data.length; i++) {
      if (i < 8) {
        kArr.push(undefined);
        dArr.push(undefined);
        continue;
      }
      let highest = -Infinity;
      let lowest = Infinity;
      for (let j = i - 8; j <= i; j++) {
        if (data[j].high > highest) highest = data[j].high;
        if (data[j].low < lowest) lowest = data[j].low;
      }
      const rsv = highest > lowest ? ((data[i].close - lowest) / (highest - lowest)) * 100 : 50;
      const k = (2 / 3) * prevK + (1 / 3) * rsv;
      const d = (2 / 3) * prevD + (1 / 3) * k;
      prevK = k;
      prevD = d;
      kArr.push(Number(k.toFixed(2)));
      dArr.push(Number(d.toFixed(2)));
    }
    return { kArr, dArr };
  }, [data]);

  // 計算每一期的開高低收與各項指標數值供頂部彩色圖例列即時顯示
  const snapshotMap = useMemo(() => {
    const map = new Map<string, BarIndicatorSnapshot>();
    if (!data || data.length === 0) return map;

    const closePrices = data.map((d) => d.close);
    const ma5Arr = SMA.calculate({ period: 5, values: closePrices });
    const ma10Arr = SMA.calculate({ period: 10, values: closePrices });
    const ma20Arr = SMA.calculate({ period: 20, values: closePrices });
    const ma60Arr = SMA.calculate({ period: 60, values: closePrices });
    const bbArr = BollingerBands.calculate({ period: 20, stdDev: 2, values: closePrices });
    const macdArr =
      closePrices.length >= 26
        ? MACD.calculate({
            values: closePrices,
            fastPeriod: 12,
            slowPeriod: 26,
            signalPeriod: 9,
            SimpleMAOscillator: false,
            SimpleMASignal: false,
          })
        : [];

    const len = data.length;
    const d5 = len - ma5Arr.length;
    const d10 = len - ma10Arr.length;
    const d20 = len - ma20Arr.length;
    const d60 = len - ma60Arr.length;
    const dBb = len - bbArr.length;
    const dMacd = len - macdArr.length;

    for (let i = 0; i < len; i++) {
      const item = data[i];
      const prevClose = i > 0 ? data[i - 1].close : item.open;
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
        kdK: kdSeriesData.kArr[i],
        kdD: kdSeriesData.dArr[i],
        instCost12: instCostSeriesData.cost12[i],
        instCost60: instCostSeriesData.cost60[i],
      });
    }

    return map;
  }, [data, instCostSeriesData, kdSeriesData]);

  // Initial Chart Creation
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const getResponsiveHeight = (width: number) => (width < 640 ? 380 : 500);
    const initialWidth = chartContainerRef.current.clientWidth;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: isDarkMode ? '#9ca3af' : '#64748b',
        panes: {
          separatorColor: isDarkMode ? '#374151' : '#e2e8f0',
          separatorHoverColor: isDarkMode ? '#4b5563' : '#cbd5e1',
          enableResize: true,
        },
      },
      width: initialWidth,
      height: getResponsiveHeight(initialWidth),
      grid: {
        vertLines: { color: isDarkMode ? '#1f2937' : '#f1f5f9' },
        horzLines: { color: isDarkMode ? '#1f2937' : '#f1f5f9' },
      },
      timeScale: {
        borderColor: isDarkMode ? '#374151' : '#e2e8f0',
        timeVisible: true,
        fixRightEdge: false,
        rightOffset: 3,
      },
      rightPriceScale: {
        borderColor: isDarkMode ? '#374151' : '#e2e8f0',
        minimumWidth: UNIFIED_PRICE_SCALE_WIDTH,
      },
    });

    chartRef.current = chart;

    // 建立主圖 K 線 Series（Pane 0）；副圖（成交量 / MACD / KD）獨立放在 Pane 1
    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#ef4444',
      downColor: '#22c55e',
      borderVisible: false,
      wickUpColor: '#ef4444',
      wickDownColor: '#22c55e',
      priceLineVisible: false,
    }, 0);
    candlestickSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.06,
        bottom: 0.06,
      },
    });
    candlestickSeriesRef.current = candlestickSeries;
    markersPluginRef.current = createSeriesMarkers(candlestickSeries, []);

    // 若未使用外部 syncController 時的本地 Crosshair 監聽
    chart.subscribeCrosshairMove((param) => {
      if (syncController) return;
      if (!param.time || !param.point || param.point.x < 0 || param.point.y < 0) {
        setHoveredDate(null);
        return;
      }
      setHoveredDate(String(param.time));
    });

    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (isUpdatingSeriesRef.current || !range) return;
      if (range.from <= 10 && !isLoadingMoreRef.current && onLoadMoreRef.current) {
        isLoadingMoreRef.current = true;
        Promise.resolve(onLoadMoreRef.current()).finally(() => {
          setTimeout(() => {
            isLoadingMoreRef.current = false;
          }, 500);
        });
      }
    });

    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        const w = chartContainerRef.current.clientWidth;
        chartRef.current.applyOptions({ width: w, height: getResponsiveHeight(w) });
      }
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      candlestickSeriesRef.current = null;
      markersPluginRef.current = null;
      maSeriesRefs.current = [];
      bbSeriesRefs.current = [];
      instCostSeriesRefs.current = [];
      subPaneSeriesRefs.current = [];
      activeSubPaneTypeRef.current = null;
      if (chartRef.current) {
        try {
          chartRef.current.remove();
        } catch (e) {}
        chartRef.current = null;
      }
    };
  }, []);

  // 註冊至多圖表同步控制器
  useEffect(() => {
    if (!syncController || !chartRef.current) return;
    return syncController.register({
      id: syncId,
      chart: chartRef.current,
      getMainSeries: () => candlestickSeriesRef.current,
      getValueAtTime: (timeStr) => dataMapRef.current.get(timeStr)?.close,
      onHoverTimeChange: (timeStr) => setHoveredDate(timeStr),
      isUpdatingSeries: () => isUpdatingSeriesRef.current,
    });
  }, [syncController, syncId]);

  // Update Theme
  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: 'transparent' },
          textColor: isDarkMode ? '#9ca3af' : '#64748b',
          panes: {
            separatorColor: isDarkMode ? '#374151' : '#e2e8f0',
            separatorHoverColor: isDarkMode ? '#4b5563' : '#cbd5e1',
            enableResize: true,
          },
        },
        grid: {
          vertLines: { color: isDarkMode ? '#1f2937' : '#f1f5f9' },
          horzLines: { color: isDarkMode ? '#1f2937' : '#f1f5f9' },
        },
        timeScale: {
          borderColor: isDarkMode ? '#374151' : '#e2e8f0',
          fixRightEdge: true,
          rightOffset: 0,
        },
        rightPriceScale: {
          borderColor: isDarkMode ? '#374151' : '#e2e8f0',
          minimumWidth: UNIFIED_PRICE_SCALE_WIDTH,
        },
      });
      if (chartRef.current.panes().length > 1) {
        chartRef.current.priceScale('right', 1).applyOptions({
          borderColor: isDarkMode ? '#374151' : '#e2e8f0',
          minimumWidth: UNIFIED_PRICE_SCALE_WIDTH,
        });
      }
    }
  }, [isDarkMode]);

  // Update Data and Indicators (直接對現有 Series 呼叫 setData，讓 lightweight-charts 原生保留時間軸偏移與拖曳狀態)
  useEffect(() => {
    const chart = chartRef.current;
    const candlestickSeries = candlestickSeriesRef.current;
    if (!chart || !candlestickSeries || data.length === 0) return;

    const map = new Map<string, StockCandle>();
    for (const item of data) {
      map.set(item.date, item);
    }
    dataMapRef.current = map;

    const prevLen = prevDataLenRef.current;
    const prevFirst = prevFirstDateRef.current;
    const prevLast = prevLastDateRef.current;
    const curFirst = data[0].date;
    const curLast = data[data.length - 1].date;
    const datasetKey = `${curFirst}_${curLast}_${data.length}`;

    const isInitialLoad = prevLen === 0 || !hasInitializedRangeRef.current;
    const isPrepended = prevLen > 0 && data.length > prevLen && curFirst < prevFirst && curLast === prevLast;
    const isSameDataset = prevLen > 0 && data.length === prevLen && curFirst === prevFirst && curLast === prevLast;

    prevDataLenRef.current = data.length;
    prevFirstDateRef.current = curFirst;
    prevLastDateRef.current = curLast;

    isUpdatingSeriesRef.current = true;

    try {
      // 1. 更新主圖 K 線 Series (Pane 0)
      candlestickSeries.setData(
        data.map((d) => ({
          time: d.date as Time,
          open: d.open,
          high: d.high,
          low: d.low,
          close: d.close,
        }))
      );

      const closePrices = data.map((d) => d.close);

      // 2. 更新 MA 均線指標 (關閉右側標籤與橫線，改由上方彩色圖例列顯示)
      if (indicators.ma) {
        const periods = [5, 10, 20, 60];
        const colors = ['#f59e0b', '#ec4899', '#8b5cf6', '#3b82f6'];
        if (maSeriesRefs.current.length === 0) {
          maSeriesRefs.current = periods.map((_period, idx) =>
            chart.addSeries(LineSeries, {
              color: colors[idx],
              lineWidth: 1,
              lastValueVisible: false,
              priceLineVisible: false,
            })
          );
        }
        periods.forEach((period, idx) => {
          const series = maSeriesRefs.current[idx];
          if (!series) return;
          const maValues = SMA.calculate({ period, values: closePrices });
          if (maValues && maValues.length > 0) {
            const diff = data.length - maValues.length;
            series.setData(maValues.map((v, i) => ({ time: data[i + diff].date as Time, value: v })));
          } else {
            series.setData([]);
          }
        });
      } else if (maSeriesRefs.current.length > 0) {
        maSeriesRefs.current.forEach((s) => {
          try {
            chart.removeSeries(s);
          } catch (e) {}
        });
        maSeriesRefs.current = [];
      }

      // 3. 更新布林通道指標 (關閉右側標籤與橫線)
      if (indicators.bollinger) {
        const bb = BollingerBands.calculate({ period: 20, stdDev: 2, values: closePrices });
        if (bb && bb.length > 0) {
          if (bbSeriesRefs.current.length === 0) {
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
            bbSeriesRefs.current = [u, l, m];
          }
          const diff = data.length - bb.length;
          bbSeriesRefs.current[0].setData(bb.map((v, i) => ({ time: data[i + diff].date as Time, value: v.upper })));
          bbSeriesRefs.current[1].setData(bb.map((v, i) => ({ time: data[i + diff].date as Time, value: v.lower })));
          bbSeriesRefs.current[2].setData(bb.map((v, i) => ({ time: data[i + diff].date as Time, value: v.middle })));
        }
      } else if (bbSeriesRefs.current.length > 0) {
        bbSeriesRefs.current.forEach((s) => {
          try {
            chart.removeSeries(s);
          } catch (e) {}
        });
        bbSeriesRefs.current = [];
      }

      // 4. 更新外投大戶成本均價線 (12 日短波段 + 60 日季成本，虛線呈現)
      if (indicators.instCost && institutional && institutional.length > 0) {
        if (instCostSeriesRefs.current.length === 0) {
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
          instCostSeriesRefs.current = [line12, line60];
        }
        instCostSeriesRefs.current[0].setData(
          data.map((d, i) =>
            instCostSeriesData.cost12[i] !== undefined
              ? { time: d.date as Time, value: instCostSeriesData.cost12[i]! }
              : { time: d.date as Time }
          )
        );
        instCostSeriesRefs.current[1].setData(
          data.map((d, i) =>
            instCostSeriesData.cost60[i] !== undefined
              ? { time: d.date as Time, value: instCostSeriesData.cost60[i]! }
              : { time: d.date as Time }
          )
        );
      } else if (instCostSeriesRefs.current.length > 0) {
        instCostSeriesRefs.current.forEach((s) => {
          try {
            chart.removeSeries(s);
          } catch (e) {}
        });
        instCostSeriesRefs.current = [];
      }

      // 5. 更新獨立副圖窗格 (Pane 1)：支援 成交量 / 標準 MACD / 台灣標準 KD 切換
      if (activeSubPaneTypeRef.current !== subPane) {
        subPaneSeriesRefs.current.forEach((s) => {
          try {
            chart.removeSeries(s);
          } catch (e) {}
        });
        subPaneSeriesRefs.current = [];
        activeSubPaneTypeRef.current = subPane;
      }

      if (subPane === 'volume') {
        if (subPaneSeriesRefs.current.length === 0) {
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
          subPaneSeriesRefs.current = [volSeries];
        }
        subPaneSeriesRefs.current[0].setData(
          data.map((d) => ({
            time: d.date as Time,
            value: d.volume,
            color: d.close >= d.open ? 'rgba(239, 68, 68, 0.65)' : 'rgba(34, 197, 94, 0.65)',
          }))
        );
      } else if (subPane === 'macd') {
        if (subPaneSeriesRefs.current.length === 0) {
          const oscSeries = chart.addSeries(
            HistogramSeries,
            {
              lastValueVisible: false,
              priceLineVisible: false,
            },
            1
          );
          const difSeries = chart.addSeries(
            LineSeries,
            {
              color: '#2962FF',
              lineWidth: 1,
              lastValueVisible: false,
              priceLineVisible: false,
            },
            1
          );
          const deaSeries = chart.addSeries(
            LineSeries,
            {
              color: '#FF6D00',
              lineWidth: 1,
              lastValueVisible: false,
              priceLineVisible: false,
            },
            1
          );
          subPaneSeriesRefs.current = [oscSeries, difSeries, deaSeries];
        }

        const macdData =
          closePrices.length >= 26
            ? MACD.calculate({
                values: closePrices,
                fastPeriod: 12,
                slowPeriod: 26,
                signalPeriod: 9,
                SimpleMAOscillator: false,
                SimpleMASignal: false,
              })
            : [];

        if (macdData.length > 0) {
          const diff = data.length - macdData.length;
          subPaneSeriesRefs.current[0].setData(
            macdData.map((v, i) => ({
              time: data[i + diff].date as Time,
              value: v.histogram ?? 0,
              color: (v.histogram ?? 0) >= 0 ? 'rgba(239, 68, 68, 0.75)' : 'rgba(34, 197, 94, 0.75)',
            }))
          );
          subPaneSeriesRefs.current[1].setData(
            macdData.map((v, i) =>
              v.MACD !== undefined
                ? { time: data[i + diff].date as Time, value: v.MACD }
                : { time: data[i + diff].date as Time }
            )
          );
          subPaneSeriesRefs.current[2].setData(
            macdData.map((v, i) =>
              v.signal !== undefined
                ? { time: data[i + diff].date as Time, value: v.signal }
                : { time: data[i + diff].date as Time }
            )
          );
        } else {
          subPaneSeriesRefs.current.forEach((s) => s.setData([]));
        }
      } else if (subPane === 'kd') {
        if (subPaneSeriesRefs.current.length === 0) {
          const kSeries = chart.addSeries(
            LineSeries,
            {
              color: '#f59e0b',
              lineWidth: 2,
              lastValueVisible: false,
              priceLineVisible: false,
            },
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
            {
              color: '#a855f7',
              lineWidth: 2,
              lastValueVisible: false,
              priceLineVisible: false,
            },
            1
          );
          subPaneSeriesRefs.current = [kSeries, dSeries];
        }

        subPaneSeriesRefs.current[0].setData(
          data.map((d, i) =>
            kdSeriesData.kArr[i] !== undefined
              ? { time: d.date as Time, value: kdSeriesData.kArr[i]! }
              : { time: d.date as Time }
          )
        );
        subPaneSeriesRefs.current[1].setData(
          data.map((d, i) =>
            kdSeriesData.dArr[i] !== undefined
              ? { time: d.date as Time, value: kdSeriesData.dArr[i]! }
              : { time: d.date as Time }
          )
        );
      }

      // 統一主圖與副圖窗格高度比例及右軸對齊寬度
      const panes = chart.panes();
      if (panes.length > 1) {
        panes[0].setStretchFactor(0.72);
        panes[1].setStretchFactor(0.28);
        chart.priceScale('right', 1).applyOptions({
          borderColor: isDarkMode ? '#374151' : '#e2e8f0',
          minimumWidth: UNIFIED_PRICE_SCALE_WIDTH,
          scaleMargins: { top: 0.12, bottom: 0.08 },
        });
      }

      // 5. 僅在初次載入或切換不同標的/週期時設定預設可視區間
      if (isInitialLoad || (!isPrepended && !isSameDataset)) {
        const syncedRange = syncController?.getCurrentRange(datasetKey);
        if (syncedRange) {
          chart.timeScale().setVisibleLogicalRange(syncedRange);
          hasInitializedRangeRef.current = true;
        } else if (initialVisibleBars && data.length > initialVisibleBars) {
          const isNarrow = (chartContainerRef.current?.clientWidth || 1024) < 640;
          const effectiveBars = isNarrow ? Math.min(initialVisibleBars, 55) : initialVisibleBars;
          const targetRange = {
            from: data.length - effectiveBars,
            to: data.length + 2,
          };
          chart.timeScale().setVisibleLogicalRange(targetRange);
          syncController?.setCurrentRange(targetRange, datasetKey);
          hasInitializedRangeRef.current = true;
        } else if (!onLoadMore || data.length < 200) {
          chart.timeScale().fitContent();
          const curRange = chart.timeScale().getVisibleLogicalRange();
          if (curRange) {
            syncController?.setCurrentRange(curRange, datasetKey);
          }
          hasInitializedRangeRef.current = true;
        } else {
          chart.timeScale().scrollToPosition(0, false);
          const curRange = chart.timeScale().getVisibleLogicalRange();
          if (curRange) {
            syncController?.setCurrentRange(curRange, datasetKey);
          }
          hasInitializedRangeRef.current = true;
        }
      } else if (isPrepended) {
        const shiftedRange = chart.timeScale().getVisibleLogicalRange();
        if (shiftedRange) {
          syncController?.setCurrentRange(shiftedRange, datasetKey);
        }
      }

      // 6. 必須在所有 Series (均線/布林/外投成本/副圖) 都完成 setData、共用 timeScale 索引重算後再設定 Markers，
      //    否則從日K (2500根) 切月K (132根) 時，markers 會誤索引到舊的日K時間軸位置而消失！
      if (markersPluginRef.current) {
        markersPluginRef.current.setMarkers(markers && markers.length > 0 ? markers : []);
      }
    } catch (e) {
      console.error('Error updating series:', e);
    } finally {
      isUpdatingSeriesRef.current = false;
    }
  }, [data, institutional, instCostSeriesData, kdSeriesData, subPane, isDarkMode, indicators.ma, indicators.bollinger, indicators.instCost, markers, initialVisibleBars, syncController]);

  const activeDate = hoveredDate || (data.length > 0 ? data[data.length - 1].date : null);
  const activeSnap = activeDate ? snapshotMap.get(activeDate) : null;

  return (
    <div className="w-full flex flex-col">
      {/* 頂部彩色動態指標與行情資訊列 */}
      {activeSnap && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 sm:gap-x-4 gap-y-1 sm:gap-y-1.5 px-2 py-1.5 mb-1 rounded-lg bg-gray-50/90 dark:bg-gray-900/60 border border-gray-100 dark:border-gray-700/60 text-[11px] sm:text-xs">
          {/* 開高低收與漲跌 */}
          <div className="flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-0.5 sm:gap-y-1">
            <span className="font-semibold text-gray-600 dark:text-gray-300">{activeSnap.date}</span>
            <span className="text-gray-500 dark:text-gray-400">
              開 <strong className="text-gray-800 dark:text-gray-200">{formatNum(activeSnap.open)}</strong>
            </span>
            <span className="text-gray-500 dark:text-gray-400">
              高 <strong className="text-red-500">{formatNum(activeSnap.high)}</strong>
            </span>
            <span className="text-gray-500 dark:text-gray-400">
              低 <strong className="text-emerald-500">{formatNum(activeSnap.low)}</strong>
            </span>
            <span className="text-gray-500 dark:text-gray-400">
              收{' '}
              <strong className={activeSnap.change >= 0 ? 'text-red-500' : 'text-emerald-500'}>
                {formatNum(activeSnap.close)}
              </strong>
            </span>
            <span className={`font-semibold ${activeSnap.change >= 0 ? 'text-red-500' : 'text-emerald-500'}`}>
              {activeSnap.change >= 0 ? '+' : ''}
              {activeSnap.change.toFixed(2)} ({activeSnap.change >= 0 ? '+' : ''}
              {activeSnap.changePct.toFixed(2)}%)
            </span>
            <span className="text-gray-500 dark:text-gray-400">
              {volumeMode === 'value' ? '額' : '量'}{' '}
              <strong className="text-gray-700 dark:text-gray-300">{formatVol(activeSnap.volume, volumeMode)}</strong>
            </span>
          </div>

          {/* 彩色技術指標圖例 (均線 / 布林 / MACD) */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-medium">
            {indicators.ma && (
              <>
                <span className="inline-flex items-center gap-1" style={{ color: '#f59e0b' }}>
                  <span className="inline-block w-2.5 h-0.5 rounded-full" style={{ backgroundColor: '#f59e0b' }} />
                  MA5: <strong>{formatNum(activeSnap.ma5)}</strong>
                </span>
                <span className="inline-flex items-center gap-1" style={{ color: '#ec4899' }}>
                  <span className="inline-block w-2.5 h-0.5 rounded-full" style={{ backgroundColor: '#ec4899' }} />
                  MA10: <strong>{formatNum(activeSnap.ma10)}</strong>
                </span>
                <span className="inline-flex items-center gap-1" style={{ color: '#8b5cf6' }}>
                  <span className="inline-block w-2.5 h-0.5 rounded-full" style={{ backgroundColor: '#8b5cf6' }} />
                  MA20: <strong>{formatNum(activeSnap.ma20)}</strong>
                </span>
                <span className="inline-flex items-center gap-1" style={{ color: '#3b82f6' }}>
                  <span className="inline-block w-2.5 h-0.5 rounded-full" style={{ backgroundColor: '#3b82f6' }} />
                  MA60: <strong>{formatNum(activeSnap.ma60)}</strong>
                </span>
              </>
            )}

            {indicators.instCost && institutional && institutional.length > 0 && (
              <>
                <span className="inline-flex items-center gap-1" style={{ color: '#06b6d4' }}>
                  <span className="inline-block w-3 h-0 border-b-2 border-dashed" style={{ borderColor: '#06b6d4' }} />
                  外投12日:{' '}
                  <strong>
                    {formatNum(activeSnap.instCost12)}
                    {activeSnap.instCost12 && activeSnap.instCost12 > 0
                      ? ` (${(((activeSnap.close - activeSnap.instCost12) / activeSnap.instCost12) * 100) >= 0 ? '+' : ''}${(((activeSnap.close - activeSnap.instCost12) / activeSnap.instCost12) * 100).toFixed(1)}%)`
                      : ''}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1" style={{ color: '#f97316' }}>
                  <span className="inline-block w-3 h-0 border-b-2 border-dashed" style={{ borderColor: '#f97316' }} />
                  外投60日:{' '}
                  <strong>
                    {formatNum(activeSnap.instCost60)}
                    {activeSnap.instCost60 && activeSnap.instCost60 > 0
                      ? ` (${(((activeSnap.close - activeSnap.instCost60) / activeSnap.instCost60) * 100) >= 0 ? '+' : ''}${(((activeSnap.close - activeSnap.instCost60) / activeSnap.instCost60) * 100).toFixed(1)}%)`
                      : ''}
                  </strong>
                </span>
              </>
            )}

            {indicators.bollinger && (
              <span className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400">
                <span className="inline-block w-2.5 h-0.5 border-b border-dashed border-sky-500" />
                BB(20,2) 上:<strong>{formatNum(activeSnap.bbUpper)}</strong> 中:<strong>{formatNum(activeSnap.bbMiddle)}</strong> 下:<strong>{formatNum(activeSnap.bbLower)}</strong>
              </span>
            )}
          </div>
        </div>
      )}

      {/* 副圖切換列（成交量 / MACD / KD）＋ 當前副圖即時數值 */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 mb-1 text-[11px] sm:text-xs">
        <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-700/80 p-0.5 rounded-lg">
          {(
            [
              { id: 'volume' as const, label: volumeMode === 'value' ? '成交額' : '成交量' },
              { id: 'macd' as const, label: 'MACD' },
              { id: 'kd' as const, label: 'KD' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubPane(tab.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                subPane === tab.id
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeSnap && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-medium">
            {subPane === 'volume' && (
              <span className="text-gray-500 dark:text-gray-400">
                {volumeMode === 'value' ? '成交額' : '成交量'}：
                <strong className="text-gray-800 dark:text-gray-200">
                  {formatVol(activeSnap.volume, volumeMode)}
                </strong>
              </span>
            )}
            {subPane === 'macd' && (
              <>
                <span style={{ color: '#2962FF' }}>
                  DIF: <strong>{activeSnap.macd !== undefined ? activeSnap.macd.toFixed(2) : '-'}</strong>
                </span>
                <span style={{ color: '#FF6D00' }}>
                  DEA: <strong>{activeSnap.macdSignal !== undefined ? activeSnap.macdSignal.toFixed(2) : '-'}</strong>
                </span>
                <span className={(activeSnap.macdHist ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500'}>
                  OSC: <strong>{activeSnap.macdHist !== undefined ? activeSnap.macdHist.toFixed(2) : '-'}</strong>
                </span>
              </>
            )}
            {subPane === 'kd' && (
              <>
                <span style={{ color: '#f59e0b' }}>
                  K(9): <strong>{activeSnap.kdK !== undefined ? activeSnap.kdK.toFixed(2) : '-'}</strong>
                </span>
                <span style={{ color: '#a855f7' }}>
                  D(9): <strong>{activeSnap.kdD !== undefined ? activeSnap.kdD.toFixed(2) : '-'}</strong>
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <div ref={chartContainerRef} className="w-full" />
    </div>
  );
};
