/**
 * 共用量化核心：月 K MACD 初翻紅策略（策略 G）
 * Single Source of Truth: cloud-stock-chooser/src/core/monthlyMacdEngine.ts
 * （前端 stock-review 透過 scripts/sync-core.mjs 同步）
 */

export interface CoreCandleBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CoreMonthlyBar extends CoreCandleBar {
  month: string;
  days: number;
}

export interface CoreMonthlyMacdEvalResult {
  month: string;
  date: string;
  close: number;
  monthGainPct: number;
  prevGreenMonths: number;
  hist: number;
  entryLow: number;
  ma5: number;
  avgDailyLots: number;
}

export interface CoreMonthlyMacdMarker {
  time: string;
  position: 'aboveBar' | 'belowBar' | 'inBar';
  color: string;
  shape: 'circle' | 'square' | 'arrowUp' | 'arrowDown';
  text: string;
}

export interface CoreMonthlyMacdLiveState {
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
const round4 = (n: number) => Math.round(n * 10000) / 10000;

export function resampleDailyToMonthly(daily: CoreCandleBar[]): CoreMonthlyBar[] {
  const map = new Map<string, CoreMonthlyBar>();
  for (const r of daily) {
    if (!r?.date || !(r.close > 0)) continue;
    const month = r.date.slice(0, 7);
    let g = map.get(month);
    if (!g) {
      g = {
        month,
        date: r.date,
        open: r.open > 0 ? r.open : r.close,
        high: r.high > 0 ? r.high : r.close,
        low: r.low > 0 ? r.low : r.close,
        close: r.close,
        volume: Number(r.volume) || 0,
        days: 1,
      };
      map.set(month, g);
    } else {
      g.date = r.date;
      if (r.high > g.high) g.high = r.high;
      if (r.low > 0 && r.low < g.low) g.low = r.low;
      g.close = r.close;
      g.volume += Number(r.volume) || 0;
      g.days += 1;
    }
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function calcEMA(values: number[], period: number): (number | null)[] {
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

export function calcMA(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function calcMonthlyMacdHist(closes: number[]): (number | null)[] {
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
 * 評估單一個股最新月 K 是否命中「月 K MACD 連綠 >= 3 月後第一根小小紅柱 + 站上 12 月線」進場條件
 * （供後端全市場月選股掃描使用）
 */
export function evaluateMonthlyMacdSignalCore(daily: CoreCandleBar[]): CoreMonthlyMacdEvalResult | null {
  if (!daily || daily.length < 600) return null;
  const monthly = resampleDailyToMonthly(daily);
  if (monthly.length < 38) return null;

  const closes = monthly.map((m) => m.close);
  const hist = calcMonthlyMacdHist(closes);
  const i = monthly.length - 1;

  if (
    hist[i] === null ||
    hist[i - 1] === null ||
    hist[i - 2] === null ||
    hist[i - 3] === null
  ) {
    return null;
  }

  // 當月第一根翻紅，且前 3 個月以上連續為綠柱
  if (!(hist[i]! > 0 && hist[i - 1]! <= 0 && hist[i - 2]! <= 0 && hist[i - 3]! <= 0)) {
    return null;
  }

  const cur = monthly[i];
  const prev = monthly[i - 1];
  const avgDailyLots = Math.round(cur.volume / Math.max(1, cur.days) / 1000);
  if (avgDailyLots < 200 || cur.close < 10) return null;

  const monthGain = prev.close > 0 ? (cur.close - prev.close) / prev.close : 0;
  const histRatio = hist[i]! / cur.close;

  // 「小小紅柱不過熱」：當月漲幅 0% ~ +20%，且柱狀體佔股價 <= 1.5%
  if (monthGain < 0 || monthGain > 0.20 || histRatio > 0.015) {
    return null;
  }

  // 「站上 12 月線（年線之上）」：過濾長空深水區弱勢反彈
  const ma12Slice = closes.slice(i - 11, i + 1);
  const ma12 = ma12Slice.reduce((a, b) => a + b, 0) / ma12Slice.length;
  if (!(cur.close > ma12)) {
    return null;
  }

  // 統計翻紅前連續綠柱月數
  let prevGreenMonths = 0;
  for (let k = i - 1; k >= 0; k--) {
    if (hist[k] !== null && hist[k]! <= 0) prevGreenMonths++;
    else break;
  }

  // 計算當月 5 月均線
  const ma5Slice = closes.slice(i - 4, i + 1);
  const ma5 = round2(ma5Slice.reduce((a, b) => a + b, 0) / ma5Slice.length);

  return {
    month: cur.month,
    date: cur.date,
    close: round2(cur.close),
    monthGainPct: round2(monthGain * 100),
    prevGreenMonths,
    hist: round4(hist[i]!),
    entryLow: round2(cur.low),
    ma5,
    avgDailyLots,
  };
}

/**
 * 計算月 K 歷史完整買賣訊號與最新持倉狀態（供前端月 K 圖表使用）
 */
export function calculateMonthlyMacdSignalsCore(monthlyCandles: CoreCandleBar[]): {
  markers: CoreMonthlyMacdMarker[];
  state: CoreMonthlyMacdLiveState;
} {
  const markers: CoreMonthlyMacdMarker[] = [];
  if (!monthlyCandles || monthlyCandles.length < 38) {
    return { markers, state: { status: 'flat' } };
  }

  const closes = monthlyCandles.map((c) => c.close);
  const hist = calcMonthlyMacdHist(closes);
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
        time: c.date,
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
          time: c.date,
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
          time: c.date,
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
          time: c.date,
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
