import type { StockCandle, InstitutionalData, StockTicker, ComprehensiveFinancials, MarketDailyRecord } from '../api';
import type { SeriesMarker, Time } from 'lightweight-charts';
import { evaluateTrendSignalsCore } from '../core/trendEngine';

// Helper to normalize date string to YYYY-MM-DD
const normalizeDate = (d: string) => d.split('T')[0].replace(/\//g, '-');

export const SIGNAL_STRATEGIES = [
  { id: 'trend_v1', name: '波段趨勢策略 (原版)' },
];

export interface StockExitConditionItem {
  label: string;
  detail: string;
  highlight?: boolean;
}

export interface StockExitHint {
  positionLabel: string;
  stageLabel: string;
  urgency: 'normal' | 'watch';
  conditions: StockExitConditionItem[];
}

export interface StockSignalsWithHint {
  markers: SeriesMarker<Time>[];
  exitHint: StockExitHint | null;
}

const fmtPrice = (price: number): string => {
  if (!Number.isFinite(price) || price <= 0) return '-';
  return Number(price.toFixed(2)).toString();
};

const fmtVolLots = (shares: number): string => {
  if (!Number.isFinite(shares) || shares <= 0) return '-';
  const lots = Math.round(shares / 1000);
  return `${Math.max(1, lots).toLocaleString()} 張`;
};

const calculateTrendStrategyInternal = (
  candles: StockCandle[],
  institutional: InstitutionalData[],
  ticker: StockTicker | null = null,
  financials?: ComprehensiveFinancials,
  enforceDailyLimit = true
): StockSignalsWithHint => {
  if (candles.length < 60) {
    return { markers: [], exitHint: null };
  }

  const instMap = new Map(institutional.map((i) => [normalizeDate(i.date), i]));
  const bars = candles.map((c) => {
    const inst = instMap.get(normalizeDate(c.date));
    return {
      date: c.date,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      netForeign: inst?.netForeign || 0,
      netTrust: inst?.netTrust || 0,
      netDealer: inst?.netDealer || 0,
    };
  });

  const latestQuarterRevenue =
    financials && financials.revenue.length > 0
      ? financials.revenue[financials.revenue.length - 1].value
      : 0;

  const coreResult = evaluateTrendSignalsCore(bars, ticker, {
    includeAddSignals: true,
    includeScoreInText: true,
    latestQuarterRevenue,
  });

  const markers: SeriesMarker<Time>[] = coreResult.markers.map((m) => ({
    time: m.time as Time,
    position: m.position,
    color: m.color,
    shape: m.shape,
    text: m.text,
  }));

  const closes = candles.map((c) => c.close);
  const lows = candles.map((c) => c.low);
  const { isLargeCap } = coreResult;
  const { currentTrend, trendDuration, startPrice, highestPrice, addCount } = coreResult.finalState;
  const { ma10, ma20, ma5Vol } = coreResult.indicators;

  let exitHint: StockExitHint | null = null;
  const lastIdx = candles.length - 1;
  if (currentTrend === 'long' && lastIdx >= 20) {
    const lastClose = closes[lastIdx];
    const prevClose = closes[lastIdx - 1];
    const lastM10 = ma10[lastIdx] ?? 0;
    const lastM20 = ma20[lastIdx] ?? 0;
    const lastM5v = ma5Vol[lastIdx] ?? 0;
    const nextDuration = trendDuration + 1;

    const positionLabel = addCount > 0 ? `已加碼 (${addCount} 次)` : '啟動中';
    const conditions: StockExitConditionItem[] = [];
    let urgency: 'normal' | 'watch' = 'normal';
    let stageLabel = '底部洗盤期';
    // 台股日線單日跌停限制 10%：低於昨日收盤價 * 0.90 的價位明天不可能觸及，不顯示
    const minReachableClose = enforceDailyLimit ? lastClose * 0.9 : 0;
    const isReachable = (price: number) => price > 0 && price >= minReachableClose;

    if (isLargeCap) {
      stageLabel = '大型權值股';
      const prev20Low = Math.min(...lows.slice(Math.max(0, lastIdx - 19), lastIdx + 1));
      if (isReachable(prev20Low)) {
        conditions.push({
          label: '波段破低',
          detail: `收盤 < ${fmtPrice(prev20Low)} 元（近 20 日低點）`,
          highlight: lastClose <= prev20Low * 1.02,
        });
        if (lastClose <= prev20Low * 1.02) urgency = 'watch';
      }

      if (nextDuration <= 10 && startPrice > 0) {
        const stopPrice = startPrice * 0.92;
        if (isReachable(stopPrice)) {
          conditions.push({
            label: '起漲停損',
            detail: `收盤 < ${fmtPrice(stopPrice)} 元（起漲價 -8%）`,
            highlight: lastClose <= stopPrice * 1.02,
          });
          if (lastClose <= stopPrice * 1.02) urgency = 'watch';
        }
      }

      if (lastM20 > 0) {
        if (lastClose < lastM20 && prevClose < lastM20 && isReachable(lastM20)) {
          urgency = 'watch';
          conditions.unshift({
            label: '連破月線警戒',
            detail: `已連 2 日低於月線，續收 < ${fmtPrice(lastM20)} 元（MA20）即平倉`,
            highlight: true,
          });
        } else {
          const ma20Guard = lastM20 * 0.99;
          if (isReachable(ma20Guard)) {
            conditions.push({
              label: '月線＋法人',
              detail: `收盤 < ${fmtPrice(ma20Guard)} 元（MA20 -1%）且近 3 日外投合計賣超`,
              highlight: lastClose < lastM20,
            });
            if (lastClose < lastM20) urgency = 'watch';
          }
        }
      }
    } else {
      const maxGain = startPrice > 0 ? (highestPrice - startPrice) / startPrice : 0;

      if (maxGain > 0.4) {
        stageLabel = '主升狂飆期';
        if (lastM10 > 0 && lastClose < lastM10 && isReachable(lastM10)) {
          urgency = 'watch';
          conditions.push({
            label: '10日線警戒',
            detail: `今日已跌破 10MA，續收 < ${fmtPrice(lastM10)} 元即平倉`,
            highlight: true,
          });
        }
        if (isReachable(lastM20)) {
          conditions.push({
            label: '破月線',
            detail: `收盤 < ${fmtPrice(lastM20)} 元（MA20）`,
            highlight: lastClose <= lastM20 * 1.02,
          });
          if (lastClose <= lastM20 * 1.02) urgency = 'watch';
        }
        if (highestPrice > 0 && lastM10 > 0) {
          const trailPrice = highestPrice * 0.85;
          if (isReachable(Math.min(trailPrice, lastM10))) {
            conditions.push({
              label: '高檔回檔停利',
              detail: `收盤 < ${fmtPrice(trailPrice)} 元（高點回撤 15%）且低於 10MA (${fmtPrice(lastM10)} 元)`,
              highlight: lastClose <= trailPrice * 1.03,
            });
          }
        }
      } else if (maxGain >= 0.15) {
        stageLabel = '波段成長期';
        const prev8Low = Math.min(...lows.slice(Math.max(0, lastIdx - 7), lastIdx + 1));
        if (isReachable(prev8Low)) {
          conditions.push({
            label: '波段破低',
            detail: `收盤 < ${fmtPrice(prev8Low)} 元（近 8 日低點）`,
            highlight: lastClose <= prev8Low * 1.02,
          });
          if (lastClose <= prev8Low * 1.02) urgency = 'watch';
        }

        if (isReachable(lastM20)) {
          if (lastClose < lastM20) {
            urgency = 'watch';
            conditions.unshift({
              label: '月線連破警戒',
              detail: `今日已破月線，續收 < ${fmtPrice(lastM20)} 元（MA20）即平倉`,
              highlight: true,
            });
          } else {
            conditions.push({
              label: '月線＋法人',
              detail: `收盤 < ${fmtPrice(lastM20)} 元（MA20）且近 3 日外投合計賣超`,
            });
          }
        }
      } else {
        stageLabel = '底部洗盤期';
        const prev15Low = Math.min(...lows.slice(Math.max(0, lastIdx - 14), lastIdx + 1));
        if (isReachable(prev15Low)) {
          conditions.push({
            label: '波段破低',
            detail: `收盤 < ${fmtPrice(prev15Low)} 元（近 15 日低點）`,
            highlight: lastClose <= prev15Low * 1.02,
          });
          if (lastClose <= prev15Low * 1.02) urgency = 'watch';
        }

        if (nextDuration <= 10 && startPrice > 0) {
          const stopPrice = startPrice * 0.92;
          if (isReachable(stopPrice)) {
            conditions.push({
              label: '起漲停損',
              detail: `收盤 < ${fmtPrice(stopPrice)} 元（起漲價 -8%）`,
              highlight: lastClose <= stopPrice * 1.02,
            });
            if (lastClose <= stopPrice * 1.02) urgency = 'watch';
          }
        }

        if (lastM20 > 0) {
          if (lastClose < lastM20 && prevClose < lastM20 && isReachable(lastM20)) {
            urgency = 'watch';
            conditions.unshift({
              label: '連破月線警戒',
              detail: `已連 2 日低於月線，續收 < ${fmtPrice(lastM20)} 元（MA20）即平倉`,
              highlight: true,
            });
          } else {
            const ma20Guard = lastM20 * 0.98;
            if (isReachable(ma20Guard)) {
              conditions.push({
                label: '月線＋法人',
                detail: `收盤 < ${fmtPrice(ma20Guard)} 元（MA20 -2%）且法人賣超`,
                highlight: lastClose < lastM20,
              });
              if (lastClose < lastM20) urgency = 'watch';
            }
          }
        }
      }

      // 中小型股共用：爆量長黑防線（具體張數 + 10MA 價位，且 10MA 需在明日跌停範圍內）
      if (lastM5v > 0 && isReachable(lastM10)) {
        conditions.push({
          label: '爆量長黑',
          detail: `開高收黑跌 > 5%、量 > ${fmtVolLots(lastM5v * 3)}（5日均量 3 倍）且收 < ${fmtPrice(lastM10)} 元（MA10）`,
        });
      }
    }

    if (conditions.length > 0) {
      exitHint = {
        positionLabel,
        stageLabel,
        urgency,
        conditions,
      };
    }
  }

  return { markers, exitHint };
};

export const calculateSignalsWithExitHint = (
  _strategyId: string,
  candles: StockCandle[],
  institutional: InstitutionalData[],
  ticker: StockTicker | null = null,
  financials?: ComprehensiveFinancials,
  enforceDailyLimit = true
): StockSignalsWithHint => {
  return calculateTrendStrategyInternal(candles, institutional, ticker, financials, enforceDailyLimit);
};

export const calculateSignals = (
  strategyId: string,
  candles: StockCandle[],
  institutional: InstitutionalData[],
  ticker: StockTicker | null = null,
  financials?: ComprehensiveFinancials
): SeriesMarker<Time>[] => {
  return calculateSignalsWithExitHint(strategyId, candles, institutional, ticker, financials).markers;
};

// ============================================================================
// 大盤低頻大波段動態槓桿策略 V2 (大膽買轉折低點、高檔破線提前鎖利、守季線不砍阿呆谷)
// ============================================================================

export type MarketStrategyMode = 'advanced_3x' | 'steady_2_5x' | 'off';

export interface MarketSignalEvent {
  date: string;
  fromExposure: number;
  toExposure: number;
  signalText: string;
  color: string;
  isBuy: boolean;
  reason: string;
  close: number;
  score: number;
  bias20Pct: number;
}

export interface MarketPositionStatus {
  exposure: number;
  tierName: string;
  allocationText: string;
  altAllocationText: string;
  spot2xPct: number;
  margin2xPct: number;
  cashPct: number;
  lastSignalText: string;
  lastSignalDate: string;
  lastSignalReason: string;
  ma20: number;
  bias20Pct: number;
  scoreMa3: number;
  scoreMa5: number;
}

export interface MarketNextDayHint {
  targetLabel: string;
  conditionText: string;
  urgency: 'normal' | 'watch';
}

export interface MarketStrategyResult {
  markers: SeriesMarker<Time>[];
  currentPosition: MarketPositionStatus;
  events: MarketSignalEvent[];
  nextDayHints: {
    upgrade?: MarketNextDayHint;
    downgrade?: MarketNextDayHint;
  };
}

export const getMarketTierInfo = (exposure: number, mode: MarketStrategyMode = 'advanced_3x') => {
  if (exposure >= 2.5) {
    const is3x = mode === 'advanced_3x' || exposure >= 3.0;
    return {
      tierName: is3x ? '3.0x 主升滿倉檔' : '2.5x 主升穩健檔',
      allocationText: is3x
        ? '67% 0050正二現股 + 33% 自備款正二融資'
        : '83% 0050正二現股 + 17% 自備款正二融資',
      altAllocationText: is3x
        ? '總持倉為本金 150% 之正二市值 (整戶維持率 250%)'
        : '總持倉為本金 125% 之正二市值 (整戶維持率 357%)',
      spot2xPct: is3x ? 67 : 83,
      margin2xPct: is3x ? 33 : 17,
      cashPct: 0,
    };
  }
  if (exposure === 2.0) {
    return {
      tierName: '2.0x 波段主力檔',
      allocationText: '100% 0050正二現股 (0 融資)',
      altAllocationText: '全倉持有正二現股抱波段，等效 200% 大盤曝險',
      spot2xPct: 100,
      margin2xPct: 0,
      cashPct: 0,
    };
  }
  if (exposure === 1.0) {
    return {
      tierName: '1.0x 基礎試單 / 防守檔',
      allocationText: '50% 0050正二現股 + 50% 現金',
      altAllocationText: '或 100% 0050現股 (保留一半現金防震盪)',
      spot2xPct: 50,
      margin2xPct: 0,
      cashPct: 50,
    };
  }
  return {
    tierName: '0x 空手避險檔',
    allocationText: '100% 現金 (空手觀望)',
    altAllocationText: '全數資金退場避險，等待回檔站上5日線或突破月線訊號',
    spot2xPct: 0,
    margin2xPct: 0,
    cashPct: 100,
  };
};

export const calculateMarketStrategySignals = (
  records: MarketDailyRecord[],
  mode: MarketStrategyMode = 'advanced_3x'
): MarketStrategyResult => {
  const defaultTier = getMarketTierInfo(0, mode);
  if (!records || records.length === 0) {
    return {
      markers: [],
      currentPosition: {
        exposure: 0,
        ...defaultTier,
        lastSignalText: '無資料',
        lastSignalDate: '-',
        lastSignalReason: '-',
        ma20: 0,
        bias20Pct: 0,
        scoreMa3: 50,
        scoreMa5: 50,
      },
      events: [],
      nextDayHints: {},
    };
  }

  const maxLev = mode === 'steady_2_5x' ? 2.5 : 3.0;
  const markers: SeriesMarker<Time>[] = [];
  const events: MarketSignalEvent[] = [];

  let curExposure = 0;
  let lastSignalText = 'Sell All';
  let lastSignalDate = records[0].date;
  let lastSignalReason = '初始空手狀態';
  let lastChangeIdx = 0;
  let isLeftBottomHold = false;
  let bottomLow = 0;
  let recentPeakBias20 = 0;
  let lastSellClose = 0;
  let minCloseSinceSell = Infinity;
  let minScoreSinceSell = 100;

  // Precompute MA5, MA10, MA20, MA60, Score_MA3, Score_MA5 across all records
  const ma5List: number[] = [];
  const ma10List: number[] = [];
  const ma20List: number[] = [];
  const ma60List: number[] = [];
  const scoreMa3List: number[] = [];
  const scoreMa5List: number[] = [];

  for (let i = 0; i < records.length; i++) {
    const slice5 = records.slice(Math.max(0, i - 4), i + 1);
    ma5List.push(
      records[i].ma5 && records[i].ma5! > 0
        ? records[i].ma5!
        : slice5.reduce((sum, r) => sum + r.close, 0) / slice5.length
    );

    const slice10 = records.slice(Math.max(0, i - 9), i + 1);
    ma10List.push(slice10.reduce((sum, r) => sum + r.close, 0) / slice10.length);

    const slice20 = records.slice(Math.max(0, i - 19), i + 1);
    ma20List.push(
      records[i].ma20 && records[i].ma20! > 0
        ? records[i].ma20!
        : slice20.reduce((sum, r) => sum + r.close, 0) / slice20.length
    );

    const slice60 = records.slice(Math.max(0, i - 59), i + 1);
    ma60List.push(
      records[i].ma60 && records[i].ma60! > 0
        ? records[i].ma60!
        : slice60.reduce((sum, r) => sum + r.close, 0) / slice60.length
    );

    const slice3 = records.slice(Math.max(0, i - 2), i + 1);
    scoreMa3List.push(slice3.reduce((sum, r) => sum + r.score, 0) / slice3.length);
    scoreMa5List.push(slice5.reduce((sum, r) => sum + r.score, 0) / slice5.length);
  }

  for (let i = 2; i < records.length; i++) {
    const today = records[i];
    const prev = records[i - 1];
    const prev2 = records[i - 2];

    const ma5 = ma5List[i];
    const prevMa5 = ma5List[i - 1];
    const ma10 = ma10List[i];
    const prevMa10 = ma10List[i - 1];
    const ma20 = ma20List[i];
    const prevMa20 = ma20List[i - 1];
    const prev2Ma20 = ma20List[i - 2];
    const ma60 = ma60List[i];
    const scoreMa3 = scoreMa3List[i];
    const scoreMa5 = scoreMa5List[i];

    const bias20 = ma20 > 0 ? (today.close - ma20) / ma20 : 0;
    const prevBias20 = prevMa20 > 0 ? (prev.close - prevMa20) / prevMa20 : 0;
    const bias20Pct = Number((bias20 * 100).toFixed(2));
    const daysSinceChange = i - lastChangeIdx;

    if (curExposure > 0) {
      recentPeakBias20 = Math.max(recentPeakBias20, bias20);
    } else {
      recentPeakBias20 = 0;
      minCloseSinceSell = Math.min(minCloseSinceSell, today.low);
      minScoreSinceSell = Math.min(minScoreSinceSell, today.score);
    }

    // 若原本為左側/低接持倉，一旦正式站上月線 MA20 即轉為常態右側持倉
    if (isLeftBottomHold && today.close >= ma20) {
      isLeftBottomHold = false;
    }

    const isRedOrUp = today.close > today.open || today.close > prev.close;
    const belowMa20_2d = today.close < ma20 && prev.close < prevMa20;
    const belowMa20_3d = belowMa20_2d && prev2.close < prev2Ma20;

    let targetExposure = curExposure;
    let reason = '';
    let isLeftSideBottom = false;

    // ------------------------------------------------------------------------
    // 1. 趨勢破位清倉 (➔ 0x Sell All)
    // ------------------------------------------------------------------------
    if (curExposure > 0) {
      if (isLeftBottomHold) {
        if (today.close < bottomLow || (daysSinceChange >= 2 && today.score <= 28)) {
          targetExposure = 0;
          isLeftBottomHold = false;
          reason = '低檔試單跌破前低停損線，退回 100% 現金 (0x)';
        }
      } else if (
        (belowMa20_2d && scoreMa5 < 42) ||
        (belowMa20_3d && scoreMa5 < 45) ||
        (today.close < ma20 * 0.975 && scoreMa3 < 40)
      ) {
        targetExposure = 0;
        reason = `連續跌破月線 MA20 且 5日均分轉空 (${scoreMa5.toFixed(1)}分)，波段趨勢結束清倉 (0x)`;
      }
    }

    // ------------------------------------------------------------------------
    // 2. 高檔轉弱提前鎖利 (3x ➔ 2x)：解決溫和多頭/震盪盤「抱上抱下賣太低」
    // 嚴格限定在月線之上正乖離區 (bias20 >= +0.8%) 才執行高檔鎖利，絕不在破月線後亂標鎖利
    // ------------------------------------------------------------------------
    if (targetExposure === curExposure && curExposure >= 2.5 && daysSinceChange >= 3) {
      if (
        (bias20 >= 0.045 && (today.score < 68 || today.close < today.open)) ||
        (bias20 >= 0.008 &&
          recentPeakBias20 >= 0.018 &&
          ((today.close < ma5 && today.score < 60) ||
            (today.close < today.open && prev.score >= 88 && today.score <= 66)))
      ) {
        targetExposure = 2.0;
        reason = `波段拉高後短線轉弱 (月線正乖離 +${bias20Pct}%)，趁高檔提前獲利了結融資，保留正二現股 (2x)`;
      }
    }

    // ------------------------------------------------------------------------
    // 3. 連續跌破月線減碼防守 (>1x ➔ 1x Sell x1)
    // ------------------------------------------------------------------------
    if (targetExposure === curExposure && curExposure > 1.0 && daysSinceChange >= 3) {
      if (belowMa20_2d && scoreMa5 >= 42 && scoreMa5 < 48) {
        targetExposure = 1.0;
        reason = `連續兩日跌破月線 MA20 (5日均分 ${scoreMa5.toFixed(1)})，退掉槓桿降回 1x 基本倉防守`;
      }
    }

    // ------------------------------------------------------------------------
    // 4. 空手買進建倉 (0x ➔ 1x 或 2x)：
    // 嚴防「賣掉後買在逃命波起跌點」：月線下彎且未收復月線、分數 < 61 的反彈一律不接刀！
    // ------------------------------------------------------------------------
    if (targetExposure === curExposure && curExposure === 0) {
      // A. 左側極度恐慌破底翻抄底 (1x)：必須經歷真正深跌洗盤 (負乖離 <= -3.5% 且比前次賣出價更低 3% 以上，近期 <= 24分恐慌)
      const washedOutEnough = lastSellClose === 0 || today.close <= lastSellClose * 0.97;
      const leftBottom =
        washedOutEnough &&
        bias20 <= -0.035 &&
        minScoreSinceSell <= 24 &&
        (prev.score <= 28 || prev2.score <= 28) &&
        today.score - prev.score >= 15 &&
        today.score >= 42 &&
        today.marginDiff <= 0 &&
        today.close >= ma5 &&
        isRedOrUp;

      // B. 準右側 V轉低接 (2x)：極貼近月線 (-0.6% ~ 0%)、守住季線 MA60、同時收復 5日與10日線且短均線翻揚、當日長紅強攻 score >= 61
      const nearMa20VReversal =
        bias20 >= -0.006 &&
        bias20 < 0 &&
        today.close >= ma60 &&
        today.close >= ma5 &&
        today.close >= ma10 &&
        (ma5 > prevMa5 || ma10 >= prevMa10) &&
        today.close > today.open &&
        today.score >= 61;

      // C. 早右側站上月線起漲買進 (2x / 1x)：不必苦等 5日均分 >= 53，只要正式站上月線與 5日線且當日強勢 (score >= 62 或 3日均分 >= 52) 即刻進場！
      const rightBreakout =
        today.close >= ma20 &&
        today.close >= ma5 &&
        isRedOrUp &&
        (today.score >= 62 || (scoreMa3 >= 52 && today.score >= 56) || scoreMa5 >= 53);

      if (leftBottom) {
        targetExposure = 1.0;
        isLeftSideBottom = true;
        isLeftBottomHold = true;
        bottomLow = Math.min(today.low, prev.low, prev2.low) * 0.995;
        reason = `深跌洗盤後極度恐慌急彈 +${today.score - prev.score}分、融資減少且站上5日線，左側破底翻抄底 (1x)`;
      } else if (nearMa20VReversal) {
        targetExposure = 2.0;
        isLeftSideBottom = true;
        isLeftBottomHold = true;
        bottomLow = Math.min(today.low, prev.low) * 0.99;
        reason = `守季線收復5日與10日線長紅強攻 (得分 ${today.score}、月線乖離 ${bias20Pct}%)，準右側低接正二 (2x)`;
      } else if (rightBreakout) {
        isLeftBottomHold = false;
        if (bias20 <= 0.035) {
          targetExposure = 2.0;
          reason = `初站上月線強勢起漲 (乖離 +${bias20Pct}%、得分 ${today.score})，第一時間進場全倉正二 (2x)`;
        } else {
          targetExposure = 1.0;
          reason = `站上月線翻多 (得分 ${today.score})，因乖離較大 (+${bias20Pct}%) 先建基本倉 (1x)`;
        }
      }
    }

    // ------------------------------------------------------------------------
    // 5. 1x 基本倉升檔至 2x (Buy x2)：必須正式站上月線 MA20 與 5日線！絕不在月線下加碼！
    // ------------------------------------------------------------------------
    if (targetExposure === curExposure && curExposure === 1.0 && daysSinceChange >= 2) {
      if (
        today.close >= ma20 &&
        today.close >= ma5 &&
        (today.score >= 60 || scoreMa3 >= 52 || scoreMa5 >= 53) &&
        bias20 <= 0.04
      ) {
        targetExposure = 2.0;
        isLeftBottomHold = false;
        reason = `站穩月線且動能轉強 (乖離 +${bias20Pct}%、得分 ${today.score})，升檔至全倉正二 (2x)`;
      }
    }

    // ------------------------------------------------------------------------
    // 6. 多頭回測月線支撐加碼至 3x (Buy x3)：必須在月線之上且月線翻揚向上 (ma20 > prevMa20)！
    // ------------------------------------------------------------------------
    if (
      targetExposure === curExposure &&
      (curExposure === 1.0 || curExposure === 2.0) &&
      daysSinceChange >= 3
    ) {
      const isBullTrend = ma20 > prevMa20 && (scoreMa5 >= 54 || scoreMa3 >= 56);
      const isNearMa20Support =
        today.close >= ma20 &&
        bias20 >= 0 &&
        bias20 <= 0.022 &&
        (prevBias20 <= 0.016 || bias20 <= 0.016);
      const isBounceRed = isRedOrUp && today.close >= ma5 && today.score >= 60;

      if (isBullTrend && isNearMa20Support && isBounceRed) {
        targetExposure = maxLev;
        isLeftBottomHold = false;
        reason = `多頭趨勢回測月線支撐低位階 (乖離 +${bias20Pct}%) 收紅轉強，逢低加碼正二融資 (${maxLev}x)`;
      }
    }

    if (targetExposure !== curExposure) {
      const isBuy = targetExposure > curExposure;
      if (isBuy) {
        recentPeakBias20 = Math.max(0, bias20);
      } else {
        lastSellClose = today.close;
        minCloseSinceSell = today.low;
        minScoreSinceSell = today.score;
      }

      let signalText = '';
      let color = '';

      if (isBuy) {
        if (targetExposure === 1.0) {
          signalText = isLeftSideBottom ? 'Buy x1(底)' : 'Buy x1';
          color = '#ec4899'; // pink-500
        } else if (targetExposure === 2.0) {
          signalText = isLeftSideBottom ? 'Buy x2(低接)' : 'Buy x2';
          color = '#ef4444'; // red-500
        } else {
          signalText = targetExposure === 3.0 ? 'Buy x3' : 'Buy x2.5';
          color = '#a855f7'; // purple-500
        }
      } else {
        if (targetExposure === 2.0) {
          signalText = 'Sell x2(高檔鎖利)';
          color = '#f59e0b'; // amber-500
        } else if (targetExposure === 1.0) {
          signalText = 'Sell x1';
          color = '#06b6d4'; // cyan-500
        } else {
          signalText = 'Sell All';
          color = '#10b981'; // emerald-500
        }
      }

      if (mode !== 'off') {
        markers.push({
          time: today.date as Time,
          position: isBuy ? 'belowBar' : 'aboveBar',
          color,
          shape: isBuy ? 'arrowUp' : 'arrowDown',
          text: signalText,
        });
      }

      events.push({
        date: today.date,
        fromExposure: curExposure,
        toExposure: targetExposure,
        signalText,
        color,
        isBuy,
        reason,
        close: today.close,
        score: today.score,
        bias20Pct,
      });

      curExposure = targetExposure;
      lastSignalText = signalText;
      lastSignalDate = today.date;
      lastSignalReason = reason;
      lastChangeIdx = i;
    }
  }

  const lastIdx = records.length - 1;
  const lastRec = records[lastIdx];
  const prevRec = lastIdx > 0 ? records[lastIdx - 1] : lastRec;
  const lastMa5 = ma5List[lastIdx] || 0;
  const lastMa20 = ma20List[lastIdx] || 0;
  const prevMa20Final = lastIdx > 0 ? ma20List[lastIdx - 1] || 0 : lastMa20;
  const lastMa60 = ma60List[lastIdx] || 0;
  const lastBias20 = lastMa20 > 0 ? (lastRec.close - lastMa20) / lastMa20 : 0;
  const lastBias20Pct = Number((lastBias20 * 100).toFixed(2));
  const tierInfo = getMarketTierInfo(curExposure, mode);

  // 推算下一期 (明日 / 下週 / 下月) 可能觸發的升檔買進與減碼平倉條件
  const nextDayHints: {
    upgrade?: MarketNextDayHint;
    downgrade?: MarketNextDayHint;
  } = {};

  if (mode !== 'off' && records.length >= 2 && lastMa20 > 0) {
    const fmtPt = (n: number) => Math.round(n).toLocaleString();
    const nextDaysSinceChange = lastIdx + 1 - lastChangeIdx;
    const crashLine = lastMa20 * 0.975;

    // 1. 往上買進 / 加碼條件（空手或尚未達最高檔位）
    if (curExposure === 0) {
      const extras: string[] = [];
      if (
        lastBias20 <= -0.025 &&
        minScoreSinceSell <= 24 &&
        (lastRec.score <= 28 || prevRec.score <= 28)
      ) {
        extras.push(
          `或深跌後單日急彈 +15 分且得分 ≥ 42、融資減少並站上 5 日線 (${fmtPt(lastMa5)}) → Buy x1(底)`
        );
      } else if (lastBias20 >= -0.015 && lastBias20 < 0 && lastRec.close >= lastMa60) {
        extras.push(
          `或守季線 (${fmtPt(lastMa60)}) 收復 5/10 日線長紅且得分 ≥ 61 → Buy x2(低接)`
        );
      }

      nextDayHints.upgrade = {
        targetLabel: 'Buy x2 / Buy x1',
        conditionText: `收紅或上漲且站上月線 (約 ${fmtPt(lastMa20)}) 與 5 日線 (約 ${fmtPt(lastMa5)})，且得分 ≥ 62（或 3 日均分 ≥ 52 且得分 ≥ 56、或 5 日均分 ≥ 53）即建倉 2x（乖離 > +3.5% 先建 1x）${extras.length ? '；' + extras.join('；') : ''}`,
        urgency: lastBias20 >= -0.015 ? 'watch' : 'normal',
      };
    } else if (curExposure === 1.0 && nextDaysSinceChange >= 2) {
      nextDayHints.upgrade = {
        targetLabel: 'Buy x2',
        conditionText: `收盤站穩月線 (約 ${fmtPt(lastMa20)}) 與 5 日線 (約 ${fmtPt(lastMa5)})、月線乖離 ≤ +4%，且得分 ≥ 60（或 3 日均分 ≥ 52／5 日均分 ≥ 53）即升檔至全倉正二 (2x)`,
        urgency: lastRec.close >= lastMa20 ? 'watch' : 'normal',
      };
    } else if (curExposure === 2.0 && nextDaysSinceChange >= 3 && lastMa20 >= prevMa20Final * 0.999) {
      const nextLevLabel = maxLev === 3.0 ? 'Buy x3' : 'Buy x2.5';
      const supportTop = lastMa20 * 1.022;
      nextDayHints.upgrade = {
        targetLabel: nextLevLabel,
        conditionText: `月線維持上揚且回測支撐區 (約 ${fmtPt(lastMa20)} ~ ${fmtPt(supportTop)}、乖離 0%~+2.2%) 收紅站上 5 日線 (約 ${fmtPt(lastMa5)})，且得分 ≥ 60 並符合多頭均分 (5日 ≥ 54 或 3日 ≥ 56) 即加碼至 ${maxLev}x`,
        urgency: lastBias20 >= 0 && lastBias20 <= 0.025 && lastMa20 > prevMa20Final ? 'watch' : 'normal',
      };
    }

    // 2. 往下減碼 / 平倉條件（只要目前有部位 curExposure > 0）
    if (curExposure > 0) {
      if (isLeftBottomHold) {
        nextDayHints.downgrade = {
          targetLabel: 'Sell All (0x)',
          conditionText: `收盤跌破前低停損線 (約 ${fmtPt(bottomLow)} 點)${nextDaysSinceChange >= 2 ? '，或當日多空得分 ≤ 28' : ''} 即觸發停損清倉 (0x)`,
          urgency: lastRec.close <= bottomLow * 1.02 ? 'watch' : 'normal',
        };
      } else if (lastRec.close < lastMa20) {
        // 今日收盤已跌破月線，明日續破即構成連 2 日破月線
        if (curExposure > 1.0 && nextDaysSinceChange >= 3) {
          nextDayHints.downgrade = {
            targetLabel: 'Sell x1 / Sell All',
            conditionText: `今日已跌破月線，若續收月線 (約 ${fmtPt(lastMa20)}) 之下：5 日均分介於 42~48 觸發 Sell x1 降回 1x；若 5 日均分 < 42（或跌破 ${fmtPt(crashLine)} 且 3 日均分 < 40）則直接 Sell All 清倉 (0x)`,
            urgency: 'watch',
          };
        } else {
          nextDayHints.downgrade = {
            targetLabel: 'Sell All (0x)',
            conditionText: `今日已跌破月線，若續收月線 (約 ${fmtPt(lastMa20)}) 之下且 5 日均分 < 42（或跌破 ${fmtPt(crashLine)} 且 3 日均分 < 40）將觸發清倉 (0x)`,
            urgency: 'watch',
          };
        }
      } else if (
        curExposure >= 2.5 &&
        nextDaysSinceChange >= 3 &&
        (lastBias20 >= 0.008 || recentPeakBias20 >= 0.018)
      ) {
        const highBiasLine = lastMa20 * 1.045;
        nextDayHints.downgrade = {
          targetLabel: 'Sell x2(高檔鎖利)',
          conditionText: `若正乖離 ≥ +4.5% (約 ${fmtPt(highBiasLine)} 以上) 且收黑或得分 < 68，或拉高後跌破 5 日線 (約 ${fmtPt(lastMa5)}) 且得分 < 60，將提前獲利了結融資降回 2x（急殺跌破 ${fmtPt(crashLine)} 且 3 日均分 < 40 則清倉）`,
          urgency:
            lastBias20 >= 0.035 || (recentPeakBias20 >= 0.018 && lastRec.close <= lastMa5 * 1.005)
              ? 'watch'
              : 'normal',
        };
      } else {
        nextDayHints.downgrade = {
          targetLabel: 'Sell All (0x)',
          conditionText: `若單日急殺跌破月線 -2.5% 防線 (約 ${fmtPt(crashLine)} 點) 且 3 日均分 < 40，將觸發趨勢破位清倉 (0x)`,
          urgency: 'normal',
        };
      }
    }
  }

  return {
    markers,
    currentPosition: {
      exposure: curExposure,
      ...tierInfo,
      lastSignalText,
      lastSignalDate,
      lastSignalReason,
      ma20: lastMa20,
      bias20Pct: lastBias20Pct,
      scoreMa3: scoreMa3List[lastIdx] || 50,
      scoreMa5: scoreMa5List[lastIdx] || 50,
    },
    events,
    nextDayHints,
  };
};
