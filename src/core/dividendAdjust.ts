/**
 * 共用量化核心：向後還原除權息 K 線（Backward-Adjusted OHLCV）
 * Single Source of Truth: cloud-stock-chooser/src/core/dividendAdjust.ts
 * （前端 stock-review 透過 scripts/sync-core.mjs 同步）
 */

export interface CoreAdjustableBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CoreDividendEvent {
  date: string;        // YYYY-MM-DD (除權息交易日)
  beforePrice: number; // 除權息前收盤價
  afterPrice: number;  // 除權息參考價
}

/**
 * 依據除權息事件表，從最新日期往回累乘 (afterPrice / beforePrice) 計算還原權息 K 線。
 * 最新一根 K 棒維持原始報價 (factor = 1.0)，歷史價格等比例下調、成交量等比例放大。
 */
export const adjustCandlesCore = <T extends CoreAdjustableBar>(
  candles: T[],
  dividends: CoreDividendEvent[]
): T[] => {
  if (!dividends || dividends.length === 0 || !candles || candles.length === 0) {
    return candles;
  }

  const sortedDividends = [...dividends].sort((a, b) => a.date.localeCompare(b.date));
  const result = new Array<T>(candles.length);
  let divIndex = sortedDividends.length - 1;
  let currentFactor = 1.0;

  for (let i = candles.length - 1; i >= 0; i--) {
    const src = candles[i];

    while (divIndex >= 0 && src.date < sortedDividends[divIndex].date) {
      const div = sortedDividends[divIndex];
      if (div.beforePrice > 0 && div.afterPrice > 0) {
        currentFactor *= div.afterPrice / div.beforePrice;
      }
      divIndex--;
    }

    if (currentFactor !== 1.0) {
      result[i] = {
        ...src,
        open: Number((src.open * currentFactor).toFixed(2)),
        high: Number((src.high * currentFactor).toFixed(2)),
        low: Number((src.low * currentFactor).toFixed(2)),
        close: Number((src.close * currentFactor).toFixed(2)),
        volume: Math.round(src.volume / currentFactor),
      };
    } else {
      result[i] = { ...src };
    }
  }

  return result;
};
