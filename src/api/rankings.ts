import { CLOUD_WORKER_BASE, workerFetch } from '../utils/authClient';

export interface LatestPickItem {
  symbol: string;
  [key: string]: unknown;
}

export const fetchLatestPicks = async (): Promise<LatestPickItem[]> => {
  try {
    const response = await workerFetch(`${CLOUD_WORKER_BASE}/api/latest-picks`);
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

export const fetchInstRankings = async (rebuild = false): Promise<InstRankingsResponse> => {
  try {
    const url = `${CLOUD_WORKER_BASE}/api/inst-rankings${rebuild ? '?rebuild=1' : ''}`;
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

export const fetchMajorHolderRankings = async (
  limit = 20
): Promise<MajorHolderRankingsResponse> => {
  try {
    const url = `${CLOUD_WORKER_BASE}/api/major-holder-rankings?limit=${limit}`;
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
    const url = `${CLOUD_WORKER_BASE}/api/chip-cleanliness-rankings?limit=${limit}`;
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
    return {
      tdccDate: '',
      tdccPrevDate: '',
      marginDate: '',
      marginPrevDate: '',
      cleanTop: [],
      alertTop: [],
    };
  } catch (error) {
    console.error('Error fetching chip cleanliness rankings:', error);
    return {
      tdccDate: '',
      tdccPrevDate: '',
      marginDate: '',
      marginPrevDate: '',
      cleanTop: [],
      alertTop: [],
    };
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
    const url = `${CLOUD_WORKER_BASE}/api/stock-chip-cleanliness?id=${encodeURIComponent(symbol)}`;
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
    const url = `${CLOUD_WORKER_BASE}/api/monthly-macd-picks`;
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
