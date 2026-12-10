import type { StockCandle } from '../api';
import type { SeriesMarker, Time } from 'lightweight-charts';

export interface MonthlyMacdLiveState {
  status: 'flat' | 'holding' | 'half_sold';
  entryDate?: string;
  entryPrice?: number;
  entryLow?: number;
  ma5?: number | null;
  ma12?: number | null;
  currentHist?: number | null;
  prevGreenMonths?: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function calcEMA(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function calcMA(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function calcMACD(closes: number[]): (number | null)[] {
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const dif = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? ema12[i]! - ema26[i]! : null
  );
  const validStart = dif.findIndex((v) => v !== null);
  const dea: (number | null)[] = new Array(closes.length).fill(null);
  if (validStart !== -1 && closes.length - validStart >= 9) {
    const sub = dif.slice(validStart) as number[];
    const subEma = calcEMA(sub, 9);
    for (let i = 0; i < subEma.length; i++) {
      if (subEma[i] !== null) dea[validStart + i] = subEma[i];
    }
  }
  return closes.map((_, i) => (dif[i] !== null && dea[i] !== null ? dif[i]! - dea[i]! : null));
}

/**
 * 計算月 K 專屬策略訊號（策略 G）：
 * - 進場（月翻紅）：連綠 >= 3 月後第一根小小紅柱（當月漲幅 0% ~ +20%、柱體佔比 <= 1.5%、收盤站上 12 月線）
 * - 初始停損（停損）：隔月翻綠 或 月收盤跌破進場月低點
 * - 分批鎖利（減碼50%）：持有中首次月 MACD 紅柱縮小（hist < 前月 hist），已減碼不補倉
 * - 清倉出場（平倉）：剩餘 50% 等到月 MACD 柱狀體翻綠清倉
 */
export function calculateMonthlyMacdSignals(monthlyCandles: StockCandle[]): {
  markers: SeriesMarker<Time>[];
  state: MonthlyMacdLiveState;
} {
  const markers: SeriesMarker<Time>[] = [];
  if (!monthlyCandles || monthlyCandles.length < 38) {
    return { markers, state: { status: 'flat' } };
  }

  const closes = monthlyCandles.map((c) => c.close);
  const hist = calcMACD(closes);
  const ma5 = calcMA(closes, 5);
  const ma12 = calcMA(closes, 12);

  let status: 'flat' | 'holding' | 'half_sold' = 'flat';
  let entryIdx = -1;
  let entryPrice = 0;
  let entryLow = 0;
  let entryDate = '';
  let entryPrevGreen = 0;

  for (let i = 36; i < monthlyCandles.length; i++) {
    const c = monthlyCandles[i];
    const h = hist[i];
    if (h === null) continue;

    if (status === 'flat') {
      if (hist[i - 1] === null || hist[i - 2] === null || hist[i - 3] === null) continue;
      if (!(h > 0 && hist[i - 1]! <= 0 && hist[i - 2]! <= 0 && hist[i - 3]! <= 0)) continue;

      const prevClose = monthlyCandles[i - 1].close;
      const monthGain = prevClose > 0 ? (c.close - prevClose) / prevClose : 0;
      const histRatio = c.close > 0 ? h / c.close : 1;
      if (monthGain < 0 || monthGain > 0.20 || histRatio > 0.015 || c.close < 10) continue;
      if (ma12[i] === null || !(c.close > ma12[i]!)) continue;

      let prevGreen = 0;
      for (let k = i - 1; k >= 0; k--) {
        if (hist[k] !== null && hist[k]! <= 0) prevGreen++;
        else break;
      }

      status = 'holding';
      entryIdx = i;
      entryPrice = c.close;
      entryLow = c.low;
      entryDate = c.date;
      entryPrevGreen = prevGreen;

      markers.push({
        time: c.date as Time,
        position: 'belowBar',
        color: '#ef4444',
        shape: 'arrowUp',
        text: '月翻紅',
      });
    } else {
      // 1. 初始防守停損：隔月翻綠 或 月收盤跌破進場月低點
      const nextMonthFlipGreen = i === entryIdx + 1 && h <= 0;
      const breakEntryLow = c.close < entryLow;

      if (nextMonthFlipGreen || breakEntryLow) {
        markers.push({
          time: c.date as Time,
          position: 'aboveBar',
          color: '#10b981',
          shape: 'arrowDown',
          text: nextMonthFlipGreen ? '停損(翻綠)' : '停損(破低)',
        });
        status = 'flat';
        continue;
      }

      // 2. 月 MACD 翻綠：剩餘倉位全數清倉
      if (h <= 0) {
        markers.push({
          time: c.date as Time,
          position: 'aboveBar',
          color: '#059669',
          shape: 'arrowDown',
          text: status === 'half_sold' ? '清倉(翻綠)' : '平倉(翻綠)',
        });
        status = 'flat';
        continue;
      }

      // 3. 尚未減碼時，首次月 MACD 紅柱縮小：先鎖利 50%
      if (status === 'holding' && hist[i - 1] !== null && h < hist[i - 1]!) {
        status = 'half_sold';
        markers.push({
          time: c.date as Time,
          position: 'aboveBar',
          color: '#f59e0b',
          shape: 'circle',
          text: '減碼50%(縮柱)',
        });
      }
    }
  }

  const lastIdx = monthlyCandles.length - 1;
  return {
    markers,
    state: {
      status,
      entryDate: status !== 'flat' ? entryDate : undefined,
      entryPrice: status !== 'flat' ? round2(entryPrice) : undefined,
      entryLow: status !== 'flat' ? round2(entryLow) : undefined,
      ma5: ma5[lastIdx] !== null ? round2(ma5[lastIdx]!) : null,
      ma12: ma12[lastIdx] !== null ? round2(ma12[lastIdx]!) : null,
      currentHist: hist[lastIdx] !== null ? Math.round(hist[lastIdx]! * 1000) / 1000 : null,
      prevGreenMonths: status !== 'flat' ? entryPrevGreen : undefined,
    },
  };
}
