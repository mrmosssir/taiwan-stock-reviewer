import { CLOUD_WORKER_BASE, workerFetch } from '../utils/authClient';

export interface MarketDailyRecord {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  tradeValue: number;
  transactionCount?: number;
  change?: number;
  foreignNet: number;
  trustNet: number;
  dealerNet: number;
  totalInstNet: number;
  foreignFuturesOI: number;
  trustFuturesOI?: number;
  dealerFuturesOI?: number;
  totalFuturesOI?: number;
  marginBalance: number;
  marginDiff: number;
  shortBalance: number;
  shortDiff: number;
  ma5?: number;
  ma20?: number;
  ma60?: number;
  rsi14?: number;
  kdK?: number;
  kdD?: number;
  macdHist?: number;
  score: number;
  status: 'bull' | 'consolidation' | 'bear';
  statusText: string;
  summary?: string;
  isIntraday?: boolean;
}

type RawMarketRecord = Record<string, unknown>;

const toOptionalNum = (val: unknown): number | undefined => {
  if (val === undefined || val === null) return undefined;
  return Number(val);
};

export const normalizeMarketRecord = (raw: RawMarketRecord): MarketDailyRecord => {
  const foreignFuturesOI = Number(raw.foreignFuturesOI ?? raw.foreign_futures_oi) || 0;
  const trustFuturesOI = Number(raw.trustFuturesOI ?? raw.trust_futures_oi) || 0;
  const dealerFuturesOI = Number(raw.dealerFuturesOI ?? raw.dealer_futures_oi) || 0;
  const rawTotalOI = raw.totalFuturesOI ?? raw.total_futures_oi;
  const totalFuturesOI =
    rawTotalOI !== undefined && rawTotalOI !== null
      ? Number(rawTotalOI) || 0
      : foreignFuturesOI + trustFuturesOI + dealerFuturesOI;

  const rawStatus = raw.status;
  const status: MarketDailyRecord['status'] =
    rawStatus === 'bull' || rawStatus === 'bear' || rawStatus === 'consolidation'
      ? rawStatus
      : 'consolidation';

  return {
    date: String(raw.date || ''),
    open: Number(raw.open) || 0,
    high: Number(raw.high) || 0,
    low: Number(raw.low) || 0,
    close: Number(raw.close) || 0,
    volume: Number(raw.volume) || 0,
    tradeValue: Number(raw.tradeValue ?? raw.trade_value) || 0,
    change: Number(raw.change) || 0,
    foreignNet: Number(raw.foreignNet ?? raw.foreign_net) || 0,
    trustNet: Number(raw.trustNet ?? raw.trust_net) || 0,
    dealerNet: Number(raw.dealerNet ?? raw.dealer_net) || 0,
    totalInstNet: Number(raw.totalInstNet ?? raw.total_inst_net) || 0,
    foreignFuturesOI,
    trustFuturesOI,
    dealerFuturesOI,
    totalFuturesOI,
    marginBalance: Number(raw.marginBalance ?? raw.margin_balance) || 0,
    marginDiff: Number(raw.marginDiff ?? raw.margin_diff) || 0,
    shortBalance: Number(raw.shortBalance ?? raw.short_balance) || 0,
    shortDiff: Number(raw.shortDiff ?? raw.short_diff) || 0,
    score: Number(raw.score) || 50,
    status,
    statusText: String(raw.statusText || raw.status_text || '區間震盪'),
    summary: String(raw.summary || ''),
    ma5: toOptionalNum(raw.ma5),
    ma20: toOptionalNum(raw.ma20),
    ma60: toOptionalNum(raw.ma60),
    rsi14: toOptionalNum(raw.rsi14),
    kdK: toOptionalNum(raw.kdK),
    kdD: toOptionalNum(raw.kdD),
    macdHist: toOptionalNum(raw.macdHist),
  };
};

export const fetchMarketLatest = async (): Promise<MarketDailyRecord | null> => {
  try {
    const response = await workerFetch(`${CLOUD_WORKER_BASE}/api/market/latest`);
    const result = await response.json();
    if (result.success && result.data) {
      return normalizeMarketRecord(result.data as RawMarketRecord);
    }
    return null;
  } catch (error) {
    console.error('Error fetching latest market data:', error);
    return null;
  }
};

export interface MarketHistoryPage {
  data: MarketDailyRecord[];
  hasMore: boolean;
  total: number;
}

export const fetchMarketHistoryPage = async (
  days: number | string = 480,
  beforeDate?: string
): Promise<MarketHistoryPage> => {
  try {
    const params = new URLSearchParams({ days: String(days) });
    if (beforeDate) {
      params.set('before', beforeDate);
    }
    const response = await workerFetch(
      `${CLOUD_WORKER_BASE}/api/market/history?${params.toString()}`
    );
    const result = await response.json();
    if (result.success && Array.isArray(result.data)) {
      const normalized: MarketDailyRecord[] = (result.data as RawMarketRecord[]).map(
        normalizeMarketRecord
      );
      const filtered = beforeDate ? normalized.filter((r) => r.date < beforeDate) : normalized;
      const requestedLimit =
        days === 'all' ? Number.POSITIVE_INFINITY : Math.max(1, Number(days) || 480);

      // 若遠端 Worker 尚未部署支援 before 參數，導致回傳最新 480 筆而被過濾為空，自動 fallback 以 days=all 取得對應區間
      if (beforeDate && filtered.length === 0 && result.hasMore === undefined) {
        const allRes = await workerFetch(`${CLOUD_WORKER_BASE}/api/market/history?days=all`);
        const allJson = await allRes.json();
        if (allJson.success && Array.isArray(allJson.data)) {
          const allNorm: MarketDailyRecord[] = (allJson.data as RawMarketRecord[]).map(
            normalizeMarketRecord
          );
          const olderAll = allNorm.filter((r) => r.date < beforeDate);
          const limit = typeof days === 'number' ? days : parseInt(String(days), 10) || 480;
          const sliced = olderAll.slice(-limit);
          return {
            data: sliced,
            hasMore: olderAll.length > sliced.length,
            total: allNorm.length,
          };
        }
      }

      const hasMore =
        typeof result.hasMore === 'boolean'
          ? result.hasMore
          : days !== 'all' && filtered.length >= requestedLimit;

      return {
        data: filtered,
        hasMore,
        total: Number(result.total) || filtered.length,
      };
    }
    return { data: [], hasMore: false, total: 0 };
  } catch (error) {
    console.error('Error fetching market history:', error);
    return { data: [], hasMore: false, total: 0 };
  }
};

export const fetchMarketHistory = async (
  days: number | string = 480,
  beforeDate?: string
): Promise<MarketDailyRecord[]> => {
  const page = await fetchMarketHistoryPage(days, beforeDate);
  return page.data;
};
