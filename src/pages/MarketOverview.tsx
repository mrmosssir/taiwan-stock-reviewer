import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Activity,
  ShieldAlert,
  BarChart3,
  Layers,
  BookOpen,
  PieChart,
  Zap,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { MarketStrategyModals } from '../components/MarketStrategyModals';
import { KLineChart } from '../components/KLineChart';
import { MarketScoreChart } from '../components/MarketScoreChart';
import { MarketInstChart } from '../components/MarketInstChart';
import { MarketFuturesChart } from '../components/MarketFuturesChart';
import { MarketMarginBalanceChart } from '../components/MarketMarginBalanceChart';
import { MarketSectorFlow } from '../components/MarketSectorFlow';
import { fetchMarketHistoryPage, fetchMarketLatest, fetchQuote, fetchSectorFlow, fetchConceptFlow } from '../api';
import type { MarketDailyRecord, StockCandle, StockQuote, SectorFlowItem, ConceptFlowItem } from '../api';
import { calculateMarketStrategySignals, type MarketStrategyMode } from '../utils/signals';
import { aggregateMarketRecords } from '../utils/resample';
import { calculateMarketSignals } from '../utils/marketEngine';
import { ChartSyncController } from '../utils/chartSync';
import {
  getTaiwanMarketSession,
  verifyQuoteIsTodayOrLockHoliday,
} from '../utils/tradingHours';

/**
 * 僅重算最新一根（盤中即時）的技術指標與多空分數，
 * 保留前段歷史由後端以全量資料算好的精準 MA60 / MACD / Score，避免左滑載入更早歷史時出現接縫斷層
 */
function recalculateTailSignalOnly(records: MarketDailyRecord[]): MarketDailyRecord[] {
  if (records.length === 0) return records;
  const computed = calculateMarketSignals(records);
  const lastIdx = records.length - 1;
  const next = records.slice();
  next[lastIdx] = computed[lastIdx];
  return next;
}

/**
 * 將加權指數 (t00) 盤中即時報價合併至歷史大盤 K 線陣列，並重算即時技術指標與多空分數
 */
function mergeIntradayMarketQuote(
  records: MarketDailyRecord[],
  quote: StockQuote | null
): MarketDailyRecord[] {
  if (!quote || quote.lastPrice <= 0 || quote.hasLiveTick === false || records.length === 0) {
    return records;
  }

  const ts = quote.lastUpdated ? new Date(quote.lastUpdated).getTime() : NaN;
  if (Number.isNaN(ts)) {
    return records;
  }
  const twDate = new Date(ts + 8 * 3600 * 1000);
  const quoteDate = twDate.toISOString().split('T')[0];

  const next = [...records];
  const lastIdx = next.length - 1;
  const last = next[lastIdx];

  // TWSE MIS t00 的 item.v 為成交金額(百萬元)，經後端 *1000 後，再 *1000 即為新台幣元
  const estimatedTradeValue = (quote.volume || 0) * 1000;

  if (last.date === quoteDate) {
    const prevClose = lastIdx > 0 ? next[lastIdx - 1].close : last.open;
    const newHigh = Math.max(last.high, quote.high || quote.lastPrice);
    const newLow = last.low > 0 ? Math.min(last.low, quote.low || quote.lastPrice) : (quote.low || quote.lastPrice);
    const newChange =
      quote.change !== undefined && quote.change !== 0
        ? quote.change
        : Number((quote.lastPrice - prevClose).toFixed(2));

    const isStillIntraday =
      Boolean(last.isIntraday) ||
      (last.foreignNet === 0 && last.trustNet === 0 && last.dealerNet === 0);
    const newTradeValue =
      isStillIntraday && estimatedTradeValue > 0 ? estimatedTradeValue : last.tradeValue;

    if (
      last.close === quote.lastPrice &&
      last.high === newHigh &&
      last.low === newLow &&
      last.change === newChange &&
      last.tradeValue === newTradeValue
    ) {
      return records;
    }

    next[lastIdx] = {
      ...last,
      open: last.open || quote.open || quote.lastPrice,
      high: newHigh,
      low: newLow,
      close: quote.lastPrice,
      change: newChange,
      tradeValue: newTradeValue,
      isIntraday: isStillIntraday,
    };
    return recalculateTailSignalOnly(next);
  } else if (last.date < quoteDate) {
    const newChange =
      quote.change !== undefined && quote.change !== 0
        ? quote.change
        : Number((quote.lastPrice - last.close).toFixed(2));

    const intradayRecord: MarketDailyRecord = {
      date: quoteDate,
      open: quote.open || quote.lastPrice,
      high: quote.high || quote.lastPrice,
      low: quote.low || quote.lastPrice,
      close: quote.lastPrice,
      volume: 0,
      tradeValue: estimatedTradeValue > 0 ? estimatedTradeValue : 0,
      change: newChange,
      foreignNet: 0,
      trustNet: 0,
      dealerNet: 0,
      totalInstNet: 0,
      foreignFuturesOI: last.foreignFuturesOI,
      trustFuturesOI: last.trustFuturesOI ?? 0,
      dealerFuturesOI: last.dealerFuturesOI ?? 0,
      totalFuturesOI:
        last.totalFuturesOI ??
        (last.foreignFuturesOI || 0) + (last.trustFuturesOI || 0) + (last.dealerFuturesOI || 0),
      marginBalance: last.marginBalance,
      marginDiff: 0,
      shortBalance: last.shortBalance,
      shortDiff: 0,
      score: last.score,
      status: last.status,
      statusText: last.statusText,
      summary: '',
      isIntraday: true,
    };

    next.push(intradayRecord);
    return recalculateTailSignalOnly(next);
  }

  return records;
}

export const MarketOverview = () => {
  const [historyData, setHistoryData] = useState<MarketDailyRecord[]>([]);
  const [latestData, setLatestData] = useState<MarketDailyRecord | null>(null);
  const [intradayUpdatedAt, setIntradayUpdatedAt] = useState<string | null>(null);
  const [isFetchingIntraday, setIsFetchingIntraday] = useState(false);
  const [timeframe, setTimeframe] = useState<'D' | 'W' | 'M'>('D');
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMoreHistory, setHasMoreHistory] = useState(true);
  const [activeTab, setActiveTab] = useState<'all' | 'score' | 'inst' | 'futures' | 'margin' | 'sector'>('all');
  const [sectorFlowDate, setSectorFlowDate] = useState<string>('');
  const [sectorFlowList, setSectorFlowList] = useState<SectorFlowItem[]>([]);
  const [isSectorLoading, setIsSectorLoading] = useState<boolean>(false);
  const [conceptFlowDate, setConceptFlowDate] = useState<string>('');
  const [conceptFlowList, setConceptFlowList] = useState<ConceptFlowItem[]>([]);
  const [isConceptLoading, setIsConceptLoading] = useState<boolean>(false);
  const sectorLoadedRef = useRef<boolean>(false);
  const [strategyMode, setStrategyMode] = useState<MarketStrategyMode>('advanced_3x');
  const [showSRZones, setShowSRZones] = useState(true);
  const [showLogicModal, setShowLogicModal] = useState(false);
  const [showAllocationModal, setShowAllocationModal] = useState(false);

  const oldestDateRef = useRef<string | null>(null);
  const hasMoreRef = useRef<boolean>(true);
  const isLoadingMoreRef = useRef<boolean>(false);
  const loadRequestIdRef = useRef<number>(0);
  const intradayAbortRef = useRef<AbortController | null>(null);

  // 多圖表時間軸與十字準心同步控制器 (確保 K 線、多空分數、法人、期貨、融資券同步滾動與對齊)
  const syncController = useMemo(() => new ChartSyncController(), []);

  const formatQuoteTime = (isoStr?: string) => {
    const d = isoStr ? new Date(isoStr) : new Date();
    const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
    return validDate.toLocaleTimeString('zh-TW', { hour12: false });
  };

  const loadSectorFlowData = useCallback(async (rebuild = false) => {
    setIsSectorLoading(true);
    try {
      const res = await fetchSectorFlow(rebuild);
      setSectorFlowDate(res.date);
      setSectorFlowList(res.sectors);
      sectorLoadedRef.current = true;
    } catch (e) {
      console.error('Failed to load sector money flow:', e);
    } finally {
      setIsSectorLoading(false);
    }
  }, []);

  const loadConceptFlowData = useCallback(async (rebuild = false) => {
    setIsConceptLoading(true);
    try {
      const res = await fetchConceptFlow(rebuild);
      setConceptFlowDate(res.date);
      setConceptFlowList(res.concepts);
    } catch (e) {
      console.error('Failed to load concept money flow:', e);
    } finally {
      setIsConceptLoading(false);
    }
  }, []);

  const handleMoneyFlowGroupChange = useCallback(
    (mode: 'concepts' | 'sectors') => {
      if (mode === 'sectors' && !sectorLoadedRef.current) {
        loadSectorFlowData(false);
      }
    },
    [loadSectorFlowData]
  );

  const applyIntradayQuoteInBackground = useCallback(
    async (requestId: number, todayStr: string) => {
      intradayAbortRef.current?.abort();
      const controller = new AbortController();
      intradayAbortRef.current = controller;
      setIsFetchingIntraday(true);
      try {
        const t00Quote = await fetchQuote('t00', {
          timeoutMs: 6000,
          signal: controller.signal,
        });
        if (controller.signal.aborted || loadRequestIdRef.current !== requestId) return;
        if (!t00Quote || t00Quote.lastPrice <= 0 || t00Quote.hasLiveTick === false) return;

        // 09:00 ~ 09:20 寬限期內若收到舊日期僅略過不鎖休市；09:20 後連續 2 次舊日期才鎖定休市
        if (!verifyQuoteIsTodayOrLockHoliday(t00Quote.lastUpdated)) {
          setIntradayUpdatedAt(null);
          return;
        }

        setIntradayUpdatedAt(formatQuoteTime(t00Quote.lastUpdated));
        setHistoryData((prev) => {
          if (prev.length === 0) return prev;
          const last = prev[prev.length - 1];
          // 若資料庫已經有今日盤後籌碼，不再以即時報價覆蓋
          if (
            last.date === todayStr &&
            !last.isIntraday &&
            (last.foreignNet !== 0 || last.foreignFuturesOI !== 0)
          ) {
            return prev;
          }
          const updated = mergeIntradayMarketQuote(prev, t00Quote);
          return updated;
        });
      } catch {
        // 剛開盤 API 逾時或暫時抓不到時不阻塞畫面，靜默等待下一次輪詢
      } finally {
        if (loadRequestIdRef.current === requestId) {
          setIsFetchingIntraday(false);
        }
      }
    },
    []
  );

  const loadData = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    intradayAbortRef.current?.abort();
    setIsLoading(true);
    setIsFetchingIntraday(false);
    setIntradayUpdatedAt(null);
    loadConceptFlowData(false);
    try {
      const sessionInfo = getTaiwanMarketSession();

      // 第一階段：只抓資料庫已結算的大盤歷史與最新紀錄，立刻渲染圖表（不被即時報價卡住 loading）
      const [historyPage, latest] = await Promise.all([
        fetchMarketHistoryPage(720),
        fetchMarketLatest(),
      ]);
      if (loadRequestIdRef.current !== requestId) return;

      // 後端 /api/market/history 已用完整歷史算好所有均線與多空分數，直接保留避免前 60 天冷啟動斷層
      const history = historyPage.data;
      const baseHistory =
        history.length > 0 && history[0].ma60 !== undefined
          ? history
          : calculateMarketSignals(history);

      const lastDbRecord =
        baseHistory.length > 0 ? baseHistory[baseHistory.length - 1] : null;

      // 判斷資料庫是否已經有今日 (todayStr) 的正式盤後結算資料
      const hasTodaySettledInDb = Boolean(
        lastDbRecord &&
          lastDbRecord.date === sessionInfo.todayStr &&
          (lastDbRecord.foreignNet !== 0 || lastDbRecord.foreignFuturesOI !== 0)
      );

      syncController.setCurrentRange(null);
      setHistoryData(baseHistory);
      oldestDateRef.current = baseHistory.length > 0 ? baseHistory[0].date : null;
      hasMoreRef.current = historyPage.hasMore;
      setHasMoreHistory(historyPage.hasMore);
      syncController.setHasMore(historyPage.hasMore);

      const newestRecord = baseHistory.length > 0 ? baseHistory[baseHistory.length - 1] : null;
      setLatestData(
        newestRecord && (!latest || newestRecord.date >= latest.date) ? newestRecord : latest
      );

      // 先結束主畫面 loading，讓使用者立刻看到歷史 K 線與指標
      setIsLoading(false);

      // 第二階段：僅在平日 09:00 ~ 15:59 且資料庫尚無今日盤後結算時，在背景非同步抓即時報價並無縫併入
      if (sessionInfo.shouldFetchMarketInitialQuote && !hasTodaySettledInDb && baseHistory.length > 0) {
        void applyIntradayQuoteInBackground(requestId, sessionInfo.todayStr);
      }
    } catch (e) {
      console.error('Failed to load market data:', e);
      if (loadRequestIdRef.current === requestId) {
        setIsLoading(false);
      }
    }
  }, [applyIntradayQuoteInBackground, loadConceptFlowData, syncController]);

  useEffect(() => {
    loadData();
    return () => {
      intradayAbortRef.current?.abort();
    };
  }, [loadData]);

  // 僅在「開盤日盤中 (週一至週五 09:00 ~ 13:35，非國定假日)」每 15 秒輪詢加權指數 (t00)；
  // 收盤後 (13:36 起)、下午 16:00 後、週末六日與國定假日皆完全不發送輪詢請求
  useEffect(() => {
    const intervalId = setInterval(() => {
      const sessionInfo = getTaiwanMarketSession();
      if (!sessionInfo.shouldPollRealtime) {
        return;
      }
      void applyIntradayQuoteInBackground(loadRequestIdRef.current, sessionInfo.todayStr);
    }, 15000);

    return () => clearInterval(intervalId);
  }, [applyIntradayQuoteInBackground]);

  // 當使用者在 K 線圖往左滑動超過已載入的邊界時，自動向 API 請求更早的資料
  const handleLoadMoreHistory = useCallback(async () => {
    if (isLoadingMoreRef.current || !hasMoreRef.current || !oldestDateRef.current) return;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    const requestId = loadRequestIdRef.current;
    try {
      const page = await fetchMarketHistoryPage(480, oldestDateRef.current);
      if (loadRequestIdRef.current !== requestId) return;

      const olderRecords = page.data;
      if (olderRecords.length === 0) {
        hasMoreRef.current = false;
        setHasMoreHistory(false);
        syncController.setHasMore(false);
        return;
      }
      if (!page.hasMore) {
        hasMoreRef.current = false;
        setHasMoreHistory(false);
        syncController.setHasMore(false);
      }
      const nextOldest = olderRecords[0]?.date;
      if (nextOldest && (!oldestDateRef.current || nextOldest < oldestDateRef.current)) {
        oldestDateRef.current = nextOldest;
      }
      setHistoryData((prev) => {
        const existingDates = new Set(prev.map((d) => d.date));
        const uniqueOlder = olderRecords.filter((d) => !existingDates.has(d.date));
        if (uniqueOlder.length === 0) {
          hasMoreRef.current = false;
          setHasMoreHistory(false);
          syncController.setHasMore(false);
          return prev;
        }
        return [...uniqueOlder, ...prev].sort((a, b) => a.date.localeCompare(b.date));
      });
    } catch (e) {
      console.error('Failed to load older market history:', e);
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [syncController]);

  useEffect(() => {
    syncController.setOnLoadMore(handleLoadMoreHistory);
  }, [syncController, handleLoadMoreHistory]);

  const initialVisibleBars = timeframe === 'M' ? 36 : timeframe === 'W' ? 60 : 120;

  // 依選定時間週期 (日 / 週 / 月) 聚合大盤資料並重新計算多空指標與分數
  const activeMarketData = useMemo(() => {
    if (timeframe === 'D') return historyData;
    const resampled = aggregateMarketRecords(historyData, timeframe);
    return calculateMarketSignals(resampled);
  }, [historyData, timeframe]);

  // 計算大盤五段式策略訊號與當前建議檔位
  const strategyResult = useMemo(() => {
    return calculateMarketStrategySignals(activeMarketData, strategyMode);
  }, [activeMarketData, strategyMode]);

  // 過濾出目前顯示區間內的 K 線標記
  const visibleMarkers = useMemo(() => {
    if (strategyMode === 'off' || activeMarketData.length === 0) return [];
    const startDate = activeMarketData[0].date;
    return strategyResult.markers.filter((m) => String(m.time) >= startDate);
  }, [strategyResult.markers, activeMarketData, strategyMode]);

  // 將大盤資料轉換為 KLineChart 所需的 StockCandle 格式（大盤量能以成交金額 tradeValue 呈現）
  const candles: StockCandle[] = useMemo(
    () =>
      activeMarketData.map((d) => ({
        date: d.date,
        open: d.open,
        high: d.high,
        low: d.low,
        close: d.close,
        volume: d.tradeValue,
      })),
    [activeMarketData]
  );

  const current = useMemo(() => {
    if (timeframe === 'D') {
      const lastActive = activeMarketData.length > 0 ? activeMarketData[activeMarketData.length - 1] : null;
      if (lastActive && (!latestData || lastActive.date >= latestData.date)) {
        return lastActive;
      }
      return latestData || lastActive;
    }
    return activeMarketData.length > 0 ? activeMarketData[activeMarketData.length - 1] : null;
  }, [timeframe, latestData, activeMarketData]);

  const pos = strategyResult.currentPosition;
  const isTodaySignalTriggered = Boolean(
    strategyMode !== 'off' && current && pos.lastSignalDate === current.date
  );

  const getStatusColor = (status?: string) => {
    if (status === 'bull') return 'bg-red-500 text-white';
    if (status === 'bear') return 'bg-emerald-600 text-white';
    return 'bg-amber-500 text-white';
  };

  const getStatusBorder = (status?: string) => {
    if (status === 'bull') return 'border-red-500/40 dark:border-red-500/30';
    if (status === 'bear') return 'border-emerald-500/40 dark:border-emerald-500/30';
    return 'border-amber-500/40 dark:border-amber-500/30';
  };

  return (
    <AppShell activeNav="market" maxWidthClass="max-w-6xl">
      <main className="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-6">
        {/* 頁面標題與日/週/月線切換列 */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 min-w-0">
            <BarChart3 size={20} strokeWidth={2.5} className="shrink-0 sm:w-6 sm:h-6" />
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-gray-900 dark:text-white truncate">
              <span className="sm:hidden">大盤總覽</span>
              <span className="hidden sm:inline">台股大盤走勢與多空籌碼總覽</span>
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 sm:gap-1 bg-gray-200/70 dark:bg-gray-700 p-0.5 sm:p-1 rounded-lg">
              {(['D', 'W', 'M'] as const).map((t) => (
                <button
                  type="button"
                  key={t}
                  onClick={() => setTimeframe(t)}
                  className={`px-2.5 sm:px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    timeframe === t
                      ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {t === 'D' ? '日線' : t === 'W' ? '週線' : '月線'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void loadData()}
              disabled={isLoading}
              title="重新整理"
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">重新整理</span>
            </button>
          </div>
        </div>

        {/* 頂部大盤體質與多空狀態卡 */}
        {current && (
          <div className={`bg-white dark:bg-gray-800 rounded-2xl p-4 sm:p-6 border-2 shadow-sm ${getStatusBorder(current.status)}`}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gray-100 dark:border-gray-700">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span className="text-lg sm:text-2xl font-black tracking-tight text-gray-900 dark:text-white">
                    發行量加權股價指數 (TAIEX)
                  </span>
                  <span className={`px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full text-xs font-bold tracking-wide uppercase shadow-xs ${getStatusColor(current.status)}`}>
                    {current.statusText}
                  </span>
                  {intradayUpdatedAt ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      {current.isIntraday ? '盤中即時試算中' : '即時報價已連線'} ({intradayUpdatedAt})
                    </span>
                  ) : isFetchingIntraday ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:py-1 rounded-full text-xs font-medium bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                      <RefreshCw size={12} className="animate-spin" />
                      同步盤中報價中...
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
                    {(current.close ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span
                    className={`flex items-center text-sm sm:text-base font-bold ${
                      (current.change || 0) >= 0 ? 'text-red-500' : 'text-emerald-500'
                    }`}
                  >
                    {(current.change || 0) >= 0 ? <TrendingUp size={18} className="mr-0.5" /> : <TrendingDown size={18} className="mr-0.5" />}
                    {(current.change || 0) > 0 ? '+' : ''}
                    {(current.change || 0).toFixed(2)} (
                    {current.close > 0 && current.change
                      ? `${((current.change / (current.close - current.change)) * 100).toFixed(2)}%`
                      : '0.00%'}
                    )
                  </span>
                  <span className="text-xs text-gray-400 dark:text-gray-500">
                    {timeframe === 'D' ? '成交金額' : timeframe === 'W' ? '週累計金額' : '月累計金額'}：{Math.round((current.tradeValue ?? 0) / 1e8).toLocaleString()} 億元
                  </span>
                  <span className="text-xs text-gray-400 dark:text-gray-500">
                    統計{timeframe === 'D' ? '日期' : timeframe === 'W' ? '週期' : '月份'}：{current.date}
                  </span>
                </div>
              </div>

              {/* 多空綜合量化評分卡 */}
              <div className="flex items-center gap-4 bg-gray-50 dark:bg-gray-900/60 p-3 rounded-xl border border-gray-200 dark:border-gray-700">
                <div className="text-right">
                  <div className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                    {timeframe === 'D' ? '日' : timeframe === 'W' ? '週' : '月'}線多空指標評分
                  </div>
                  <div className="text-2xl font-black text-gray-900 dark:text-gray-100">
                    {current.score} <span className="text-xs font-normal text-gray-500">/ 100</span>
                  </div>
                </div>
                <div className="w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg text-white shadow-md bg-linear-to-tr from-gray-700 to-gray-900 dark:from-gray-600 dark:to-gray-800">
                  <Activity size={22} className={current.score >= 65 ? 'text-red-400' : current.score <= 35 ? 'text-emerald-400' : 'text-amber-400'} />
                </div>
              </div>
            </div>

            {/* 當期/盤中即時觸發策略訊號橫幅 */}
            {isTodaySignalTriggered && (
              <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 text-xs">
                <div className="flex items-start sm:items-center gap-2">
                  <Zap size={18} className="text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
                  <div>
                    <span className="font-bold text-amber-900 dark:text-amber-200">
                      {current.isIntraday ? '⚡ 盤中即時觸發波段訊號：' : '🔔 本期觸發波段策略訊號：'}
                    </span>
                    <span className="ml-1 px-2 py-0.5 rounded bg-amber-500 text-white font-mono font-bold">
                      {pos.lastSignalText}
                    </span>
                    <span className="ml-2 text-gray-700 dark:text-gray-200 font-medium">
                      {pos.lastSignalReason}
                    </span>
                  </div>
                </div>
                <div className="text-amber-800 dark:text-amber-300 font-bold shrink-0">
                  建議目標：{pos.tierName} ({pos.allocationText})
                </div>
              </div>
            )}

            {/* 下一期買進／加碼 與 減碼／平倉 觸發條件預告 */}
            {strategyMode !== 'off' &&
              (strategyResult.nextDayHints.upgrade || strategyResult.nextDayHints.downgrade) && (() => {
                const periodWord = timeframe === 'W' ? '下週' : timeframe === 'M' ? '下月' : '明日';
                const { upgrade, downgrade } = strategyResult.nextDayHints;
                return (
                  <div className="mt-3 space-y-2">
                    {upgrade && (
                      <div
                        className={`flex items-start gap-2 p-3 rounded-xl border text-xs ${
                          upgrade.urgency === 'watch'
                            ? 'bg-rose-50/80 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70'
                            : 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-100 dark:border-rose-900/50'
                        }`}
                      >
                        <TrendingUp size={16} className="text-rose-500 shrink-0 mt-0.5" />
                        <div className="leading-relaxed text-gray-700 dark:text-gray-300">
                          <span className="font-bold text-rose-700 dark:text-rose-300">
                            {periodWord}買進／加碼條件：
                          </span>
                          <span className="ml-1 mr-1.5 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 font-mono font-bold">
                            {upgrade.targetLabel}
                          </span>
                          <span>{upgrade.conditionText}</span>
                        </div>
                      </div>
                    )}

                    {downgrade && (
                      <div
                        className={`flex items-start gap-2 p-3 rounded-xl border text-xs ${
                          downgrade.urgency === 'watch'
                            ? 'bg-emerald-50/85 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700/80'
                            : 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-900/50'
                        }`}
                      >
                        <TrendingDown size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div className="leading-relaxed text-gray-700 dark:text-gray-300">
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">
                            {periodWord}減碼／平倉警戒：
                          </span>
                          <span className="ml-1 mr-1.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
                            {downgrade.targetLabel}
                          </span>
                          <span>{downgrade.conditionText}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

            {/* 關鍵訊號摘要卡 */}
            {current.summary && (
              <div className="mt-4 flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300 bg-blue-50/60 dark:bg-blue-950/20 p-3 rounded-xl border border-blue-100 dark:border-blue-900/40">
                <ShieldAlert size={16} className="text-blue-500 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-blue-900 dark:text-blue-300">
                    {current.isIntraday ? '⚡ 盤中即時多因子訊號診斷：' : '盤後多因子訊號診斷：'}
                  </span>
                  {current.summary}
                </div>
              </div>
            )}

            {/* 四大核心指標 KPI 網格 */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
              {/* 1. 三大法人買賣超 */}
              <div className="bg-gray-50 dark:bg-gray-700/40 p-3 rounded-xl border border-gray-100 dark:border-gray-700">
                <div className="text-xs text-gray-500 dark:text-gray-400">三大法人現貨合計</div>
                <div className={`text-lg font-bold mt-1 ${(current.totalInstNet ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                  {(current.totalInstNet ?? 0) >= 0 ? '+' : ''}{((current.totalInstNet ?? 0) / 1e8).toFixed(1)} 億
                </div>
                <div className="text-[11px] text-gray-400 mt-0.5">
                  外資 {((current.foreignNet ?? 0) / 1e8).toFixed(1)} | 投信 {((current.trustNet ?? 0) / 1e8).toFixed(1)}
                </div>
              </div>

              {/* 2. 三大法人台指期合計未平倉 */}
              {(() => {
                const totalFut =
                  current.totalFuturesOI ??
                  (current.foreignFuturesOI ?? 0) +
                    (current.trustFuturesOI ?? 0) +
                    (current.dealerFuturesOI ?? 0);
                return (
                  <div className="bg-gray-50 dark:bg-gray-700/40 p-3 rounded-xl border border-gray-100 dark:border-gray-700">
                    <div className="text-xs text-gray-500 dark:text-gray-400">三大法人台指期合計</div>
                    <div className={`text-lg font-bold mt-1 ${totalFut >= 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                      {totalFut > 0 ? '+' : ''}{totalFut.toLocaleString()} 口
                    </div>
                    <div className="text-[11px] text-gray-400 mt-0.5">
                      外資 {(current.foreignFuturesOI ?? 0).toLocaleString()} | 投信 {(current.trustFuturesOI ?? 0).toLocaleString()}
                    </div>
                  </div>
                );
              })()}

              {/* 3. 散戶融資餘額 */}
              <div className="bg-gray-50 dark:bg-gray-700/40 p-3 rounded-xl border border-gray-100 dark:border-gray-700">
                <div className="text-xs text-gray-500 dark:text-gray-400">大盤融資餘額</div>
                <div className="text-lg font-bold mt-1 text-gray-900 dark:text-gray-100">
                  {((current.marginBalance ?? 0) / 1e5).toFixed(1)} 億
                </div>
                <div className="text-[11px] text-gray-400 mt-0.5">
                  今日增減：
                  <span className={(current.marginDiff ?? 0) >= 0 ? 'text-red-500 font-semibold' : 'text-emerald-500 font-semibold'}>
                    {(current.marginDiff ?? 0) >= 0 ? '+' : ''}{((current.marginDiff ?? 0) / 1e5).toFixed(2)} 億
                  </span>
                </div>
              </div>

              {/* 4. 融券餘額 */}
              <div className="bg-gray-50 dark:bg-gray-700/40 p-3 rounded-xl border border-gray-100 dark:border-gray-700">
                <div className="text-xs text-gray-500 dark:text-gray-400">融券餘額 (張)</div>
                <div className="text-lg font-bold mt-1 text-gray-900 dark:text-gray-100">
                  {(current.shortBalance ?? 0).toLocaleString()} 張
                </div>
                <div className="text-[11px] text-gray-400 mt-0.5">
                  今日增減：
                  <span className={(current.shortDiff ?? 0) >= 0 ? 'text-red-500' : 'text-emerald-500'}>
                    {(current.shortDiff ?? 0) >= 0 ? '+' : ''}{(current.shortDiff ?? 0).toLocaleString()} 張
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 時間區間與圖表篩選工具列 */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 bg-white dark:bg-gray-800 p-2.5 sm:p-3 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs">
          {/* 圖表模式 Tab（手機可橫向滑動） */}
          <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-700 p-1 rounded-lg text-xs overflow-x-auto scrollbar-hide whitespace-nowrap">
            <button
              onClick={() => setActiveTab('all')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors ${
                activeTab === 'all'
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Layers size={14} /> 全部綜合圖表
            </button>
            <button
              onClick={() => setActiveTab('score')}
              className={`px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors ${
                activeTab === 'score'
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              🎯 自訂多空指標
            </button>
            <button
              onClick={() => setActiveTab('inst')}
              className={`px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors ${
                activeTab === 'inst'
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              🏢 法人現貨
            </button>
            <button
              onClick={() => setActiveTab('futures')}
              className={`px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors ${
                activeTab === 'futures'
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              ⚡ 期貨未平倉
            </button>
            <button
              onClick={() => setActiveTab('margin')}
              className={`px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors ${
                activeTab === 'margin'
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              👥 融資融券
            </button>
            <button
              onClick={() => setActiveTab('sector')}
              className={`px-3 py-1.5 rounded-md font-medium shrink-0 transition-colors ${
                activeTab === 'sector'
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              💰 族群資金流向
            </button>
          </div>

          {/* K 線視野與動態歷史載入狀態 */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            {isLoadingMore && (
              <span className="flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium">
                <RefreshCw size={12} className="animate-spin" />
                正在載入更早 2 年歷史...
              </span>
            )}
            {activeMarketData.length > 0 && (
              <span>
                {hasMoreHistory
                  ? timeframe === 'D'
                    ? '預設顯示近半年 K 線 · 往左滑動可看更早歷史'
                    : '往左滑動可載入更早歷史'
                  : '已載入全部歷史資料'}
                （<strong className="text-gray-700 dark:text-gray-300">{activeMarketData[0].date}</strong> ~{' '}
                <strong className="text-gray-700 dark:text-gray-300">{activeMarketData[activeMarketData.length - 1].date}</strong>，共{' '}
                {activeMarketData.length} {timeframe === 'D' ? '日' : timeframe === 'W' ? '週' : '月'}）
              </span>
            )}
            {hasMoreHistory && !isLoadingMore && activeMarketData.length > 0 && (
              <button
                type="button"
                onClick={() => void handleLoadMoreHistory()}
                className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 font-medium transition-colors cursor-pointer"
              >
                載入更早歷史
              </button>
            )}
          </div>
        </div>

        {/* 圖表展示區塊 */}
        {isLoading ? (
          <div className="bg-white dark:bg-gray-800 rounded-2xl p-12 text-center text-gray-400 border border-gray-200 dark:border-gray-700 shadow-sm">
            <RefreshCw size={28} className="animate-spin mx-auto mb-3 text-blue-500" />
            正在載入大盤走勢與指標資料...
          </div>
        ) : activeMarketData.length === 0 ? (
          <div className="bg-white dark:bg-gray-800 rounded-2xl p-12 text-center text-gray-500 border border-gray-200 dark:border-gray-700 shadow-sm space-y-3">
            <BarChart3 size={40} className="mx-auto text-gray-400" />
            <h3 className="text-base font-semibold text-gray-800 dark:text-gray-200">尚無大盤歷史資料</h3>
            <p className="text-xs text-gray-400 max-w-md mx-auto">
              請先於後端執行歷史回補腳本 (例如：<code>npm run backfill-market</code>) 或呼叫 <code>/api/market/sync</code> 進行同步。
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* 1. 加權指數 K 線走勢圖 (含 MA 均線、成交量與五段式動態槓桿策略訊號) */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-4 border border-gray-200 dark:border-gray-700 shadow-sm space-y-3">
              {/* 標題與策略控制工具列 */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-gray-900 dark:text-gray-100 text-sm">
                    📈 加權指數 K 線走勢與策略訊號
                  </span>
                  <span className="text-xs text-gray-400">
                    (MA5 黃 / MA10 粉 / MA20 紫 / MA60 藍)
                  </span>
                </div>

                {/* 策略切換與兩個說明彈窗按鈕 */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* 支撐壓力區開關 */}
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-700/80 text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showSRZones}
                      onChange={(e) => setShowSRZones(e.target.checked)}
                      className="rounded text-blue-600"
                    />
                    支撐壓力
                  </label>

                  {/* 策略版本切換 */}
                  <div className="flex items-center bg-gray-100 dark:bg-gray-700/80 p-1 rounded-lg text-xs">
                    {[
                      { id: 'advanced_3x', label: '🔥 3.0x 進階版' },
                      { id: 'steady_2_5x', label: '🛡️ 2.5x 穩健版' },
                      { id: 'off', label: '隱藏訊號' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => setStrategyMode(opt.id as MarketStrategyMode)}
                        className={`px-2.5 py-1 rounded-md transition-colors ${
                          strategyMode === opt.id
                            ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                            : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* 按鈕一：策略邏輯說明彈窗 */}
                  <button
                    onClick={() => setShowLogicModal(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <BookOpen size={14} />
                    策略邏輯說明
                  </button>

                  {/* 按鈕二：訊號與配比對照彈窗 */}
                  <button
                    onClick={() => setShowAllocationModal(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <PieChart size={14} />
                    訊號與配比對照
                  </button>
                </div>
              </div>

              {/* 當前策略建議檔位與部位配置即時狀態條 */}
              {strategyMode !== 'off' && (
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3 rounded-xl bg-gray-50 dark:bg-gray-900/60 border border-gray-200/80 dark:border-gray-700/80 text-xs">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-gray-500 dark:text-gray-400 font-medium">目前策略檔位：</span>
                    <span
                      className={`px-2.5 py-1 rounded-md font-bold text-white shadow-xs ${
                        pos.exposure >= 2.5
                          ? 'bg-purple-600'
                          : pos.exposure === 2.0
                          ? 'bg-red-500'
                          : pos.exposure === 1.5
                          ? 'bg-orange-500'
                          : pos.exposure === 1.0
                          ? 'bg-pink-500'
                          : 'bg-emerald-600'
                      }`}
                    >
                      {pos.tierName}
                    </span>
                    <span className="font-bold text-gray-800 dark:text-gray-100">
                      建議配比：{pos.allocationText}
                    </span>
                    <span className="text-gray-400 dark:text-gray-500 hidden sm:inline">
                      ({pos.altAllocationText})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500 dark:text-gray-400">
                    <span>
                      最近觸發：<strong className="text-gray-700 dark:text-gray-200">{pos.lastSignalDate}</strong>{' '}
                      <span className="px-1.5 py-0.5 rounded bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 font-mono font-semibold">
                        {pos.lastSignalText}
                      </span>
                    </span>
                    <span>
                      MA20：<strong className="text-gray-700 dark:text-gray-200">{Math.round(pos.ma20).toLocaleString()}</strong>
                      <span className={`ml-1 font-semibold ${pos.bias20Pct >= 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                        ({pos.bias20Pct >= 0 ? '+' : ''}{pos.bias20Pct}%)
                      </span>
                    </span>
                    <span>
                      5日均分：<strong className="text-gray-700 dark:text-gray-200">{pos.scoreMa5.toFixed(1)}</strong>
                    </span>
                  </div>
                </div>
              )}

              <KLineChart
                data={candles}
                markers={visibleMarkers}
                indicators={{ ma: true, bollinger: false, macd: false, kd: false, supportResistance: showSRZones }}
                initialVisibleBars={initialVisibleBars}
                syncController={syncController}
                syncId="market-kline"
                volumeMode="value"
              />
            </div>

            {/* 2. 使用者特別要求：自訂多空分數走勢圖 (依狀態變色、標示多空門檻) */}
            {(activeTab === 'all' || activeTab === 'score') && (
              <MarketScoreChart
                data={activeMarketData}
                initialVisibleBars={initialVisibleBars}
                syncController={syncController}
                syncId="market-score"
              />
            )}

            {/* 3. 三大法人買賣超柱狀圖 */}
            {(activeTab === 'all' || activeTab === 'inst') && (
              <MarketInstChart
                data={activeMarketData}
                initialVisibleBars={initialVisibleBars}
                syncController={syncController}
                syncId="market-inst"
              />
            )}

            {/* 4. 外資台指期未平倉口數走勢圖 */}
            {(activeTab === 'all' || activeTab === 'futures') && (
              <MarketFuturesChart
                data={activeMarketData}
                initialVisibleBars={initialVisibleBars}
                syncController={syncController}
                syncId="market-futures"
              />
            )}

            {/* 5. 大盤融資融券餘額變化圖 */}
            {(activeTab === 'all' || activeTab === 'margin') && (
              <MarketMarginBalanceChart
                data={activeMarketData}
                initialVisibleBars={initialVisibleBars}
                syncController={syncController}
                syncId="market-margin"
              />
            )}

            {/* 6. 大盤資金流向佔比與流入/流出排行（預設顯示概念題材，可切換官方產業） */}
            {(activeTab === 'all' || activeTab === 'sector') && (
              <MarketSectorFlow
                date={sectorFlowDate}
                sectors={sectorFlowList}
                isLoading={isSectorLoading}
                onRefresh={loadSectorFlowData}
                conceptDate={conceptFlowDate}
                concepts={conceptFlowList}
                isConceptLoading={isConceptLoading}
                onRefreshConcepts={loadConceptFlowData}
                onGroupModeChange={handleMoneyFlowGroupChange}
              />
            )}
          </div>
        )}
      </main>

      <MarketStrategyModals
        showLogicModal={showLogicModal}
        onCloseLogicModal={() => setShowLogicModal(false)}
        showAllocationModal={showAllocationModal}
        onCloseAllocationModal={() => setShowAllocationModal(false)}
        strategyResult={strategyResult}
      />
    </AppShell>
  );
};
