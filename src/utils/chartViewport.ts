/**
 * 共用圖表可視區間分類與平移計算工具（Single Source of Truth）
 * 供 KLineChart 與 4 張大盤副圖（Score / Inst / Futures / Margin）共用，
 * 確保：
 * 1. 往左滑載入更早歷史 (prepended) 時精準平移 +prependCount，畫面停留在原本日期不跳動
 * 2. 盤中即時報價新增最新 K 棒 (appended) 時：
 *    - 若使用者原本在看最新 K 棒，順滑跟著右移顯示新 K 棒
 *    - 若使用者已往左滑看歷史區間，鎖定原可視範圍，不被拉回最右邊
 * 3. 週/月線同根 K 棒最後日期推進 (in-place update) 視為 same，不重置視角
 * 4. 切換時間週期（例如 週線 -> 日線）正確判定為 reset，避免誤判為 prepended
 */

export interface SimpleLogicalRange {
  from: number;
  to: number;
}

export type ChartDatasetChangeKind =
  | 'initial'
  | 'same'
  | 'prepended'
  | 'appended'
  | 'prepended_and_appended'
  | 'reset';

export interface ChartDatasetChange {
  kind: ChartDatasetChangeKind;
  prependCount: number;
  appendCount: number;
}

export function buildChartDatasetKey(dates: string[]): string {
  if (dates.length === 0) return '';
  return `${dates[0]}_${dates[dates.length - 1]}_${dates.length}`;
}

export function classifyChartDatasetChange(
  prevDates: string[],
  nextDates: string[],
  hasInitialized: boolean
): ChartDatasetChange {
  if (!hasInitialized || prevDates.length === 0 || nextDates.length === 0) {
    return { kind: 'initial', prependCount: 0, appendCount: 0 };
  }

  const prevLen = prevDates.length;
  const nextLen = nextDates.length;
  const prevFirst = prevDates[0];
  const prevLast = prevDates[prevLen - 1];
  const nextFirst = nextDates[0];
  const nextLast = nextDates[nextLen - 1];

  // 1. 相同長度且首日相同：涵蓋同日即時價格跳動，以及週/月線最新一根日期推進（例如週一 -> 週二）
  if (prevLen === nextLen && prevFirst === nextFirst) {
    const prevSecondMatches = prevLen < 2 || prevDates[1] === nextDates[1];
    const prevPenultimateMatches = prevLen < 2 || prevDates[prevLen - 2] === nextDates[nextLen - 2];
    if (prevSecondMatches && prevPenultimateMatches && nextLast >= prevLast) {
      return { kind: 'same', prependCount: 0, appendCount: 0 };
    }
  }

  // 2. 尋找舊序列首日（或次日，因應週/月線左邊界合併）在新序列中的位置
  let shift = nextDates.indexOf(prevFirst);
  let matchedBySecond = false;
  if (shift === -1 && prevLen >= 2) {
    const secondIdx = nextDates.indexOf(prevDates[1]);
    if (secondIdx >= 1) {
      shift = secondIdx - 1;
      matchedBySecond = true;
    }
  }

  if (shift >= 0) {
    // 驗證相鄰一根日期間隔也一致，防止「週線 -> 日線」被誤判為左端載入歷史
    const spacingMatches =
      prevLen < 2 ||
      (matchedBySecond
        ? prevLen < 3 || nextDates[shift + 2] === prevDates[2]
        : nextDates[shift + 1] === prevDates[1]);

    if (spacingMatches && nextLen >= shift + prevLen) {
      const appendCount = nextLen - (shift + prevLen);
      // 驗證舊序列倒數第二根（若無 append 則含尾根）依然對齊
      const prevTailCheckIdx = prevLen >= 2 ? prevLen - 2 : 0;
      const tailAligned = nextDates[shift + prevTailCheckIdx] === prevDates[prevTailCheckIdx];

      if (tailAligned) {
        if (shift > 0 && appendCount === 0) {
          return { kind: 'prepended', prependCount: shift, appendCount: 0 };
        }
        if (shift === 0 && appendCount > 0) {
          return { kind: 'appended', prependCount: 0, appendCount };
        }
        if (shift > 0 && appendCount > 0) {
          return { kind: 'prepended_and_appended', prependCount: shift, appendCount };
        }
      }
    }
  }

  return { kind: 'reset', prependCount: 0, appendCount: 0 };
}

/**
 * 統一 5 張圖表的初始可視邏輯區間計算（含手機窄螢幕自適應）
 * 回傳 null 表示資料總數 <= 目標顯示根數，應改用 fitContent()
 */
export function computeInitialLogicalRange(
  dataLength: number,
  initialVisibleBars?: number,
  containerWidth = 1024
): SimpleLogicalRange | null {
  if (!initialVisibleBars || dataLength <= 0) return null;
  const isNarrow = containerWidth < 640;
  const effectiveBars = isNarrow ? Math.min(initialVisibleBars, 55) : initialVisibleBars;
  if (dataLength <= effectiveBars) return null;
  return {
    from: dataLength - effectiveBars,
    to: dataLength - 1,
  };
}

/**
 * 依據資料變動類型與更新前可視區間，計算更新後應該套用的可視邏輯區間：
 * - 回傳 'keep'：維持現狀不動（same）
 * - 回傳 'fit'：呼叫 fitContent()
 * - 回傳 SimpleLogicalRange：明確呼叫 setVisibleLogicalRange(...)
 */
export function computeNextVisibleRange(params: {
  change: ChartDatasetChange;
  prevRange: SimpleLogicalRange | null;
  prevLength: number;
  nextLength: number;
  initialVisibleBars?: number;
  containerWidth?: number;
  syncedRange?: SimpleLogicalRange | null;
}): SimpleLogicalRange | 'keep' | 'fit' {
  const {
    change,
    prevRange,
    prevLength,
    nextLength,
    initialVisibleBars,
    containerWidth = 1024,
    syncedRange,
  } = params;

  if (change.kind === 'same') {
    return 'keep';
  }

  if (change.kind === 'prepended') {
    if (prevRange) {
      return {
        from: prevRange.from + change.prependCount,
        to: prevRange.to + change.prependCount,
      };
    }
  }

  if (change.kind === 'appended') {
    if (prevRange) {
      const wasViewingLatest = prevRange.to >= prevLength - 1.5;
      if (wasViewingLatest) {
        return {
          from: prevRange.from + change.appendCount,
          to: prevRange.to + change.appendCount,
        };
      }
      return {
        from: prevRange.from,
        to: prevRange.to,
      };
    }
  }

  if (change.kind === 'prepended_and_appended') {
    if (prevRange) {
      const wasViewingLatest = prevRange.to >= prevLength - 1.5;
      const delta = change.prependCount + (wasViewingLatest ? change.appendCount : 0);
      return {
        from: prevRange.from + delta,
        to: prevRange.to + delta,
      };
    }
  }

  if (syncedRange) {
    return { from: syncedRange.from, to: syncedRange.to };
  }

  const initial = computeInitialLogicalRange(nextLength, initialVisibleBars, containerWidth);
  return initial ?? 'fit';
}
