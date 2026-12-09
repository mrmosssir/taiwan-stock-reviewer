import axios from 'axios';
import {
  CLOUD_WORKER_BASE,
  getAuthToken,
  notifyAuthInvalid,
  workerFetch,
} from './utils/authClient';

// 為指向 cloud-stock-chooser Worker 的 axios 請求自動附加 Bearer Token 與 401 後踢前攔截
axios.interceptors.request.use((config) => {
  const url = String(config.url || '');
  if (url.startsWith(CLOUD_WORKER_BASE)) {
    const token = getAuthToken();
    if (token) {
      config.headers = config.headers || {};
      (config.headers as any).Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

axios.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = String(error?.config?.url || '');
    if (url.startsWith(CLOUD_WORKER_BASE) && error?.response?.status === 401 && getAuthToken()) {
      const body = error.response.data;
      notifyAuthInvalid({
        code: body?.code,
        message: body?.error || '登入階段已失效，請重新登入',
      });
    }
    return Promise.reject(error);
  }
);

const CLOUD_API_URL = `${CLOUD_WORKER_BASE}/api/stock-history`;
const CLOUD_PROXY_QUOTE_URL = `${CLOUD_WORKER_BASE}/api/get-realtime-quotes`;

export interface CloudWatchlistFolder {
  id: string;
  name: string;
  stocks: string[];
}

export const fetchUserWatchlist = async (): Promise<{
  hasSavedData: boolean;
  folders: CloudWatchlistFolder[];
  activeFolderId: string;
} | null> => {
  try {
    const res = await workerFetch(`${CLOUD_WORKER_BASE}/api/user/watchlist`);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success) return null;
    return {
      hasSavedData: Boolean(data.hasSavedData),
      folders: Array.isArray(data.folders) ? data.folders : [],
      activeFolderId: String(data.activeFolderId || 'default'),
    };
  } catch (err) {
    console.error('Error fetching cloud watchlist:', err);
    return null;
  }
};

export const saveUserWatchlist = async (
  folders: CloudWatchlistFolder[],
  activeFolderId: string
): Promise<boolean> => {
  try {
    const res = await workerFetch(`${CLOUD_WORKER_BASE}/api/user/watchlist`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folders, activeFolderId }),
    });
    return res.ok;
  } catch (err) {
    console.error('Error saving cloud watchlist:', err);
    return false;
  }
};

export interface StockConceptTag {
  id: string;
  name: string;
  kind: 'theme' | 'chain';
  tier?: string | null;
  stageRole?: string | null;
  detail?: string | null;
}

export interface StockTicker {
  symbol: string;
  name: string;
  type: string;
  exchange: string;
  market: string;
  issuedShares?: number;
  lastDate?: string | null;
  lastClose?: number | null;
  lastChange?: number | null;
  lastChangePct?: number | null;
  concepts?: StockConceptTag[];
}

export interface StockQuote {
  symbol: string;
  lastPrice: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  lastUpdated: string;
}

export interface StockCandle {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  tradeValue?: number;
}

export interface DividendData {
  date: string;
  beforePrice: number;
  afterPrice: number;
}

export const adjustCandles = (candles: StockCandle[], dividends: DividendData[]): StockCandle[] => {
  if (!dividends || dividends.length === 0 || !candles || candles.length === 0) return candles;
  
  const sortedDividends = [...dividends].sort((a, b) => a.date.localeCompare(b.date));
  const result = [...candles];
  let divIndex = sortedDividends.length - 1;
  let currentFactor = 1.0;
  
  for (let i = result.length - 1; i >= 0; i--) {
    let candle = { ...result[i] };
    
    while (divIndex >= 0 && candle.date < sortedDividends[divIndex].date) {
      const div = sortedDividends[divIndex];
      if (div.beforePrice > 0) {
        currentFactor *= (div.afterPrice / div.beforePrice);
      }
      divIndex--;
    }
    
    if (currentFactor !== 1.0) {
      candle.open = Number((candle.open * currentFactor).toFixed(2));
      candle.high = Number((candle.high * currentFactor).toFixed(2));
      candle.low = Number((candle.low * currentFactor).toFixed(2));
      candle.close = Number((candle.close * currentFactor).toFixed(2));
      candle.volume = Math.round(candle.volume / currentFactor);
    }
    
    result[i] = candle;
  }
  
  return result;
}

export interface StockCandle {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  tradeValue?: number;
}

export const fetchHistoricalCandles = async (
  symbol: string,
  timeframe: string = 'D',
  rangeDays: number = 360,
  endDateStr?: string
): Promise<StockCandle[]> => {
  const effectiveRange = rangeDays !== 360 
    ? rangeDays 
    : (timeframe === 'M' ? 1800 : timeframe === 'W' ? 730 : 360);
  const end = endDateStr ? new Date(endDateStr) : new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - effectiveRange);

  const from = start.toISOString().split('T')[0];
  const to = end.toISOString().split('T')[0];

  try {
    const response = await axios.get(`${CLOUD_API_URL}?id=${symbol}&raw=1`);
    const rawData = Array.isArray(response.data) ? response.data : response.data?.data;
    if (!Array.isArray(rawData) || rawData.length === 0) {
      return [];
    }

    const data = rawData
      .filter((item: any) => item.date >= from && item.date <= to)
      .map((item: any) => ({
        date: item.date,
        open: item.open,
        high: item.high,
        low: item.low,
        close: item.close,
        volume: item.volume,
        tradeValue: Number(item.tradeValue) || 0
      }));

    return data; // Data from R2 is already sorted chronologically
  } catch (error: any) {
    console.error(`Error fetching candles from ${from} to ${to}:`, error);
    return [];
  }
};

export const fetchStockHistoryFull = async (
  symbol: string
): Promise<{ candles: StockCandle[]; institutional: InstitutionalData[] }> => {
  try {
    const response = await axios.get(`${CLOUD_API_URL}?id=${symbol}&raw=1`);
    const rawData = Array.isArray(response.data) ? response.data : response.data?.data;
    if (!Array.isArray(rawData) || rawData.length === 0) {
      return { candles: [], institutional: [] };
    }

    const candles: StockCandle[] = rawData.map((item: any) => ({
      date: item.date,
      open: item.open,
      high: item.high,
      low: item.low,
      close: item.close,
      volume: item.volume,
      tradeValue: Number(item.tradeValue) || 0,
    }));

    const institutional: InstitutionalData[] = rawData.map((item: any) => ({
      date: item.date,
      net: (item.netForeign || 0) + (item.netTrust || 0) + (item.netDealer || 0),
      netForeign: item.netForeign || 0,
      netTrust: item.netTrust || 0,
      netDealer: item.netDealer || 0,
    }));

    return { candles, institutional };
  } catch (error) {
    console.error(`Error fetching full stock history for ${symbol}:`, error);
    return { candles: [], institutional: [] };
  }
};

export const fetchTicker = async (symbol: string): Promise<StockTicker> => {
  try {
    const fetchUrl = `https://cloud-stock-chooser.mrmosssir.workers.dev/api/stock-info?id=${symbol}`;
    const response = await workerFetch(fetchUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch stock info, status: ${response.status}`);
    }
    const data = await response.json();
    return {
      symbol: data.symbol,
      name: data.name,
      type: data.type || 'EQUITY',
      exchange: data.exchange || '',
      market: data.type === 'tpex' ? 'OTC' : data.type === 'twse' ? 'TSE' : '',
      issuedShares: data.issuedShares ? Number(data.issuedShares) : 0,
      lastDate: data.lastDate ?? null,
      lastClose: data.lastClose !== null && data.lastClose !== undefined ? Number(data.lastClose) : null,
      lastChange: data.lastChange !== null && data.lastChange !== undefined ? Number(data.lastChange) : null,
      lastChangePct: data.lastChangePct !== null && data.lastChangePct !== undefined ? Number(data.lastChangePct) : null,
      concepts: Array.isArray(data.concepts) ? data.concepts : [],
    };
  } catch (e) {
    console.error('Error fetching ticker info from backend:', e);
    return {
      symbol,
      name: '',
      type: 'EQUITY',
      exchange: '',
      market: '',
      issuedShares: 0,
      lastDate: null,
      lastClose: null,
      lastChange: null,
      lastChangePct: null,
      concepts: [],
    };
  }
};

export const fetchTickers = async (symbols: string[]): Promise<Record<string, StockTicker>> => {
  if (symbols.length === 0) return {};
  try {
    const fetchUrl = `https://cloud-stock-chooser.mrmosssir.workers.dev/api/stock-info?ids=${symbols.join(',')}`;
    const response = await workerFetch(fetchUrl);
    if (!response.ok) throw new Error(`Failed to fetch tickers, status: ${response.status}`);
    const data = await response.json();
    const result: Record<string, StockTicker> = {};
    if (Array.isArray(data)) {
      data.forEach((item: any) => {
        result[item.symbol] = {
          symbol: item.symbol,
          name: item.name,
          type: item.type || 'EQUITY',
          exchange: item.exchange || '',
          market: item.type === 'tpex' ? 'OTC' : item.type === 'twse' ? 'TSE' : '',
          issuedShares: item.issuedShares ? Number(item.issuedShares) : 0,
          lastDate: item.lastDate ?? null,
          lastClose: item.lastClose !== null && item.lastClose !== undefined ? Number(item.lastClose) : null,
          lastChange: item.lastChange !== null && item.lastChange !== undefined ? Number(item.lastChange) : null,
          lastChangePct: item.lastChangePct !== null && item.lastChangePct !== undefined ? Number(item.lastChangePct) : null,
        };
      });
    }
    return result;
  } catch (e) {
    console.error('Error fetching tickers info from backend:', e);
    return {};
  }
};

export const fetchQuote = async (symbol: string): Promise<StockQuote> => {
  // 透過 Cloudflare Worker 代理打證交所 API (由後端負責清洗資料與格式化)
  const fetchUrl = `${CLOUD_PROXY_QUOTE_URL}?symbol=${symbol}`;
  const response = await workerFetch(fetchUrl);
  const result = await response.json();

  if (!result.success || !result.data || result.data.length === 0) {
    throw new Error('No quote data found from MIS API');
  }

  const data = result.data[0];

  return {
    symbol: data.symbol,
    lastPrice: data.lastPrice,
    change: data.change,
    changePercent: data.changePercent,
    open: data.open,
    high: data.high,
    low: data.low,
    volume: data.volume,
    lastUpdated: data.lastUpdated,
  };
};

// --- FinMind API Section ---
const FINMIND_BASE_URL = 'https://api.finmindtrade.com/api/v4/data';

export interface InstitutionalData {
  date: string;
  net: number;
  netForeign: number;
  netTrust: number;
  netDealer: number;
}

export interface MarginData {
  date: string;
  marginBalance: number;
  marginChange: number;
  shortBalance: number;
  shortChange: number;
  ratio: number;
}

export interface FinancialStatementData {
  date: string;
  type: string;
  value: number;
}

export interface FinancialSummary {
  latestRevenuePeriod: string | null;
  latestRevenue: number | null;
  latestRevenueMomPct: number | null;
  latestRevenueYoyPct: number | null;
  latestYtdYoyPct: number | null;
  latestQuarter: string | null;
  ttmEps: number | null;
  latestGrossMargin: number | null;
  grossMarginQoqDiff: number | null;
  latestOperatingMargin: number | null;
  operatingMarginQoqDiff: number | null;
  latestNetMargin: number | null;
  annualizedRoe: number | null;
  latestDebtRatio: number | null;
}

export interface MonthlyRevenueItem {
  period: string;
  revenue: number;
  momPct: number | null;
  yoyPct: number | null;
  ytdRevenue: number | null;
  ytdYoyPct: number | null;
}

export interface QuarterlyFinancialItem {
  date: string;
  quarter: string;
  revenue: number | null;
  revenueYoyPct: number | null;
  netIncome: number | null;
  eps: number | null;
  epsYoyPct: number | null;
  grossMargin: number | null;
  operatingMargin: number | null;
  netMargin: number | null;
  debtRatio: number | null;
  annualizedRoe: number | null;
  ocf: number | null;
  ocfToNetIncome: number | null;
}

export interface ComprehensiveFinancials {
  revenue: FinancialStatementData[];
  grossMargin: FinancialStatementData[];
  operatingMargin: FinancialStatementData[];
  netIncome: FinancialStatementData[];
  eps: FinancialStatementData[];
  debtRatio: FinancialStatementData[];
  roe: FinancialStatementData[];
  ocf: FinancialStatementData[];
  summary?: FinancialSummary;
  monthlyRevenue?: MonthlyRevenueItem[];
  quarterly?: QuarterlyFinancialItem[];
}

export const fetchDividends = async (symbol: string, rangeDays: number = 3600): Promise<DividendData[]> => {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - rangeDays);
  const startStr = startDate.toISOString().split('T')[0];

  try {
    const response = await axios.get(FINMIND_BASE_URL, {
      params: {
        dataset: 'TaiwanStockDividendResult',
        data_id: symbol,
        start_date: startStr
      }
    });

    const rawData = response.data?.data;
    if (!rawData || !Array.isArray(rawData)) return [];

    return rawData.map((item: any) => ({
      date: item.date,
      beforePrice: Number(item.before_price) || 1,
      afterPrice: Number(item.after_price) || 1
    }));
  } catch (error) {
    console.error('FinMind Dividend Fetch Error:', error);
    return [];
  }
};

export const fetchInstitutionalInvestors = async (symbol: string, days: number = 45): Promise<InstitutionalData[]> => {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const startStr = startDate.toISOString().split('T')[0];

  try {
    const response = await axios.get(`${CLOUD_API_URL}?id=${symbol}&raw=1`);
    const rawData = Array.isArray(response.data) ? response.data : response.data?.data;
    if (!Array.isArray(rawData) || rawData.length === 0) return [];

    const data = rawData
      .filter((item: any) => item.date >= startStr)
      .map((item: any) => ({
        date: item.date,
        net: (item.netForeign || 0) + (item.netTrust || 0) + (item.netDealer || 0),
        netForeign: item.netForeign || 0,
        netTrust: item.netTrust || 0,
        netDealer: item.netDealer || 0,
      }));

    return data;
  } catch (error) {
    console.error('Cloud API Institutional Fetch Error:', error);
    return [];
  }
};

export const fetchMarginTrading = async (symbol: string, days: number = 45): Promise<MarginData[]> => {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const startStr = startDate.toISOString().split('T')[0];

  try {
    const response = await axios.get(FINMIND_BASE_URL, {
      params: {
        dataset: 'TaiwanStockMarginPurchaseShortSale',
        data_id: symbol,
        start_date: startStr
      }
    });

    const rawData = response.data.data;
    if (!rawData || !Array.isArray(rawData)) return [];

    return rawData.map((item: any) => {
      const marginBalance = Number(item.MarginPurchaseTodayBalance) || 0;
      const shortBalance = Number(item.ShortSaleTodayBalance) || 0;
      const prevMargin = Number(item.MarginPurchaseYesterdayBalance) || 0;
      const prevShort = Number(item.ShortSaleYesterdayBalance) || 0;

      return {
        date: item.date,
        marginBalance,
        marginChange: marginBalance - prevMargin,
        shortBalance,
        shortChange: shortBalance - prevShort,
        ratio: marginBalance > 0 ? (shortBalance / marginBalance) * 100 : 0
      };
    });
  } catch (error) {
    console.error('FinMind Margin Fetch Error:', error);
    return [];
  }
};

export const fetchFinancialStatements = async (symbol: string): Promise<ComprehensiveFinancials> => {
  const empty: ComprehensiveFinancials = {
    revenue: [],
    grossMargin: [],
    operatingMargin: [],
    netIncome: [],
    eps: [],
    debtRatio: [],
    roe: [],
    ocf: [],
    monthlyRevenue: [],
    quarterly: [],
  };

  try {
    const response = await workerFetch(
      `https://cloud-stock-chooser.mrmosssir.workers.dev/api/stock-financials?id=${encodeURIComponent(symbol)}`
    );
    if (!response.ok) return empty;
    const payload = await response.json();
    if (!payload?.success) return empty;

    const quarterly: QuarterlyFinancialItem[] = Array.isArray(payload.quarterly) ? payload.quarterly : [];
    const monthlyRevenue: MonthlyRevenueItem[] = Array.isArray(payload.monthlyRevenue) ? payload.monthlyRevenue : [];
    const summary: FinancialSummary | undefined = payload.summary;

    const result: ComprehensiveFinancials = {
      revenue: [],
      grossMargin: [],
      operatingMargin: [],
      netIncome: [],
      eps: [],
      debtRatio: [],
      roe: [],
      ocf: [],
      summary,
      monthlyRevenue,
      quarterly,
    };

    for (const q of quarterly) {
      if (q.revenue !== null) result.revenue.push({ date: q.date, type: 'Revenue', value: q.revenue });
      if (q.eps !== null) result.eps.push({ date: q.date, type: 'EPS', value: q.eps });
      if (q.netIncome !== null) result.netIncome.push({ date: q.date, type: 'NetIncome', value: q.netIncome });
      if (q.grossMargin !== null) result.grossMargin.push({ date: q.date, type: 'GrossMargin', value: q.grossMargin });
      if (q.operatingMargin !== null) result.operatingMargin.push({ date: q.date, type: 'OperatingMargin', value: q.operatingMargin });
      if (q.debtRatio !== null) result.debtRatio.push({ date: q.date, type: 'DebtRatio', value: q.debtRatio });
      if (q.annualizedRoe !== null) result.roe.push({ date: q.date, type: 'ROE', value: q.annualizedRoe });
      if (q.ocf !== null) result.ocf.push({ date: q.date, type: 'OCF', value: q.ocf });
    }

    return result;
  } catch (error) {
    console.error('Backend Financial Fetch Error:', error);
    return empty;
  }
};

export const fetchLatestPicks = async (): Promise<{ symbol: string; [key: string]: any }[]> => {
  try {
    const response = await workerFetch('https://cloud-stock-chooser.mrmosssir.workers.dev/api/latest-picks');
    const result = await response.json();
    if (result.success && Array.isArray(result.data)) {
      return result.data;
    }
    return [];
  } catch (error) {
    console.error('Error fetching latest picks:', error);
    return [];
  }
};

export interface InstCostRankingItem {
  date: string;
  symbol: string;
  name: string;
  industry: string;
  close: number;
  ratio1d: number;
  ratio6d: number;
  ratio12d: number;
  cost1d: number;
  cost6d: number;
  cost12d: number;
  avgCost6d: number;
  avgCost12d: number;
}

export interface InstRankingsResponse {
  date: string;
  top1d: InstCostRankingItem[];
  top6d: InstCostRankingItem[];
  top12d: InstCostRankingItem[];
}

export interface MajorHolderRankingItem {
  symbol: string;
  name: string;
  industry: string;
  type: string;
  close: number;
  change: number;
  changePct: number;
  lastDate: string;
  prevRatio400: number;
  latestRatio400: number;
  diff400: number;
  prevHolders400: number;
  latestHolders400: number;
  holdersDiff400: number;
  latestTotalHolders: number;
}

export interface MajorHolderRankingsResponse {
  latestDate: string;
  prevDate: string;
  count: number;
  data: MajorHolderRankingItem[];
}

export const fetchMajorHolderRankings = async (limit = 20): Promise<MajorHolderRankingsResponse> => {
  try {
    const url = `https://cloud-stock-chooser.mrmosssir.workers.dev/api/major-holder-rankings?limit=${limit}`;
    const response = await workerFetch(url);
    const result = await response.json();
    if (result.success) {
      return {
        latestDate: result.latestDate || '',
        prevDate: result.prevDate || '',
        count: Number(result.count) || 0,
        data: Array.isArray(result.data) ? result.data : [],
      };
    }
    return { latestDate: '', prevDate: '', count: 0, data: [] };
  } catch (error) {
    console.error('Error fetching major holder rankings:', error);
    return { latestDate: '', prevDate: '', count: 0, data: [] };
  }
};

export type ChipCleanlinessStatus =
  | 'ultra_clean'
  | 'clean'
  | 'neutral'
  | 'messy'
  | 'dump_alert';

export interface ChipCleanlinessBreakdown {
  majorScore: number;
  retailScore: number;
  marginScore: number;
  instScore: number;
  dumpPenalty: number;
}

export interface ChipCleanlinessItem {
  symbol: string;
  name: string;
  industry: string;
  type: string;
  close: number;
  change: number;
  changePct: number;
  lastDate: string;
  avgVolumeLots: number;
  score: number;
  status: ChipCleanlinessStatus;
  statusLabel: string;
  tags: string[];
  breakdown: ChipCleanlinessBreakdown;
  latestRatio400: number;
  prevRatio400: number;
  diff400: number;
  latestTotalHolders: number;
  prevTotalHolders: number;
  holdersChangePct: number;
  hasMarginData: boolean;
  marginBalance: number;
  marginLimit: number;
  marginUsagePct: number;
  marginDiff5d: number;
  marginChange5dPct: number;
  shortBalance: number;
  shortMarginRatio: number;
  instNet6dLots: number;
  instRatio6d: number;
  priceChange5dPct: number;
}

export interface ChipCleanlinessRankingsResponse {
  tdccDate: string;
  tdccPrevDate: string;
  marginDate: string;
  marginPrevDate: string;
  cleanTop: ChipCleanlinessItem[];
  alertTop: ChipCleanlinessItem[];
}

export const fetchChipCleanlinessRankings = async (
  limit = 20
): Promise<ChipCleanlinessRankingsResponse> => {
  try {
    const url = `https://cloud-stock-chooser.mrmosssir.workers.dev/api/chip-cleanliness-rankings?limit=${limit}`;
    const response = await workerFetch(url);
    const result = await response.json();
    if (result.success) {
      return {
        tdccDate: result.tdccDate || '',
        tdccPrevDate: result.tdccPrevDate || '',
        marginDate: result.marginDate || '',
        marginPrevDate: result.marginPrevDate || '',
        cleanTop: Array.isArray(result.cleanTop) ? result.cleanTop : [],
        alertTop: Array.isArray(result.alertTop) ? result.alertTop : [],
      };
    }
    return { tdccDate: '', tdccPrevDate: '', marginDate: '', marginPrevDate: '', cleanTop: [], alertTop: [] };
  } catch (error) {
    console.error('Error fetching chip cleanliness rankings:', error);
    return { tdccDate: '', tdccPrevDate: '', marginDate: '', marginPrevDate: '', cleanTop: [], alertTop: [] };
  }
};

export interface SingleStockChipCleanlinessResponse {
  tdccDate: string;
  tdccPrevDate: string;
  marginDate: string;
  marginPrevDate: string;
  item: ChipCleanlinessItem | null;
}

export const fetchStockChipCleanliness = async (
  symbol: string
): Promise<SingleStockChipCleanlinessResponse> => {
  try {
    const url = `https://cloud-stock-chooser.mrmosssir.workers.dev/api/stock-chip-cleanliness?id=${encodeURIComponent(symbol)}`;
    const response = await workerFetch(url);
    const result = await response.json();
    if (result.success) {
      return {
        tdccDate: result.tdccDate || '',
        tdccPrevDate: result.tdccPrevDate || '',
        marginDate: result.marginDate || '',
        marginPrevDate: result.marginPrevDate || '',
        item: result.item || null,
      };
    }
    return { tdccDate: '', tdccPrevDate: '', marginDate: '', marginPrevDate: '', item: null };
  } catch (error) {
    console.error(`Error fetching chip cleanliness for ${symbol}:`, error);
    return { tdccDate: '', tdccPrevDate: '', marginDate: '', marginPrevDate: '', item: null };
  }
};

export interface MonthlyMacdPickItem {
  scanMonth: string;
  scanDate: string;
  symbol: string;
  name: string;
  industry: string;
  type: string;
  close: number;
  change: number;
  changePct: number;
  lastDate: string;
  monthGainPct: number;
  prevGreenMonths: number;
  hist: number;
  entryLow: number;
  ma5: number;
  avgDailyLots: number;
}

export interface MonthlyMacdPicksResponse {
  scanMonth: string;
  scanDate: string;
  count: number;
  data: MonthlyMacdPickItem[];
}

export const fetchMonthlyMacdPicks = async (): Promise<MonthlyMacdPicksResponse> => {
  try {
    const url = `https://cloud-stock-chooser.mrmosssir.workers.dev/api/monthly-macd-picks`;
    const response = await workerFetch(url);
    const result = await response.json();
    if (result.success) {
      return {
        scanMonth: result.scanMonth || '',
        scanDate: result.scanDate || '',
        count: Number(result.count) || 0,
        data: Array.isArray(result.data) ? result.data : [],
      };
    }
    return { scanMonth: '', scanDate: '', count: 0, data: [] };
  } catch (error) {
    console.error('Error fetching monthly MACD picks:', error);
    return { scanMonth: '', scanDate: '', count: 0, data: [] };
  }
};

export const fetchInstRankings = async (rebuild = false): Promise<InstRankingsResponse> => {
  try {
    const url = `https://cloud-stock-chooser.mrmosssir.workers.dev/api/inst-rankings${rebuild ? '?rebuild=1' : ''}`;
    const response = await workerFetch(url);
    const result = await response.json();
    if (result.success) {
      return {
        date: result.date || '',
        top1d: Array.isArray(result.top1d) ? result.top1d : [],
        top6d: Array.isArray(result.top6d) ? result.top6d : [],
        top12d: Array.isArray(result.top12d) ? result.top12d : [],
      };
    }
    return { date: '', top1d: [], top6d: [], top12d: [] };
  } catch (error) {
    console.error('Error fetching institutional cost rankings:', error);
    return { date: '', top1d: [], top6d: [], top12d: [] };
  }
};

export interface SectorStockRepresentative {
  symbol: string;
  name: string;
  close: number;
  changePct: number;
  turnover: number;
  instNetAmount: number;
}

export interface SectorFlowItem {
  date: string;
  industry: string;
  stockCount: number;
  upCount: number;
  downCount: number;
  avgChangePct: number;
  turnover: number;
  turnoverRatio: number;
  ratioDiff1d: number;
  ratioDiff5d: number;
  instNetAmount: number;
  foreignNetAmount: number;
  trustNetAmount: number;
  topInflowStocks: SectorStockRepresentative[];
  topOutflowStocks: SectorStockRepresentative[];
}

export interface SectorFlowResponse {
  date: string;
  sectors: SectorFlowItem[];
}

export const fetchSectorFlow = async (rebuild = false): Promise<SectorFlowResponse> => {
  try {
    const url = `https://cloud-stock-chooser.mrmosssir.workers.dev/api/sector-flow${rebuild ? '?rebuild=1' : ''}`;
    const response = await workerFetch(url);
    const result = await response.json();
    if (result.success && Array.isArray(result.sectors)) {
      return {
        date: result.date || '',
        sectors: result.sectors,
      };
    }
    return { date: '', sectors: [] };
  } catch (error) {
    console.error('Error fetching sector money flow:', error);
    return { date: '', sectors: [] };
  }
};

export interface IndustryCategoryItem {
  industry: string;
  totalCount: number;
  activeCount: number;
  lastDate: string;
  avgChangePct: number;
  turnoverRatio: number;
  instNetAmount: number;
  flowScore: number;
  flowStatus: 'sun' | 'snow' | 'neutral';
}

export interface IndustriesResponse {
  date: string;
  industries: IndustryCategoryItem[];
}

export interface IndustryStockItem {
  symbol: string;
  name: string;
  industry: string;
  type: string;
  lastDate: string;
  lastClose: number | null;
  lastChange: number | null;
  lastChangePct: number | null;
  isActive: boolean;
  signalDate: string | null;
}

export interface IndustryStocksResponse {
  industry: string;
  lastDate: string;
  total: number;
  activeCount: number;
  data: IndustryStockItem[];
}

export interface ConceptCategoryItem {
  id: string;
  name: string;
  nameEn: string;
  kind: 'theme' | 'chain';
  asOf: string;
  totalCount: number;
  activeCount: number;
  upCount: number;
  downCount: number;
  avgChangePct: number;
  lastDate: string;
}

export interface ConceptsResponse {
  date: string;
  concepts: ConceptCategoryItem[];
}

export interface ConceptStockItem extends IndustryStockItem {
  tier?: string | null;
  stage?: string | null;
  stageRole?: string | null;
  detail?: string | null;
}

export interface ConceptStocksResponse {
  id: string;
  name: string;
  nameEn: string;
  kind: 'theme' | 'chain';
  asOf: string;
  lastDate: string;
  total: number;
  activeCount: number;
  data: ConceptStockItem[];
}

export const fetchConcepts = async (): Promise<ConceptsResponse> => {
  const response = await workerFetch('https://cloud-stock-chooser.mrmosssir.workers.dev/api/concepts');
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const result = await response.json();
  if (!result.success || !Array.isArray(result.concepts)) {
    throw new Error(result.error || 'Failed to load concepts');
  }
  return {
    date: result.date || '',
    concepts: result.concepts,
  };
};

export const fetchConceptStocks = async (conceptId: string): Promise<ConceptStocksResponse> => {
  const url = `https://cloud-stock-chooser.mrmosssir.workers.dev/api/concept-stocks?id=${encodeURIComponent(conceptId)}`;
  const response = await workerFetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const result = await response.json();
  if (!result.success || !Array.isArray(result.data)) {
    throw new Error(result.error || 'Failed to load concept stocks');
  }
  return {
    id: result.id || conceptId,
    name: result.name || conceptId,
    nameEn: result.nameEn || '',
    kind: result.kind === 'chain' ? 'chain' : 'theme',
    asOf: result.asOf || '',
    lastDate: result.lastDate || '',
    total: Number(result.total) || result.data.length,
    activeCount: Number(result.activeCount) || 0,
    data: result.data,
  };
};

export const fetchIndustries = async (): Promise<IndustriesResponse> => {
  const response = await workerFetch('https://cloud-stock-chooser.mrmosssir.workers.dev/api/industries');
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const result = await response.json();
  if (!result.success || !Array.isArray(result.industries)) {
    throw new Error(result.error || 'Failed to load industries');
  }
  return {
    date: result.date || '',
    industries: result.industries,
  };
};

export const fetchIndustryStocks = async (industry: string): Promise<IndustryStocksResponse> => {
  const url = `https://cloud-stock-chooser.mrmosssir.workers.dev/api/industry-stocks?industry=${encodeURIComponent(industry)}`;
  const response = await workerFetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const result = await response.json();
  if (!result.success || !Array.isArray(result.data)) {
    throw new Error(result.error || 'Failed to load industry stocks');
  }
  return {
    industry: result.industry || industry,
    lastDate: result.lastDate || '',
    total: Number(result.total) || result.data.length,
    activeCount: Number(result.activeCount) || 0,
    data: result.data,
  };
};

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

export const normalizeMarketRecord = (raw: any): MarketDailyRecord => {
  const foreignFuturesOI = Number(raw.foreignFuturesOI ?? raw.foreign_futures_oi) || 0;
  const trustFuturesOI = Number(raw.trustFuturesOI ?? raw.trust_futures_oi) || 0;
  const dealerFuturesOI = Number(raw.dealerFuturesOI ?? raw.dealer_futures_oi) || 0;
  const rawTotalOI = raw.totalFuturesOI ?? raw.total_futures_oi;
  const totalFuturesOI =
    rawTotalOI !== undefined && rawTotalOI !== null
      ? Number(rawTotalOI) || 0
      : foreignFuturesOI + trustFuturesOI + dealerFuturesOI;

  return {
    date: raw.date || '',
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
    status: raw.status || 'consolidation',
    statusText: raw.statusText || raw.status_text || '區間震盪',
    summary: raw.summary || '',
    ma5: raw.ma5 !== undefined ? Number(raw.ma5) : undefined,
    ma20: raw.ma20 !== undefined ? Number(raw.ma20) : undefined,
    ma60: raw.ma60 !== undefined ? Number(raw.ma60) : undefined,
    rsi14: raw.rsi14 !== undefined ? Number(raw.rsi14) : undefined,
    kdK: raw.kdK !== undefined ? Number(raw.kdK) : undefined,
    kdD: raw.kdD !== undefined ? Number(raw.kdD) : undefined,
    macdHist: raw.macdHist !== undefined ? Number(raw.macdHist) : undefined,
  };
};

export const fetchMarketLatest = async (): Promise<MarketDailyRecord | null> => {
  try {
    const response = await workerFetch('https://cloud-stock-chooser.mrmosssir.workers.dev/api/market/latest');
    const result = await response.json();
    if (result.success && result.data) {
      return normalizeMarketRecord(result.data);
    }
    return null;
  } catch (error) {
    console.error('Error fetching latest market data:', error);
    return null;
  }
};

export const fetchMarketHistory = async (
  days: number | string = 480,
  beforeDate?: string
): Promise<MarketDailyRecord[]> => {
  try {
    const params = new URLSearchParams({ days: String(days) });
    if (beforeDate) {
      params.set('before', beforeDate);
    }
    const response = await workerFetch(`https://cloud-stock-chooser.mrmosssir.workers.dev/api/market/history?${params.toString()}`);
    const result = await response.json();
    if (result.success && Array.isArray(result.data)) {
      const normalized: MarketDailyRecord[] = result.data.map(normalizeMarketRecord);
      const filtered = beforeDate ? normalized.filter((r) => r.date < beforeDate) : normalized;
      // 若遠端 Worker 尚未部署支援 before 參數，導致回傳最新 480 筆而被過濾為空，自動 fallback 以 days=all 取得對應區間
      if (beforeDate && filtered.length === 0 && result.hasMore === undefined) {
        const allRes = await workerFetch('https://cloud-stock-chooser.mrmosssir.workers.dev/api/market/history?days=all');
        const allJson = await allRes.json();
        if (allJson.success && Array.isArray(allJson.data)) {
          const allNorm: MarketDailyRecord[] = allJson.data.map(normalizeMarketRecord);
          const olderAll = allNorm.filter((r) => r.date < beforeDate);
          const limit = typeof days === 'number' ? days : parseInt(String(days), 10) || 480;
          return olderAll.slice(-limit);
        }
      }
      return filtered;
    }
    return [];
  } catch (error) {
    console.error('Error fetching market history:', error);
    return [];
  }
};
