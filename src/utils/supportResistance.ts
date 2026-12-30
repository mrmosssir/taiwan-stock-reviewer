import type { StockCandle } from '../api';

export interface SupportResistanceZone {
  type: 'resistance' | 'support';
  /** 1 = 最接近現價（近壓/近撐），2 = 次近（強壓/強撐） */
  rank: 1 | 2;
  top: number;
  bottom: number;
  /** 此區間首次形成轉折點的 K 棒日期 */
  startTime: string;
  /** 最近一次觸及此區間的 K 棒日期 */
  lastTouchTime: string;
  /** 視窗內有效觸及次數 */
  touches: number;
}

export interface SupportResistanceOptions {
  /** 從最新一根 K 棒往回看的固定波段視窗長度（預設 120 根） */
  lookback?: number;
  /** 轉折點左右確認根數（預設依長度自動選 5 或 3） */
  pivotWindow?: number;
  /** 最多顯示幾條壓力區（預設 2） */
  maxResistance?: number;
  /** 最多顯示幾條支撐區（預設 2） */
  maxSupport?: number;
  /** ATR 計算週期（預設 14） */
  atrPeriod?: number;
  /** 合併相近轉折點的 ATR 係數（預設 0.45） */
  mergeAtrFactor?: number;
  /** 單一區間最大寬度佔價位百分比上限（預設 0.025，即 2.5%，避免高波動個股色塊過寬） */
  maxBandPct?: number;
}

interface RawPivotZone {
  kind: 'high' | 'low';
  top: number;
  bottom: number;
  anchor: number;
  index: number;
  date: string;
  volume: number;
}

interface MergedCluster {
  top: number;
  bottom: number;
  weightedAnchorSum: number;
  weightSum: number;
  startIndex: number;
  startTime: string;
  lastTouchIndex: number;
  lastTouchTime: string;
  pivotCount: number;
  touches: number;
  volumeSum: number;
}

function computeRobustAtr(candles: StockCandle[], period: number): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    if (Number.isFinite(tr) && tr >= 0) {
      trs.push(tr);
    }
  }
  if (trs.length === 0) return 0;
  // 取近期視窗的中位數 TR，避免一兩根漲跌停爆波動把整個波段的區間寬度撐大
  const recent = trs.slice(-Math.max(period, 20)).sort((a, b) => a - b);
  const mid = Math.floor(recent.length / 2);
  return recent.length % 2 === 1 ? recent[mid] : (recent[mid - 1] + recent[mid]) / 2;
}

function roundPrice(val: number): number {
  if (val >= 1000) return Math.round(val * 10) / 10;
  return Math.round(val * 100) / 100;
}

/**
 * 計算近期波段的壓力與支撐區間（固定以最新收盤往回看 lookback 根，縮放/拖曳不跳動）
 */
export function computeSupportResistanceZones(
  candles: StockCandle[],
  options: SupportResistanceOptions = {}
): SupportResistanceZone[] {
  if (!candles || candles.length < 15) return [];

  const lookback = options.lookback ?? 120;
  const maxResistance = options.maxResistance ?? 2;
  const maxSupport = options.maxSupport ?? 2;
  const atrPeriod = options.atrPeriod ?? 14;
  const mergeAtrFactor = options.mergeAtrFactor ?? 0.45;
  const maxBandPct = options.maxBandPct ?? 0.025;

  const slice = candles.slice(-lookback);
  const len = slice.length;
  const lastCandle = slice[len - 1];
  const lastClose = lastCandle.close;
  if (!Number.isFinite(lastClose) || lastClose <= 0) return [];

  const pivotWindow = options.pivotWindow ?? (len >= 50 ? 5 : 3);

  const rawAtr = computeRobustAtr(slice, atrPeriod);
  const atr = rawAtr > 0 ? rawAtr : lastClose * 0.015;
  const getMinBand = (price: number) => Math.min(atr * 0.15, price * (maxBandPct * 0.35));
  const getMaxSingleBand = (price: number) => Math.min(atr * 0.4, price * (maxBandPct * 0.72));
  const getMaxMergedBand = (price: number) => Math.min(atr * 0.55, price * maxBandPct);

  const avgVol =
    slice.reduce((acc, c) => acc + (Number.isFinite(c.volume) ? c.volume : 0), 0) / len;

  // 1. 偵測局部波段高點 / 低點（右側允許縮短到至少 2 根，才能及時抓到近期剛形成的新轉折）
  const pivots: RawPivotZone[] = [];
  for (let i = pivotWindow; i <= len - 3; i++) {
    const cur = slice[i];
    const rightSpan = Math.min(pivotWindow, len - 1 - i);
    if (rightSpan < 2) continue;

    let isSwingHigh = true;
    let isSwingLow = true;

    for (let j = i - pivotWindow; j <= i + rightSpan; j++) {
      if (j === i) continue;
      if (slice[j].high > cur.high) isSwingHigh = false;
      if (slice[j].low < cur.low) isSwingLow = false;
      if (!isSwingHigh && !isSwingLow) break;
    }

    if (isSwingHigh) {
      const bodyTop = Math.max(cur.open, cur.close);
      const minBand = getMinBand(cur.high);
      const maxSingleBand = getMaxSingleBand(cur.high);
      const top = cur.high;
      let bottom = bodyTop;
      if (top - bottom < minBand) {
        bottom = Math.max(cur.low, top - Math.min(atr * 0.22, cur.high * (maxBandPct * 0.5)));
      }
      if (top - bottom > maxSingleBand) {
        bottom = top - maxSingleBand;
      }
      if (top <= bottom) {
        bottom = top - minBand;
      }
      pivots.push({
        kind: 'high',
        top,
        bottom,
        anchor: top,
        index: i,
        date: cur.date,
        volume: cur.volume || 0,
      });
    }

    if (isSwingLow) {
      const bodyBottom = Math.min(cur.open, cur.close);
      const minBand = getMinBand(cur.low);
      const maxSingleBand = getMaxSingleBand(cur.low);
      const bottom = cur.low;
      let top = bodyBottom;
      if (top - bottom < minBand) {
        top = Math.min(cur.high, bottom + Math.min(atr * 0.22, cur.low * (maxBandPct * 0.5)));
      }
      if (top - bottom > maxSingleBand) {
        top = bottom + maxSingleBand;
      }
      if (top <= bottom) {
        top = bottom + minBand;
      }
      pivots.push({
        kind: 'low',
        top,
        bottom,
        anchor: bottom,
        index: i,
        date: cur.date,
        volume: cur.volume || 0,
      });
    }
  }

  // 若波段太單邊導致沒有轉折點，退回取視窗內最高／最低點
  if (pivots.length === 0) {
    let hiIdx = 0;
    let loIdx = 0;
    for (let i = 1; i < len; i++) {
      if (slice[i].high > slice[hiIdx].high) hiIdx = i;
      if (slice[i].low < slice[loIdx].low) loIdx = i;
    }
    const hiBar = slice[hiIdx];
    const loBar = slice[loIdx];
    pivots.push({
      kind: 'high',
      top: hiBar.high,
      bottom: Math.max(hiBar.low, hiBar.high - getMaxSingleBand(hiBar.high)),
      anchor: hiBar.high,
      index: hiIdx,
      date: hiBar.date,
      volume: hiBar.volume || 0,
    });
    pivots.push({
      kind: 'low',
      top: Math.min(loBar.high, loBar.low + getMaxSingleBand(loBar.low)),
      bottom: loBar.low,
      anchor: loBar.low,
      index: loIdx,
      date: loBar.date,
      volume: loBar.volume || 0,
    });
  }

  // 2. 依價格中心排序，合併相近（重疊或距離 <= mergeAtrFactor * ATR）的轉折區間
  pivots.sort((a, b) => (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2);

  const clusters: MergedCluster[] = [];

  for (const p of pivots) {
    const volWeight = avgVol > 0 ? Math.min(2.5, Math.max(0.5, p.volume / avgVol)) : 1;
    const prev = clusters[clusters.length - 1];
    const mergeGap = Math.min(atr * mergeAtrFactor, p.anchor * (maxBandPct * 0.9));

    if (prev && p.bottom <= prev.top + mergeGap) {
      const nextTop = Math.max(prev.top, p.top);
      const nextBottom = Math.min(prev.bottom, p.bottom);
      prev.weightedAnchorSum += p.anchor * volWeight;
      prev.weightSum += volWeight;
      prev.pivotCount += 1;
      prev.volumeSum += p.volume;

      if (p.index < prev.startIndex) {
        prev.startIndex = p.index;
        prev.startTime = p.date;
      }
      if (p.index > prev.lastTouchIndex) {
        prev.lastTouchIndex = p.index;
        prev.lastTouchTime = p.date;
      }

      const center = prev.weightedAnchorSum / prev.weightSum;
      const maxMergedBand = getMaxMergedBand(center);
      if (nextTop - nextBottom <= maxMergedBand) {
        prev.top = nextTop;
        prev.bottom = nextBottom;
      } else {
        // 避免盤整區過度膨脹：以加權中心收斂在 maxMergedBand 內
        prev.top = Math.min(nextTop, center + maxMergedBand / 2);
        prev.bottom = Math.max(nextBottom, center - maxMergedBand / 2);
      }
    } else {
      clusters.push({
        top: p.top,
        bottom: p.bottom,
        weightedAnchorSum: p.anchor * volWeight,
        weightSum: volWeight,
        startIndex: p.index,
        startTime: p.date,
        lastTouchIndex: p.index,
        lastTouchTime: p.date,
        pivotCount: 1,
        touches: 1,
        volumeSum: p.volume,
      });
    }
  }

  // 3. 統計每個區間在視窗內被實際觸及的次數（相隔至少 3 根才算獨立一次觸及）
  for (const c of clusters) {
    let touches = 0;
    let lastHit = -10;
    for (let i = c.startIndex; i < len; i++) {
      const bar = slice[i];
      const overlaps = bar.high >= c.bottom && bar.low <= c.top;
      if (overlaps && i - lastHit >= 3) {
        touches += 1;
        lastHit = i;
        if (i > c.lastTouchIndex) {
          c.lastTouchIndex = i;
          c.lastTouchTime = bar.date;
        }
      }
    }
    c.touches = Math.max(c.pivotCount, touches);
  }

  // 4. 依最新收盤價區分壓力區 / 支撐區（含支撐壓力互換），並計分排序
  interface ScoredZone {
    type: 'resistance' | 'support';
    top: number;
    bottom: number;
    startTime: string;
    lastTouchTime: string;
    touches: number;
    distance: number;
    score: number;
  }

  const resistanceCandidates: ScoredZone[] = [];
  const supportCandidates: ScoredZone[] = [];

  for (const c of clusters) {
    const mid = (c.top + c.bottom) / 2;
    const isResistance =
      c.bottom > lastClose || (lastClose >= c.bottom && lastClose <= c.top && lastClose <= mid);
    const type: 'resistance' | 'support' = isResistance ? 'resistance' : 'support';

    const distance = isResistance
      ? Math.max(0, c.bottom - lastClose)
      : Math.max(0, lastClose - c.top);
    const distanceInAtr = distance / atr;

    const recencyScore = (c.lastTouchIndex / Math.max(1, len - 1)) * 2.0;
    const volBonus =
      avgVol > 0 ? Math.min(1.5, (c.volumeSum / Math.max(1, c.pivotCount) / avgVol) * 0.6) : 0;
    const touchScore = Math.min(8, c.touches * 1.8) + Math.min(4, c.pivotCount * 1.2);
    const distancePenalty = distanceInAtr * 0.35;

    const scored: ScoredZone = {
      type,
      top: roundPrice(c.top),
      bottom: roundPrice(c.bottom),
      startTime: c.startTime,
      lastTouchTime: c.lastTouchTime,
      touches: c.touches,
      distance,
      score: touchScore + recencyScore + volBonus - distancePenalty,
    };

    if (type === 'resistance') {
      resistanceCandidates.push(scored);
    } else {
      supportCandidates.push(scored);
    }
  }

  const minSeparation = atr * 0.35;

  const pickTopZones = (candidates: ScoredZone[], limit: number): SupportResistanceZone[] => {
    // 先依綜合強度高到低挑選，確保彼此不重疊且保有最小間距
    const byScore = [...candidates].sort((a, b) => b.score - a.score);
    const picked: ScoredZone[] = [];
    for (const cand of byScore) {
      if (picked.length >= limit) break;
      const tooClose = picked.some(
        (p) => !(cand.bottom > p.top + minSeparation || cand.top < p.bottom - minSeparation)
      );
      if (!tooClose) {
        picked.push(cand);
      }
    }

    // 選完後依距離現價由近到遠排序：rank 1 = 近壓/近撐，rank 2 = 次近（遠壓/遠撐）
    picked.sort((a, b) => a.distance - b.distance);
    return picked.map((z, idx) => ({
      type: z.type,
      rank: (idx + 1) as 1 | 2,
      top: z.top,
      bottom: z.bottom,
      startTime: z.startTime,
      lastTouchTime: z.lastTouchTime,
      touches: z.touches,
    }));
  };

  const resistances = pickTopZones(resistanceCandidates, maxResistance);
  const supports = pickTopZones(supportCandidates, maxSupport);

  return [...resistances, ...supports];
}
