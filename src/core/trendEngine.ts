/**
 * 共用量化核心：個股波段趨勢策略（trend_v1）雙軌進出場引擎
 * Single Source of Truth: cloud-stock-chooser/src/core/trendEngine.ts
 * （前端 stock-review 透過 scripts/sync-core.mjs 同步）
 *
 * 注意：此策略引擎使用 technicalindicators 的 Stochastic (SMA 平滑 KD)，
 * 與前端 KLineChart 副圖顯示的台股遞迴 KD（2/3 前K + 1/3 RSV）刻意維持獨立，
 * 以確保歷史回測與選股命中結果 100% 不變。
 */
import { SMA, MACD, Stochastic, BollingerBands, RSI } from 'technicalindicators';

export interface CoreTrendBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  netForeign: number;
  netTrust: number;
  netDealer: number;
}

export interface CoreTrendTicker {
  symbol: string;
  market?: string;
  issuedShares?: number;
}

export interface CoreTrendMarker {
  time: string;
  position: 'aboveBar' | 'belowBar' | 'inBar';
  color: string;
  shape: 'circle' | 'square' | 'arrowUp' | 'arrowDown';
  text: string;
  score?: number;
}

export interface CoreActiveSignalState {
  status: 'long';
  date: string;
  price: number;
  score: number;
}

export interface CoreTrendRunOptions {
  /** 是否產生「加碼」訊號（前端 K 線圖為 true，後端掃描為 false） */
  includeAddSignals?: boolean;
  /** 啟動標籤是否附帶分數文字，例如 `啟動(75)`（前端為 true，後端為 false 且存於 marker.score） */
  includeScoreInText?: boolean;
  /** 備援大型股判定：最新季營收 > 200 億台幣（僅前端有財報時傳入） */
  latestQuarterRevenue?: number;
}

export interface CoreTrendRunResult {
  markers: CoreTrendMarker[];
  isLargeCap: boolean;
  finalState: {
    currentTrend: 'long' | null;
    trendDuration: number;
    startPrice: number;
    highestPrice: number;
    addCount: number;
  };
  indicators: {
    ma10: (number | null)[];
    ma20: (number | null)[];
    ma5Vol: (number | null)[];
  };
}

const padData = (input: number[], result: number[]): (number | null)[] => {
  const diff = input.length - result.length;
  const padded = new Array(diff).fill(null);
  return [...padded, ...result];
};

export const MEGA_CAP_SYMBOLS = [
  '2330', '2317', '2454', '2308', '2337', '2382', '2881', '2882',
  '2891', '2412', '2886', '2884', '2892', '1301', '1303', '2002',
];

export const isLargeCapStockCore = (
  closes: number[],
  ticker: CoreTrendTicker | null,
  latestQuarterRevenue = 0
): boolean => {
  if (ticker?.market === 'OTC') {
    return false;
  }
  if (ticker && MEGA_CAP_SYMBOLS.includes(ticker.symbol)) {
    return true;
  }
  if (ticker && ticker.issuedShares && ticker.issuedShares > 0 && closes.length > 0) {
    const latestClose = closes[closes.length - 1];
    return latestClose * ticker.issuedShares > 100000000000;
  }
  if (latestQuarterRevenue > 20000000000) {
    return true;
  }
  return false;
};

export const evaluateTrendSignalsCore = (
  data: CoreTrendBar[],
  ticker: CoreTrendTicker | null,
  options: CoreTrendRunOptions = {}
): CoreTrendRunResult => {
  const includeAddSignals = Boolean(options.includeAddSignals);
  const includeScoreInText = Boolean(options.includeScoreInText);
  const issuedShares = ticker?.issuedShares || 0;

  if (data.length < 60) {
    return {
      markers: [],
      isLargeCap: false,
      finalState: {
        currentTrend: null,
        trendDuration: 0,
        startPrice: 0,
        highestPrice: 0,
        addCount: 0,
      },
      indicators: { ma10: [], ma20: [], ma5Vol: [] },
    };
  }

  const closes = data.map((c) => c.close);
  const highs = data.map((c) => c.high);
  const lows = data.map((c) => c.low);
  const volumes = data.map((c) => c.volume);
  const dates = data.map((c) => c.date);

  const isLargeCap = isLargeCapStockCore(closes, ticker, options.latestQuarterRevenue || 0);

  const ma5 = padData(closes, SMA.calculate({ period: 5, values: closes }));
  const ma10 = padData(closes, SMA.calculate({ period: 10, values: closes }));
  const ma20 = padData(closes, SMA.calculate({ period: 20, values: closes }));
  const ma5Vol = padData(volumes, SMA.calculate({ period: 5, values: volumes }));
  const ma20Vol = padData(volumes, SMA.calculate({ period: 20, values: volumes }));

  const macdRaw = MACD.calculate({
    values: closes,
    fastPeriod: 12,
    slowPeriod: 26,
    signalPeriod: 9,
    SimpleMAOscillator: false,
    SimpleMASignal: false,
  });
  const macdHist = new Array(closes.length - macdRaw.length)
    .fill(null)
    .concat(macdRaw.map((m) => m.histogram));

  const stochRaw = Stochastic.calculate({
    high: highs,
    low: lows,
    close: closes,
    period: 9,
    signalPeriod: 3,
  });
  const kLine = new Array(closes.length - stochRaw.length)
    .fill(null)
    .concat(stochRaw.map((s) => s.k));
  const dLine = new Array(closes.length - stochRaw.length)
    .fill(null)
    .concat(stochRaw.map((s) => s.d));

  const bbRaw = BollingerBands.calculate({ period: 20, stdDev: 2, values: closes });
  const bbUpper = padData(closes, bbRaw.map((b) => b.upper));
  const bbWidth = padData(closes, bbRaw.map((b) => (b.upper - b.lower) / b.middle));

  const rsi = padData(closes, RSI.calculate({ period: 14, values: closes }));

  const markers: CoreTrendMarker[] = [];
  let currentTrend: 'long' | null = null;
  let trendDuration = 0;
  let startPrice = 0;
  let highestPrice = 0;
  let lastAddIndex = 0;
  let addCount = 0;

  for (let i = 60; i < data.length; i++) {
    const date = dates[i];
    const close = closes[i];
    const openPrice = data[i].open;
    const prevClose = closes[i - 1];
    const prev2Close = closes[i - 2];
    const high = highs[i];
    const low = lows[i];
    const vol = volumes[i];

    const m5 = ma5[i] ?? 0;
    const m10 = ma10[i] ?? 0;
    const m20 = ma20[i] ?? 0;
    const m5v = ma5Vol[i] ?? 0;
    const m20v = ma20Vol[i] ?? 0;
    const mh = macdHist[i] ?? 0;
    const prevMh = macdHist[i - 1] ?? 0;
    const k = kLine[i] ?? 0;
    const d = dLine[i] ?? 0;
    const bbU = bbUpper[i] ?? 0;
    const bbW = bbWidth[i] ?? 0;
    const prevBbW = bbWidth[i - 1] ?? 0;
    const rsiVal = rsi[i] ?? 50;

    const instToday = data[i];
    const instPrev1 = data[i - 1];
    const instPrev2 = data[i - 2];
    const todayTrustNet = instToday.netTrust || 0;
    const todayForeignNet = instToday.netForeign || 0;
    const todayDealerNet = instToday.netDealer || 0;
    const todayMajorNet = todayTrustNet + todayForeignNet + todayDealerNet;
    const major3DaysNet =
      (todayForeignNet + todayTrustNet) +
      ((instPrev1.netForeign || 0) + (instPrev1.netTrust || 0)) +
      ((instPrev2.netForeign || 0) + (instPrev2.netTrust || 0));

    let trustRatioDaily = 0;
    let foreignTrustRatioDaily = 0;
    if (issuedShares > 0) {
      trustRatioDaily = (todayTrustNet / issuedShares) * 100;
      foreignTrustRatioDaily = (todayMajorNet / issuedShares) * 100;
    }

    const bias20 = m20 > 0 ? (close - m20) / m20 : 0;

    if (currentTrend === 'long') {
      trendDuration++;
      if (high > highestPrice) {
        highestPrice = high;
      }

      // 1. 雙軌制平倉防護
      let shouldExit = false;

      if (isLargeCap) {
        const breakdownMA20 =
          (close < m20 && prevClose < m20 && prev2Close < m20) ||
          (close < m20 * 0.99 && major3DaysNet < 0);
        const prev20Low = Math.min(...lows.slice(i - 20, i));
        const structureBreak = close < prev20Low;
        const strictStop = trendDuration <= 10 && close < startPrice * 0.92;

        shouldExit = breakdownMA20 || structureBreak || strictStop;
      } else {
        const maxGain = startPrice > 0 ? (highestPrice - startPrice) / startPrice : 0;
        const isClimaxSubside =
          openPrice > 0 &&
          (openPrice - close) / openPrice > 0.05 &&
          m5v > 0 &&
          vol / m5v > 3.0 &&
          high > low &&
          (close - low) / (high - low) < 0.15 &&
          close < m10;
        const strictStop = trendDuration <= 10 && close < startPrice * 0.92;

        if (maxGain > 0.40) {
          const prevM10 = ma10[i - 1] ?? 0;
          const breakdownMA10TwoDays = close < m10 && prevClose < prevM10;
          const breakdownMA20 = close < m20;
          const trailingStop = close < highestPrice * 0.85 && close < m10;
          shouldExit = breakdownMA10TwoDays || breakdownMA20 || trailingStop || isClimaxSubside;
        } else if (maxGain >= 0.15) {
          const breakdownMA20 =
            (close < m20 && prevClose < m20) ||
            (close < m20 && major3DaysNet < 0);
          const prev8Low = Math.min(...lows.slice(i - 8, i));
          const structureBreak = close < prev8Low;
          shouldExit = breakdownMA20 || structureBreak || isClimaxSubside;
        } else {
          const breakdownMA20 =
            (close < m20 && prevClose < m20 && prev2Close < m20) ||
            (close < m20 * 0.98 && (todayMajorNet < 0 || major3DaysNet < 0));
          const prev15Low = Math.min(...lows.slice(i - 15, i));
          const structureBreak = close < prev15Low;
          shouldExit = breakdownMA20 || structureBreak || isClimaxSubside || strictStop;
        }
      }

      if (shouldExit) {
        markers.push({
          time: date,
          position: 'aboveBar',
          color: '#ff9800',
          shape: 'arrowDown',
          text: '平倉',
        });
        currentTrend = null;
        trendDuration = 0;
        startPrice = 0;
        highestPrice = 0;
        lastAddIndex = 0;
        addCount = 0;
        continue;
      }

      // 2. 加碼邏輯 (僅前端圖表啟用)
      if (includeAddSignals && i - lastAddIndex >= 5 && trendDuration >= 5 && addCount < 2) {
        const midTermBullish = m10 > m20;
        const strictBullishArray = m5 > m10 && m10 > m20;

        const isTouchingMA = low <= m10 * 1.015 && close >= m20 * 0.99;
        const isRedCandle = close >= openPrice;
        const hasLowerShadow = high > low && (close - low) / (high - low) > 0.5;
        const validTouchMA = isTouchingMA && (isRedCandle || hasLowerShadow);

        const kdCross = k > d && kLine[i - 1]! <= dLine[i - 1]! && k < 75;
        const macdStrengthening = mh > prevMh && mh > 0;
        const validIndicator = strictBullishArray && kdCross && macdStrengthening;

        const dailyGain = prevClose > 0 ? (close - prevClose) / prevClose : 0;

        let instBuySupport = false;
        let safeBias = false;

        if (isLargeCap) {
          instBuySupport = (todayForeignNet > 0 || todayTrustNet > 0) && major3DaysNet > 0;
          safeBias = bias20 < 0.10;
        } else {
          instBuySupport =
            ((todayForeignNet > 0 || todayTrustNet > 0) && major3DaysNet > 0) ||
            (m20v > 0 && vol / m20v > 1.5 && dailyGain > 0.02);
          safeBias = bias20 < 0.15;
        }

        if (midTermBullish && (validTouchMA || validIndicator) && instBuySupport && safeBias) {
          markers.push({
            time: date,
            position: 'belowBar',
            color: '#2196F3',
            shape: 'arrowUp',
            text: '加碼',
          });
          lastAddIndex = i;
          addCount++;
        }
      }
    } else {
      // 3. 啟動條件：20 日均量 >= 200 張 (200,000 股) 且 20 日乖離 >= -5%
      if (m20v >= 200000 && bias20 >= -0.05) {
        let score = 0;

        let baseVol = false;
        let baseBullish = false;
        let baseNearMA = false;
        let baseInst = false;

        const macdSynergy = mh > 0 || (mh > prevMh && mh > -0.02);

        if (isLargeCap) {
          baseVol = m20v > 0 ? m5v / m20v > 1.10 || vol / m20v > 1.15 : false;
          baseBullish = rsiVal > 40 && rsiVal < 82 && macdSynergy && k > d;
          baseNearMA = close > m20 && bias20 < 0.05;
          baseInst =
            issuedShares > 0
              ? trustRatioDaily > 0.015 || foreignTrustRatioDaily > 0.03
              : todayMajorNet > 0;
        } else {
          baseVol = m20v > 0 ? m5v / m20v > 1.58 || vol / m20v > 2.0 : false;
          baseBullish = rsiVal > 40 && rsiVal < 86 && macdSynergy && k > d;
          const isBbOpening = bbW > prevBbW * 1.05 && close >= bbU * 0.99;
          baseNearMA = (close > m20 && bias20 < 0.08) || isBbOpening;
          baseInst =
            issuedShares > 0
              ? trustRatioDaily > 0.03 || foreignTrustRatioDaily > 0.05
              : todayMajorNet > 0;
        }

        if (baseVol) score += 15;
        if (baseBullish) score += 15;
        if (baseNearMA) score += 15;
        if (baseInst) score += 15;

        // 動能外卡加分 (最高 40 分)
        const volRatio = m20v > 0 ? vol / m20v : 1;
        score += Math.min(15, Math.max(0, (volRatio - 1) * 10));

        if (trustRatioDaily > 0) score += Math.min(10, trustRatioDaily * 100);
        if (todayTrustNet > 0 && todayForeignNet > 0 && issuedShares > 0) {
          score += 5;
        }

        if (rsiVal >= 55 && rsiVal <= 80) {
          score += Math.min(10, (rsiVal - 55) * (10 / 25));
        }

        score = Math.min(100, score);

        if (score >= 60) {
          const roundedScore = Math.round(score);
          const marker: CoreTrendMarker = {
            time: date,
            position: 'belowBar',
            color: '#e91e63',
            shape: 'arrowUp',
            text: includeScoreInText ? `啟動(${roundedScore})` : '啟動',
          };
          if (!includeScoreInText) {
            marker.score = roundedScore;
          }
          markers.push(marker);
          currentTrend = 'long';
          trendDuration = 0;
          startPrice = close;
          highestPrice = high;
          lastAddIndex = i;
          addCount = 0;
        }
      }
    }
  }

  return {
    markers,
    isLargeCap,
    finalState: {
      currentTrend,
      trendDuration,
      startPrice,
      highestPrice,
      addCount,
    },
    indicators: {
      ma10,
      ma20,
      ma5Vol,
    },
  };
};

export const getActiveSignalStateCore = (
  markers: CoreTrendMarker[],
  data: { date: string; close: number }[]
): CoreActiveSignalState | null => {
  if (!markers || markers.length === 0) return null;
  const lastMarker = markers[markers.length - 1];
  if (lastMarker.shape === 'arrowUp' && lastMarker.color === '#e91e63') {
    const startCandle = data.find((d) => d.date === lastMarker.time);
    return {
      status: 'long',
      date: lastMarker.time,
      price: startCandle?.close || 0,
      score: lastMarker.score || 0,
    };
  }
  return null;
};
