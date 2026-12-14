/**
 * 共用量化核心：外資 + 投信 FIFO 持倉成本與佔市值比計算
 * Single Source of Truth: cloud-stock-chooser/src/core/instFifo.ts
 * （前端 stock-review 透過 scripts/sync-core.mjs 同步）
 */

export interface CorePriceBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  tradeValue?: number;
}

export interface CoreInstFlowBar extends CorePriceBar {
  netForeign: number;
  netTrust: number;
  netDealer?: number;
}

export interface CoreInstCostMetrics {
  date: string;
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

export interface FifoLot {
  shares: number;
  price: number;
}

export const getDailyAvgPrice = (d: CorePriceBar): number => {
  const tv = Number(d.tradeValue) || 0;
  const vol = Number(d.volume) || 0;
  if (tv > 0 && vol > 0) {
    const vwap = tv / vol;
    // 合理性檢查：真實日均價應落在當日最低～最高價區間內 (保留 1% 容許誤差以防零股/鉅額偏差)
    if (d.low > 0 && d.high > 0) {
      if (vwap >= d.low * 0.99 && vwap <= d.high * 1.01) return vwap;
    } else if (vwap > 0) {
      return vwap;
    }
  }
  return d.open > 0 && d.high > 0 && d.low > 0 ? (d.open + d.high + d.low + d.close) / 4 : d.close;
};

export const applyFifoFlow = (queue: FifoLot[], shares: number, price: number): void => {
  if (shares > 0) {
    queue.push({ shares, price });
  } else if (shares < 0) {
    let rem = -shares;
    while (rem > 0 && queue.length > 0) {
      const front = queue[0];
      if (front.shares <= rem) {
        rem -= front.shares;
        queue.shift();
      } else {
        front.shares -= rem;
        rem = 0;
      }
    }
  }
};

/**
 * 外資與投信各自維護獨立的 FIFO 庫存佇列，避免雙方對作互相抵消，且賣出時先進先出扣除舊成本
 */
export const calcFifoAvgCostFromSlice = (
  slice: CoreInstFlowBar[],
  fallbackPrice?: number
): number | undefined => {
  const foreignLots: FifoLot[] = [];
  const trustLots: FifoLot[] = [];
  for (const d of slice) {
    const avgP = getDailyAvgPrice(d);
    if (avgP <= 0) continue;
    applyFifoFlow(foreignLots, Number(d.netForeign) || 0, avgP);
    applyFifoFlow(trustLots, Number(d.netTrust) || 0, avgP);
  }
  let totalShares = 0;
  let totalAmount = 0;
  for (const lot of foreignLots) {
    totalShares += lot.shares;
    totalAmount += lot.shares * lot.price;
  }
  for (const lot of trustLots) {
    totalShares += lot.shares;
    totalAmount += lot.shares * lot.price;
  }
  if (totalShares > 0) {
    return Number((totalAmount / totalShares).toFixed(2));
  }
  return fallbackPrice;
};

/**
 * 計算個股 1、6、12 日「外資 + 投信」投入成本總金額佔該檔股票總市值百分比 (%) 與加權平均買進成本價
 */
export const calculateInstCostMetricsCore = (
  data: CoreInstFlowBar[],
  issuedShares: number
): CoreInstCostMetrics | null => {
  if (!data || data.length === 0 || !issuedShares || issuedShares <= 0) {
    return null;
  }

  // 過濾近 5 日平均成交量小於 200 張 (200,000 股) 的殭屍股
  const recentVolumes = data.slice(-5).map((c) => c.volume || 0);
  const avgVol5 =
    recentVolumes.length > 0
      ? recentVolumes.reduce((a, b) => a + b, 0) / recentVolumes.length
      : 0;
  if (avgVol5 < 200000) {
    return null;
  }

  const latest = data[data.length - 1];
  if (!latest || latest.close <= 0) {
    return null;
  }

  const marketCap = latest.close * issuedShares;
  if (marketCap <= 0) return null;

  const getInstCost = (d: CoreInstFlowBar) => {
    const instShares = (Number(d.netForeign) || 0) + (Number(d.netTrust) || 0);
    return instShares * getDailyAvgPrice(d);
  };

  const slice1 = data.slice(-1);
  const slice6 = data.slice(-6);
  const slice12 = data.slice(-12);

  const cost1d = slice1.reduce((acc, d) => acc + getInstCost(d), 0);
  const cost6d = slice6.reduce((acc, d) => acc + getInstCost(d), 0);
  const cost12d = slice12.reduce((acc, d) => acc + getInstCost(d), 0);

  const ratio1d = Number(((cost1d / marketCap) * 100).toFixed(3));
  const ratio6d = Number(((cost6d / marketCap) * 100).toFixed(3));
  const ratio12d = Number(((cost12d / marketCap) * 100).toFixed(3));

  const avgCost6d = calcFifoAvgCostFromSlice(slice6, latest.close) ?? latest.close;
  const avgCost12d = calcFifoAvgCostFromSlice(slice12, latest.close) ?? latest.close;

  return {
    date: latest.date,
    close: latest.close,
    ratio1d,
    ratio6d,
    ratio12d,
    cost1d: Math.round(cost1d),
    cost6d: Math.round(cost6d),
    cost12d: Math.round(cost12d),
    avgCost6d,
    avgCost12d,
  };
};

/**
 * 供前端 K 線圖繪製的 12 日與 60 日滾動外資+投信 FIFO 成本線
 */
export const computeRollingInstFifoSeries = (
  candles: CorePriceBar[],
  institutional: { date: string; netForeign: number; netTrust: number }[]
): { cost12: (number | undefined)[]; cost60: (number | undefined)[] } => {
  const cost12: (number | undefined)[] = [];
  const cost60: (number | undefined)[] = [];
  if (!candles || candles.length === 0 || !institutional || institutional.length === 0) {
    return { cost12, cost60 };
  }

  const instMap = new Map<string, { foreign: number; trust: number }>();
  for (const item of institutional) {
    instMap.set(item.date, {
      foreign: Number(item.netForeign) || 0,
      trust: Number(item.netTrust) || 0,
    });
  }

  const calcRollingFifo = (endIdx: number, windowSize: number): number | undefined => {
    const foreignLots: FifoLot[] = [];
    const trustLots: FifoLot[] = [];
    const startIdx = Math.max(0, endIdx - windowSize + 1);
    for (let j = startIdx; j <= endIdx; j++) {
      const flow = instMap.get(candles[j].date);
      if (!flow) continue;
      const avgP = getDailyAvgPrice(candles[j]);
      if (avgP <= 0) continue;
      applyFifoFlow(foreignLots, flow.foreign, avgP);
      applyFifoFlow(trustLots, flow.trust, avgP);
    }
    let totalShares = 0;
    let totalAmount = 0;
    for (const lot of foreignLots) {
      totalShares += lot.shares;
      totalAmount += lot.shares * lot.price;
    }
    for (const lot of trustLots) {
      totalShares += lot.shares;
      totalAmount += lot.shares * lot.price;
    }
    return totalShares > 0 ? Number((totalAmount / totalShares).toFixed(2)) : undefined;
  };

  for (let i = 0; i < candles.length; i++) {
    cost12.push(calcRollingFifo(i, 12));
    cost60.push(calcRollingFifo(i, 60));
  }

  return { cost12, cost60 };
};
