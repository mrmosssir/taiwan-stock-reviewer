/**
 * 共用數字與金額格式化工具
 */

export const formatBillion = (val: number, digits = 1): string => {
  const b = val / 1e8;
  const sign = b > 0 ? '+' : '';
  return `${sign}${b.toFixed(digits)}億`;
};

export const formatPrice = (price: number): string => {
  if (!Number.isFinite(price) || price <= 0) return '-';
  return Number(price.toFixed(2)).toString();
};
