import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, { interopDefault: true });

const tradingHours = await jiti.import('../src/utils/tradingHours.ts');
const chartViewport = await jiti.import('../src/utils/chartViewport.ts');

const {
  getTaiwanMarketSession,
  verifyQuoteIsTodayOrLockHoliday,
  resetDetectedHolidayForTest,
} = tradingHours;

const {
  classifyChartDatasetChange,
  computeInitialLogicalRange,
  computeNextVisibleRange,
} = chartViewport;

// Helper: build UTC Date corresponding to a Taiwan (UTC+8) wall-clock time
function twTime(isoLocal) {
  return new Date(`${isoLocal}+08:00`);
}

// =====================================================================
// 1. tradingHours: 09:00-09:20 開盤寬限期與連續兩次舊日期才鎖定休市
// =====================================================================
{
  resetDetectedHolidayForTest();

  // 2026-12-30 (週三) 09:05 收到昨日 12-29 報價 -> 應回傳 false，但「不鎖定」休市
  const t0905 = twTime('2026-12-30T09:05:00');
  const prevDayQuoteTs = twTime('2026-12-29T13:30:00').toISOString();

  assert.equal(
    verifyQuoteIsTodayOrLockHoliday(prevDayQuoteTs, t0905),
    false,
    '09:05 stale quote should be rejected'
  );
  assert.equal(
    getTaiwanMarketSession(t0905).shouldPollRealtime,
    true,
    '09:05 stale quote must NOT lock today as holiday during 09:00-09:20 grace window'
  );

  // 即使 09:18 連續多次收到舊日期，仍在寬限期內不可鎖死
  const t0918 = twTime('2026-12-30T09:18:00');
  assert.equal(verifyQuoteIsTodayOrLockHoliday(prevDayQuoteTs, t0918), false);
  assert.equal(verifyQuoteIsTodayOrLockHoliday(prevDayQuoteTs, t0918), false);
  assert.equal(
    getTaiwanMarketSession(t0918).shouldPollRealtime,
    true,
    '09:18 stale quotes still must NOT lock holiday'
  );

  // 若報價時間戳為空字串，應拒絕但不鎖定休市
  assert.equal(
    verifyQuoteIsTodayOrLockHoliday('', twTime('2026-12-30T09:30:00')),
    false,
    'Empty timestamp must be rejected'
  );
  assert.equal(
    getTaiwanMarketSession(twTime('2026-12-30T09:30:00')).shouldPollRealtime,
    true,
    'Empty timestamp must NOT lock holiday'
  );

  // 09:25 第一次收到舊日期 -> 拒絕，但先不鎖定（防單次 API 抖動）
  const t0925 = twTime('2026-12-30T09:25:00');
  assert.equal(verifyQuoteIsTodayOrLockHoliday(prevDayQuoteTs, t0925), false);
  assert.equal(
    getTaiwanMarketSession(t0925).shouldPollRealtime,
    true,
    'First stale quote after 09:20 should wait for 2nd confirmation before locking holiday'
  );

  // 09:25 第二次連續收到舊日期 -> 確認為休市並鎖定停止輪詢
  assert.equal(verifyQuoteIsTodayOrLockHoliday(prevDayQuoteTs, t0925), false);
  assert.equal(
    getTaiwanMarketSession(t0925).shouldPollRealtime,
    false,
    'Second consecutive stale quote after 09:20 should lock today as holiday'
  );
  assert.equal(getTaiwanMarketSession(t0925).session, 'weekend_or_holiday');

  // 重置後：09:25 收到 1 次舊日期，接著收到今日報價 -> 歸零計數且回傳 true
  resetDetectedHolidayForTest();
  assert.equal(verifyQuoteIsTodayOrLockHoliday(prevDayQuoteTs, t0925), false);
  const todayQuoteTs = twTime('2026-12-30T09:25:15').toISOString();
  assert.equal(verifyQuoteIsTodayOrLockHoliday(todayQuoteTs, t0925), true);
  assert.equal(verifyQuoteIsTodayOrLockHoliday(prevDayQuoteTs, t0925), false);
  assert.equal(
    getTaiwanMarketSession(t0925).shouldPollRealtime,
    true,
    'A valid today quote must reset consecutive stale counter'
  );
  resetDetectedHolidayForTest();
}

// =====================================================================
// 2. chartViewport: 資料變動分類 (initial / same / prepended / appended / reset)
// =====================================================================
{
  const makeDates = (startOffset, count, stepDays = 1) => {
    const out = [];
    for (let i = 0; i < count; i++) {
      const d = new Date('2024-01-02T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + startOffset + i * stepDays);
      out.push(d.toISOString().split('T')[0]);
    }
    return out;
  };

  const baseDaily = makeDates(100, 50, 1);

  // 2a. Initial load
  assert.equal(
    classifyChartDatasetChange([], baseDaily, false).kind,
    'initial'
  );

  // 2b. Same dataset (e.g., intraday price update on same day)
  assert.equal(
    classifyChartDatasetChange(baseDaily, [...baseDaily], true).kind,
    'same'
  );

  // 2c. Weekly/Monthly in-place last bar date advance (e.g., Mon -> Tue in same week)
  const weeklyPrev = makeDates(0, 20, 7);
  const weeklySameBarAdvanced = [...weeklyPrev.slice(0, -1), '2024-05-15'];
  assert.equal(
    classifyChartDatasetChange(weeklyPrev, weeklySameBarAdvanced, true).kind,
    'same',
    'Advancing only the last bar date in W/M mode must be treated as same dataset'
  );

  // 2d. Prepend older history (daily)
  const prependedDaily = [...makeDates(50, 50, 1), ...baseDaily];
  const prepRes = classifyChartDatasetChange(baseDaily, prependedDaily, true);
  assert.equal(prepRes.kind, 'prepended');
  assert.equal(prepRes.prependCount, 50);
  assert.equal(prepRes.appendCount, 0);

  // 2e. Append 1 new intraday bar at right edge
  const appendedDaily = [...baseDaily, makeDates(150, 1, 1)[0]];
  const appRes = classifyChartDatasetChange(baseDaily, appendedDaily, true);
  assert.equal(appRes.kind, 'appended');
  assert.equal(appRes.prependCount, 0);
  assert.equal(appRes.appendCount, 1);

  // 2f. Prepend older history + append 1 intraday bar simultaneously
  const bothDaily = [...makeDates(50, 50, 1), ...baseDaily, makeDates(150, 1, 1)[0]];
  const bothRes = classifyChartDatasetChange(baseDaily, bothDaily, true);
  assert.equal(bothRes.kind, 'prepended_and_appended');
  assert.equal(bothRes.prependCount, 50);
  assert.equal(bothRes.appendCount, 1);

  // 2g. CRITICAL: Switching Weekly -> Daily (same curLast, earlier curFirst, longer length) MUST be 'reset', NOT 'prepended'!
  const daily100 = makeDates(0, 100, 1);
  // Pick every 5th day starting from day 4, ending on the exact same last day (index 99)
  const weekly20 = [];
  for (let i = 4; i < daily100.length; i += 5) {
    weekly20.push(daily100[i]);
  }
  assert.equal(weekly20[weekly20.length - 1], daily100[daily100.length - 1]);
  assert.ok(daily100[0] < weekly20[0]);
  const switchRes = classifyChartDatasetChange(weekly20, daily100, true);
  assert.equal(
    switchRes.kind,
    'reset',
    'Switching from Weekly to Daily must be classified as reset, not prepended'
  );
}

// =====================================================================
// 3. chartViewport: 視角平移與保留計算
// =====================================================================
{
  // 3a. Initial range unified for desktop vs mobile narrow
  assert.deepEqual(computeInitialLogicalRange(720, 120, 1200), { from: 600, to: 719 });
  assert.deepEqual(computeInitialLogicalRange(720, 120, 390), { from: 665, to: 719 });
  assert.equal(computeInitialLogicalRange(34, 36, 1200), null); // fits all content

  // 3b. Prepend 480 bars while user is at left edge { from: 5, to: 125 } -> exact shift +480
  const shifted = computeNextVisibleRange({
    change: { kind: 'prepended', prependCount: 480, appendCount: 0 },
    prevRange: { from: 5, to: 125 },
    prevLength: 720,
    nextLength: 1200,
    initialVisibleBars: 120,
    containerWidth: 1200,
  });
  assert.deepEqual(shifted, { from: 485, to: 605 });

  // 3c. Intraday append 1 bar while user is scrolled back in history { from: 100, to: 220 } -> LOCK view, do NOT jump right!
  const lockedHistory = computeNextVisibleRange({
    change: { kind: 'appended', prependCount: 0, appendCount: 1 },
    prevRange: { from: 100, to: 220 },
    prevLength: 720,
    nextLength: 721,
    initialVisibleBars: 120,
    containerWidth: 1200,
  });
  assert.deepEqual(lockedHistory, { from: 100, to: 220 });

  // 3d. Intraday append 1 bar while user is viewing right edge { from: 600, to: 719 } -> shift +1 to show new bar
  const followLatest = computeNextVisibleRange({
    change: { kind: 'appended', prependCount: 0, appendCount: 1 },
    prevRange: { from: 600, to: 719 },
    prevLength: 720,
    nextLength: 721,
    initialVisibleBars: 120,
    containerWidth: 1200,
  });
  assert.deepEqual(followLatest, { from: 601, to: 720 });

  // 3e. Simultaneous prepend 480 + intraday append 1 while user scrolled left { from: 5, to: 125 } -> shift +480 only
  const prepAndApp = computeNextVisibleRange({
    change: { kind: 'prepended_and_appended', prependCount: 480, appendCount: 1 },
    prevRange: { from: 5, to: 125 },
    prevLength: 720,
    nextLength: 1201,
    initialVisibleBars: 120,
    containerWidth: 1200,
  });
  assert.deepEqual(prepAndApp, { from: 485, to: 605 });
}

console.log('ALL MARKET REALTIME & VIEWPORT TESTS PASSED');
