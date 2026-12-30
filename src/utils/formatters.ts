/**
 * 共用數字、價格、成交量與金額格式化工具（預留 TW / US 跨市場擴充）
 */

export type MarketCode = 'TW' | 'US';

export const formatBillion = (val: number, digits = 1): string => {
  if (!Number.isFinite(val)) return '-';
  const b = val / 1e8;
  const rounded = Number(b.toFixed(digits));
  if (rounded === 0) return `${(0).toFixed(digits)}億`;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(digits)}億`;
};

export const formatPrice = (price: number, market: MarketCode = 'TW'): string => {
  if (!Number.isFinite(price) || price <= 0) return '-';
  const fixed = price >= 1000 && market === 'TW' ? price.toFixed(1) : price.toFixed(2);
  const num = Number(fixed);
  if (num >= 1000) {
    return num.toLocaleString(undefined, {
      minimumFractionDigits: market === 'US' ? 2 : 0,
      maximumFractionDigits: 2,
    });
  }
  return market === 'US' ? num.toFixed(2) : num.toString();
};

export const formatSignedPct = (pct: number | null | undefined, digits = 2): string => {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return '-';
  const rounded = Number(pct.toFixed(digits));
  if (rounded === 0) return `${(0).toFixed(digits)}%`;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(digits)}%`;
};

export const formatSignedNumber = (val: number | null | undefined, digits = 2): string => {
  if (val === null || val === undefined || !Number.isFinite(val)) return '-';
  const rounded = Number(val.toFixed(digits));
  if (rounded === 0) return (0).toFixed(digits);
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(digits)}`;
};
