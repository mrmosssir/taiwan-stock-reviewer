import { CLOUD_WORKER_BASE, workerFetch } from '../utils/authClient';
import { adjustCandlesCore } from '../core/dividendAdjust';

const CLOUD_API_URL = `${CLOUD_WORKER_BASE}/api/stock-history`;
const CLOUD_PROXY_QUOTE_URL = `${CLOUD_WORKER_BASE}/api/get-realtime-quotes`;

interface RawHistoryRow {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  tradeValue?: number | string | null;
  netForeign?: number | null;
  netTrust?: number | null;
  netDealer?: number | null;
}

interface RawTickerRow {
  symbol: string;
  name?: string;
  type?: string;
  exchange?: string;
  issuedShares?: number | string | null;
  lastDate?: string | null;
  lastClose?: number | string | null;
  lastChange?: number | string | null;
  lastChangePct?: number | string | null;
  concepts?: StockConceptTag[];
}

interface RawDividendRow {
  date?: string;
  beforePrice?: number | string;
  before_price?: number | string;
  afterPrice?: number | string;
  after_price?: number | string;
}

interface RawMarginRow {
  date?: string;
  marginBalance?: number | string;
  marginChange?: number | string;
  shortBalance?: number | string;
  shortChange?: number | string;
  ratio?: number | string;
}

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
  hasLiveTick?: boolean;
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

export const adjustCandles = (candles: StockCandle[], dividends: DividendData[]): StockCandle[] => {
  return adjustCandlesCore(candles, dividends);
};

export const fetchHistoricalCandles = async (
  symbol: string,
  timeframe: string = 'D',
  rangeDays: number = 360,
  endDateStr?: string
): Promise<StockCandle[]> => {
  const effectiveRange =
    rangeDays !== 360 ? rangeDays : timeframe === 'M' ? 1800 : timeframe === 'W' ? 730 : 360;
  const end = endDateStr ? new Date(endDateStr) : new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - effectiveRange);

  const from = start.toISOString().split('T')[0];
  const to = end.toISOString().split('T')[0];

  try {
    const response = await workerFetch(`${CLOUD_API_URL}?id=${encodeURIComponent(symbol)}`);
    if (!response.ok) return [];
    const payload = await response.json();
    const rawData: RawHistoryRow[] = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.data)
        ? payload.data
        : [];
    if (rawData.length === 0) {
      return [];
    }

    return rawData
      .filter((item) => item.date >= from && item.date <= to)
      .map((item) => ({
        date: item.date,
        open: item.open,
        high: item.high,
        low: item.low,
        close: item.close,
        volume: item.volume,
        tradeValue: Number(item.tradeValue) || 0,
      }));
  } catch (error) {
    console.error(`Error fetching candles from ${from} to ${to}:`, error);
    return [];
  }
};

export const fetchStockHistoryFull = async (
  symbol: string
): Promise<{ candles: StockCandle[]; institutional: InstitutionalData[] }> => {
  try {
    const response = await workerFetch(`${CLOUD_API_URL}?id=${encodeURIComponent(symbol)}`);
    if (!response.ok) return { candles: [], institutional: [] };
    const payload = await response.json();
    const rawData: RawHistoryRow[] = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.data)
        ? payload.data
        : [];
    if (rawData.length === 0) {
      return { candles: [], institutional: [] };
    }

    const candles: StockCandle[] = rawData.map((item) => ({
      date: item.date,
      open: item.open,
      high: item.high,
      low: item.low,
      close: item.close,
      volume: item.volume,
      tradeValue: Number(item.tradeValue) || 0,
    }));

    const institutional: InstitutionalData[] = rawData.map((item) => ({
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
    const fetchUrl = `${CLOUD_WORKER_BASE}/api/stock-info?id=${symbol}`;
    const response = await workerFetch(fetchUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch stock info, status: ${response.status}`);
    }
    const data = (await response.json()) as RawTickerRow;
    return {
      symbol: data.symbol,
      name: data.name || '',
      type: data.type || 'EQUITY',
      exchange: data.exchange || '',
      market: data.type === 'tpex' ? 'OTC' : data.type === 'twse' ? 'TSE' : '',
      issuedShares: data.issuedShares ? Number(data.issuedShares) : 0,
      lastDate: data.lastDate ?? null,
      lastClose:
        data.lastClose !== null && data.lastClose !== undefined ? Number(data.lastClose) : null,
      lastChange:
        data.lastChange !== null && data.lastChange !== undefined ? Number(data.lastChange) : null,
      lastChangePct:
        data.lastChangePct !== null && data.lastChangePct !== undefined
          ? Number(data.lastChangePct)
          : null,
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
    const fetchUrl = `${CLOUD_WORKER_BASE}/api/stock-info?ids=${symbols.join(',')}`;
    const response = await workerFetch(fetchUrl);
    if (!response.ok) throw new Error(`Failed to fetch tickers, status: ${response.status}`);
    const data = await response.json();
    const result: Record<string, StockTicker> = {};
    if (Array.isArray(data)) {
      (data as RawTickerRow[]).forEach((item) => {
        result[item.symbol] = {
          symbol: item.symbol,
          name: item.name || '',
          type: item.type || 'EQUITY',
          exchange: item.exchange || '',
          market: item.type === 'tpex' ? 'OTC' : item.type === 'twse' ? 'TSE' : '',
          issuedShares: item.issuedShares ? Number(item.issuedShares) : 0,
          lastDate: item.lastDate ?? null,
          lastClose:
            item.lastClose !== null && item.lastClose !== undefined ? Number(item.lastClose) : null,
          lastChange:
            item.lastChange !== null && item.lastChange !== undefined
              ? Number(item.lastChange)
              : null,
          lastChangePct:
            item.lastChangePct !== null && item.lastChangePct !== undefined
              ? Number(item.lastChangePct)
              : null,
        };
      });
    }
    return result;
  } catch (e) {
    console.error('Error fetching tickers info from backend:', e);
    return {};
  }
};

export const fetchQuote = async (
  symbol: string,
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<StockQuote> => {
  const fetchUrl = `${CLOUD_PROXY_QUOTE_URL}?symbol=${symbol}`;
  const timeoutMs = options?.timeoutMs ?? 6000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      clearTimeout(timeoutId);
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const response = await workerFetch(fetchUrl, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Realtime quote API returned HTTP ${response.status}`);
    }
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
      hasLiveTick: data.hasLiveTick,
      lastUpdated: data.lastUpdated,
    };
  } finally {
    clearTimeout(timeoutId);
    options?.signal?.removeEventListener('abort', onExternalAbort);
  }
};

export const fetchDividends = async (symbol: string): Promise<DividendData[]> => {
  try {
    const response = await workerFetch(
      `${CLOUD_WORKER_BASE}/api/stock-dividends?id=${encodeURIComponent(symbol)}`
    );
    if (!response.ok) return [];
    const payload = await response.json();
    const rawData: RawDividendRow[] = Array.isArray(payload?.data) ? payload.data : [];

    return rawData.map((item) => ({
      date: String(item.date || ''),
      beforePrice: Number(item.beforePrice ?? item.before_price) || 1,
      afterPrice: Number(item.afterPrice ?? item.after_price) || 1,
    }));
  } catch (error) {
    console.error('Cloud API Dividend Fetch Error:', error);
    return [];
  }
};

export const fetchInstitutionalInvestors = async (
  symbol: string,
  days: number = 45
): Promise<InstitutionalData[]> => {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const startStr = startDate.toISOString().split('T')[0];

  try {
    const response = await workerFetch(`${CLOUD_API_URL}?id=${encodeURIComponent(symbol)}`);
    if (!response.ok) return [];
    const payload = await response.json();
    const rawData: RawHistoryRow[] = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.data)
        ? payload.data
        : [];
    if (rawData.length === 0) return [];

    return rawData
      .filter((item) => item.date >= startStr)
      .map((item) => ({
        date: item.date,
        net: (item.netForeign || 0) + (item.netTrust || 0) + (item.netDealer || 0),
        netForeign: item.netForeign || 0,
        netTrust: item.netTrust || 0,
        netDealer: item.netDealer || 0,
      }));
  } catch (error) {
    console.error('Cloud API Institutional Fetch Error:', error);
    return [];
  }
};

export const fetchMarginTrading = async (
  symbol: string,
  days: number = 45
): Promise<MarginData[]> => {
  try {
    const response = await workerFetch(
      `${CLOUD_WORKER_BASE}/api/stock-margin?id=${encodeURIComponent(symbol)}&days=${days}`
    );
    if (!response.ok) return [];
    const payload = await response.json();
    const rawData: RawMarginRow[] = Array.isArray(payload?.data) ? payload.data : [];

    return rawData.map((item) => ({
      date: String(item.date || ''),
      marginBalance: Number(item.marginBalance) || 0,
      marginChange: Number(item.marginChange) || 0,
      shortBalance: Number(item.shortBalance) || 0,
      shortChange: Number(item.shortChange) || 0,
      ratio: Number(item.ratio) || 0,
    }));
  } catch (error) {
    console.error('Cloud API Margin Fetch Error:', error);
    return [];
  }
};

export const fetchFinancialStatements = async (
  symbol: string
): Promise<ComprehensiveFinancials> => {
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
      `${CLOUD_WORKER_BASE}/api/stock-financials?id=${encodeURIComponent(symbol)}`
    );
    if (!response.ok) return empty;
    const payload = await response.json();
    if (!payload?.success) return empty;

    const quarterly: QuarterlyFinancialItem[] = Array.isArray(payload.quarterly)
      ? payload.quarterly
      : [];
    const monthlyRevenue: MonthlyRevenueItem[] = Array.isArray(payload.monthlyRevenue)
      ? payload.monthlyRevenue
      : [];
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
