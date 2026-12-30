import { CLOUD_WORKER_BASE, workerFetch } from '../utils/authClient';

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
    const url = `${CLOUD_WORKER_BASE}/api/sector-flow${rebuild ? '?rebuild=1' : ''}`;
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

export interface ConceptFlowItem {
  date: string;
  conceptId: string;
  conceptName: string;
  kind: 'theme' | 'chain';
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

export interface ConceptFlowResponse {
  date: string;
  concepts: ConceptFlowItem[];
}

export const fetchConceptFlow = async (
  rebuild = false,
  kind?: 'theme' | 'chain'
): Promise<ConceptFlowResponse> => {
  try {
    const params = new URLSearchParams();
    if (rebuild) params.set('rebuild', '1');
    if (kind) params.set('kind', kind);
    const qs = params.toString();
    const url = `${CLOUD_WORKER_BASE}/api/concept-flow${qs ? `?${qs}` : ''}`;
    const response = await workerFetch(url);
    const result = await response.json();
    if (result.success && Array.isArray(result.concepts)) {
      return {
        date: result.date || '',
        concepts: result.concepts,
      };
    }
    return { date: '', concepts: [] };
  } catch (error) {
    console.error('Error fetching concept money flow:', error);
    return { date: '', concepts: [] };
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
  turnoverRatio?: number;
  ratioDiff1d?: number;
  ratioDiff5d?: number;
  instNetAmount?: number;
  flowScore?: number;
  flowStatus?: 'sun' | 'snow' | 'neutral';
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
  const response = await workerFetch(`${CLOUD_WORKER_BASE}/api/concepts`);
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
  const url = `${CLOUD_WORKER_BASE}/api/concept-stocks?id=${encodeURIComponent(conceptId)}`;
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
  const response = await workerFetch(`${CLOUD_WORKER_BASE}/api/industries`);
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
  const url = `${CLOUD_WORKER_BASE}/api/industry-stocks?industry=${encodeURIComponent(industry)}`;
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
