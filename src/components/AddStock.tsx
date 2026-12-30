import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Plus, ArrowRight, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { fetchTicker } from '../api';
import {
  loadStockDirectory,
  searchStockDirectory,
  type StockDirectoryItem,
} from '../utils/stockDirectory';

interface AddStockProps {
  onAdd?: (symbol: string) => void;
  disabled?: boolean;
  existingSymbols?: string[];
}

export const AddStock: React.FC<AddStockProps> = ({
  onAdd,
  disabled,
  existingSymbols = [],
}) => {
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [directory, setDirectory] = useState<StockDirectoryItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();

  const existingSet = useMemo(() => new Set(existingSymbols), [existingSymbols]);

  useEffect(() => {
    if (disabled) return;
    void loadStockDirectory().then((list) => setDirectory(list));
  }, [disabled]);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  const suggestions = useMemo(
    () => searchStockDirectory(directory, query, 10),
    [directory, query]
  );

  useEffect(() => {
    setActiveIdx(0);
    setErrorMsg(null);
  }, [query]);

  const handleGoToStock = (sym: string) => {
    setIsOpen(false);
    setQuery('');
    navigate(`/stock/${sym}`);
  };

  const handleQuickAdd = (sym: string) => {
    if (onAdd) {
      onAdd(sym);
      setQuery('');
      setIsOpen(false);
    } else {
      handleGoToStock(sym);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = query.trim().toUpperCase();
    if (!target) return;

    if (suggestions.length > 0) {
      const picked = suggestions[Math.min(activeIdx, suggestions.length - 1)];
      handleGoToStock(picked.symbol);
      return;
    }

    if (!/^[0-9A-Z]{4,6}$/.test(target)) {
      setErrorMsg('找不到相符個股，請輸入代號（如 2330、0050）或中文股名');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    try {
      const ticker = await fetchTicker(target);
      if (ticker && ticker.name) {
        handleGoToStock(target);
      } else {
        setErrorMsg(`找不到股票代號 ${target} 的資料`);
      }
    } catch {
      setErrorMsg('搜尋發生錯誤，請稍後再試');
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleSubmit} className="flex gap-2 w-full">
        <div className="relative flex-1">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500"
            size={18}
          />
          <input
            type="text"
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder="搜尋代號、ETF 或股名（如 2330、台積電、0050）"
            disabled={disabled || isLoading}
            className="w-full pl-10 pr-8 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-50 dark:disabled:bg-gray-800 disabled:cursor-not-allowed transition-all"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setErrorMsg(null);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              aria-label="清除搜尋文字"
            >
              <X size={15} />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={disabled || !query.trim() || isLoading}
          className="flex items-center justify-center min-w-[80px] sm:min-w-[96px] gap-1.5 px-4 sm:px-5 py-2 bg-gray-900 dark:bg-gray-700 text-white text-sm font-medium rounded-lg hover:bg-black dark:hover:bg-gray-600 transition-colors disabled:bg-gray-300 dark:disabled:bg-gray-800 dark:disabled:text-gray-500 cursor-pointer"
        >
          {isLoading ? (
            <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
          ) : (
            <>
              <Search size={16} />
              <span>搜尋</span>
            </>
          )}
        </button>
      </form>

      {errorMsg && (
        <p className="mt-1.5 text-xs text-red-500 dark:text-red-400">{errorMsg}</p>
      )}

      {isOpen && query.trim().length > 0 && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 mt-1.5 z-30 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-xl overflow-hidden max-h-72 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-700/70">
          {suggestions.map((item, idx) => {
            const alreadyIn = existingSet.has(item.symbol);
            return (
              <div
                key={item.symbol}
                onMouseEnter={() => setActiveIdx(idx)}
                className={`flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm transition-colors ${
                  idx === activeIdx
                    ? 'bg-blue-50/80 dark:bg-blue-950/40'
                    : 'hover:bg-gray-50 dark:hover:bg-gray-700/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleGoToStock(item.symbol)}
                  className="flex-1 flex items-center gap-2 text-left min-w-0 cursor-pointer"
                >
                  <span className="font-mono font-bold text-gray-900 dark:text-white shrink-0">
                    {item.symbol}
                  </span>
                  <span className="font-medium text-gray-700 dark:text-gray-200 truncate">
                    {item.name}
                  </span>
                  {item.industry && (
                    <span className="text-xs text-gray-400 dark:text-gray-500 truncate hidden sm:inline">
                      {item.industry}
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onAdd && (
                    <button
                      type="button"
                      disabled={alreadyIn}
                      onClick={() => handleQuickAdd(item.symbol)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                        alreadyIn
                          ? 'bg-gray-100 dark:bg-gray-700 text-gray-400 cursor-default'
                          : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                      }`}
                    >
                      <Plus size={12} />
                      <span>{alreadyIn ? '已在清單' : '加入'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleGoToStock(item.symbol)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                    title="前往個股詳情"
                  >
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
