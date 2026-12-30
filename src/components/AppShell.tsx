import React, { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LineChart,
  Star,
  Trophy,
  LayoutGrid,
  BarChart3,
  Search,
  LogIn,
  LogOut,
} from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import { GlobalSearchModal } from './GlobalSearchModal';
import { useAuth } from '../context/AuthContext';
import clsx from 'clsx';

export type PrimaryNavKey = 'watchlist' | 'rankings' | 'industries' | 'market';

interface AppShellProps {
  activeNav: PrimaryNavKey;
  maxWidthClass?: string;
  headerRightExtra?: ReactNode;
  children: ReactNode;
}

const NAV_ITEMS: { key: PrimaryNavKey; label: string; shortLabel: string; to: string; icon: typeof Star }[] = [
  { key: 'watchlist', label: '自選股', shortLabel: '自選股', to: '/', icon: Star },
  { key: 'rankings', label: '選股榜單', shortLabel: '榜單', to: '/rankings', icon: Trophy },
  { key: 'industries', label: '分類選股', shortLabel: '分類', to: '/industries', icon: LayoutGrid },
  { key: 'market', label: '大盤總覽', shortLabel: '大盤', to: '/market', icon: BarChart3 },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeNav,
  maxWidthClass = 'max-w-5xl',
  headerRightExtra,
  children,
}) => {
  const { user, isAuthenticated, isCheckingAuth, openLoginModal, logout } = useAuth();
  const location = useLocation();
  const [searchOpenedPath, setSearchOpenedPath] = useState<string | null>(null);
  const searchOpen = searchOpenedPath === location.pathname;

  // 支援桌機 Cmd/Ctrl + K 快速開啟全域搜尋
  useEffect(() => {
    if (!isAuthenticated) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpenedPath((prev) => (prev === location.pathname ? null : location.pathname));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthenticated, location.pathname]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 font-sans transition-colors duration-200 pb-20 sm:pb-12">
      {/* 共用頂部導覽列（桌機：Logo + 主分頁 + 搜尋 + 工具；手機：精簡 Header，主分頁改置底） */}
      <nav className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-xs border-b border-gray-200 dark:border-gray-700 sticky top-0 z-20">
        <div className={`${maxWidthClass} mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2`}>
          {/* 左側：品牌 Logo + 桌機主導覽 */}
          <div className="flex items-center gap-3 sm:gap-5 min-w-0">
            <Link
              to="/"
              className="flex items-center gap-1.5 sm:gap-2 text-blue-600 dark:text-blue-400 shrink-0"
            >
              <LineChart size={22} strokeWidth={2.5} className="shrink-0 sm:w-6 sm:h-6" />
              <span className="text-base sm:text-lg font-bold tracking-tight text-gray-900 dark:text-white">
                StockReview
              </span>
            </Link>

            {isAuthenticated && (
              <div className="hidden sm:flex items-center gap-1 bg-gray-100/90 dark:bg-gray-700/60 p-1 rounded-xl">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.key;
                  return (
                    <Link
                      key={item.key}
                      to={item.to}
                      className={clsx(
                        'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap',
                        isActive
                          ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-xs'
                          : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                      )}
                    >
                      <Icon size={14} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* 右側：搜尋、頁面客製控制、主題與帳號 */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => setSearchOpenedPath(location.pathname)}
                title="全域搜尋股票 (⌘K / Ctrl+K)"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/60 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-gray-300 dark:hover:border-gray-600 transition-colors text-xs cursor-pointer"
              >
                <Search size={14} />
                <span className="hidden md:inline">搜尋代號/股名</span>
                <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 text-gray-400">
                  ⌘K
                </kbd>
              </button>
            )}

            {headerRightExtra}

            <ThemeToggle />

            {isAuthenticated && user ? (
              <div className="flex items-center gap-1.5">
                <span className="hidden lg:inline-flex items-center px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-700/70 text-xs font-medium text-gray-700 dark:text-gray-200 max-w-[96px] truncate">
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
          </div>
        </div>
      </nav>

      {/* 主內容區 */}
      {children}

      {/* 手機版底部固定導覽列（Bottom Tab Bar） */}
      {isAuthenticated && (
        <div
          className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-gray-800/95 backdrop-blur-md border-t border-gray-200 dark:border-gray-700"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="grid grid-cols-4 h-14">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.key;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  className={clsx(
                    'flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors',
                    isActive
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                  )}
                >
                  <Icon size={18} strokeWidth={isActive ? 2.4 : 2} />
                  <span>{item.shortLabel}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* 全域搜尋彈窗 */}
      <GlobalSearchModal isOpen={searchOpen} onClose={() => setSearchOpenedPath(null)} />
    </div>
  );
};
