import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * 智慧返回上一頁 Hook：
 * - 若站內瀏覽歷史存在 (window.history.state.idx > 0)，呼叫 navigate(-1) 與瀏覽器上一頁完全一致
 * - 若為外部連結直接進入（無站內上一頁），則安全導向 fallbackUrl，避免將使用者踢出網站
 */
export function useSmartBack(fallbackUrl = '/') {
  const navigate = useNavigate();

  return useCallback(() => {
    const historyIdx =
      typeof window !== 'undefined' &&
      window.history.state &&
      typeof window.history.state.idx === 'number'
        ? window.history.state.idx
        : 0;

    if (historyIdx > 0) {
      navigate(-1);
    } else {
      navigate(fallbackUrl, { replace: true });
    }
  }, [navigate, fallbackUrl]);
}

/**
 * 頁面捲動位置記憶與還原 Hook：
 * - 捲動時以 rAF 節流記錄 scrollY 至 sessionStorage
 * - 當頁面重新掛載且資料準備完成 (isReady = true) 時，自動還原至原本捲動位置
 */
export function useScrollRestoration(storageKey: string, isReady: boolean) {
  const restoredKeyRef = useRef<string | null>(null);
  const fullKey = `scroll_pos:${storageKey}`;

  useEffect(() => {
    let rafId: number | null = null;

    const saveScroll = () => {
      try {
        sessionStorage.setItem(fullKey, String(window.scrollY));
      } catch {
        // 忽略無痕模式或儲存空間限制錯誤
      }
    };

    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        saveScroll();
        rafId = null;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
      saveScroll();
    };
  }, [fullKey]);

  useEffect(() => {
    if (!isReady || restoredKeyRef.current === fullKey) return;
    restoredKeyRef.current = fullKey;

    try {
      const saved = sessionStorage.getItem(fullKey);
      if (!saved) return;
      const y = Number(saved);
      if (Number.isFinite(y) && y > 0) {
        requestAnimationFrame(() => {
          window.scrollTo({ top: y, behavior: 'auto' });
        });
      }
    } catch {
      // 忽略錯誤
    }
  }, [fullKey, isReady]);
}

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
