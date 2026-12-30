/**
 * 集中管理漲跌語意色工具（預設台股紅漲綠跌，預留未來美股綠漲紅跌偏好切換）
 */

export type PriceColorScheme = 'tw_red_up' | 'us_green_up';

export function getChangeTextClass(
  value: number | null | undefined,
  scheme: PriceColorScheme = 'tw_red_up'
): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value === 0) {
    return 'text-gray-500 dark:text-gray-400';
  }
  const isUp = value > 0;
  if (scheme === 'us_green_up') {
    return isUp ? 'text-emerald-500' : 'text-red-500';
  }
  return isUp ? 'text-red-500' : 'text-emerald-500';
}

export function getCandlePalette(scheme: PriceColorScheme = 'tw_red_up'): {
  upColor: string;
  downColor: string;
  upBarRgba: string;
  downBarRgba: string;
} {
  if (scheme === 'us_green_up') {
    return {
      upColor: '#22c55e',
      downColor: '#ef4444',
      upBarRgba: 'rgba(34, 197, 94, 0.65)',
      downBarRgba: 'rgba(239, 68, 68, 0.65)',
    };
  }
  return {
    upColor: '#ef4444',
    downColor: '#22c55e',
    upBarRgba: 'rgba(239, 68, 68, 0.65)',
    downBarRgba: 'rgba(34, 197, 94, 0.65)',
  };
}
