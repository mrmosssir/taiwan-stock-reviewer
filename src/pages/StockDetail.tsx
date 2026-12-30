import React, { useEffect, useState, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  fetchTicker,
  fetchStockHistoryFull,
  fetchMarginTrading,
  fetchFinancialStatements,
  fetchDividends,
  fetchStockChipCleanliness,
  adjustCandles,
} from '../api';
import type {
  StockTicker,
  StockCandle,
  InstitutionalData,
  MarginData,
  ComprehensiveFinancials,
  DividendData,
  SingleStockChipCleanlinessResponse,
} from '../api';
import { KLineChart } from '../components/KLineChart';
import { StockDetailSkeleton } from '../components/StockDetailSkeleton';
import { StockConceptsSection } from '../components/stock/StockConceptsSection';
import { StockChipsSection } from '../components/stock/StockChipsSection';
import { StockFinancialsSection } from '../components/stock/StockFinancialsSection';
import { ArrowLeft, Star, ShieldAlert } from 'lucide-react';
import { calculateSignalsWithExitHint } from '../utils/signals';
import { calculateMonthlyMacdSignals } from '../utils/monthlyMacdSignals';
import { aggregateCandles, aggregateInstitutional } from '../utils/resample';
import { ThemeToggle } from '../components/ThemeToggle';
import { useWatchlist } from '../context/WatchlistContext';
import { useSmartBack } from '../utils/navigation';
import { useDarkMode } from '../hooks/useDarkMode';

const CHART_PREFS_KEY = 'stock_review_chart_prefs_v1';

interface ChartIndicatorsState {
  ma: boolean;
  bollinger: boolean;
  macd: boolean;
  kd: boolean;
  instCost: boolean;
  supportResistance: boolean;
}

interface StoredChartPrefs {
  timeframe: string;
  isAdjusted: boolean;
  indicators: ChartIndicatorsState;
}

const DEFAULT_CHART_PREFS: StoredChartPrefs = {
  timeframe: 'D',
  isAdjusted: false,
  indicators: {
    ma: true,
    bollinger: false,
    macd: false,
    kd: false,
    instCost: true,
    supportResistance: true,
  },
};

const INDICATOR_TOGGLES: ReadonlyArray<{
  key: keyof ChartIndicatorsState;
  label: string;
}> = [
  { key: 'ma', label: '均線' },
  { key: 'instCost', label: '外投成本' },
  { key: 'bollinger', label: '布林' },
  { key: 'supportResistance', label: '支撐壓力' },
];

function loadChartPrefs(): StoredChartPrefs {
  try {
    const raw = localStorage.getItem(CHART_PREFS_KEY);
    if (!raw) return DEFAULT_CHART_PREFS;
    const parsed = JSON.parse(raw) as Partial<StoredChartPrefs>;
    const tf = parsed.timeframe === 'W' || parsed.timeframe === 'M' ? parsed.timeframe : 'D';
    return {
      timeframe: tf,
      isAdjusted: Boolean(parsed.isAdjusted),
      indicators: {
        ...DEFAULT_CHART_PREFS.indicators,
        ...(parsed.indicators || {}),
      },
    };
  } catch {
    return DEFAULT_CHART_PREFS;
  }
}

const WatchlistDropdown = ({ symbol }: { symbol: string }) => {
  const { folders, getFoldersContainingStock, addStockToFolder, removeStockFromFolder } =
    useWatchlist();
  const [isOpen, setIsOpen] = useState(false);

  const inFolders = getFoldersContainingStock(symbol);
  const isStarred = inFolders.length > 0;

  return (
    <div className="relative inline-block shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors flex items-center cursor-pointer"
        title="加入/移除自選股"
      >
        <Star
          size={20}
          className={
            isStarred ? 'fill-yellow-400 text-yellow-400' : 'text-gray-400 dark:text-gray-500'
          }
        />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 sm:left-0 sm:right-auto mt-2 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-100 dark:border-gray-700 z-30 py-1">
            <div className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-700 font-normal">
              加入至資料夾
            </div>
            {folders.map((folder) => {
              const inFolder = inFolders.includes(folder.id);
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => {
                    if (inFolder) {
                      removeStockFromFolder(folder.id, symbol);
                    } else {
                      addStockToFolder(folder.id, symbol);
                    }
                  }}
                  className="w-full text-left px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center justify-between font-normal cursor-pointer"
                >
                  <span className="text-gray-700 dark:text-gray-200 truncate pr-2">
                    {folder.name}
                  </span>
                  {inFolder && <span className="text-blue-500 shrink-0">✓</span>}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

const EMPTY_FINANCIALS: ComprehensiveFinancials = {
  revenue: [],
  grossMargin: [],
  operatingMargin: [],
  netIncome: [],
  eps: [],
  debtRatio: [],
  roe: [],
  ocf: [],
};

const StockDetailContent: React.FC<{ symbol: string }> = ({ symbol }) => {
  const handleBack = useSmartBack('/');
  const [ticker, setTicker] = useState<StockTicker | null>(null);
  const [rawCandles, setRawCandles] = useState<StockCandle[]>([]);
  const [dividends, setDividends] = useState<DividendData[]>([]);
  const [institutional, setInstitutional] = useState<InstitutionalData[]>([]);
  const [margin, setMargin] = useState<MarginData[]>([]);
  const [chipCleanliness, setChipCleanliness] =
    useState<SingleStockChipCleanlinessResponse | null>(null);
  const [financials, setFinancials] = useState<ComprehensiveFinancials>(EMPTY_FINANCIALS);

  const [loading, setLoading] = useState(Boolean(symbol));
  const [chipLoading, setChipLoading] = useState(Boolean(symbol));
  const [marginLoading, setMarginLoading] = useState(Boolean(symbol));
  const [finLoading, setFinLoading] = useState(Boolean(symbol));

  const initialPrefs = useMemo(() => loadChartPrefs(), []);
  const [timeframe, setTimeframe] = useState(initialPrefs.timeframe);
  const [indicators, setIndicators] = useState<ChartIndicatorsState>(initialPrefs.indicators);
  const [isAdjusted, setIsAdjusted] = useState(initialPrefs.isAdjusted);

  useEffect(() => {
    try {
      localStorage.setItem(
        CHART_PREFS_KEY,
        JSON.stringify({ timeframe, isAdjusted, indicators })
      );
    } catch {
      // 忽略 storage 限制
    }
  }, [timeframe, isAdjusted, indicators]);

  const baseCandles = useMemo(() => {
    return isAdjusted ? adjustCandles(rawCandles, dividends) : rawCandles;
  }, [isAdjusted, rawCandles, dividends]);

  const displayCandles = useMemo(() => {
    return aggregateCandles(baseCandles, timeframe);
  }, [baseCandles, timeframe]);

  const displayInstitutional = useMemo(() => {
    return aggregateInstitutional(institutional, timeframe);
  }, [institutional, timeframe]);

  const isDarkMode = useDarkMode();

  // Calculate signals: 月 K 切換為專屬「月 MACD 第一根小紅柱 (策略 G)」訊號；日/週 K 維持原本策略
  const { markers, exitHint, monthlyMacdState } = useMemo(() => {
    if (timeframe === 'M') {
      const mRes = calculateMonthlyMacdSignals(displayCandles);
      return {
        markers: mRes.markers,
        exitHint: null,
        monthlyMacdState: mRes.state,
      };
    }
    const base = calculateSignalsWithExitHint(
      'trend_v1',
      displayCandles,
      displayInstitutional,
      ticker,
      financials,
      timeframe === 'D'
    );
    return {
      markers: base.markers,
      exitHint: base.exitHint,
      monthlyMacdState: null,
    };
  }, [displayCandles, displayInstitutional, ticker, financials, timeframe]);

  const initialVisibleBars = timeframe === 'M' ? 36 : timeframe === 'W' ? 60 : 120;

  useEffect(() => {
    let cancelled = false;
    if (!symbol) return;

    // 同時發起兩階段請求：第一階段（基本資料 + R2 零解壓 K 線 + 除權息）秒開主圖，
    // 第二階段（融資、財報、籌碼潔淨度）背景各自補齊，不阻塞畫面進入！
    const corePromise = Promise.all([
      fetchTicker(symbol),
      fetchStockHistoryFull(symbol),
      fetchDividends(symbol),
    ]);

    const marginPromise = fetchMarginTrading(symbol, 360)
      .then((marginData) => {
        if (!cancelled) setMargin(marginData);
      })
      .catch((err) => {
        if (!cancelled) console.error('Error fetching margin trading:', err);
      })
      .finally(() => {
        if (!cancelled) setMarginLoading(false);
      });

    const finPromise = fetchFinancialStatements(symbol)
      .then((finData) => {
        if (!cancelled) setFinancials(finData);
      })
      .catch((err) => {
        if (!cancelled) console.error('Error fetching financials:', err);
      })
      .finally(() => {
        if (!cancelled) setFinLoading(false);
      });

    const chipPromise = fetchStockChipCleanliness(symbol)
      .then((chipData) => {
        if (!cancelled) setChipCleanliness(chipData);
      })
      .catch((err) => {
        if (!cancelled) console.error('Error fetching chip cleanliness:', err);
      })
      .finally(() => {
        if (!cancelled) setChipLoading(false);
      });

    void Promise.allSettled([marginPromise, finPromise, chipPromise]);

    corePromise
      .then(([tickerData, historyData, divs]) => {
        if (cancelled) return;
        setTicker(tickerData);
        setRawCandles(historyData.candles);
        setDividends(divs);
        setInstitutional(historyData.institutional);
      })
      .catch((error) => {
        if (!cancelled) {
          console.error('Error fetching core stock data:', error);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [symbol]);

  if (loading) return <StockDetailSkeleton symbol={symbol} onBack={handleBack} />;

  const latestClose =
    rawCandles.length > 0 ? rawCandles[rawCandles.length - 1].close : (ticker?.lastClose ?? null);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 pb-20 transition-colors duration-200">
      <nav className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={handleBack}
              title="返回上一頁"
              className="p-1.5 sm:p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full transition-colors shrink-0 cursor-pointer"
            >
              <ArrowLeft size={22} />
            </button>
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <h1 className="text-base sm:text-xl font-bold dark:text-white truncate">
                {ticker?.symbol} {ticker?.name}
              </h1>
              <span className="hidden sm:inline-block text-xs font-normal text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded shrink-0">
                {ticker?.market} {ticker?.type}
              </span>
              {ticker && <WatchlistDropdown symbol={ticker.symbol} />}
            </div>
          </div>
          <div className="shrink-0">
            <ThemeToggle />
          </div>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
        {/* 所屬概念題材標籤（手機單行可左右滑動，不擠壓 K 線第一屏） */}
        {ticker?.concepts && ticker.concepts.length > 0 && (
          <div className="mb-3 sm:mb-4 flex items-center gap-1.5 sm:gap-2 overflow-x-auto sm:overflow-visible sm:flex-wrap pb-1 sm:pb-0 scrollbar-hide">
            <span className="text-[11px] sm:text-xs font-medium text-gray-400 dark:text-gray-500 mr-0.5 shrink-0">
              概念題材：
            </span>
            {ticker.concepts.map((c) => (
              <Link
                key={c.id}
                to={`/concepts/${encodeURIComponent(c.id)}`}
                title={c.detail || c.name}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  c.kind === 'theme'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60 dark:hover:bg-indigo-900/50'
                    : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700 dark:hover:bg-gray-700'
                }`}
              >
                <span>#{c.name}</span>
              </Link>
            ))}
          </div>
        )}

        {/* K-Line Chart Controls */}
        <div className="bg-white dark:bg-gray-800 p-3 sm:p-4 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 mb-4 sm:mb-6 flex flex-wrap gap-3 sm:gap-4 items-center justify-between">
          <div className="flex items-center gap-1.5 sm:gap-2 bg-gray-100 dark:bg-gray-700 p-1 rounded-lg">
            {['D', 'W', 'M'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTimeframe(t)}
                className={`px-3 sm:px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                  timeframe === t
                    ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                }`}
              >
                {t === 'D' ? '日線' : t === 'W' ? '週線' : '月線'}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 w-full sm:w-auto">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <label className="flex items-center gap-1.5 text-xs sm:text-sm cursor-pointer dark:text-gray-300 font-medium">
                <input
                  type="checkbox"
                  checked={isAdjusted}
                  onChange={(e) => setIsAdjusted(e.target.checked)}
                  className="rounded text-purple-600"
                />
                還原K線
              </label>
              <div className="hidden sm:block h-4 w-px bg-gray-300 dark:bg-gray-600 mx-1" />
              {INDICATOR_TOGGLES.map(({ key, label }) => {
                const isInstDisabled = key === 'instCost' && timeframe !== 'D';
                return (
                  <label
                    key={key}
                    title={isInstDisabled ? '外投成本線僅支援日線顯示' : undefined}
                    className={`flex items-center gap-1.5 text-xs sm:text-sm dark:text-gray-300 ${
                      isInstDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={indicators[key]}
                      disabled={isInstDisabled}
                      onChange={(e) =>
                        setIndicators((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                      className="rounded text-blue-600"
                    />
                    {label}
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* 啟動／加碼持倉中：顯示下一期平倉價量條件 */}
        {exitHint && (
          <div
            className={`mb-4 sm:mb-6 p-3.5 sm:p-4 rounded-2xl border shadow-xs text-xs transition-colors ${
              exitHint.urgency === 'watch'
                ? 'bg-amber-50/85 dark:bg-amber-950/35 border-amber-300 dark:border-amber-700/80'
                : 'bg-orange-50/50 dark:bg-orange-950/20 border-orange-200/80 dark:border-orange-900/50'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <ShieldAlert
                size={16}
                className={
                  exitHint.urgency === 'watch'
                    ? 'text-amber-600 dark:text-amber-400 shrink-0'
                    : 'text-orange-500 shrink-0'
                }
              />
              <span className="font-bold text-gray-900 dark:text-gray-100">
                {timeframe === 'W' ? '下週' : timeframe === 'M' ? '下月' : '明日'}平倉條件預告
              </span>
              <span className="px-2 py-0.5 rounded-md bg-orange-500/15 text-orange-700 dark:text-orange-300 font-semibold">
                {exitHint.positionLabel}
              </span>
              <span className="text-[11px] text-gray-500 dark:text-gray-400">
                ({exitHint.stageLabel}，滿足任一條件即觸發平倉)
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {exitHint.conditions.map((cond, idx) => (
                <div
                  key={idx}
                  className={`inline-flex items-baseline gap-1.5 px-2.5 py-1.5 rounded-xl border leading-snug ${
                    cond.highlight
                      ? 'bg-red-50/90 dark:bg-red-950/45 border-red-200 dark:border-red-800/70 text-red-700 dark:text-red-300 font-semibold'
                      : 'bg-white/80 dark:bg-gray-800/75 border-gray-200/80 dark:border-gray-700/80 text-gray-700 dark:text-gray-200'
                  }`}
                >
                  <span className="font-bold shrink-0">{cond.label}：</span>
                  <span className="tabular-nums">{cond.detail}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 月 K 專屬策略狀態卡（僅在月 K 模式下顯示） */}
        {timeframe === 'M' && monthlyMacdState && (
          <div className="mb-4 px-4 py-3 rounded-2xl border bg-pink-50/60 dark:bg-pink-950/20 border-pink-200/80 dark:border-pink-900/50 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-md font-bold bg-pink-100 text-pink-700 dark:bg-pink-900/50 dark:text-pink-300">
                月K MACD 策略
              </span>
              {monthlyMacdState.status === 'flat' ? (
                <span className="text-gray-600 dark:text-gray-300">
                  目前空手（進場：連綠 ≥ 3 月後第一根小紅柱 0~20% 且站上 12 月線；出場：50% 紅柱縮 1 根 ＋ 50% 等月紅柱翻綠）
                </span>
              ) : (
                <span className="font-semibold text-gray-800 dark:text-gray-100">
                  {monthlyMacdState.status === 'holding'
                    ? `波段持倉中 (100%) · ${monthlyMacdState.entryDate?.slice(0, 7)} 進場`
                    : '已減碼 50%（不補倉）· 剩餘 50% 等待月紅柱翻綠清倉'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600 dark:text-gray-300 tabular-nums">
              {monthlyMacdState.entryLow !== undefined && (
                <span>
                  防守低點{' '}
                  <strong className="text-red-600 dark:text-red-400">
                    {monthlyMacdState.entryLow.toFixed(2)}
                  </strong>
                </span>
              )}
              {monthlyMacdState.ma12 !== null && monthlyMacdState.ma12 !== undefined && (
                <span>
                  12月線{' '}
                  <strong className="text-indigo-600 dark:text-indigo-400">
                    {monthlyMacdState.ma12.toFixed(2)}
                  </strong>
                </span>
              )}
              {monthlyMacdState.ma5 !== null && monthlyMacdState.ma5 !== undefined && (
                <span>
                  5月線{' '}
                  <strong className="text-amber-600 dark:text-amber-400">
                    {monthlyMacdState.ma5.toFixed(2)}
                  </strong>
                </span>
              )}
              {monthlyMacdState.currentHist !== null &&
                monthlyMacdState.currentHist !== undefined && (
                  <span>
                    月MACD柱{' '}
                    <strong
                      className={
                        monthlyMacdState.currentHist > 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      {monthlyMacdState.currentHist > 0 ? '+' : ''}
                      {monthlyMacdState.currentHist.toFixed(2)}
                    </strong>
                  </span>
                )}
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-gray-800 p-2.5 sm:p-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-6 sm:mb-8">
          <KLineChart
            data={displayCandles}
            institutional={timeframe === 'D' ? displayInstitutional : undefined}
            indicators={indicators}
            markers={markers}
            initialVisibleBars={initialVisibleBars}
            isDarkMode={isDarkMode}
          />
        </div>

        {/* 概念題材與產業定位說明 */}
        {ticker?.concepts && ticker.concepts.length > 0 && (
          <StockConceptsSection concepts={ticker.concepts} />
        )}

        {/* 籌碼潔淨度 + 三大法人 + 融資融券 */}
        <StockChipsSection
          chipCleanliness={chipCleanliness}
          chipLoading={chipLoading}
          institutional={institutional}
          margin={margin}
          marginLoading={marginLoading}
        />

        {/* 基本面與財務分析 */}
        <StockFinancialsSection
          financials={financials}
          finLoading={finLoading}
          latestClose={latestClose}
        />
      </main>
    </div>
  );
};

export const StockDetail: React.FC = () => {
  const { symbol = '' } = useParams<{ symbol: string }>();
  return <StockDetailContent key={symbol} symbol={symbol} />;
};
