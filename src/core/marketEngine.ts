/**
 * 共用量化核心：大盤（TAIEX）0–100 多空評分引擎
 * Single Source of Truth: cloud-stock-chooser/src/core/marketEngine.ts
 * （前端 stock-review 透過 scripts/sync-core.mjs 同步）
 *
 * 注意：此引擎使用 technicalindicators 的 Stochastic (SMA 平滑 KD)，
 * 以維持歷史評分與現有策略門檻 100% 一致。
 */
import { SMA, RSI, Stochastic, MACD } from 'technicalindicators';

export interface CoreMarketRecord {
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
  isIntraday?: boolean;
  ma5?: number;
  ma20?: number;
  ma60?: number;
  rsi14?: number;
  kdK?: number;
  kdD?: number;
  macdHist?: number;
  score?: number;
  status?: 'bull' | 'consolidation' | 'bear';
  statusText?: string;
  summary?: string;
}

export interface MarketSignalOptions {
  /**
   * 是否在盤中尚未結算籌碼時自動繼承前一交易日留倉籌碼（前端盤中/週月重採樣為 true；後端每日盤後結算為 false）
   */
  inheritIntradayChips?: boolean;
}

export const calculateMarketSignalsCore = <T extends CoreMarketRecord>(
  records: T[],
  options: MarketSignalOptions = {}
): T[] => {
  if (records.length === 0) return [];
  const inheritIntradayChips = Boolean(options.inheritIntradayChips);

  const closes = records.map((r) => r.close);
  const highs = records.map((r) => r.high);
  const lows = records.map((r) => r.low);

  // 1. 計算均線
  const ma5Values = SMA.calculate({ period: 5, values: closes });
  const ma20Values = SMA.calculate({ period: 20, values: closes });
  const ma60Values = SMA.calculate({ period: 60, values: closes });

  // 2. 計算 RSI (14)
  const rsiValues = closes.length >= 14 ? RSI.calculate({ period: 14, values: closes }) : [];

  // 3. 計算 KD (9, 3, 3) - technicalindicators Stochastic
  const kdValues =
    closes.length >= 9
      ? Stochastic.calculate({
          high: highs,
          low: lows,
          close: closes,
          period: 9,
          signalPeriod: 3,
        })
      : [];

  // 4. 計算 MACD (12, 26, 9)
  const macdValues =
    closes.length >= 26
      ? MACD.calculate({
          values: closes,
          fastPeriod: 12,
          slowPeriod: 26,
          signalPeriod: 9,
          SimpleMAOscillator: false,
          SimpleMASignal: false,
        })
      : [];

  const padStart = (arr: number[], targetLength: number) => {
    const diff = targetLength - arr.length;
    return diff > 0 ? Array(diff).fill(0).concat(arr) : arr;
  };

  const paddedMa5 = padStart(ma5Values, records.length);
  const paddedMa20 = padStart(ma20Values, records.length);
  const paddedMa60 = padStart(ma60Values, records.length);
  const paddedRsi = padStart(rsiValues, records.length);

  const kdDiff = records.length - kdValues.length;
  const paddedK =
    kdDiff > 0
      ? Array(kdDiff).fill(50).concat(kdValues.map((v) => v.k ?? 50))
      : kdValues.map((v) => v.k ?? 50);
  const paddedD =
    kdDiff > 0
      ? Array(kdDiff).fill(50).concat(kdValues.map((v) => v.d ?? v.k ?? 50))
      : kdValues.map((v) => v.d ?? v.k ?? 50);

  const macdDiff = records.length - macdValues.length;
  const paddedHist =
    macdDiff > 0
      ? Array(macdDiff).fill(0).concat(macdValues.map((v) => v.histogram ?? 0))
      : macdValues.map((v) => v.histogram ?? 0);

  return records.map((record, i) => {
    const ma5 =
      paddedMa5[i] > 0
        ? paddedMa5[i]
        : closes.slice(0, i + 1).reduce((a, b) => a + b, 0) / (i + 1);
    const ma20 =
      paddedMa20[i] > 0
        ? paddedMa20[i]
        : closes.slice(0, i + 1).reduce((a, b) => a + b, 0) / (i + 1);
    const ma60 =
      paddedMa60[i] > 0
        ? paddedMa60[i]
        : closes.slice(0, i + 1).reduce((a, b) => a + b, 0) / (i + 1);
    const rsi14 = paddedRsi[i];
    const kdK = paddedK[i];
    const kdD = paddedD[i];
    const macdHist = paddedHist[i];

    // A. 技術趨勢面 (滿分 45 分)
    let techScore = 0;
    if (ma20 > 0 && record.close >= ma20) techScore += 15;
    if (ma60 > 0 && record.close >= ma60) techScore += 12;
    if (ma20 > 0 && ma60 > 0 && ma20 >= ma60) techScore += 6;
    if (kdK > 50 && kdK > kdD) {
      techScore += 6;
    } else if (kdK > 50) {
      techScore += 3;
    }
    if (macdHist > 0) techScore += 6;

    const prevRecord = i > 0 ? records[i - 1] : null;
    const isIntradayPending =
      inheritIntradayChips &&
      (Boolean(record.isIntraday) ||
        (i === records.length - 1 &&
          i > 0 &&
          record.foreignNet === 0 &&
          record.trustNet === 0 &&
          record.dealerNet === 0 &&
          record.foreignFuturesOI === 0));

    // B. 期貨主力避險與 OI 動態 (滿分 20 分)
    let futuresScore = 0;
    const effectiveOI =
      isIntradayPending && record.foreignFuturesOI === 0 && prevRecord
        ? prevRecord.foreignFuturesOI
        : record.foreignFuturesOI;

    const oiSlice =
      isIntradayPending && record.foreignFuturesOI === 0 && i > 0
        ? records.slice(Math.max(0, i - 60), i)
        : records.slice(Math.max(0, i - 59), i + 1);
    const pastOI = oiSlice.map((r) => r.foreignFuturesOI);
    const avgOI = pastOI.length > 0 ? pastOI.reduce((a, b) => a + b, 0) / pastOI.length : 0;

    if (effectiveOI >= 0) {
      futuresScore += 10;
    } else if (effectiveOI >= avgOI) {
      futuresScore += 9;
    } else if (avgOI - effectiveOI <= 8000) {
      futuresScore += 7;
    } else if (avgOI - effectiveOI <= 15000) {
      futuresScore += 4;
    } else {
      futuresScore += 2;
    }

    const diffOI =
      isIntradayPending && record.foreignFuturesOI === 0 && prevRecord
        ? i >= 2
          ? prevRecord.foreignFuturesOI - records[i - 2].foreignFuturesOI
          : 0
        : i > 0
          ? effectiveOI - records[i - 1].foreignFuturesOI
          : 0;

    if (diffOI >= 1500) {
      futuresScore += 5;
    } else if (diffOI >= -1500) {
      futuresScore += 3;
    } else {
      futuresScore += 0;
    }

    const effectiveForeignNet =
      isIntradayPending && record.foreignNet === 0 && prevRecord
        ? prevRecord.foreignNet
        : record.foreignNet;
    const effectiveTrustNet =
      isIntradayPending && record.trustNet === 0 && prevRecord
        ? prevRecord.trustNet
        : record.trustNet;

    if (effectiveForeignNet > 0) {
      futuresScore += 5;
    } else if (effectiveForeignNet <= 0 && diffOI <= -2000) {
      futuresScore += 0;
    } else {
      futuresScore += 3;
    }

    // C. 現貨法人籌碼面 (滿分 20 分)
    let instScore = 0;
    const instNet = effectiveForeignNet + effectiveTrustNet;
    if (instNet > 0) {
      instScore += 8;
      if (effectiveForeignNet > 0 && effectiveTrustNet > 0) {
        instScore += 2;
      }
    }
    const inst5Periods =
      isIntradayPending && record.foreignNet === 0 && record.trustNet === 0 && i > 0
        ? records.slice(Math.max(0, i - 5), i)
        : records.slice(Math.max(0, i - 4), i + 1);
    const sumInst5 = inst5Periods.reduce((acc, r) => acc + (r.foreignNet + r.trustNet), 0);
    if (sumInst5 > 0) {
      instScore += 10;
    }

    // D. 散戶信用交易面 (滿分 15 分)
    let marginScore = 0;
    const change = inheritIntradayChips
      ? record.change ?? (prevRecord ? Number((record.close - prevRecord.close).toFixed(2)) : 0)
      : record.change || 0;
    const effectiveMarginBalance = inheritIntradayChips
      ? (record.marginBalance || 0) > 0
        ? record.marginBalance
        : prevRecord?.marginBalance || 0
      : record.marginBalance || 0;
    const effectiveMarginDiff = inheritIntradayChips
      ? (record.marginBalance || 0) > 0 && !record.isIntraday
        ? record.marginDiff
        : prevRecord?.marginDiff || 0
      : record.marginDiff;
    const isAboveMa20 = ma20 > 0 && record.close >= ma20;
    const hasMarginData = effectiveMarginBalance > 0;

    if (!hasMarginData) {
      marginScore = isAboveMa20 ? 10 : 8;
    } else if (isAboveMa20) {
      if (change > 0 && effectiveMarginDiff > 0) {
        marginScore = 14;
      } else if (change > 0 && effectiveMarginDiff <= 0) {
        marginScore = 15;
      } else if (change <= 0 && effectiveMarginDiff <= 0) {
        marginScore = 10;
      } else {
        marginScore = 4;
      }
    } else {
      if (change > 0 && effectiveMarginDiff <= 0) {
        marginScore = 13;
      } else if (change > 0 && effectiveMarginDiff > 0) {
        marginScore = 8;
      } else if (change <= 0 && effectiveMarginDiff <= 0) {
        marginScore = 8;
      } else {
        marginScore = 0;
      }
    }

    const hasFuturesData = effectiveOI !== 0 || avgOI !== 0;
    const hasInstData =
      effectiveForeignNet !== 0 ||
      effectiveTrustNet !== 0 ||
      record.dealerNet !== 0 ||
      sumInst5 !== 0;

    let rawScore = techScore;
    let maxPossibleScore = 45;

    if (hasFuturesData) {
      rawScore += futuresScore;
      maxPossibleScore += 20;
    }
    if (hasInstData) {
      rawScore += instScore;
      maxPossibleScore += 20;
    }
    if (hasMarginData || hasInstData || hasFuturesData) {
      rawScore += marginScore;
      maxPossibleScore += 15;
    }

    const normalizedScore = maxPossibleScore > 0 ? (rawScore / maxPossibleScore) * 100 : 50;
    const totalScore = Math.min(100, Math.max(0, Math.round(normalizedScore)));

    let status: 'bull' | 'consolidation' | 'bear' = 'consolidation';
    let statusText = '區間震盪';
    if (totalScore >= 65) {
      status = 'bull';
      statusText = '強勢多頭';
    } else if (totalScore >= 55) {
      status = 'bull';
      statusText = '偏多多頭';
    } else if (totalScore <= 35) {
      status = 'bear';
      statusText = '弱勢空頭';
    } else if (totalScore <= 45) {
      status = 'bear';
      statusText = '偏弱空頭';
    }

    const highlights: string[] = [];
    if (inheritIntradayChips) {
      if (ma20 > 0 && record.close >= ma20 && ma60 > 0 && ma20 >= ma60) {
        highlights.push('均線維持多頭排列 (站上20MA與60MA)');
      } else if (ma20 > 0 && record.close >= ma20) {
        highlights.push('收盤站上20MA月線支撐');
      } else if (ma20 > 0 && record.close < ma20) {
        highlights.push('跌破20MA，防守均線反壓');
      }

      if (diffOI >= 1500) {
        highlights.push(
          `外資期貨空單回補 ${diffOI.toLocaleString()} 口 (淨部位 ${effectiveOI.toLocaleString()} 口)`
        );
      } else if (effectiveOI <= -50000) {
        highlights.push(`外資期貨淨部位 ${effectiveOI.toLocaleString()} 口 (高檔對沖避險)`);
      } else if (effectiveOI !== 0) {
        highlights.push(
          `外資期貨淨部位 ${effectiveOI > 0 ? '+' : ''}${effectiveOI.toLocaleString()} 口`
        );
      }

      const foreignBillion = (effectiveForeignNet / 1e8).toFixed(1);
      const trustBillion = (effectiveTrustNet / 1e8).toFixed(1);
      if (effectiveForeignNet !== 0 || effectiveTrustNet !== 0) {
        highlights.push(
          `${isIntradayPending && record.foreignNet === 0 ? '前日' : ''}外資現貨 ${foreignBillion} 億、投信 ${trustBillion} 億`
        );
      }

      if (hasMarginData && !isIntradayPending) {
        const marginDiffMillion = (effectiveMarginDiff / 100).toFixed(1);
        if (effectiveMarginDiff > 0) {
          highlights.push(`融資增加 ${marginDiffMillion} 萬元`);
        } else if (effectiveMarginDiff < 0) {
          highlights.push(`融資減少 ${Math.abs(Number(marginDiffMillion))} 萬元`);
        }
      }

      const prefix = isIntradayPending ? '【盤中即時】' : '';

      return {
        ...record,
        change,
        foreignFuturesOI: effectiveOI,
        marginBalance: effectiveMarginBalance,
        shortBalance:
          (record.shortBalance || 0) > 0 ? record.shortBalance : prevRecord?.shortBalance || 0,
        ma5: Number((ma5 ?? 0).toFixed(2)),
        ma20: Number((ma20 ?? 0).toFixed(2)),
        ma60: Number((ma60 ?? 0).toFixed(2)),
        rsi14: Number((rsi14 ?? 50).toFixed(2)),
        kdK: Number((kdK ?? 50).toFixed(2)),
        kdD: Number((kdD ?? 50).toFixed(2)),
        macdHist: Number((macdHist ?? 0).toFixed(2)),
        score: totalScore,
        status,
        statusText,
        summary: `${prefix}${highlights.join('；')}`,
      };
    }

    if (ma20 > 0 && record.close >= ma20 && ma60 > 0 && ma20 >= ma60) {
      highlights.push('均線維持多頭排列 (站上月線與季線)');
    } else if (ma20 > 0 && record.close < ma20) {
      highlights.push('跌破月線，短線防守月線反壓');
    }

    if (diffOI >= 1500) {
      highlights.push(
        `外資期貨空單顯著回補 ${diffOI.toLocaleString()} 口 (目前淨部位 ${effectiveOI.toLocaleString()} 口)`
      );
    } else if (effectiveOI <= -50000) {
      highlights.push(`外資期貨淨部位 ${effectiveOI.toLocaleString()} 口 (高檔對沖避險)`);
    } else {
      highlights.push(
        `外資期貨淨部位 ${effectiveOI > 0 ? '+' : ''}${effectiveOI.toLocaleString()} 口`
      );
    }

    const foreignBillion = (effectiveForeignNet / 1e8).toFixed(1);
    const trustBillion = (effectiveTrustNet / 1e8).toFixed(1);
    highlights.push(`外資現貨 ${foreignBillion} 億、投信 ${trustBillion} 億`);

    if (!hasMarginData) {
      highlights.push('融資融券待晚間更新');
    } else {
      const marginDiffMillion = (effectiveMarginDiff / 100).toFixed(1);
      if (effectiveMarginDiff > 0) {
        highlights.push(`融資增加 ${marginDiffMillion} 萬元`);
      } else if (effectiveMarginDiff < 0) {
        highlights.push(`融資減少 ${Math.abs(Number(marginDiffMillion))} 萬元`);
      }
    }

    return {
      ...record,
      ma5: Number(ma5.toFixed(2)),
      ma20: Number(ma20.toFixed(2)),
      ma60: Number(ma60.toFixed(2)),
      rsi14: Number(rsi14.toFixed(2)),
      kdK: Number(kdK.toFixed(2)),
      kdD: Number(kdD.toFixed(2)),
      macdHist: Number(macdHist.toFixed(2)),
      score: totalScore,
      status,
      statusText,
      summary: highlights.join('；'),
    };
  });
};
