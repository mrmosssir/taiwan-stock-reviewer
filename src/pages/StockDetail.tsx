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
import { MarginChart } from '../components/MarginChart';
import { ArrowLeft, Users, CreditCard, PieChart, TrendingUp, BarChart3, Wallet, Star, Sparkles, ChevronDown, ChevronUp, ShieldAlert, ShieldCheck } from 'lucide-react';
import { calculateSignalsWithExitHint } from '../utils/signals';
import { calculateMonthlyMacdSignals } from '../utils/monthlyMacdSignals';
import { aggregateCandles, aggregateInstitutional } from '../utils/resample';
import { ThemeToggle } from '../components/ThemeToggle';
import { useWatchlist } from '../context/WatchlistContext';
import { useSmartBack } from '../utils/navigation';

const WatchlistDropdown = ({ symbol }: { symbol: string }) => {
  const { folders, getFoldersContainingStock, addStockToFolder, removeStockFromFolder } = useWatchlist();
  const [isOpen, setIsOpen] = useState(false);
  
  const inFolders = getFoldersContainingStock(symbol);
  const isStarred = inFolders.length > 0;
  
  return (
    <div className="relative inline-block shrink-0">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors flex items-center"
        title="加入/移除自選股"
      >
        <Star size={20} className={isStarred ? "fill-yellow-400 text-yellow-400" : "text-gray-400 dark:text-gray-500"} />
      </button>
      
      {isOpen && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setIsOpen(false)}></div>
          <div className="absolute right-0 sm:left-0 sm:right-auto mt-2 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-100 dark:border-gray-700 z-30 py-1">
            <div className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-700 font-normal">
              加入至資料夾
            </div>
            {folders.map(folder => {
              const inFolder = inFolders.includes(folder.id);
              return (
                <button
                  key={folder.id}
                  onClick={() => {
                    if (inFolder) {
                      removeStockFromFolder(folder.id, symbol);
                    } else {
                      addStockToFolder(folder.id, symbol);
                    }
                  }}
                  className="w-full text-left px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center justify-between font-normal"
                >
                  <span className="text-gray-700 dark:text-gray-200 truncate pr-2">{folder.name}</span>
                  {inFolder && <span className="text-blue-500 shrink-0">✓</span>}
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  );
};

const SKELETON_CANDLES = [
  { bottom: 26, height: 18, wickBottom: 20, wickHeight: 30, up: true },
  { bottom: 32, height: 14, wickBottom: 27, wickHeight: 24, up: false },
  { bottom: 29, height: 22, wickBottom: 24, wickHeight: 32, up: true },
  { bottom: 42, height: 15, wickBottom: 36, wickHeight: 28, up: true },
  { bottom: 48, height: 12, wickBottom: 43, wickHeight: 22, up: false },
  { bottom: 40, height: 19, wickBottom: 34, wickHeight: 31, up: false },
  { bottom: 35, height: 16, wickBottom: 30, wickHeight: 28, up: true },
  { bottom: 44, height: 24, wickBottom: 39, wickHeight: 34, up: true },
  { bottom: 56, height: 14, wickBottom: 51, wickHeight: 25, up: true },
  { bottom: 52, height: 17, wickBottom: 46, wickHeight: 28, up: false },
  { bottom: 47, height: 13, wickBottom: 41, wickHeight: 24, up: true },
  { bottom: 55, height: 21, wickBottom: 50, wickHeight: 32, up: true },
  { bottom: 64, height: 16, wickBottom: 58, wickHeight: 27, up: false },
  { bottom: 58, height: 18, wickBottom: 53, wickHeight: 29, up: true },
  { bottom: 68, height: 14, wickBottom: 62, wickHeight: 24, up: true },
  { bottom: 62, height: 16, wickBottom: 56, wickHeight: 26, up: false },
];

const SKELETON_VOLUMES = [38, 28, 52, 65, 34, 48, 30, 74, 58, 42, 36, 68, 46, 54, 62, 40];

const StockDetailSkeleton = ({ symbol, onBack }: { symbol?: string; onBack: () => void }) => (
  <div className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 pb-20 transition-colors duration-200">
    {/* 保留真實導覽列結構，避免深色模式閃白屏與返回鍵跳動 */}
    <nav className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-10">
      <div className="max-w-6xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            title="返回上一頁"
            className="p-1.5 sm:p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft size={22} />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            {symbol && (
              <span className="text-base sm:text-xl font-bold dark:text-white tracking-tight shrink-0">
                {symbol}
              </span>
            )}
            <div className="h-5 w-20 sm:w-28 rounded-md bg-gray-200 dark:bg-gray-700 animate-pulse" />
            <div className="hidden sm:block h-5 w-16 rounded bg-gray-200/80 dark:bg-gray-700/80 animate-pulse" />
          </div>
        </div>
        <div className="shrink-0">
          <ThemeToggle />
        </div>
      </div>
    </nav>

    <main className="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
      {/* 概念題材標籤骨架 */}
      <div className="mb-3 sm:mb-4 flex items-center gap-2 overflow-hidden">
        <div className="h-4 w-16 rounded bg-gray-200 dark:bg-gray-700/80 animate-pulse shrink-0" />
        {[68, 84, 76, 64].map((w, idx) => (
          <div
            key={idx}
            style={{ width: `${w}px` }}
            className="h-6 rounded-full bg-gray-200/90 dark:bg-gray-800 border border-gray-200/70 dark:border-gray-700/80 animate-pulse shrink-0"
          />
        ))}
      </div>

      {/* K 線工具列骨架 */}
      <div className="bg-white dark:bg-gray-800 p-3 sm:p-4 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 mb-4 sm:mb-6 flex flex-wrap gap-3 sm:gap-4 items-center justify-between">
        <div className="flex items-center gap-1.5 bg-gray-100 dark:bg-gray-700/70 p-1 rounded-lg">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={`h-7 w-12 sm:w-14 rounded-md animate-pulse ${
                i === 0 ? 'bg-white dark:bg-gray-600 shadow-sm' : 'bg-gray-200/70 dark:bg-gray-700'
              }`}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="flex items-center gap-3">
            {[56, 44, 58, 44].map((w, i) => (
              <div
                key={i}
                style={{ width: `${w}px` }}
                className="h-4 rounded bg-gray-200/80 dark:bg-gray-700 animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>

      {/* K 線主圖區骨架（與 KLineChart 等高，含抽象 K 棒剪影與毛玻璃載入狀態） */}
      <div className="bg-white dark:bg-gray-800 p-2.5 sm:p-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-6 sm:mb-8">
        {/* 圖表頂部數值列佔位 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-2 border-b border-gray-100 dark:border-gray-700/70">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="h-4 w-20 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
            <div className="h-4 w-14 rounded bg-gray-200/80 dark:bg-gray-700/80 animate-pulse" />
            <div className="h-4 w-14 rounded bg-gray-200/80 dark:bg-gray-700/80 animate-pulse" />
            <div className="h-4 w-14 rounded bg-gray-200/80 dark:bg-gray-700/80 animate-pulse" />
            <div className="hidden sm:block h-4 w-16 rounded bg-gray-200/70 dark:bg-gray-700/70 animate-pulse" />
          </div>
          <div className="flex items-center gap-1.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-6 w-11 rounded-md bg-gray-100 dark:bg-gray-700/80 animate-pulse" />
            ))}
          </div>
        </div>

        {/* 模擬主圖 + 副圖區塊 */}
        <div className="relative h-[380px] sm:h-[500px] rounded-xl bg-gray-50/70 dark:bg-gray-900/40 border border-gray-100/90 dark:border-gray-700/50 overflow-hidden flex flex-col justify-between p-4 sm:p-6">
          {/* 背景水平虛線格線 */}
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between py-8 px-4 opacity-50 dark:opacity-35">
            {[0, 1, 2, 3, 4].map((line) => (
              <div key={line} className="w-full border-t border-dashed border-gray-200 dark:border-gray-700" />
            ))}
          </div>

          {/* 抽象 K 棒剪影 */}
          <div className="relative flex-1 flex items-end justify-around gap-1.5 sm:gap-3 px-2 sm:px-6 pb-4">
            {SKELETON_CANDLES.map((c, idx) => (
              <div
                key={idx}
                className="relative flex-1 max-w-[18px] h-full animate-pulse"
                style={{ animationDelay: `${idx * 65}ms` }}
              >
                {/* 上下影線 */}
                <div
                  className={`absolute left-1/2 -translate-x-1/2 w-[2px] rounded-full ${
                    c.up ? 'bg-red-300/50 dark:bg-red-500/25' : 'bg-emerald-300/50 dark:bg-emerald-500/25'
                  }`}
                  style={{ bottom: `${c.wickBottom}%`, height: `${c.wickHeight}%` }}
                />
                {/* K 棒實體 */}
                <div
                  className={`absolute inset-x-0.5 rounded-[3px] ${
                    c.up ? 'bg-red-300/60 dark:bg-red-500/30' : 'bg-emerald-300/60 dark:bg-emerald-500/30'
                  }`}
                  style={{ bottom: `${c.bottom}%`, height: `${c.height}%` }}
                />
              </div>
            ))}
          </div>

          {/* 副圖成交量柱剪影 */}
          <div className="relative h-16 sm:h-20 border-t border-gray-200/70 dark:border-gray-700/60 pt-2 flex items-end justify-around gap-1.5 sm:gap-3 px-2 sm:px-6">
            {SKELETON_VOLUMES.map((h, idx) => (
              <div
                key={idx}
                className="flex-1 max-w-[18px] rounded-t-sm bg-gray-200/80 dark:bg-gray-700/50 animate-pulse"
                style={{ height: `${h}%`, animationDelay: `${idx * 65}ms` }}
              />
            ))}
          </div>

          {/* 中央毛玻璃狀態膠囊 */}
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div className="flex items-center gap-3.5 px-5 py-3.5 rounded-2xl bg-white/85 dark:bg-gray-800/85 backdrop-blur-md border border-gray-200/80 dark:border-gray-700/80 shadow-lg">
              <div className="relative flex items-center justify-center w-9 h-9 shrink-0">
                <div className="absolute inset-0 rounded-full border-2 border-blue-100 dark:border-blue-900/60" />
                <div className="absolute inset-0 rounded-full border-2 border-blue-600 dark:border-blue-400 border-t-transparent animate-spin" />
                <TrendingUp size={15} className="text-blue-600 dark:text-blue-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">
                  正在載入 {symbol ? `${symbol} ` : ''}行情資料
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  同步歷史 K 線、法人籌碼與財報...
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 下方財報 / 概念卡片骨架預覽 */}
      <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-4">
        <div className="flex items-center gap-2 border-l-4 border-gray-300 dark:border-gray-600 pl-3">
          <div className="h-5 w-32 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/60 space-y-2.5"
            >
              <div className="h-3.5 w-16 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
              <div className="h-6 w-24 rounded bg-gray-200/90 dark:bg-gray-700/90 animate-pulse" />
              <div className="h-3 w-20 rounded bg-gray-200/70 dark:bg-gray-700/70 animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    </main>
  </div>
);

export const StockDetail: React.FC = () => {
  const { symbol } = useParams<{ symbol: string }>();
  const handleBack = useSmartBack('/');
  const [ticker, setTicker] = useState<StockTicker | null>(null);
  const [rawCandles, setRawCandles] = useState<StockCandle[]>([]);
  const [dividends, setDividends] = useState<DividendData[]>([]);
  const [institutional, setInstitutional] = useState<InstitutionalData[]>([]);
  const [margin, setMargin] = useState<MarginData[]>([]);
  const [chipCleanliness, setChipCleanliness] = useState<SingleStockChipCleanlinessResponse | null>(null);
  const [financials, setFinancials] = useState<ComprehensiveFinancials>({
    revenue: [], grossMargin: [], operatingMargin: [], netIncome: [], eps: [], debtRatio: [], roe: [], ocf: []
  });
  
  const [loading, setLoading] = useState(true);
  const [timeframe, setTimeframe] = useState('D');
  const [indicators, setIndicators] = useState({
    ma: true,
    bollinger: false,
    macd: false,
    kd: false,
    instCost: true,
    supportResistance: true,
  });
  const [isAdjusted, setIsAdjusted] = useState(false);
  const [showAllConcepts, setShowAllConcepts] = useState(false);

  useEffect(() => {
    setShowAllConcepts(false);
  }, [symbol]);

  const baseCandles = useMemo(() => {
    return isAdjusted ? adjustCandles(rawCandles, dividends) : rawCandles;
  }, [isAdjusted, rawCandles, dividends]);

  const displayCandles = useMemo(() => {
    return aggregateCandles(baseCandles, timeframe);
  }, [baseCandles, timeframe]);

  const displayInstitutional = useMemo(() => {
    return aggregateInstitutional(institutional, timeframe);
  }, [institutional, timeframe]);

  const [isDarkMode, setIsDarkMode] = useState(() => document.documentElement.classList.contains('dark'));

  useEffect(() => {
    const handleThemeChange = () => {
      setIsDarkMode(document.documentElement.classList.contains('dark'));
    };

    window.addEventListener('theme-change', handleThemeChange);
    // Also listen for potential manual class changes
    const observer = new MutationObserver(handleThemeChange);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      window.removeEventListener('theme-change', handleThemeChange);
      observer.disconnect();
    };
  }, []);

  const [finTab, setFinTab] = useState<'monthly' | 'profit' | 'health'>('monthly');
  const [instTab, setInstTab] = useState<'all' | 'foreign' | 'trust' | 'dealer'>('all');

  const formatInstLots = (shares: number): string => {
    const lots = shares / 1000;
    const absLots = Math.abs(lots);
    if (absLots < 0.05) return '0 張';
    const sign = lots > 0 ? '+' : '-';
    if (absLots >= 1) {
      return `${sign}${Math.round(absLots).toLocaleString()} 張`;
    }
    return `${sign}${absLots.toFixed(1)} 張`;
  };

  const instViewData = useMemo(() => {
    const pickValue = (item: InstitutionalData) => {
      if (instTab === 'foreign') return item.netForeign;
      if (instTab === 'trust') return item.netTrust;
      if (instTab === 'dealer') return item.netDealer;
      return item.net;
    };

    const recent30 = institutional
      .slice(-30)
      .reverse()
      .map((item) => ({
        date: item.date,
        value: pickValue(item),
      }));

    const sum5 = institutional.slice(-5).reduce((acc, item) => acc + pickValue(item), 0);
    const sum20 = institutional.slice(-20).reduce((acc, item) => acc + pickValue(item), 0);

    let streakDir: 'buy' | 'sell' | 'flat' = 'flat';
    let streakDays = 0;
    for (let i = institutional.length - 1; i >= 0; i--) {
      const v = pickValue(institutional[i]);
      const lots = v / 1000;
      if (Math.abs(lots) < 0.05) {
        if (streakDays === 0) break;
        break;
      }
      const curDir = lots > 0 ? 'buy' : 'sell';
      if (streakDays === 0) {
        streakDir = curDir;
        streakDays = 1;
      } else if (curDir === streakDir) {
        streakDays++;
      } else {
        break;
      }
    }

    const maxAbs = Math.max(...recent30.map((r) => Math.abs(r.value)), 1);

    return {
      recent30,
      sum5,
      sum20,
      streakDir,
      streakDays,
      maxAbs,
    };
  }, [institutional, instTab]);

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
    const loadAllData = async () => {
      if (!symbol) return;
      setLoading(true);
      try {
        const [tickerData, historyData, marginData, finData, divs, chipData] = await Promise.all([
          fetchTicker(symbol),
          fetchStockHistoryFull(symbol),
          fetchMarginTrading(symbol, 360),
          fetchFinancialStatements(symbol),
          fetchDividends(symbol, 3600),
          fetchStockChipCleanliness(symbol),
        ]);

        if (cancelled) return;
        setTicker(tickerData);
        setRawCandles(historyData.candles);
        setDividends(divs);
        setInstitutional(historyData.institutional);
        setMargin(marginData);
        setChipCleanliness(chipData);
        setFinancials(finData as ComprehensiveFinancials);
      } catch (error) {
        if (!cancelled) {
          console.error('Error fetching comprehensive data:', error);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    loadAllData();
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  if (loading) return <StockDetailSkeleton symbol={symbol} onBack={handleBack} />;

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

        {/* K-Line Chart Section */}
        <div className="bg-white dark:bg-gray-800 p-3 sm:p-4 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 mb-4 sm:mb-6 flex flex-wrap gap-3 sm:gap-4 items-center justify-between">
          <div className="flex items-center gap-1.5 sm:gap-2 bg-gray-100 dark:bg-gray-700 p-1 rounded-lg">
            {['D', 'W', 'M'].map((t) => (
              <button
                key={t}
                onClick={() => setTimeframe(t)}
                className={`px-3 sm:px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-all ${
                  timeframe === t ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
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
                  onChange={e => setIsAdjusted(e.target.checked)}
                  className="rounded text-purple-600"
                />
                還原K線
              </label>
              <div className="hidden sm:block h-4 w-px bg-gray-300 dark:bg-gray-600 mx-1"></div>
              {['ma', 'instCost', 'bollinger', 'supportResistance'].map((key) => {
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
                      checked={(indicators as any)[key]} 
                      disabled={isInstDisabled}
                      onChange={e => setIndicators({...indicators, [key]: e.target.checked})}
                      className="rounded text-blue-600"
                    />
                    {key === 'ma'
                      ? '均線'
                      : key === 'instCost'
                      ? '外投成本'
                      : key === 'bollinger'
                      ? '布林'
                      : '支撐壓力'}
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
                    : `已減碼 50%（不補倉）· 剩餘 50% 等待月紅柱翻綠清倉`}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600 dark:text-gray-300 tabular-nums">
              {monthlyMacdState.entryLow !== undefined && (
                <span>
                  防守低點 <strong className="text-red-600 dark:text-red-400">{monthlyMacdState.entryLow.toFixed(2)}</strong>
                </span>
              )}
              {monthlyMacdState.ma12 !== null && monthlyMacdState.ma12 !== undefined && (
                <span>
                  12月線 <strong className="text-indigo-600 dark:text-indigo-400">{monthlyMacdState.ma12.toFixed(2)}</strong>
                </span>
              )}
              {monthlyMacdState.ma5 !== null && monthlyMacdState.ma5 !== undefined && (
                <span>
                  5月線 <strong className="text-amber-600 dark:text-amber-400">{monthlyMacdState.ma5.toFixed(2)}</strong>
                </span>
              )}
              {monthlyMacdState.currentHist !== null && monthlyMacdState.currentHist !== undefined && (
                <span>
                  月MACD柱{' '}
                  <strong className={monthlyMacdState.currentHist > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}>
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
        {ticker?.concepts && ticker.concepts.length > 0 && (() => {
          const TIER_LABELS: Record<string, string> = {
            upstream: '上游',
            midstream: '中游',
            downstream: '下游',
          };
          const conceptsList = ticker.concepts;
          const visibleConcepts = showAllConcepts ? conceptsList : conceptsList.slice(0, 3);
          const hasMoreConcepts = conceptsList.length > 3;

          return (
            <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-6 sm:mb-8">
              <div className="flex items-center justify-between mb-4 border-l-4 border-indigo-500 pl-3">
                <div className="flex items-center gap-2 text-gray-700 dark:text-gray-200 font-bold">
                  <Sparkles size={19} className="text-indigo-500" />
                  <h3>概念題材與產業定位</h3>
                  <span className="text-xs font-normal text-gray-400 dark:text-gray-500">
                    ({conceptsList.length})
                  </span>
                </div>
                {hasMoreConcepts && (
                  <button
                    onClick={() => setShowAllConcepts((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    <span>{showAllConcepts ? '收合' : `展開全部 ${conceptsList.length} 項`}</span>
                    {showAllConcepts ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                )}
              </div>

              <div className="divide-y divide-gray-100 dark:divide-gray-700/70">
                {visibleConcepts.map((c) => {
                  const tierLabel = c.tier ? TIER_LABELS[c.tier] || c.tier : null;
                  return (
                    <div key={c.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-1">
                        <Link
                          to={`/concepts/${encodeURIComponent(c.id)}`}
                          className="text-sm font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          #{c.name}
                        </Link>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            c.kind === 'theme'
                              ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-gray-300'
                          }`}
                        >
                          {c.kind === 'theme' ? '概念' : '產業鏈'}
                        </span>
                        {tierLabel && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300">
                            {tierLabel}
                          </span>
                        )}
                        {c.stageRole === 'primary' && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                            主力
                          </span>
                        )}
                      </div>
                      {c.detail ? (
                        <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                          {c.detail}
                        </p>
                      ) : (
                        <p className="text-xs text-gray-400 dark:text-gray-500">
                          尚無詳細產業說明
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {hasMoreConcepts && !showAllConcepts && (
                <button
                  onClick={() => setShowAllConcepts(true)}
                  className="mt-3 w-full py-2 rounded-xl text-xs font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/40 transition-colors cursor-pointer flex items-center justify-center gap-1"
                >
                  <span>顯示其餘 {conceptsList.length - 3} 項概念與產業說明</span>
                  <ChevronDown size={14} />
                </button>
              )}
            </div>
          );
        })()}

        {/* 籌碼潔淨度 0~100 評分卡 */}
        {chipCleanliness?.item && (() => {
          const c = chipCleanliness.item;
          const badgeClass =
            c.status === 'ultra_clean'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
              : c.status === 'clean'
              ? 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60'
              : c.status === 'neutral'
              ? 'bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-900/50 dark:text-gray-300 dark:border-gray-700'
              : c.status === 'messy'
              ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60'
              : 'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/60';
          const scoreColor =
            c.score >= 70
              ? 'text-emerald-600 dark:text-emerald-400'
              : c.score >= 45
              ? 'text-gray-800 dark:text-gray-100'
              : 'text-red-600 dark:text-red-400';

          const pillars = [
            {
              label: '大戶集中與動向',
              score: c.breakdown.majorScore,
              max: 35,
              detail: `400張大戶 ${c.latestRatio400.toFixed(1)}% (${c.diff400 >= 0 ? '+' : ''}${c.diff400.toFixed(2)}%)`,
              barColor: 'bg-violet-500',
            },
            {
              label: '散戶清洗程度',
              score: c.breakdown.retailScore,
              max: 25,
              detail: `股東 ${c.latestTotalHolders.toLocaleString()} 人 (${c.holdersChangePct >= 0 ? '+' : ''}${c.holdersChangePct.toFixed(1)}%)`,
              barColor: 'bg-sky-500',
            },
            {
              label: '融資乾淨度',
              score: c.breakdown.marginScore,
              max: 25,
              detail: c.hasMarginData
                ? `使用率 ${c.marginUsagePct.toFixed(1)}% · 近5日 ${c.marginDiff5d >= 0 ? '+' : ''}${c.marginDiff5d.toLocaleString()}張`
                : '無信用交易資料（中性分）',
              barColor: 'bg-amber-500',
            },
            {
              label: '法人同步度',
              score: c.breakdown.instScore,
              max: 15,
              detail: `近6日外投 ${c.instNet6dLots >= 0 ? '+' : ''}${c.instNet6dLots.toLocaleString()}張 (${c.instRatio6d >= 0 ? '+' : ''}${c.instRatio6d.toFixed(2)}%)`,
              barColor: 'bg-rose-500',
            },
          ];

          return (
            <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-6 sm:mb-8">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2 border-l-4 border-emerald-500 pl-3">
                  <ShieldCheck size={20} className="text-emerald-500 shrink-0" />
                  <div>
                    <h3 className="font-bold text-gray-800 dark:text-gray-100 leading-tight">
                      籌碼潔淨度評分
                    </h3>
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
                      集保 {chipCleanliness.tdccPrevDate} → {chipCleanliness.tdccDate}
                      {chipCleanliness.marginDate ? ` ｜ 融資 ${chipCleanliness.marginDate}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-baseline gap-1">
                    <span className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${scoreColor}`}>
                      {c.score}
                    </span>
                    <span className="text-xs text-gray-400">/ 100</span>
                  </div>
                  <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${badgeClass}`}>
                    {c.statusLabel}
                  </span>
                  {c.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-gray-100 text-gray-600 dark:bg-gray-700/70 dark:text-gray-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {c.breakdown.dumpPenalty > 0 && (
                <div className="mb-4 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                  <ShieldAlert size={15} className="shrink-0" />
                  <span>
                    偵測到「拉高偷烙跑」結構：近 5 日股價 {c.priceChange5dPct >= 0 ? '+' : ''}
                    {c.priceChange5dPct.toFixed(1)}%，但 400 張大戶減碼 {c.diff400.toFixed(2)}% 且散戶／融資同步增加（已扣 {c.breakdown.dumpPenalty} 分）。
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {pillars.map((p) => {
                  const pct = Math.max(0, Math.min(100, (p.score / p.max) * 100));
                  return (
                    <div
                      key={p.label}
                      className="p-3 rounded-xl bg-gray-50/80 dark:bg-gray-900/40 border border-gray-100 dark:border-gray-700/60"
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-semibold text-gray-700 dark:text-gray-200">{p.label}</span>
                        <span className="font-bold tabular-nums text-gray-900 dark:text-white">
                          {p.score.toFixed(1)} <span className="text-[11px] font-normal text-gray-400">/ {p.max}</span>
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden mb-1.5">
                        <div
                          className={`h-full rounded-full ${p.barColor} transition-all`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate" title={p.detail}>
                        {p.detail}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Info Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8">
          {/* Institutional Investors */}
          <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 border-l-4 border-blue-500 pl-3">
              <div className="flex items-center gap-2 text-gray-700 dark:text-gray-200 font-bold">
                <Users size={20} className="text-blue-500" />
                <h3>三大法人買賣超</h3>
              </div>
              {institutional.length > 0 && (
                <span className="text-[11px] text-gray-400 dark:text-gray-500">
                  最後更新: {institutional[institutional.length - 1].date}
                </span>
              )}
            </div>

            {/* 四種法人切換頁籤 */}
            <div className="grid grid-cols-4 gap-1 bg-gray-100 dark:bg-gray-900/60 p-1 rounded-xl mb-3">
              {([
                { id: 'all', label: '總額' },
                { id: 'foreign', label: '外資' },
                { id: 'trust', label: '投信' },
                { id: 'dealer', label: '自營' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInstTab(tab.id)}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    instTab === tab.id
                      ? 'bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* 籌碼摘要卡：近 5 日、近 20 日與連續買賣超 */}
            {institutional.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mb-3">
                <div className="rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/60 px-2.5 py-2">
                  <div className="text-[11px] text-gray-400 dark:text-gray-500">近 5 日累計</div>
                  <div
                    className={`text-xs sm:text-sm font-bold tabular-nums mt-0.5 truncate ${
                      instViewData.sum5 / 1000 >= 0.05
                        ? 'text-red-500'
                        : instViewData.sum5 / 1000 <= -0.05
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    {formatInstLots(instViewData.sum5)}
                  </div>
                </div>
                <div className="rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/60 px-2.5 py-2">
                  <div className="text-[11px] text-gray-400 dark:text-gray-500">近 20 日累計</div>
                  <div
                    className={`text-xs sm:text-sm font-bold tabular-nums mt-0.5 truncate ${
                      instViewData.sum20 / 1000 >= 0.05
                        ? 'text-red-500'
                        : instViewData.sum20 / 1000 <= -0.05
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    {formatInstLots(instViewData.sum20)}
                  </div>
                </div>
                <div className="rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/60 px-2.5 py-2">
                  <div className="text-[11px] text-gray-400 dark:text-gray-500">連續動向</div>
                  <div className="mt-0.5">
                    {instViewData.streakDir === 'buy' ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] sm:text-xs font-bold bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                        連買 {instViewData.streakDays} 日
                      </span>
                    ) : instViewData.streakDir === 'sell' ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] sm:text-xs font-bold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                        連賣 {instViewData.streakDays} 日
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] sm:text-xs font-medium bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                        持平
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 近 30 個交易日明細 + 力道條 */}
            <div className="space-y-1 max-h-[300px] overflow-y-auto pr-1.5 custom-scrollbar">
              {instViewData.recent30.length > 0 ? (
                instViewData.recent30.map((item) => {
                  const lots = item.value / 1000;
                  const isPos = lots >= 0.05;
                  const isNeg = lots <= -0.05;
                  const barWidth =
                    isPos || isNeg
                      ? Math.max(4, Math.min(100, Math.round((Math.abs(item.value) / instViewData.maxAbs) * 100)))
                      : 0;

                  return (
                    <div
                      key={item.date}
                      className="grid grid-cols-[84px_1fr_92px] sm:grid-cols-[90px_1fr_104px] items-center gap-2 py-2 border-b border-gray-50 dark:border-gray-700/70 last:border-0"
                    >
                      <span className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 tabular-nums">
                        {item.date}
                      </span>
                      <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-900/60 overflow-hidden">
                        {barWidth > 0 && (
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isPos
                                ? 'bg-red-400/80 dark:bg-red-500/70'
                                : 'bg-emerald-400/80 dark:bg-emerald-500/70'
                            }`}
                            style={{ width: `${barWidth}%` }}
                          />
                        )}
                      </div>
                      <span
                        className={`text-right text-xs sm:text-sm font-bold tabular-nums ${
                          isPos
                            ? 'text-red-500'
                            : isNeg
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-gray-400 dark:text-gray-500 font-medium'
                        }`}
                      >
                        {formatInstLots(item.value)}
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-10 text-gray-400 dark:text-gray-500 text-sm">暫無籌碼資料</div>
              )}
            </div>
          </div>

          {/* Margin Trading */}
          <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700">
            <div className="flex flex-wrap items-center justify-between gap-1 mb-4 border-l-4 border-orange-500 pl-3">
              <div className="flex items-center gap-2 text-gray-700 dark:text-gray-200 font-bold">
                <CreditCard size={20} className="text-orange-500" />
                <h3>融資融券趨勢 (近一個月)</h3>
              </div>
              {margin.length > 0 && (
                <span className="text-[10px] text-gray-400 dark:text-gray-500">
                  資料日期: {margin[margin.length - 1].date}
                </span>
              )}
            </div>
            <div className="mb-6 h-[200px]">
              {margin.length > 0 ? (
                <MarginChart data={margin} />
              ) : (
                <div className="h-full flex items-center justify-center text-gray-400 dark:text-gray-500 text-sm bg-gray-50 dark:bg-gray-900/50 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
                  暫無圖表資料
                </div>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left whitespace-nowrap">
                <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 font-medium">
                  <tr>
                    <th className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-2 py-2">日期</th>
                    <th className="px-2 py-2 text-orange-600 dark:text-orange-400">融資餘額</th>
                    <th className="px-2 py-2">增減</th>
                    <th className="px-2 py-2 text-blue-600 dark:text-blue-400">融券餘額</th>
                    <th className="px-2 py-2">增減</th>
                    <th className="px-2 py-2">券資比</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-gray-700">
                  {margin.slice().reverse().slice(0, 5).map((row, i) => (
                    <tr key={i} className="group hover:bg-gray-50 dark:hover:bg-gray-700/50">
                      <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-2 py-2 text-gray-400 dark:text-gray-500 font-mono">{row.date.slice(5)}</td>
                      <td className="px-2 py-2 font-medium dark:text-gray-200">{row.marginBalance.toLocaleString()}</td>
                      <td className={`px-2 py-2 font-bold ${row.marginChange >= 0 ? 'text-red-500' : 'text-green-500 dark:text-green-400'}`}>
                        {row.marginChange > 0 ? '+' : ''}{row.marginChange.toLocaleString()}
                      </td>
                      <td className="px-2 py-2 font-medium dark:text-gray-200">{row.shortBalance.toLocaleString()}</td>
                      <td className={`px-2 py-2 font-bold ${row.shortChange >= 0 ? 'text-red-500' : 'text-green-500 dark:text-green-400'}`}>
                        {row.shortChange > 0 ? '+' : ''}{row.shortChange.toLocaleString()}
                      </td>
                      <td className="px-2 py-2 text-gray-600 dark:text-gray-400 font-medium">{row.ratio.toFixed(2)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Financial Statements */}
        {(() => {
          const summary = financials.summary;
          const monthlyRev = financials.monthlyRevenue || [];
          const quarterly = financials.quarterly || [];
          const latestClose =
            rawCandles.length > 0
              ? rawCandles[rawCandles.length - 1].close
              : ticker?.lastClose ?? null;
          const peRatio =
            latestClose && latestClose > 0 && summary?.ttmEps && summary.ttmEps > 0
              ? latestClose / summary.ttmEps
              : null;

          const formatMoney = (val: number | null | undefined): string => {
            if (val === null || val === undefined || !Number.isFinite(val)) return '-';
            const abs = Math.abs(val);
            if (abs >= 1e8) return `${(val / 1e8).toFixed(2)} 億`;
            return `${(val / 1e6).toLocaleString(undefined, { maximumFractionDigits: 1 })} 百萬`;
          };

          const formatPctBadge = (pct: number | null | undefined, suffix = '%') => {
            if (pct === null || pct === undefined || !Number.isFinite(pct)) {
              return <span className="text-gray-400 dark:text-gray-500">-</span>;
            }
            const isPos = pct > 0;
            const isNeg = pct < 0;
            return (
              <span
                className={
                  isPos
                    ? 'text-red-500 font-semibold'
                    : isNeg
                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'text-gray-500 dark:text-gray-400'
                }
              >
                {isPos ? '+' : ''}
                {pct.toFixed(2)}
                {suffix}
              </span>
            );
          };

          const recent12Months = monthlyRev.slice(-12);
          const maxMonthRev = recent12Months.reduce((m, r) => Math.max(m, r.revenue || 0), 0);

          return (
            <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
                <div className="flex items-center gap-2 text-gray-700 dark:text-gray-200 font-bold border-l-4 border-purple-500 pl-3">
                  <PieChart size={20} className="text-purple-500" />
                  <h3>基本面與財務分析</h3>
                </div>
                <div className="flex bg-gray-100 dark:bg-gray-700 p-1 rounded-lg self-start max-w-full overflow-x-auto scrollbar-hide whitespace-nowrap">
                  <button
                    onClick={() => setFinTab('monthly')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1 shrink-0 cursor-pointer ${
                      finTab === 'monthly'
                        ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 shadow-sm'
                        : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    <BarChart3 size={14} /> 月營收動能
                  </button>
                  <button
                    onClick={() => setFinTab('profit')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1 shrink-0 cursor-pointer ${
                      finTab === 'profit'
                        ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 shadow-sm'
                        : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    <TrendingUp size={14} /> 獲利與三率
                  </button>
                  <button
                    onClick={() => setFinTab('health')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1 shrink-0 cursor-pointer ${
                      finTab === 'health'
                        ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 shadow-sm'
                        : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    <Wallet size={14} /> 體質與現金流
                  </button>
                </div>
              </div>

              {/* 核心基本面摘要卡 (4 格) */}
              {summary && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                  {/* 1. 最新月營收 */}
                  <div className="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
                    <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
                      <span>最新月營收</span>
                      {summary.latestRevenuePeriod && (
                        <span className="font-mono text-[10px]">{summary.latestRevenuePeriod}</span>
                      )}
                    </div>
                    <div className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                      {formatMoney(summary.latestRevenue)}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                      <span className="text-gray-500 dark:text-gray-400">
                        YoY {formatPctBadge(summary.latestRevenueYoyPct)}
                      </span>
                      <span className="text-gray-500 dark:text-gray-400">
                        MoM {formatPctBadge(summary.latestRevenueMomPct)}
                      </span>
                    </div>
                  </div>

                  {/* 2. 估值與近四季 EPS */}
                  <div className="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
                    <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
                      <span>本益比 (PE)</span>
                      {summary.latestQuarter && (
                        <span className="font-mono text-[10px]">{summary.latestQuarter}</span>
                      )}
                    </div>
                    <div className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                      {peRatio !== null ? `${peRatio.toFixed(1)} 倍` : '-'}
                    </div>
                    <div className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                      近四季 EPS：
                      <strong className="text-gray-700 dark:text-gray-200">
                        {summary.ttmEps !== null && summary.ttmEps !== undefined
                          ? `${summary.ttmEps.toFixed(2)} 元`
                          : '-'}
                      </strong>
                    </div>
                  </div>

                  {/* 3. 最新毛利率 / 營益率 */}
                  <div className="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
                    <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
                      <span>毛利率 / 營益率</span>
                      {summary.grossMarginQoqDiff !== null && summary.grossMarginQoqDiff !== undefined && (
                        <span className="text-[10px]">
                          季 {formatPctBadge(summary.grossMarginQoqDiff, 'pt')}
                        </span>
                      )}
                    </div>
                    <div className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                      {summary.latestGrossMargin !== null && summary.latestGrossMargin !== undefined
                        ? `${summary.latestGrossMargin.toFixed(1)}%`
                        : '-'}
                      <span className="text-xs font-normal text-gray-400 mx-1">/</span>
                      <span className="text-sm sm:text-base font-semibold text-gray-700 dark:text-gray-200">
                        {summary.latestOperatingMargin !== null && summary.latestOperatingMargin !== undefined
                          ? `${summary.latestOperatingMargin.toFixed(1)}%`
                          : '-'}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                      淨利率：
                      <strong className="text-gray-700 dark:text-gray-200">
                        {summary.latestNetMargin !== null && summary.latestNetMargin !== undefined
                          ? `${summary.latestNetMargin.toFixed(1)}%`
                          : '-'}
                      </strong>
                    </div>
                  </div>

                  {/* 4. 年化 ROE 與負債比 */}
                  <div className="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
                    <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
                      <span>年化 ROE</span>
                      <span className="text-[10px]">近4季推算</span>
                    </div>
                    <div
                      className={`text-base sm:text-lg font-bold ${
                        summary.annualizedRoe !== null && summary.annualizedRoe !== undefined && summary.annualizedRoe >= 15
                          ? 'text-red-500'
                          : 'text-gray-900 dark:text-white'
                      }`}
                    >
                      {summary.annualizedRoe !== null && summary.annualizedRoe !== undefined
                        ? `${summary.annualizedRoe.toFixed(1)}%`
                        : '-'}
                    </div>
                    <div className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                      負債比：
                      <strong
                        className={
                          summary.latestDebtRatio !== null && summary.latestDebtRatio !== undefined && summary.latestDebtRatio > 60
                            ? 'text-red-500'
                            : 'text-gray-700 dark:text-gray-200'
                        }
                      >
                        {summary.latestDebtRatio !== null && summary.latestDebtRatio !== undefined
                          ? `${summary.latestDebtRatio.toFixed(1)}%`
                          : '-'}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 1: 月營收動能 */}
              {finTab === 'monthly' && (
                <div className="space-y-4">
                  {recent12Months.length > 0 ? (
                    <>
                      {/* 近 12 個月營收長條圖 */}
                      <div className="p-3 sm:p-4 rounded-xl bg-gray-50/70 dark:bg-gray-900/40 border border-gray-100 dark:border-gray-700/60">
                        <div className="flex items-center justify-between mb-3 text-xs text-gray-500 dark:text-gray-400">
                          <span className="font-medium">近 12 個月營收趨勢（紅柱：YoY 成長／綠柱：YoY 衰退）</span>
                          {summary?.latestYtdYoyPct !== null && summary?.latestYtdYoyPct !== undefined && (
                            <span>今年累計 YoY {formatPctBadge(summary.latestYtdYoyPct)}</span>
                          )}
                        </div>
                        <div className="flex items-end gap-1.5 sm:gap-2 h-28 sm:h-32 pt-4">
                          {recent12Months.map((m) => {
                            const heightPct = maxMonthRev > 0 ? Math.max(8, (m.revenue / maxMonthRev) * 100) : 8;
                            const isGrow = (m.yoyPct ?? 0) >= 0;
                            return (
                              <div key={m.period} className="flex-1 flex flex-col items-center gap-1 min-w-0 h-full justify-end group">
                                <div
                                  title={`${m.period}：${formatMoney(m.revenue)}（YoY ${m.yoyPct !== null ? `${m.yoyPct > 0 ? '+' : ''}${m.yoyPct.toFixed(1)}%` : '-'}）`}
                                  style={{ height: `${heightPct}%` }}
                                  className={`w-full max-w-[28px] rounded-t-md transition-all ${
                                    isGrow
                                      ? 'bg-red-400/85 dark:bg-red-500/80 group-hover:bg-red-500'
                                      : 'bg-emerald-400/85 dark:bg-emerald-500/80 group-hover:bg-emerald-500'
                                  }`}
                                />
                                <span className="text-[10px] text-gray-400 dark:text-gray-500 font-mono truncate">
                                  {m.period.slice(5)}月
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* 月營收明細表 */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs sm:text-sm text-left whitespace-nowrap">
                          <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400">
                            <tr>
                              <th className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-3 sm:px-4 py-2.5 rounded-l-lg">月份</th>
                              <th className="px-3 sm:px-4 py-2.5 text-purple-600 dark:text-purple-400 font-bold">單月營收</th>
                              <th className="px-3 sm:px-4 py-2.5">月增率 (MoM)</th>
                              <th className="px-3 sm:px-4 py-2.5">年增率 (YoY)</th>
                              <th className="px-3 sm:px-4 py-2.5 rounded-r-lg">累計年增率</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50 dark:divide-gray-700">
                            {monthlyRev.slice().reverse().map((m) => (
                              <tr key={m.period} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 group">
                                <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-3 sm:px-4 py-2.5 font-mono font-medium text-gray-900 dark:text-white">
                                  {m.period}
                                </td>
                                <td className="px-3 sm:px-4 py-2.5 font-mono font-semibold text-gray-900 dark:text-gray-100">
                                  {formatMoney(m.revenue)}
                                </td>
                                <td className="px-3 sm:px-4 py-2.5 font-mono">{formatPctBadge(m.momPct)}</td>
                                <td className="px-3 sm:px-4 py-2.5 font-mono">{formatPctBadge(m.yoyPct)}</td>
                                <td className="px-3 sm:px-4 py-2.5 font-mono">{formatPctBadge(m.ytdYoyPct)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : (
                    <div className="text-center py-12 text-gray-400 dark:text-gray-500 text-sm">暫無月營收資料</div>
                  )}
                </div>
              )}

              {/* Tab 2: 獲利與三率 */}
              {finTab === 'profit' && (
                <div className="overflow-x-auto">
                  {quarterly.length > 0 ? (
                    <table className="w-full text-xs sm:text-sm text-left whitespace-nowrap">
                      <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400">
                        <tr>
                          <th className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-3 sm:px-4 py-2.5 rounded-l-lg">季度</th>
                          <th className="px-3 sm:px-4 py-2.5 text-purple-600 dark:text-purple-400 font-bold">單季營收</th>
                          <th className="px-3 sm:px-4 py-2.5">營收 YoY</th>
                          <th className="px-3 sm:px-4 py-2.5">EPS (元)</th>
                          <th className="px-3 sm:px-4 py-2.5">EPS YoY</th>
                          <th className="px-3 sm:px-4 py-2.5">毛利率</th>
                          <th className="px-3 sm:px-4 py-2.5">營益率</th>
                          <th className="px-3 sm:px-4 py-2.5 rounded-r-lg">淨利率</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50 dark:divide-gray-700">
                        {quarterly.slice().reverse().map((q) => (
                          <tr key={q.date} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 group">
                            <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-3 sm:px-4 py-2.5 font-mono font-medium text-gray-900 dark:text-white">
                              {q.quarter}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 font-mono text-gray-900 dark:text-gray-100">
                              {formatMoney(q.revenue)}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 font-mono">{formatPctBadge(q.revenueYoyPct)}</td>
                            <td
                              className={`px-3 sm:px-4 py-2.5 font-mono font-bold ${
                                q.eps !== null && q.eps < 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-gray-900 dark:text-gray-100'
                              }`}
                            >
                              {q.eps !== null ? q.eps.toFixed(2) : '-'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 font-mono">{formatPctBadge(q.epsYoyPct)}</td>
                            <td className="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
                              {q.grossMargin !== null ? `${q.grossMargin.toFixed(2)}%` : '-'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
                              {q.operatingMargin !== null ? `${q.operatingMargin.toFixed(2)}%` : '-'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
                              {q.netMargin !== null ? `${q.netMargin.toFixed(2)}%` : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="text-center py-12 text-gray-400 dark:text-gray-500 text-sm">暫無季度獲利資料</div>
                  )}
                </div>
              )}

              {/* Tab 3: 體質與現金流 */}
              {finTab === 'health' && (
                <div className="overflow-x-auto">
                  {quarterly.length > 0 ? (
                    <table className="w-full text-xs sm:text-sm text-left whitespace-nowrap">
                      <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400">
                        <tr>
                          <th className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-3 sm:px-4 py-2.5 rounded-l-lg">季度</th>
                          <th className="px-3 sm:px-4 py-2.5">年化 ROE</th>
                          <th className="px-3 sm:px-4 py-2.5">負債比率</th>
                          <th className="px-3 sm:px-4 py-2.5">本期淨利</th>
                          <th className="px-3 sm:px-4 py-2.5">營業現金流 (OCF)</th>
                          <th className="px-3 sm:px-4 py-2.5 rounded-r-lg">獲利含金量 (OCF/淨利)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50 dark:divide-gray-700">
                        {quarterly.slice().reverse().map((q) => (
                          <tr key={q.date} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 group">
                            <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-3 sm:px-4 py-2.5 font-mono font-medium text-gray-900 dark:text-white">
                              {q.quarter}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 font-mono font-semibold text-gray-900 dark:text-gray-100">
                              {q.annualizedRoe !== null ? `${q.annualizedRoe.toFixed(2)}%` : '-'}
                            </td>
                            <td
                              className={`px-3 sm:px-4 py-2.5 font-mono ${
                                q.debtRatio !== null && q.debtRatio > 60
                                  ? 'text-red-500 font-bold'
                                  : 'text-gray-600 dark:text-gray-400'
                              }`}
                            >
                              {q.debtRatio !== null ? `${q.debtRatio.toFixed(2)}%` : '-'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
                              {formatMoney(q.netIncome)}
                            </td>
                            <td
                              className={`px-3 sm:px-4 py-2.5 font-mono font-medium ${
                                q.ocf !== null && q.ocf < 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-gray-900 dark:text-gray-100'
                              }`}
                            >
                              {formatMoney(q.ocf)}
                            </td>
                            <td
                              className={`px-3 sm:px-4 py-2.5 font-mono font-semibold ${
                                q.ocfToNetIncome !== null && q.ocfToNetIncome >= 100
                                  ? 'text-red-500'
                                  : q.ocfToNetIncome !== null && q.ocfToNetIncome < 50
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-gray-700 dark:text-gray-300'
                              }`}
                            >
                              {q.ocfToNetIncome !== null ? `${q.ocfToNetIncome.toFixed(0)}%` : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="text-center py-12 text-gray-400 dark:text-gray-500 text-sm">暫無財務結構與現金流資料</div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </main>
    </div>
  );
};
