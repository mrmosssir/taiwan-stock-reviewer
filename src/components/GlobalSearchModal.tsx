import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, Star, ArrowRight } from 'lucide-react';
import {
  loadStockDirectory,
  searchStockDirectory,
  type StockDirectoryItem,
} from '../utils/stockDirectory';
import { fetchTicker } from '../api';
import { useWatchlist } from '../context/WatchlistContext';
import { useAuth } from '../context/AuthContext';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { folders, activeFolderId, addStockToFolder, removeStockFromFolder, getFoldersContainingStock } =
    useWatchlist();

  const [query, setQuery] = useState('');
  const [directory, setDirectory] = useState<StockDirectoryItem[]>([]);
  const [isLoadingDir, setIsLoadingDir] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [fallbackError, setFallbackError] = useState<string | null>(null);
  const [isDirectChecking, setIsDirectChecking] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIdx(0);
    setFallbackError(null);
    setTimeout(() => inputRef.current?.focus(), 30);

    if (isAuthenticated && directory.length === 0) {
      setIsLoadingDir(true);
      loadStockDirectory()
        .then((list) => setDirectory(list))
        .finally(() => setIsLoadingDir(false));
    }
  }, [isOpen, isAuthenticated, directory.length]);

  const results = useMemo(() => searchStockDirectory(directory, query, 12), [directory, query]);

  useEffect(() => {
    setActiveIdx(0);
    setFallbackError(null);
  }, [query]);

  if (!isOpen) return null;

  const targetFolderId = folders.some((f) => f.id === activeFolderId)
    ? activeFolderId
    : folders[0]?.id || 'default';

  const handleSelectSymbol = (symbol: string) => {
    onClose();
    navigate(`/stock/${symbol}`);
  };

  const handleDirectLookup = async () => {
    const trimmed = query.trim().toUpperCase();
    if (!trimmed) return;
    if (results.length > 0) {
      handleSelectSymbol(results[Math.min(activeIdx, results.length - 1)].symbol);
      return;
    }

    if (!/^[0-9A-Z]{4,6}$/.test(trimmed)) {
      setFallbackError('找不到相符個股，請輸入股票代號（如 2330、0050）或中文股名');
      return;
    }

    setIsDirectChecking(true);
    setFallbackError(null);
    try {
      const ticker = await fetchTicker(trimmed);
      if (ticker && ticker.name) {
        handleSelectSymbol(trimmed);
      } else {
        setFallbackError(`找不到股票代號 ${trimmed} 的資料`);
      }
    } catch {
      setFallbackError('查詢失敗，請稍後再試');
    } finally {
      setIsDirectChecking(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) setActiveIdx((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) setActiveIdx((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void handleDirectLookup();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-12 sm:pt-20 px-3 sm:px-4 bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-gray-100 dark:border-gray-700">
          <Search size={18} className="text-gray-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="輸入股票代號、ETF 或中文股名（如 2330、台積電、0050）"
            className="flex-1 bg-transparent text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              aria-label="清除搜尋"
            >
              <X size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 rounded-md bg-gray-100 dark:bg-gray-700 text-[11px] font-medium text-gray-500 dark:text-gray-300 cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-gray-100 dark:divide-gray-700/70">
          {isLoadingDir && directory.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-400">載入全市場股票目錄中...</div>
          ) : query.trim() === '' ? (
            <div className="p-6 text-center text-xs text-gray-400 dark:text-gray-500 space-y-1">
              <p>支援搜尋台股上市櫃代號、ETF 與中文股名（共 {directory.length.toLocaleString()} 檔）</p>
              <p className="text-[11px]">提示：可用 ↑ / ↓ 選擇，Enter 前往個股詳情，點星號快速收藏</p>
            </div>
          ) : results.length > 0 ? (
            results.map((item, idx) => {
              const inFolders = getFoldersContainingStock(item.symbol);
              const isStarred = inFolders.length > 0;
              return (
                <div
                  key={item.symbol}
                  onMouseEnter={() => setActiveIdx(idx)}
                  className={`flex items-center justify-between gap-2 px-4 py-2.5 transition-colors ${
                    idx === activeIdx
                      ? 'bg-blue-50/80 dark:bg-blue-950/40'
                      : 'hover:bg-gray-50 dark:hover:bg-gray-700/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSymbol(item.symbol)}
                    className="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                  >
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 shrink-0">
                      TW
                    </span>
                    <span className="font-mono font-bold text-sm text-gray-900 dark:text-white shrink-0">
                      {item.symbol}
                    </span>
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-200 truncate">
                      {item.name}
                    </span>
                    {item.industry && (
                      <span className="text-[11px] text-gray-400 dark:text-gray-500 truncate hidden sm:inline">
                        {item.industry}
                      </span>
                    )}
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isStarred) {
                          inFolders.forEach((fid) => removeStockFromFolder(fid, item.symbol));
                        } else {
                          addStockToFolder(targetFolderId, item.symbol);
                        }
                      }}
                      title={isStarred ? '移出自選股' : '加入目前自選資料夾'}
                      className="p-1.5 rounded-lg hover:bg-gray-200/70 dark:hover:bg-gray-700 transition-colors cursor-pointer"
                    >
                      <Star
                        size={16}
                        className={
                          isStarred
                            ? 'fill-yellow-400 text-yellow-400'
                            : 'text-gray-400 dark:text-gray-500'
                        }
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectSymbol(item.symbol)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                      aria-label={`前往 ${item.symbol}`}
                    >
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-6 text-center space-y-2">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {fallbackError || `找不到包含「${query.trim()}」的個股`}
              </p>
              {/^[0-9A-Za-z]{4,6}$/.test(query.trim()) && (
                <button
                  type="button"
                  disabled={isDirectChecking}
                  onClick={() => void handleDirectLookup()}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isDirectChecking ? '查詢中...' : `直接嘗試查詢 ${query.trim().toUpperCase()}`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
