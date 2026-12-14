import type { StockCandle } from '../api';
import type { SeriesMarker, Time } from 'lightweight-charts';
import {
  calculateMonthlyMacdSignalsCore,
  type CoreMonthlyMacdLiveState,
} from '../core/monthlyMacdEngine';

export type MonthlyMacdLiveState = CoreMonthlyMacdLiveState;

/**
 * 計算月 K 專屬策略訊號（策略 G）：委派至共用核心 src/core/monthlyMacdEngine.ts
 */
export function calculateMonthlyMacdSignals(monthlyCandles: StockCandle[]): {
  markers: SeriesMarker<Time>[];
  state: MonthlyMacdLiveState;
} {
  const result = calculateMonthlyMacdSignalsCore(monthlyCandles);
  return {
    markers: result.markers.map((m) => ({ ...m, time: m.time as Time })),
    state: result.state,
  };
}
