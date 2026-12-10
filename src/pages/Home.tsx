import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { AddStock } from '../components/AddStock';
import { StockRow } from '../components/StockRow';
import {
  Layout,
  LineChart,
  Github,
  FolderPlus,
  Edit2,
  Trash2,
  Sparkles,
  RefreshCw,
  BarChart3,
  Trophy,
  LayoutGrid,
  Users,
  Lock,
  LogIn,
  LogOut,
  AlertCircle,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  CalendarCheck,
  BookOpen,
  X,
} from 'lucide-react';
import { ThemeToggle } from '../components/ThemeToggle';
import { useWatchlist } from '../context/WatchlistContext';
import { useAuth } from '../context/AuthContext';
import {
  fetchLatestPicks,
  fetchInstRankings,
  fetchMajorHolderRankings,
  fetchChipCleanlinessRankings,
  fetchMonthlyMacdPicks,
  fetchTickers,
} from '../api';
import type {
  StockTicker,
  InstRankingsResponse,
  InstCostRankingItem,
  MajorHolderRankingsResponse,
  MajorHolderRankingItem,
  ChipCleanlinessRankingsResponse,
  ChipCleanlinessItem,
  MonthlyMacdPicksResponse,
  MonthlyMacdPickItem,
} from '../api';
import clsx from 'clsx';

// 未登入時於毛玻璃後方展示的靜態假資料（僅視覺示意，不發送任何後端請求）
const GUEST_MOCK_ROWS = [
  { rank: 1, symbol: '8801', name: '雲端光電', industry: '光電半導體', price: 248.5, changePct: 6.42, badge: '週增 +4.85%', sub: '52.10% → 56.95%' },
  { rank: 2, symbol: '8802', name: '智算科技', industry: 'AI 伺服器', price: 186.0, changePct: 4.18, badge: '週增 +3.92%', sub: '41.30% → 45.22%' },
  { rank: 3, symbol: '8803', name: '矽光子精密', industry: '通訊網路', price: 312.0, changePct: 3.65, badge: '週增 +3.40%', sub: '63.80% → 67.20%' },
  { rank: 4, symbol: '8804', name: '先進封測', industry: '半導體設備', price: 142.5, changePct: -1.04, badge: '週增 +2.98%', sub: '48.20% → 51.18%' },
  { rank: 5, symbol: '8805', name: '綠能儲電', industry: '重電儲能', price: 95.8, changePct: 2.35, badge: '週增 +2.61%', sub: '38.45% → 41.06%' },
  { rank: 6, symbol: '8806', name: '機電自動化', industry: '機器人概念', price: 164.0, changePct: 5.12, badge: '週增 +2.24%', sub: '44.90% → 47.14%' },
  { rank: 7, symbol: '8807', name: '低軌通訊', industry: '衛星通訊', price: 78.4, changePct: 1.82, badge: '週增 +1.95%', sub: '36.12% → 38.07%' },
  { rank: 8, symbol: '8808', name: '航太複材', industry: '軍工航太', price: 121.5, changePct: -0.41, badge: '週增 +1.78%', sub: '55.40% → 57.18%' },
];

export const Home = () => {
  const {
    user,
    isAuthenticated,
    isCheckingAuth,
    authNotice,
    openLoginModal,
    logout,
  } = useAuth();

  const {
    folders,
    activeFolderId,
    setActiveFolderId,
    createFolder,
    renameFolder,
    deleteFolder,
    removeStockFromFolder
  } = useWatchlist();

  const [dailyPicks, setDailyPicks] = useState<string[]>([]);
  const [isLoadingPicks, setIsLoadingPicks] = useState(false);
  const fetchedRef = useRef(false);

  const [instRankings, setInstRankings] = useState<InstRankingsResponse>({
    date: '',
    top1d: [],
    top6d: [],
    top12d: [],
  });
  const [instPeriod, setInstPeriod] = useState<'1d' | '6d' | '12d'>('1d');
  const [isLoadingInst, setIsLoadingInst] = useState(false);
  const fetchedInstRef = useRef(false);

  const [majorHolderRankings, setMajorHolderRankings] = useState<MajorHolderRankingsResponse>({
    latestDate: '',
    prevDate: '',
    count: 0,
    data: [],
  });
  const [isLoadingMajorHolders, setIsLoadingMajorHolders] = useState(false);
  const fetchedMajorHoldersRef = useRef(false);

  const [chipCleanlinessRankings, setChipCleanlinessRankings] =
    useState<ChipCleanlinessRankingsResponse>({
      tdccDate: '',
      tdccPrevDate: '',
      marginDate: '',
      marginPrevDate: '',
      cleanTop: [],
      alertTop: [],
    });
  const [chipCleanlinessMode, setChipCleanlinessMode] = useState<'clean' | 'alert'>('clean');
  const [isLoadingChipCleanliness, setIsLoadingChipCleanliness] = useState(false);
  const fetchedChipCleanlinessRef = useRef(false);

  const [monthlyMacdPicks, setMonthlyMacdPicks] = useState<MonthlyMacdPicksResponse>({
    scanMonth: '',
    scanDate: '',
    count: 0,
    data: [],
  });
  const [isLoadingMonthlyMacd, setIsLoadingMonthlyMacd] = useState(false);
  const [showMonthlyMacdGuide, setShowMonthlyMacdGuide] = useState(false);
  const tabsScrollRef = useRef<HTMLDivElement | null>(null);

  // 電腦版滑鼠在頁籤列直接滾動滾輪（免按 Shift）即可左右捲動
  useEffect(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [isAuthenticated]);
  const fetchedMonthlyMacdRef = useRef(false);

  const [tickersMap, setTickersMap] = useState<Record<string, StockTicker>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);

  // 登出時清空已載入的快取資料，避免殘留
  useEffect(() => {
    if (!isAuthenticated) {
      fetchedRef.current = false;
      fetchedInstRef.current = false;
      fetchedMajorHoldersRef.current = false;
      fetchedChipCleanlinessRef.current = false;
      fetchedMonthlyMacdRef.current = false;
      setDailyPicks([]);
      setInstRankings({ date: '', top1d: [], top6d: [], top12d: [] });
      setMajorHolderRankings({ latestDate: '', prevDate: '', count: 0, data: [] });
      setChipCleanlinessRankings({
        tdccDate: '',
        tdccPrevDate: '',
        marginDate: '',
        marginPrevDate: '',
        cleanTop: [],
        alertTop: [],
      });
      setMonthlyMacdPicks({ scanMonth: '', scanDate: '', count: 0, data: [] });
      setTickersMap({});
    }
  }, [isAuthenticated]);

  // 當切換到每日推薦時，去抓 API（需已登入）
  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeFolderId === 'daily_picks' && dailyPicks.length === 0 && !fetchedRef.current) {
      fetchedRef.current = true;
      setIsLoadingPicks(true);
      fetchLatestPicks().then(picks => {
        setDailyPicks(picks.map(p => p.symbol));
        setIsLoadingPicks(false);
      });
    }
  }, [isAuthenticated, activeFolderId, dailyPicks.length]);

  // 當切換到外投成本排行時，去抓 API（需已登入）
  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeFolderId === 'inst_rankings' && !fetchedInstRef.current) {
      fetchedInstRef.current = true;
      setIsLoadingInst(true);
      fetchInstRankings().then(res => {
        setInstRankings(res);
        setIsLoadingInst(false);
      });
    }
  }, [isAuthenticated, activeFolderId]);

  // 當切換到 400 張大戶增持排行時，去抓 API（需已登入）
  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeFolderId === 'major_holder_rankings' && !fetchedMajorHoldersRef.current) {
      fetchedMajorHoldersRef.current = true;
      setIsLoadingMajorHolders(true);
      fetchMajorHolderRankings(20).then(res => {
        setMajorHolderRankings(res);
        setIsLoadingMajorHolders(false);
      });
    }
  }, [isAuthenticated, activeFolderId]);

  // 當切換到籌碼潔淨度排行時，去抓 API（需已登入）
  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeFolderId === 'chip_cleanliness' && !fetchedChipCleanlinessRef.current) {
      fetchedChipCleanlinessRef.current = true;
      setIsLoadingChipCleanliness(true);
      fetchChipCleanlinessRankings(20).then(res => {
        setChipCleanlinessRankings(res);
        setIsLoadingChipCleanliness(false);
      });
    }
  }, [isAuthenticated, activeFolderId]);

  // 當切換到月 K MACD 翻紅選股時，去抓 API（需已登入）
  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeFolderId === 'monthly_macd_picks' && !fetchedMonthlyMacdRef.current) {
      fetchedMonthlyMacdRef.current = true;
      setIsLoadingMonthlyMacd(true);
      fetchMonthlyMacdPicks().then(res => {
        setMonthlyMacdPicks(res);
        setIsLoadingMonthlyMacd(false);
      });
    }
  }, [isAuthenticated, activeFolderId]);

  const handleCreateFolder = () => {
    const name = window.prompt('請輸入新資料夾名稱：');
    if (name && name.trim()) {
      createFolder(name.trim());
    }
  };

  const handleRename = (id: string, currentName: string) => {
    const newName = window.prompt('請輸入新的資料夾名稱：', currentName);
    if (newName && newName.trim()) {
      renameFolder(id, newName.trim());
    }
  };

  const handleDelete = (id: string) => {
    if (window.confirm('確定要刪除這個資料夾嗎？')) {
      deleteFolder(id);
    }
  };

  const isDailyPicks = activeFolderId === 'daily_picks';
  const isInstRankings = activeFolderId === 'inst_rankings';
  const isMajorHolderRankings = activeFolderId === 'major_holder_rankings';
  const isChipCleanliness = activeFolderId === 'chip_cleanliness';
  const isMonthlyMacdPicks = activeFolderId === 'monthly_macd_picks';
  const currentFolder = folders.find(f => f.id === activeFolderId);

  const activeInstList: InstCostRankingItem[] =
    instPeriod === '1d'
      ? instRankings.top1d
      : instPeriod === '6d'
      ? instRankings.top6d
      : instRankings.top12d;

  const instRankingMap: Record<string, InstCostRankingItem> = {};
  for (const item of activeInstList) {
    instRankingMap[item.symbol] = item;
  }

  const majorHolderMap: Record<string, MajorHolderRankingItem> = {};
  for (const item of majorHolderRankings.data) {
    majorHolderMap[item.symbol] = item;
  }

  const activeChipList: ChipCleanlinessItem[] =
    chipCleanlinessMode === 'clean'
      ? chipCleanlinessRankings.cleanTop
      : chipCleanlinessRankings.alertTop;

  const chipCleanlinessMap: Record<string, ChipCleanlinessItem> = {};
  for (const item of activeChipList) {
    chipCleanlinessMap[item.symbol] = item;
  }

  const monthlyMacdMap: Record<string, MonthlyMacdPickItem> = {};
  for (const item of monthlyMacdPicks.data) {
    monthlyMacdMap[item.symbol] = item;
  }

  // 決定要渲染的股票列表
  const currentStocks = isDailyPicks
    ? dailyPicks
    : isInstRankings
    ? activeInstList.map(i => i.symbol)
    : isMajorHolderRankings
    ? majorHolderRankings.data.map(i => i.symbol)
    : isChipCleanliness
    ? activeChipList.map(i => i.symbol)
    : isMonthlyMacdPicks
    ? monthlyMacdPicks.data.map(i => i.symbol)
    : (currentFolder?.stocks || []);

  const loadBatchData = async (symbols: string[]) => {
    if (symbols.length === 0) return;
    setIsRefreshing(true);
    try {
      const newTickers = await fetchTickers(symbols);
      setTickersMap(prev => ({ ...prev, ...newTickers }));
    } catch (e) {
      console.error('Batch fetch error:', e);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    loadBatchData(currentStocks);
  }, [isAuthenticated, currentStocks.join(',')]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 font-sans transition-colors duration-200">
      <nav className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 text-blue-600 dark:text-blue-400 min-w-0">
            <LineChart size={24} strokeWidth={2.5} className="shrink-0 sm:w-7 sm:h-7" />
            <h1 className="text-base sm:text-xl font-bold tracking-tight text-gray-900 dark:text-white truncate">StockReview</h1>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {isAuthenticated && (
              <>
                <Link
                  to="/industries"
                  className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-semibold transition-colors border border-indigo-200/50 dark:border-indigo-800/50 whitespace-nowrap"
                >
                  <LayoutGrid size={14} className="shrink-0" />
                  <span>分類選股</span>
                </Link>
                <Link
                  to="/market"
                  className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-xs font-semibold transition-colors border border-blue-200/50 dark:border-blue-800/50 whitespace-nowrap"
                >
                  <BarChart3 size={14} className="shrink-0" />
                  <span>大盤總覽</span>
                </Link>
              </>
            )}
            <ThemeToggle />
            {isAuthenticated && user ? (
              <div className="flex items-center gap-1.5">
                <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-700/70 text-xs font-medium text-gray-700 dark:text-gray-200 max-w-[100px] truncate">
                  {user.displayName}
                </span>
                <button
                  type="button"
                  onClick={logout}
                  title="登出"
                  className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
                >
                  <LogOut size={14} />
                  <span className="hidden sm:inline">登出</span>
                </button>
              </div>
            ) : !isCheckingAuth ? (
              <button
                type="button"
                onClick={openLoginModal}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer"
              >
                <LogIn size={14} />
                <span>登入</span>
              </button>
            ) : null}
            <a
              href="https://github.com"
              target="_blank"
              rel="noreferrer"
              className="hidden md:inline-flex text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
            >
              <Github size={19} />
            </a>
          </div>
        </div>
      </nav>

      <main className="max-w-4xl mx-auto px-3 sm:px-4 py-5 sm:py-8">
        <header className="mb-5 sm:mb-8">
          <h2 className="text-xl sm:text-2xl font-bold mb-1 sm:mb-2">我的台股觀察名單</h2>
          <p className="text-xs sm:text-base text-gray-500 dark:text-gray-400">追蹤自選股最新收盤行情與全市場法人重倉動態</p>
        </header>

        {isCheckingAuth ? (
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 p-14 text-center text-gray-400 dark:text-gray-500">
            <span className="inline-block w-8 h-8 border-4 border-gray-200 dark:border-gray-700 border-t-blue-500 rounded-full animate-spin mb-3"></span>
            <p className="text-sm">正在驗證登入狀態...</p>
          </div>
        ) : !isAuthenticated ? (
          <>
            {/* 未登入假頁籤列 */}
            <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-2 scrollbar-hide select-none opacity-65 pointer-events-none">
              <div className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 whitespace-nowrap shrink-0">
                <Sparkles size={16} />
                每日推薦
              </div>
              <div className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 whitespace-nowrap shrink-0">
                <Trophy size={16} />
                外投成本排行 (Top 20)
              </div>
              <div className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 whitespace-nowrap shrink-0">
                <Users size={16} />
                400張大戶增持 (Top 20)
              </div>
              <div className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 whitespace-nowrap shrink-0">
                預設名單
              </div>
            </div>

            {/* 未登入毛玻璃假資料預覽區 */}
            <div className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
              {/* 底層模糊假資料列表 */}
              <div
                aria-hidden="true"
                className="select-none pointer-events-none blur-[5px] opacity-80 divide-y divide-gray-100 dark:divide-gray-700"
              >
                <div className="p-4 sm:p-5 bg-gray-50/70 dark:bg-gray-800/70 flex items-center justify-between">
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-gray-800 dark:text-gray-100">
                      全市場精選個股與法人重倉追蹤清單
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      即時同步波段啟動訊號、外投投入成本比與 400 張大戶持股變化
                    </div>
                  </div>
                </div>
                {GUEST_MOCK_ROWS.map((row) => {
                  const isUp = row.changePct >= 0;
                  return (
                    <div
                      key={row.symbol}
                      className="flex items-center justify-between gap-3 p-3.5 sm:p-4 bg-white dark:bg-gray-800"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={clsx(
                            'w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
                            row.rank === 1 && 'bg-amber-400 text-amber-950',
                            row.rank === 2 && 'bg-gray-300 text-gray-800 dark:bg-gray-600 dark:text-gray-100',
                            row.rank === 3 && 'bg-amber-700/80 text-white',
                            row.rank > 3 && 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                          )}
                        >
                          {row.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-gray-900 dark:text-white">{row.symbol}</span>
                            <span className="text-sm font-medium text-gray-700 dark:text-gray-300 truncate">{row.name}</span>
                          </div>
                          <span className="text-xs text-gray-400 dark:text-gray-500">{row.industry}</span>
                        </div>
                      </div>

                      <div className="hidden sm:flex flex-col items-end gap-1 text-xs">
                        <span className="px-2 py-0.5 rounded-md font-bold border bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60">
                          {row.badge}
                        </span>
                        <span className="text-[11px] text-gray-400">{row.sub}</span>
                      </div>

                      <div className="text-right shrink-0">
                        <div className={clsx('font-bold tabular-nums', isUp ? 'text-red-500' : 'text-emerald-500')}>
                          {row.price.toFixed(1)}
                        </div>
                        <div
                          className={clsx(
                            'inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums',
                            isUp ? 'text-red-500' : 'text-emerald-500'
                          )}
                        >
                          {isUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                          {isUp ? '+' : ''}
                          {row.changePct.toFixed(2)}%
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 前景毛玻璃登入提示卡片 */}
              <div className="absolute inset-0 flex items-center justify-center p-4 bg-gradient-to-b from-white/30 via-white/45 to-white/60 dark:from-gray-900/35 dark:via-gray-900/50 dark:to-gray-900/65">
                <div className="w-full max-w-md rounded-2xl bg-white/88 dark:bg-gray-800/88 backdrop-blur-md border border-gray-200/80 dark:border-gray-700/80 shadow-xl px-6 py-7 text-center space-y-4">
                  <div className="mx-auto w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <Lock size={22} />
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                      請先登入以瀏覽完整行情與選股資料
                    </h3>
                    <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
                      登入後即可解鎖大盤多空籌碼、產業與概念分類選股、400 張大戶排行，並於雲端同步您的自選股清單。
                    </p>
                  </div>

                  {authNotice && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 text-xs text-left">
                      <AlertCircle size={15} className="shrink-0 mt-0.5" />
                      <span>{authNotice}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={openLoginModal}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                  >
                    <LogIn size={16} />
                    <span>立即登入</span>
                  </button>

                  <p className="text-[11px] text-gray-400 dark:text-gray-500">
                    本系統採內部申請制，未開放公開註冊；如需帳號請聯繫管理員
                  </p>
                </div>
              </div>
            </div>
          </>
        ) : (
          <>

        {/* 資料夾分頁區 */}
        <div
          ref={tabsScrollRef}
          className="flex items-center gap-2 mb-4 overflow-x-auto pb-2.5 scrollbar-thin-x"
        >
          <button
            onClick={() => setActiveFolderId('daily_picks')}
            className={clsx(
              "flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors",
              isDailyPicks
                ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700"
            )}
          >
            <Sparkles size={16} />
            每日推薦
          </button>

          <button
            onClick={() => setActiveFolderId('inst_rankings')}
            className={clsx(
              "flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors",
              isInstRankings
                ? "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400 border border-rose-200 dark:border-rose-800/50"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700"
            )}
          >
            <Trophy size={16} />
            外投成本排行 (Top 20)
          </button>

          <button
            onClick={() => setActiveFolderId('major_holder_rankings')}
            className={clsx(
              "flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors",
              isMajorHolderRankings
                ? "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 border border-violet-200 dark:border-violet-800/50"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700"
            )}
          >
            <Users size={16} />
            400張大戶增持 (Top 20)
          </button>

          <button
            onClick={() => setActiveFolderId('chip_cleanliness')}
            className={clsx(
              "flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors",
              isChipCleanliness
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700"
            )}
          >
            <ShieldCheck size={16} />
            籌碼潔淨度 (Top 20)
          </button>

          <button
            onClick={() => setActiveFolderId('monthly_macd_picks')}
            className={clsx(
              "flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors",
              isMonthlyMacdPicks
                ? "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300 border border-pink-200 dark:border-pink-800/50"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700"
            )}
          >
            <CalendarCheck size={16} />
            月K翻紅 (MACD)
          </button>

          <div className="w-px h-6 bg-gray-300 dark:bg-gray-700 mx-1 shrink-0"></div>
          
          {folders.map(folder => {
            const isActive = activeFolderId === folder.id;
            return (
              <div
                key={folder.id}
                className={clsx(
                  "group flex items-center rounded-lg border shrink-0 transition-colors",
                  isActive
                    ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/50"
                    : "bg-white text-gray-600 border-gray-200 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700 dark:hover:bg-gray-700"
                )}
              >
                <button
                  onClick={() => setActiveFolderId(folder.id)}
                  className="px-3 sm:px-4 py-2 text-sm font-medium whitespace-nowrap"
                >
                  {folder.name}
                </button>
                
                {isActive && (
                  <div className="flex items-center gap-0.5 pr-2">
                    <button onClick={() => handleRename(folder.id, folder.name)} className="p-1.5 sm:p-1 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer" title="重新命名">
                      <Edit2 size={14} />
                    </button>
                    {folders.length > 1 && (
                      <button onClick={() => handleDelete(folder.id)} className="p-1.5 sm:p-1 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 cursor-pointer" title="刪除">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          
          <button
            onClick={handleCreateFolder}
            className="flex items-center gap-1 px-3 py-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 bg-white dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg hover:border-gray-400 dark:hover:border-gray-500 transition-colors ml-1 shrink-0"
          >
            <FolderPlus size={16} />
          </button>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
          {isInstRankings ? (
            <div className="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-gray-900 dark:text-white text-sm">
                    🏦 全市場 1,800 檔「外資＋投信」投入成本佔總市值比 Top 20
                  </span>
                  {instRankings.date && (
                    <span className="text-xs text-gray-400 dark:text-gray-500">
                      (資料日期：{instRankings.date})
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  公式：期間外資與投信累積投入成本總金額 (買賣超股數 × 當日均價) ÷ 該檔股票總市值，由高往低取前 20 名
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
                <div className="flex items-center gap-1 bg-gray-200/70 dark:bg-gray-700 p-1 rounded-lg text-xs font-semibold flex-1 sm:flex-none">
                  {(['1d', '6d', '12d'] as const).map(p => (
                    <button
                      key={p}
                      onClick={() => setInstPeriod(p)}
                      className={clsx(
                        'flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-md transition-all whitespace-nowrap',
                        instPeriod === p
                          ? 'bg-white dark:bg-gray-600 text-rose-600 dark:text-rose-400 shadow-xs'
                          : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                      )}
                    >
                      <span className="sm:hidden">{p === '1d' ? '1日佔比' : p === '6d' ? '6日佔比' : '12日佔比'}</span>
                      <span className="hidden sm:inline">{p === '1d' ? '1日佔比 Top 20' : p === '6d' ? '6日佔比 Top 20' : '12日佔比 Top 20'}</span>
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => {
                    setIsLoadingInst(true);
                    fetchInstRankings().then(res => {
                      setInstRankings(res);
                      setIsLoadingInst(false);
                    });
                    loadBatchData(currentStocks);
                  }}
                  className="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs text-gray-600 dark:text-gray-300 disabled:opacity-50"
                  title="重新整理排行與報價"
                  disabled={isLoadingInst || isRefreshing}
                >
                  <RefreshCw size={16} className={isLoadingInst || isRefreshing ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>
          ) : isMajorHolderRankings ? (
            <div className="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-gray-900 dark:text-white text-sm">
                    🐋 集保 400 張以上大戶週增持比例 Top 20
                  </span>
                  {majorHolderRankings.latestDate && majorHolderRankings.prevDate && (
                    <span className="text-xs text-gray-400 dark:text-gray-500">
                      (基準日：{majorHolderRankings.prevDate} → {majorHolderRankings.latestDate})
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  統計每週集保股權分散表 400 張以上級距（400~1000+張）持股佔比，依最新一週較上一週增加百分點由高至低取前 20 名（已排除近 5 日均量小於 200 張之低流動性個股）
                </p>
              </div>

              <button
                onClick={() => {
                  setIsLoadingMajorHolders(true);
                  fetchMajorHolderRankings(20).then(res => {
                    setMajorHolderRankings(res);
                    setIsLoadingMajorHolders(false);
                  });
                  loadBatchData(currentStocks);
                }}
                className="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs text-gray-600 dark:text-gray-300 disabled:opacity-50 shrink-0"
                title="重新整理大戶排行"
                disabled={isLoadingMajorHolders || isRefreshing}
              >
                <RefreshCw size={16} className={isLoadingMajorHolders || isRefreshing ? 'animate-spin' : ''} />
              </button>
            </div>
          ) : isChipCleanliness ? (
            <div className="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-gray-900 dark:text-white text-sm">
                    {chipCleanlinessMode === 'clean'
                      ? '🛡️ 全市場「籌碼潔淨度」0~100 評分 Top 20'
                      : '🚨 全市場「大戶偷烙跑 / 籌碼凌亂」警訊 Top 20'}
                  </span>
                  {chipCleanlinessRankings.tdccDate && (
                    <span className="text-xs text-gray-400 dark:text-gray-500">
                      (集保：{chipCleanlinessRankings.tdccPrevDate} → {chipCleanlinessRankings.tdccDate}
                      {chipCleanlinessRankings.marginDate
                        ? `｜融資：${chipCleanlinessRankings.marginDate}`
                        : ''}
                      )
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  綜合 400 張大戶集中與動向 (35分)、總股東人數清洗 (25分)、融資使用率與 5 日增減 (25分)、外投 6 日買賣超 (15分) 評分（已排除日均量 &lt; 200 張個股）
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
                <div className="flex items-center gap-1 bg-gray-200/70 dark:bg-gray-700 p-1 rounded-lg text-xs font-semibold flex-1 sm:flex-none">
                  <button
                    onClick={() => setChipCleanlinessMode('clean')}
                    className={clsx(
                      'flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-md transition-all whitespace-nowrap',
                      chipCleanlinessMode === 'clean'
                        ? 'bg-white dark:bg-gray-600 text-emerald-600 dark:text-emerald-300 shadow-xs'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    )}
                  >
                    最乾淨 Top 20
                  </button>
                  <button
                    onClick={() => setChipCleanlinessMode('alert')}
                    className={clsx(
                      'flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-md transition-all whitespace-nowrap',
                      chipCleanlinessMode === 'alert'
                        ? 'bg-white dark:bg-gray-600 text-red-600 dark:text-red-400 shadow-xs'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    )}
                  >
                    大戶烙跑 / 凌亂
                  </button>
                </div>

                <button
                  onClick={() => {
                    setIsLoadingChipCleanliness(true);
                    fetchChipCleanlinessRankings(20).then(res => {
                      setChipCleanlinessRankings(res);
                      setIsLoadingChipCleanliness(false);
                    });
                    loadBatchData(currentStocks);
                  }}
                  className="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs text-gray-600 dark:text-gray-300 disabled:opacity-50 shrink-0"
                  title="重新整理籌碼潔淨度排行"
                  disabled={isLoadingChipCleanliness || isRefreshing}
                >
                  <RefreshCw size={16} className={isLoadingChipCleanliness || isRefreshing ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>
          ) : isMonthlyMacdPicks ? (
            <div className="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-gray-900 dark:text-white text-sm">
                    📅 月 K MACD 第一根小紅柱選股（共 {monthlyMacdPicks.count} 檔）
                  </span>
                  {monthlyMacdPicks.scanMonth && (
                    <span className="text-xs text-gray-400 dark:text-gray-500">
                      (掃描月份：{monthlyMacdPicks.scanMonth}｜更新日：{monthlyMacdPicks.scanDate})
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  連綠 ≥ 3 月後第一根小紅柱（0~20%、站上 12 月線、日均量 ≥ 200 張），依日均張數由高至低排序；出場採策略 G（50% 縮 1 根 ＋ 50% 翻綠），3 檔上限與單檔 50% 上限複利操作
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMonthlyMacdGuide(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-pink-50 dark:bg-pink-950/40 border border-pink-200 dark:border-pink-800/60 rounded-lg hover:bg-pink-100 dark:hover:bg-pink-900/50 transition-colors shadow-xs text-pink-700 dark:text-pink-300 text-xs font-semibold cursor-pointer"
                  title="查看月 K MACD 策略完整運作說明"
                >
                  <BookOpen size={15} />
                  <span>策略說明</span>
                </button>

                <button
                  onClick={() => {
                    setIsLoadingMonthlyMacd(true);
                    fetchMonthlyMacdPicks().then(res => {
                      setMonthlyMacdPicks(res);
                      setIsLoadingMonthlyMacd(false);
                    });
                    loadBatchData(currentStocks);
                  }}
                  className="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs text-gray-600 dark:text-gray-300 disabled:opacity-50 shrink-0 cursor-pointer"
                  title="重新整理月K翻紅清單"
                  disabled={isLoadingMonthlyMacd || isRefreshing}
                >
                  <RefreshCw size={16} className={isLoadingMonthlyMacd || isRefreshing ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3.5 sm:p-6 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex gap-2.5 sm:gap-4 items-center">
              <div className="flex-1 min-w-0">
                <AddStock disabled={false} />
              </div>
              <button
                onClick={() => loadBatchData(currentStocks)}
                className="px-3 sm:px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm flex items-center gap-2 text-gray-600 dark:text-gray-300 disabled:opacity-50 shrink-0"
                title="重新整理報價"
                disabled={isRefreshing || currentStocks.length === 0}
              >
                <RefreshCw size={18} className={isRefreshing ? "animate-spin" : ""} />
                <span className="hidden sm:inline">更新</span>
              </button>
            </div>
          )}

          <div className="flex flex-col">
            {(isLoadingPicks && isDailyPicks) ||
            (isLoadingInst && isInstRankings) ||
            (isLoadingMajorHolders && isMajorHolderRankings) ||
            (isLoadingChipCleanliness && isChipCleanliness) ||
            (isLoadingMonthlyMacd && isMonthlyMacdPicks) ? (
              <div className="p-12 text-center text-gray-400 dark:text-gray-500">
                <span className="inline-block w-8 h-8 border-4 border-gray-200 border-t-blue-500 rounded-full animate-spin mb-4"></span>
                <p>
                  {isInstRankings
                    ? '計算全市場外投成本佔市值 Top 20 中...'
                    : isMajorHolderRankings
                    ? '載入集保 400 張大戶週增持 Top 20 中...'
                    : isChipCleanliness
                    ? '計算全市場籌碼潔淨度 0~100 評分中...'
                    : isMonthlyMacdPicks
                    ? '載入月 K MACD 翻紅選股清單中...'
                    : '載入推薦名單中...'}
                </p>
              </div>
            ) : currentStocks.length > 0 ? (
              currentStocks.map((symbol, idx) => (
                <StockRow
                  key={`${activeFolderId}-${instPeriod}-${chipCleanlinessMode}-${symbol}`}
                  symbol={symbol}
                  ticker={tickersMap[symbol]}
                  loading={
                    !tickersMap[symbol] &&
                    !instRankingMap[symbol] &&
                    !majorHolderMap[symbol] &&
                    !chipCleanlinessMap[symbol] &&
                    !monthlyMacdMap[symbol]
                  }
                  onRemove={
                    isDailyPicks ||
                    isInstRankings ||
                    isMajorHolderRankings ||
                    isChipCleanliness ||
                    isMonthlyMacdPicks
                      ? undefined
                      : (s) => removeStockFromFolder(activeFolderId, s)
                  }
                  readOnly={
                    isDailyPicks ||
                    isInstRankings ||
                    isMajorHolderRankings ||
                    isChipCleanliness ||
                    isMonthlyMacdPicks
                  }
                  rank={
                    isInstRankings || isMajorHolderRankings || isChipCleanliness || isMonthlyMacdPicks
                      ? idx + 1
                      : undefined
                  }
                  instRanking={isInstRankings ? instRankingMap[symbol] : undefined}
                  activeInstPeriod={isInstRankings ? instPeriod : undefined}
                  majorHolderRanking={isMajorHolderRankings ? majorHolderMap[symbol] : undefined}
                  chipCleanliness={isChipCleanliness ? chipCleanlinessMap[symbol] : undefined}
                  monthlyMacdPick={isMonthlyMacdPicks ? monthlyMacdMap[symbol] : undefined}
                />
              ))
            ) : (
              <div className="p-12 text-center text-gray-400 dark:text-gray-500">
                <Layout size={48} className="mx-auto mb-4 opacity-20" />
                <p>
                  {isDailyPicks
                    ? "目前沒有每日推薦資料"
                    : isInstRankings
                    ? "目前尚無外投成本排行資料"
                    : isMajorHolderRankings
                    ? majorHolderRankings.latestDate
                      ? `目前已記錄 ${majorHolderRankings.latestDate} 集保資料，需累積至少兩週才可計算週增減排行`
                      : "目前尚無集保 400 張大戶資料"
                    : isChipCleanliness
                    ? "目前尚無足夠的集保與融資資料可計算籌碼潔淨度排行"
                    : isMonthlyMacdPicks
                    ? "尚未執行月 K MACD 掃描，或本月目前無符合條件之個股"
                    : "目前還沒有自選股，請從上方搜尋並加入。"}
                </p>
              </div>
            )}
          </div>
        </div>
          </>
        )}
      </main>

      <footer className="max-w-4xl mx-auto px-4 py-12 text-center text-gray-400 dark:text-gray-500 text-sm">
        <p>© 2026 StockReview Project • 資料來源：台灣證券交易所 / Cloud Stock Chooser</p>
      </footer>

      {/* 月 K MACD 策略運作說明彈窗 */}
      {showMonthlyMacdGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setShowMonthlyMacdGuide(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white/95 dark:bg-gray-800/95 backdrop-blur-xs border-b border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-pink-50 dark:bg-pink-950/60 border border-pink-200 dark:border-pink-800/60 text-pink-600 dark:text-pink-400 flex items-center justify-center">
                  <CalendarCheck size={17} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white">
                    月 K MACD 第一根小紅柱策略說明
                  </h3>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    策略 G（50% 縮柱鎖利 ＋ 50% 翻綠抱波段）｜3 檔高量複利模式
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMonthlyMacdGuide(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
                aria-label="關閉策略說明"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs sm:text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
              {/* 1. 選股與進場條件 */}
              <section className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/80 space-y-2">
                <h4 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-pink-100 dark:bg-pink-900/50 text-pink-700 dark:text-pink-300 text-xs">1</span>
                  進場與選股條件（低勝率、高賠率長波段）
                </h4>
                <ul className="list-disc pl-5 space-y-1 text-gray-600 dark:text-gray-300">
                  <li><strong>連續整理後轉強</strong>：月 K MACD 柱狀體先前已連續 <strong>≥ 3 個月為綠柱</strong>，本月出現第 1 根翻紅柱。</li>
                  <li><strong>小小紅柱不過熱</strong>：當月漲幅介於 <strong>0% ～ +20%</strong>，且柱狀體佔股價比 <strong>≤ 1.5%</strong>（避免單月暴漲追高在山頭）。</li>
                  <li><strong>多頭趨勢過濾</strong>：當月收盤價需 <strong>站上 12 月均線（年線之上）</strong>，剔除長空深水區的弱勢反彈。</li>
                  <li><strong>流動性與排序</strong>：股價 ≥ 10 元、當月日均成交量 ≥ 200 張，並依 <strong>日均成交張數由高至低排序</strong>（名次 #1、#2、#3 優先）。</li>
                </ul>
              </section>

              {/* 2. 自動掃描與買進時機 */}
              <section className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/80 space-y-2">
                <h4 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs">2</span>
                  自動掃描與進場時機
                </h4>
                <ul className="list-disc pl-5 space-y-1 text-gray-600 dark:text-gray-300">
                  <li>系統會自動對照證交所開休市日曆（含農曆年假與國定假日），於 <strong>每月最後一個後面仍有交易日的週日 00:00</strong> 自動掃描全市場並更新本清單。</li>
                  <li>請於 <strong>月底最後幾個交易日</strong> 觀察清單前段標的，確認 <strong>月底收盤仍維持翻紅且未過熱</strong> 時進場買進（不盤中提早追價）。</li>
                  <li>實戰挑選時，建議點進個股順手檢視 <strong>「籌碼潔淨度」</strong>，優先避開融資暴增或大戶烙跑的假翻紅標的。</li>
                </ul>
              </section>

              {/* 3. 停損與分批出場 */}
              <section className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/80 space-y-2">
                <h4 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 text-xs">3</span>
                  停損與分批出場（策略 G）
                </h4>
                <ul className="list-disc pl-5 space-y-1 text-gray-600 dark:text-gray-300">
                  <li><strong>防守停損（全數出場）</strong>：進場後隔月即翻綠，或持股期間任何一個月<strong>月收盤跌破進場月最低價</strong>，果斷停損。</li>
                  <li><strong>第一批鎖利（減碼 50%）</strong>：持倉中首次出現 <strong>月 MACD 紅柱縮小（本月柱體 &lt; 上月柱體）</strong> 時，先賣出 50% 鎖住獲利；<strong>已減碼的標的不補倉</strong>。</li>
                  <li><strong>第二批抱波段（清倉 50%）</strong>：剩餘 50% 倉位抱住大魚，直到 <strong>月 MACD 紅柱翻綠</strong> 時全數清倉。</li>
                </ul>
              </section>

              {/* 4. 資金管理與複利規則 */}
              <section className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/50 space-y-2">
                <h4 className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-200/80 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-xs">4</span>
                  資金管理與複利規則（3 檔上限 ＋ 單檔 50% 天花板）
                </h4>
                <ul className="list-disc pl-5 space-y-1 text-emerald-950/80 dark:text-emerald-100/85">
                  <li><strong>最多同時持有 3 檔</strong>：當場上滿 3 檔時（即使其中 1～2 檔已減碼 50%），收回來的現金先保留在帳上，<strong>不開第 4 檔</strong>。</li>
                  <li><strong>有空位就填（閒錢滾動複利）</strong>：當有標的清倉、持股降為 ≤ 2 檔出現空位時，將「<strong>手上全部可用現金 ÷ 空位數</strong>」投入清單排名前段的新股。</li>
                  <li><strong>單檔上限 50% 安全鎖</strong>：單一新開倉金額 <strong>最高不超過當下總資產的 50%</strong>，超過的部分留作現金等下一個空位再投入，避免單股過度集中。</li>
                </ul>
              </section>
            </div>

            <div className="sticky bottom-0 flex justify-end px-5 py-3.5 bg-white/95 dark:bg-gray-800/95 backdrop-blur-xs border-t border-gray-100 dark:border-gray-700">
              <button
                type="button"
                onClick={() => setShowMonthlyMacdGuide(false)}
                className="px-4 py-2 rounded-xl bg-gray-900 dark:bg-pink-600 hover:bg-gray-800 dark:hover:bg-pink-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                了解，關閉說明
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
