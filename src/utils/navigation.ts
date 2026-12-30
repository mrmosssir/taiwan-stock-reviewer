// ==========================================
// 輕量級記憶體頁面快取（返回列表頁時秒開，手動重新整理可強制略過）
// ==========================================
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const pageCacheStore = new Map<string, CacheEntry<unknown>>();
const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000; // 5 分鐘

export function getPageCache<T>(key: string): T | null {
  const entry = pageCacheStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    pageCacheStore.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setPageCache<T>(key: string, data: T, ttlMs = DEFAULT_CACHE_TTL_MS): void {
  pageCacheStore.set(key, {
    data,
    expiresAt: Date.now() + ttlMs,
  });
}

export function clearPageCache(prefix?: string): void {
  if (!prefix) {
    pageCacheStore.clear();
    return;
  }
  for (const key of pageCacheStore.keys()) {
    if (key.startsWith(prefix)) {
      pageCacheStore.delete(key);
    }
  }
}
