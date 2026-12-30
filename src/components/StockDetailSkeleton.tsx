import React from 'react';
import { ArrowLeft, TrendingUp } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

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

export const StockDetailSkeleton: React.FC<{ symbol?: string; onBack: () => void }> = ({
  symbol,
  onBack,
}) => (
  <div className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 pb-20 transition-colors duration-200">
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

      <div className="bg-white dark:bg-gray-800 p-2.5 sm:p-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-6 sm:mb-8">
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

        <div className="relative h-[380px] sm:h-[500px] rounded-xl bg-gray-50/70 dark:bg-gray-900/40 border border-gray-100/90 dark:border-gray-700/50 overflow-hidden flex flex-col justify-between p-4 sm:p-6">
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between py-8 px-4 opacity-50 dark:opacity-35">
            {[0, 1, 2, 3, 4].map((line) => (
              <div key={line} className="w-full border-t border-dashed border-gray-200 dark:border-gray-700" />
            ))}
          </div>

          <div className="relative flex-1 flex items-end justify-around gap-1.5 sm:gap-3 px-2 sm:px-6 pb-4">
            {SKELETON_CANDLES.map((c, idx) => (
              <div
                key={idx}
                className="relative flex-1 max-w-[18px] h-full animate-pulse"
                style={{ animationDelay: `${idx * 65}ms` }}
              >
                <div
                  className={`absolute left-1/2 -translate-x-1/2 w-[2px] rounded-full ${
                    c.up ? 'bg-red-300/50 dark:bg-red-500/25' : 'bg-emerald-300/50 dark:bg-emerald-500/25'
                  }`}
                  style={{ bottom: `${c.wickBottom}%`, height: `${c.wickHeight}%` }}
                />
                <div
                  className={`absolute inset-x-0.5 rounded-[3px] ${
                    c.up ? 'bg-red-300/60 dark:bg-red-500/30' : 'bg-emerald-300/60 dark:bg-emerald-500/30'
                  }`}
                  style={{ bottom: `${c.bottom}%`, height: `${c.height}%` }}
                />
              </div>
            ))}
          </div>

          <div className="relative h-16 sm:h-20 border-t border-gray-200/70 dark:border-gray-700/60 pt-2 flex items-end justify-around gap-1.5 sm:gap-3 px-2 sm:px-6">
            {SKELETON_VOLUMES.map((h, idx) => (
              <div
                key={idx}
                className="flex-1 max-w-[18px] rounded-t-sm bg-gray-200/80 dark:bg-gray-700/50 animate-pulse"
                style={{ height: `${h}%`, animationDelay: `${idx * 65}ms` }}
              />
            ))}
          </div>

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
                  同步歷史 K 線與基本資料...
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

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
