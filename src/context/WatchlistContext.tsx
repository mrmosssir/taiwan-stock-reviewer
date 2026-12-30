import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { fetchUserWatchlist, saveUserWatchlist } from '../api';

export interface WatchlistFolder {
  id: string;
  name: string;
  stocks: string[];
}

interface WatchlistContextType {
  folders: WatchlistFolder[];
  activeFolderId: string;
  setActiveFolderId: (id: string) => void;
  createFolder: (name: string) => void;
  renameFolder: (id: string, newName: string) => void;
  deleteFolder: (id: string) => void;
  addStockToFolder: (folderId: string, symbol: string) => void;
  removeStockFromFolder: (folderId: string, symbol: string) => void;
  getFoldersContainingStock: (symbol: string) => string[];
  pendingLocalImport: WatchlistFolder[] | null;
  isImportingLocal: boolean;
  confirmLocalImport: () => Promise<void>;
  dismissLocalImport: () => void;
}

const WatchlistContext = createContext<WatchlistContextType | undefined>(undefined);

const LEGACY_FOLDERS_KEY = 'stock_watchlist_folders';
const LEGACY_WATCHLIST_KEY = 'stock_watchlist';
const ACTIVE_FOLDER_KEY = 'stock_watchlist_active_folder';
const DEFAULT_FOLDERS: WatchlistFolder[] = [{ id: 'default', name: '預設名單', stocks: [] }];

function readLegacyLocalFolders(): WatchlistFolder[] | null {
  let candidate: WatchlistFolder[] = [];

  try {
    const saved = localStorage.getItem(LEGACY_FOLDERS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        candidate = parsed
          .filter(
            (f: unknown): f is { id?: unknown; name: string; stocks?: unknown } =>
              Boolean(f) &&
              typeof f === 'object' &&
              typeof (f as { name?: unknown }).name === 'string'
          )
          .map((f, idx: number) => ({
            id: typeof f.id === 'string' && f.id.trim() ? f.id.trim() : `local_${idx}`,
            name: f.name.trim() || '未命名清單',
            stocks: Array.isArray(f.stocks)
              ? Array.from(
                  new Set(
                    f.stocks
                      .map((s: unknown) => String(s || '').trim())
                      .filter(Boolean)
                  )
                )
              : [],
          }));
      }
    }

    if (candidate.length === 0) {
      const oldSaved = localStorage.getItem(LEGACY_WATCHLIST_KEY);
      if (oldSaved) {
        const oldList = JSON.parse(oldSaved);
        if (Array.isArray(oldList) && oldList.length > 0) {
          const cleaned = Array.from(
            new Set(oldList.map((s: unknown) => String(s || '').trim()).filter(Boolean))
          );
          if (cleaned.length > 0) {
            candidate = [{ id: 'default', name: '預設名單', stocks: cleaned }];
          }
        }
      }
    }
  } catch (e) {
    console.error('Failed to parse legacy local watchlist:', e);
    return null;
  }

  if (candidate.length === 0) return null;

  // 只有在「至少有 1 檔股票」或「有自訂資料夾（非只有空的預設名單）」時才視為有效舊資料
  const hasAnyStock = candidate.some((f) => f.stocks.length > 0);
  const hasCustomFolder =
    candidate.length > 1 || (candidate[0] && candidate[0].name.trim() !== '預設名單');

  return hasAnyStock || hasCustomFolder ? candidate : null;
}

function clearLegacyLocalWatchlist(): void {
  try {
    localStorage.removeItem(LEGACY_FOLDERS_KEY);
    localStorage.removeItem(LEGACY_WATCHLIST_KEY);
  } catch {
    // 忽略儲存空間錯誤
  }
}

export const WatchlistProvider = ({ children }: { children: ReactNode }) => {
  const { user, isAuthenticated } = useAuth();

  const [folders, setFolders] = useState<WatchlistFolder[]>(DEFAULT_FOLDERS);
  const [activeFolderId, setActiveFolderId] = useState<string>(() => {
    return localStorage.getItem(ACTIVE_FOLDER_KEY) || 'default';
  });
  const [pendingLocalImport, setPendingLocalImport] = useState<WatchlistFolder[] | null>(null);
  const [isImportingLocal, setIsImportingLocal] = useState(false);

  const syncedUserIdRef = useRef<string | null>(null);
  const skipNextSaveRef = useRef<boolean>(false);

  // 登入後從雲端載入該帳號的自選股，並檢查這台電腦是否有未登入遺留的本機清單
  useEffect(() => {
    if (!isAuthenticated || !user) {
      syncedUserIdRef.current = null;
      setPendingLocalImport(null);
      setFolders(DEFAULT_FOLDERS);
      return;
    }
    if (syncedUserIdRef.current === user.id) return;

    let cancelled = false;
    (async () => {
      const cloud = await fetchUserWatchlist();
      if (cancelled || !cloud) return;

      syncedUserIdRef.current = user.id;

      const nextFolders =
        cloud.hasSavedData && cloud.folders.length > 0 ? cloud.folders : DEFAULT_FOLDERS;
      const nextActive = cloud.hasSavedData
        ? cloud.activeFolderId || nextFolders[0].id
        : 'default';

      skipNextSaveRef.current = true;
      setFolders(nextFolders);
      setActiveFolderId(nextActive);

      // 檢查是否有未登入時的本機自選股紀錄
      const legacyLocal = readLegacyLocalFolders();
      if (legacyLocal) {
        setPendingLocalImport(legacyLocal);
      } else {
        // 清理只剩空殼的舊 key
        clearLegacyLocalWatchlist();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user]);

  // 僅記錄當前選中頁籤至 localStorage，並於登入狀態下 debounce 寫回雲端 D1（不再回寫未登入舊 key）
  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_FOLDER_KEY, activeFolderId);
    } catch {
      // 忽略錯誤
    }

    if (!isAuthenticated || !user || syncedUserIdRef.current !== user.id) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    const timer = setTimeout(() => {
      saveUserWatchlist(folders, activeFolderId);
    }, 400);

    return () => clearTimeout(timer);
  }, [folders, activeFolderId, isAuthenticated, user]);

  const confirmLocalImport = useCallback(async () => {
    if (!pendingLocalImport || pendingLocalImport.length === 0) {
      clearLegacyLocalWatchlist();
      setPendingLocalImport(null);
      return;
    }

    setIsImportingLocal(true);
    try {
      const merged: WatchlistFolder[] = folders.map((f) => ({
        ...f,
        stocks: [...f.stocks],
      }));
      const usedIds = new Set(merged.map((f) => f.id));

      pendingLocalImport.forEach((localFolder, idx) => {
        const normalizedName = localFolder.name.trim() || '未命名清單';
        const existing = merged.find((f) => f.name.trim() === normalizedName);

        if (existing) {
          // 同名清單：直接將本機個股合併至帳號既有清單並去重
          const existingSet = new Set(existing.stocks);
          for (const sym of localFolder.stocks) {
            if (!existingSet.has(sym)) {
              existing.stocks.push(sym);
              existingSet.add(sym);
            }
          }
        } else {
          // 新清單名稱：新增為獨立資料夾（避免 id 衝突）
          let newId = localFolder.id;
          if (!newId || usedIds.has(newId)) {
            newId = `folder_${Date.now()}_${idx}`;
          }
          usedIds.add(newId);
          merged.push({
            id: newId,
            name: normalizedName,
            stocks: Array.from(new Set(localFolder.stocks)),
          });
        }
      });

      const ok = await saveUserWatchlist(merged, activeFolderId);
      if (ok) {
        skipNextSaveRef.current = true;
        setFolders(merged);
        clearLegacyLocalWatchlist();
        setPendingLocalImport(null);
      }
    } finally {
      setIsImportingLocal(false);
    }
  }, [pendingLocalImport, folders, activeFolderId]);

  const dismissLocalImport = useCallback(() => {
    clearLegacyLocalWatchlist();
    setPendingLocalImport(null);
  }, []);

  const createFolder = (name: string) => {
    const newId = `folder_${Date.now()}`;
    setFolders((prev) => [...prev, { id: newId, name, stocks: [] }]);
    setActiveFolderId(newId);
  };

  const renameFolder = (id: string, newName: string) => {
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, name: newName } : f)));
  };

  const deleteFolder = (id: string) => {
    if (folders.length <= 1) return;

    setFolders((prev) => {
      const newFolders = prev.filter((f) => f.id !== id);
      if (activeFolderId === id && newFolders.length > 0) {
        setActiveFolderId(newFolders[0].id);
      }
      return newFolders;
    });
  };

  const addStockToFolder = (folderId: string, symbol: string) => {
    setFolders((prev) =>
      prev.map((f) => {
        if (f.id === folderId) {
          if (!f.stocks.includes(symbol)) {
            return { ...f, stocks: [symbol, ...f.stocks] };
          }
        }
        return f;
      })
    );
  };

  const removeStockFromFolder = (folderId: string, symbol: string) => {
    setFolders((prev) =>
      prev.map((f) => {
        if (f.id === folderId) {
          return { ...f, stocks: f.stocks.filter((s) => s !== symbol) };
        }
        return f;
      })
    );
  };

  const getFoldersContainingStock = (symbol: string) => {
    return folders.filter((f) => f.stocks.includes(symbol)).map((f) => f.id);
  };

  return (
    <WatchlistContext.Provider
      value={{
        folders,
        activeFolderId,
        setActiveFolderId,
        createFolder,
        renameFolder,
        deleteFolder,
        addStockToFolder,
        removeStockFromFolder,
        getFoldersContainingStock,
        pendingLocalImport,
        isImportingLocal,
        confirmLocalImport,
        dismissLocalImport,
      }}
    >
      {children}
    </WatchlistContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useWatchlist = () => {
  const context = useContext(WatchlistContext);
  if (context === undefined) {
    throw new Error('useWatchlist must be used within a WatchlistProvider');
  }
  return context;
};
