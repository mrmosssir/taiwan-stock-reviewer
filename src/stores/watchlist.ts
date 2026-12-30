import { ref, watch } from 'vue';
import { acceptHMRUpdate, defineStore } from 'pinia';
import { useAuthStore } from './auth';
import { fetchUserWatchlist, saveUserWatchlist } from '../api';

export interface WatchlistFolder {
  id: string;
  name: string;
  stocks: string[];
}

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
                  new Set(f.stocks.map((s: unknown) => String(s || '').trim()).filter(Boolean))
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

export const useWatchlistStore = defineStore('watchlist', () => {
  const authStore = useAuthStore();

  const folders = ref<WatchlistFolder[]>(DEFAULT_FOLDERS.map((f) => ({ ...f, stocks: [] })));
  const activeFolderId = ref<string>(
    (typeof localStorage !== 'undefined' && localStorage.getItem(ACTIVE_FOLDER_KEY)) || 'default'
  );
  const pendingLocalImport = ref<WatchlistFolder[] | null>(null);
  const isImportingLocal = ref<boolean>(false);

  let syncedUserId: string | null = null;
  let skipNextSave = false;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let fetchSeq = 0;

  // 登入後從雲端載入該帳號的自選股，並檢查這台電腦是否有未登入遺留的本機清單
  watch(
    () => [authStore.isAuthenticated, authStore.user?.id] as const,
    ([isAuth, userId]) => {
      if (!isAuth || !userId) {
        syncedUserId = null;
        pendingLocalImport.value = null;
        folders.value = DEFAULT_FOLDERS.map((f) => ({ ...f, stocks: [] }));
        return;
      }
      if (syncedUserId === userId) return;

      const mySeq = ++fetchSeq;
      void (async () => {
        const cloud = await fetchUserWatchlist();
        if (mySeq !== fetchSeq || !cloud) return;

        syncedUserId = userId;
        const nextFolders =
          cloud.hasSavedData && cloud.folders.length > 0
            ? cloud.folders
            : DEFAULT_FOLDERS.map((f) => ({ ...f, stocks: [] }));
        const nextActive = cloud.hasSavedData
          ? cloud.activeFolderId || nextFolders[0].id
          : 'default';

        skipNextSave = true;
        folders.value = nextFolders;
        activeFolderId.value = nextActive;

        const legacyLocal = readLegacyLocalFolders();
        if (legacyLocal) {
          pendingLocalImport.value = legacyLocal;
        } else {
          clearLegacyLocalWatchlist();
        }
      })();
    },
    { immediate: true }
  );

  // 記錄當前選中頁籤至 localStorage，並於登入狀態下 debounce 寫回雲端 D1
  watch(
    [folders, activeFolderId],
    () => {
      try {
        localStorage.setItem(ACTIVE_FOLDER_KEY, activeFolderId.value);
      } catch {
        // 忽略錯誤
      }

      if (!authStore.isAuthenticated || !authStore.user || syncedUserId !== authStore.user.id) {
        return;
      }
      if (skipNextSave) {
        skipNextSave = false;
        return;
      }

      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        void saveUserWatchlist(folders.value, activeFolderId.value);
      }, 400);
    },
    { deep: true }
  );

  const setActiveFolderId = (id: string) => {
    activeFolderId.value = id;
  };

  const confirmLocalImport = async () => {
    if (!pendingLocalImport.value || pendingLocalImport.value.length === 0) {
      clearLegacyLocalWatchlist();
      pendingLocalImport.value = null;
      return;
    }

    isImportingLocal.value = true;
    try {
      const merged: WatchlistFolder[] = folders.value.map((f) => ({
        ...f,
        stocks: [...f.stocks],
      }));
      const usedIds = new Set(merged.map((f) => f.id));

      pendingLocalImport.value.forEach((localFolder, idx) => {
        const normalizedName = localFolder.name.trim() || '未命名清單';
        const existing = merged.find((f) => f.name.trim() === normalizedName);

        if (existing) {
          const existingSet = new Set(existing.stocks);
          for (const sym of localFolder.stocks) {
            if (!existingSet.has(sym)) {
              existing.stocks.push(sym);
              existingSet.add(sym);
            }
          }
        } else {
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

      const ok = await saveUserWatchlist(merged, activeFolderId.value);
      if (ok) {
        skipNextSave = true;
        folders.value = merged;
        clearLegacyLocalWatchlist();
        pendingLocalImport.value = null;
      }
    } finally {
      isImportingLocal.value = false;
    }
  };

  const dismissLocalImport = () => {
    clearLegacyLocalWatchlist();
    pendingLocalImport.value = null;
  };

  const createFolder = (name: string) => {
    const newId = `folder_${Date.now()}`;
    folders.value = [...folders.value, { id: newId, name, stocks: [] }];
    activeFolderId.value = newId;
  };

  const renameFolder = (id: string, newName: string) => {
    folders.value = folders.value.map((f) => (f.id === id ? { ...f, name: newName } : f));
  };

  const deleteFolder = (id: string) => {
    if (folders.value.length <= 1) return;
    const nextFolders = folders.value.filter((f) => f.id !== id);
    folders.value = nextFolders;
    if (activeFolderId.value === id && nextFolders.length > 0) {
      activeFolderId.value = nextFolders[0].id;
    }
  };

  const addStockToFolder = (folderId: string, symbol: string) => {
    folders.value = folders.value.map((f) => {
      if (f.id === folderId && !f.stocks.includes(symbol)) {
        return { ...f, stocks: [symbol, ...f.stocks] };
      }
      return f;
    });
  };

  const removeStockFromFolder = (folderId: string, symbol: string) => {
    folders.value = folders.value.map((f) => {
      if (f.id === folderId) {
        return { ...f, stocks: f.stocks.filter((s) => s !== symbol) };
      }
      return f;
    });
  };

  const getFoldersContainingStock = (symbol: string): string[] => {
    return folders.value.filter((f) => f.stocks.includes(symbol)).map((f) => f.id);
  };

  return {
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
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useWatchlistStore, import.meta.hot));
}
