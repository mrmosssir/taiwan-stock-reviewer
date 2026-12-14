import type { MarketDailyRecord } from '../api';
import { calculateMarketSignalsCore } from '../core/marketEngine';

/**
 * 針對歷史大盤陣列計算所有技術指標與每日/週/月多空評分
 * records 必須以日期遞增排序 (由舊到新)
 */
export const calculateMarketSignals = (records: MarketDailyRecord[]): MarketDailyRecord[] => {
  return calculateMarketSignalsCore(records, { inheritIntradayChips: true });
};
