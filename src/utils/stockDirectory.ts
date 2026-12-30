/**
 * 全市場個股目錄快取與即時模糊搜尋（支援代號、ETF、中文股名、產業關鍵字）
 */
import { CLOUD_WORKER_BASE, workerFetch } from './authClient';

export interface StockDirectoryItem {
  symbol: string;
  name: string;
  industry: string;
  type: string;
}

const STORAGE_KEY = 'stock_review_directory_v1';
const DIRECTORY_TTL_MS = 24 * 60 * 60 * 1000; // 1 天

let memoryCache: StockDirectoryItem[] | null = null;
let memoryFetchedAt = 0;
let inflightPromise: Promise<StockDirectoryItem[]> | null = null;

function readStorageCache(): StockDirectoryItem[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { fetchedAt?: number; data?: StockDirectoryItem[] };
    if (
      parsed &&
      typeof parsed.fetchedAt === 'number' &&
      Date.now() - parsed.fetchedAt < DIRECTORY_TTL_MS &&
      Array.isArray(parsed.data) &&
      parsed.data.length > 0
    ) {
      return parsed.data;
    }
  } catch {
    // 忽略 storage 解析錯誤
  }
  return null;
}

function writeStorageCache(data: StockDirectoryItem[]): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ fetchedAt: Date.now(), data })
    );
  } catch {
    // 忽略 storage 空間不足
  }
}

export function clearStockDirectoryCache(): void {
  memoryCache = null;
  memoryFetchedAt = 0;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略錯誤
  }
}

export async function loadStockDirectory(forceRefresh = false): Promise<StockDirectoryItem[]> {
  if (!forceRefresh && memoryCache && Date.now() - memoryFetchedAt < DIRECTORY_TTL_MS) {
    return memoryCache;
  }
  if (!forceRefresh) {
    const stored = readStorageCache();
    if (stored) {
      memoryCache = stored;
      memoryFetchedAt = Date.now();
      return stored;
    }
  }

  if (inflightPromise) return inflightPromise;

  inflightPromise = (async () => {
    try {
      const res = await workerFetch(`${CLOUD_WORKER_BASE}/api/stock-directory`);
      if (!res.ok) return memoryCache || [];
      const json = (await res.json()) as { success?: boolean; data?: StockDirectoryItem[] };
      if (json?.success && Array.isArray(json.data)) {
        memoryCache = json.data;
        memoryFetchedAt = Date.now();
        writeStorageCache(json.data);
        return json.data;
      }
      return memoryCache || [];
    } catch {
      return memoryCache || [];
    } finally {
      inflightPromise = null;
    }
  })();

  return inflightPromise;
}

/**
 * 依相關性排序回傳模糊搜尋結果：
 * 1. 完全符合代號或股名
 * 2. 代號前綴符合
 * 3. 股名前綴符合
 * 4. 代號/股名子字串符合
 * 5. 產業名稱包含關鍵字
 */
export function searchStockDirectory(
  items: StockDirectoryItem[],
  rawQuery: string,
  limit = 12
): StockDirectoryItem[] {
  const q = rawQuery.trim().toUpperCase();
  if (!q) return [];

  const scored: { item: StockDirectoryItem; rank: number }[] = [];

  for (const item of items) {
    const sym = item.symbol.toUpperCase();
    const name = item.name.toUpperCase();
    const ind = item.industry.toUpperCase();

    let rank = 99;
    if (sym === q || name === q) rank = 0;
    else if (sym.startsWith(q)) rank = 1;
    else if (name.startsWith(q)) rank = 2;
    else if (sym.includes(q)) rank = 3;
    else if (name.includes(q)) rank = 4;
    else if (ind.includes(q)) rank = 5;

    if (rank < 99) {
      scored.push({ item, rank });
    }
  }

  scored.sort((a, b) => a.rank - b.rank || a.item.symbol.localeCompare(b.item.symbol));
  return scored.slice(0, limit).map((s) => s.item);
}
