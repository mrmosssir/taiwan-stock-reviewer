import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AddStock } from '../components/AddStock';
import { StockRow } from '../components/StockRow';
import { AppShell } from '../components/AppShell';
import { FolderDialogModal, type FolderDialogMode } from '../components/FolderDialogModal';
import {
  Layout,
  FolderPlus,
  Edit2,
  Trash2,
  RefreshCw,
  Lock,
  LogIn,
  AlertCircle,
  TrendingUp,
  TrendingDown,
  Trophy,
  BarChart3,
  LayoutGrid,
} from 'lucide-react';
import { useWatchlist } from '../context/WatchlistContext';
import { useAuth } from '../context/AuthContext';
import { fetchTickers, type StockTicker } from '../api';
import { getPageCache, setPageCache, useScrollRestoration } from '../utils/navigation';
import clsx from 'clsx';

const TICKERS_CACHE_KEY = 'watchlist_tickers_map';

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
    isAuthenticated,
    isCheckingAuth,
    authNotice,
    openLoginModal,
  } = useAuth();

  const {
    folders,
    activeFolderId,
    setActiveFolderId,
    createFolder,
    renameFolder,
    deleteFolder,
    addStockToFolder,
    removeStockFromFolder,
  } = useWatchlist();

  const [tickersMap, setTickersMap] = useState<Record<string, StockTicker>>(
    () => getPageCache<Record<string, StockTicker>>(TICKERS_CACHE_KEY) || {}
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [dialogMode, setDialogMode] = useState<FolderDialogMode | null>(null);
  const tabsScrollRef = useRef<HTMLDivElement | null>(null);

  // 若舊版 activeFolderId 指向已拆分出去的系統榜單 id，自動切回第一個自選資料夾
  const effectiveFolder = useMemo(
    () => folders.find((f) => f.id === activeFolderId) || folders[0],
    [folders, activeFolderId]
  );

  useEffect(() => {
    if (effectiveFolder && effectiveFolder.id !== activeFolderId) {
      setActiveFolderId(effectiveFolder.id);
    }
  }, [effectiveFolder, activeFolderId, setActiveFolderId]);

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

  useEffect(() => {
    if (!isAuthenticated) {
      setTickersMap({});
      setFetchError(null);
    }
  }, [isAuthenticated]);

  const currentStocks = useMemo(
    () => effectiveFolder?.stocks || [],
    [effectiveFolder]
  );
  const stocksKey = currentStocks.join(',');

  const loadBatchData = useCallback(async (symbols: string[], forceRefresh = false) => {
    if (symbols.length === 0) return;

    const cached = getPageCache<Record<string, StockTicker>>(TICKERS_CACHE_KEY) || {};
    const toFetch = forceRefresh ? symbols : symbols.filter((s) => !cached[s]);
    if (toFetch.length === 0) {
      setTickersMap((prev) => ({ ...cached, ...prev }));
      return;
    }

    setIsRefreshing(true);
    setFetchError(null);
    try {
      const newTickers = await fetchTickers(toFetch);
      setTickersMap((prev) => {
        const merged = { ...cached, ...prev, ...newTickers };
        setPageCache(TICKERS_CACHE_KEY, merged, 3 * 60 * 1000);
        return merged;
      });
    } catch (e) {
      console.error('Batch fetch error:', e);
      setFetchError('無法取得自選股最新報價，請稍後重試');
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !stocksKey) return;
    void loadBatchData(stocksKey.split(','), false);
  }, [isAuthenticated, stocksKey, loadBatchData]);

  useScrollRestoration(
    `watchlist:${effectiveFolder?.id || 'default'}`,
    isAuthenticated && !isRefreshing
  );

  return (
    <AppShell activeNav="watchlist" maxWidthClass="max-w-4xl">
      <main className="max-w-4xl mx-auto px-3 sm:px-4 py-5 sm:py-7">
        <header className="mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
              我的台股自選名單
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              多資料夾追蹤自選股最新收盤行情，支援中文股名與 ETF 即時搜尋
            </p>
          </div>
          {isAuthenticated && (
            <div className="flex items-center gap-2 text-xs">
              <Link
                to="/rankings"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-semibold transition-colors"
              >
                <Trophy size={13} />
                <span>看盤後選股榜單</span>
              </Link>
              <Link
                to="/market"
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200/60 dark:border-blue-800/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 font-semibold transition-colors"
              >
                <BarChart3 size={13} />
                <span>大盤多空</span>
              </Link>
            </div>
          )}
        </header>

        {isCheckingAuth ? (
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 p-14 text-center text-gray-400 dark:text-gray-500">
            <span className="inline-block w-8 h-8 border-4 border-gray-200 dark:border-gray-700 border-t-blue-500 rounded-full animate-spin mb-3" />
            <p className="text-sm">確認登入狀態中...</p>
          </div>
        ) : !isAuthenticated ? (
          <>
            <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-2 scrollbar-hide select-none pointer-events-none opacity-75">
              <div className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800/50 whitespace-nowrap shrink-0">
                預設名單
              </div>
              <div className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 whitespace-nowrap shrink-0">
                <Trophy size={15} />
                選股榜單
              </div>
              <div className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 whitespace-nowrap shrink-0">
                <LayoutGrid size={15} />
                分類選股
              </div>
            </div>

            <div className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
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

              <div className="absolute inset-0 flex items-center justify-center p-4 bg-gradient-to-b from-white/30 via-white/45 to-white/60 dark:from-gray-900/35 dark:via-gray-900/50 dark:to-gray-900/65">
                <div className="w-full max-w-md rounded-2xl bg-white/88 dark:bg-gray-800/88 backdrop-blur-md border border-gray-200/80 dark:border-gray-700/80 shadow-xl px-6 py-7 text-center space-y-4">
                  <div className="mx-auto w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <Lock size={22} />
                  </div>

                  <div className="space-y-1.5">
                    <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                      請先登入以瀏覽完整行情與選股資料
                    </h2>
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
            {/* 自選資料夾分頁列 */}
            <div
              ref={tabsScrollRef}
              className="flex items-center gap-2 mb-4 overflow-x-auto pb-2 scrollbar-thin-x"
            >
              {folders.map((folder) => {
                const isActive = effectiveFolder?.id === folder.id;
                return (
                  <div
                    key={folder.id}
                    className={clsx(
                      'group flex items-center rounded-xl border shrink-0 transition-colors',
                      isActive
                        ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/50'
                        : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700 dark:hover:bg-gray-700'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveFolderId(folder.id)}
                      className="px-3.5 py-2 text-sm font-medium whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{folder.name}</span>
                      <span
                        className={clsx(
                          'text-[11px] px-1.5 py-0.5 rounded-full font-semibold',
                          isActive
                            ? 'bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300'
                            : 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400'
                        )}
                      >
                        {folder.stocks.length}
                      </span>
                    </button>

                    {isActive && (
                      <div className="flex items-center gap-0.5 pr-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDialogMode({
                              type: 'rename',
                              folderId: folder.id,
                              currentName: folder.name,
                            })
                          }
                          className="p-1.5 sm:p-1 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer"
                          title="重新命名資料夾"
                        >
                          <Edit2 size={14} />
                        </button>
                        {folders.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDialogMode({
                                type: 'delete',
                                folderId: folder.id,
                                currentName: folder.name,
                              })
                            }
                            className="p-1.5 sm:p-1 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 cursor-pointer"
                            title="刪除資料夾"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setDialogMode({ type: 'create' })}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100 bg-white dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-xl hover:border-gray-400 dark:hover:border-gray-500 transition-colors shrink-0 cursor-pointer"
                title="新增自選資料夾"
              >
                <FolderPlus size={15} />
                <span>新增資料夾</span>
              </button>
            </div>

            {/* 自選清單主卡片 */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-visible">
              <div className="p-3.5 sm:p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 rounded-t-2xl flex gap-2.5 sm:gap-3 items-start">
                <div className="flex-1 min-w-0">
                  <AddStock
                    disabled={false}
                    existingSymbols={currentStocks}
                    onAdd={(sym) => {
                      if (effectiveFolder) {
                        addStockToFolder(effectiveFolder.id, sym);
                      }
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadBatchData(currentStocks, true)}
                  className="px-3 sm:px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300 disabled:opacity-50 shrink-0 cursor-pointer"
                  title="重新整理報價"
                  disabled={isRefreshing || currentStocks.length === 0}
                >
                  <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} />
                  <span className="hidden sm:inline">更新</span>
                </button>
              </div>

              {fetchError && (
                <div className="mx-4 mt-3 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300">
                  <div className="flex items-center gap-2">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{fetchError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadBatchData(currentStocks, true)}
                    className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold shrink-0 cursor-pointer"
                  >
                    重試
                  </button>
                </div>
              )}

              <div className="flex flex-col rounded-b-2xl overflow-hidden">
                {currentStocks.length > 0 ? (
                  currentStocks.map((symbol) => (
                    <StockRow
                      key={`${effectiveFolder?.id || 'default'}-${symbol}`}
                      symbol={symbol}
                      ticker={tickersMap[symbol]}
                      loading={!tickersMap[symbol]}
                      onRemove={(s) => {
                        if (effectiveFolder) {
                          removeStockFromFolder(effectiveFolder.id, s);
                        }
                      }}
                    />
                  ))
                ) : (
                  <div className="p-12 text-center text-gray-400 dark:text-gray-500 space-y-2">
                    <Layout size={44} className="mx-auto opacity-20" />
                    <p className="text-sm font-medium text-gray-600 dark:text-gray-300">
                      「{effectiveFolder?.name || '預設名單'}」目前還沒有自選股
                    </p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">
                      可直接從上方搜尋輸入代號或中文股名加入，或前往「選股榜單」挑選標的收藏。
                    </p>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      <footer className="max-w-4xl mx-auto px-4 py-8 text-center text-gray-400 dark:text-gray-500 text-xs">
        <p>© 2026 StockReview • 資料來源：台灣證券交易所 / Cloud Stock Chooser</p>
      </footer>

      <FolderDialogModal
        mode={dialogMode}
        onClose={() => setDialogMode(null)}
        onConfirmCreate={(name) => createFolder(name)}
        onConfirmRename={(id, name) => renameFolder(id, name)}
        onConfirmDelete={(id) => deleteFolder(id)}
      />
    </AppShell>
  );
};
