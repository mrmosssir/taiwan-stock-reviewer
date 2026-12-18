import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, { interopDefault: true });
const { computeSupportResistanceZones } = await jiti.import('../src/utils/supportResistance.ts');

function makeDate(offsetDays) {
  const base = new Date('2026-01-02T00:00:00Z');
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().split('T')[0];
}

function makeWaveCandles(count, { base = 100, amp = 10, period = 20, lastOverride = null } = {}) {
  const candles = [];
  for (let i = 0; i < count; i++) {
    const prev = base + Math.sin(((i - 1) / period) * Math.PI * 2) * amp;
    const curr = base + Math.sin((i / period) * Math.PI * 2) * amp;
    const open = Number(prev.toFixed(2));
    const close = Number(curr.toFixed(2));
    const high = Number((Math.max(open, close) + amp * 0.15).toFixed(2));
    const low = Number((Math.min(open, close) - amp * 0.15).toFixed(2));
    candles.push({
      date: makeDate(i),
      open,
      high,
      low,
      close,
      volume: 1000000 + (i % 5) * 100000,
    });
  }
  if (lastOverride !== null) {
    const last = candles[candles.length - 1];
    last.close = lastOverride;
    last.high = Math.max(last.high, lastOverride);
    last.low = Math.min(last.low, lastOverride);
  }
  return candles;
}

// 1. Insufficient data returns empty array
{
  const few = makeWaveCandles(10);
  const zones = computeSupportResistanceZones(few);
  assert.deepEqual(zones, [], 'Should return empty array when fewer than 15 candles');
}

// 2. Multi-level wave produces up to 2 resistance and 2 support zones
{
  // Build a series with 2 distinct high shelves (~120, ~132) and 2 distinct low shelves (~90, ~80), ending around 105
  const prices = [
    100, 104, 110, 118, 120, 117, 112, 105, 96, 90,
    93, 99, 106, 114, 120, 116, 108, 98, 88, 80,
    84, 91, 98, 106, 116, 125, 132, 128, 120, 112,
    102, 92, 90, 95, 104, 114, 124, 132, 127, 118,
    108, 97, 86, 80, 85, 94, 102, 110, 119, 120,
    115, 109, 102, 94, 90, 95, 100, 103, 105, 105,
  ];
  const candles = prices.map((p, i) => ({
    date: makeDate(i),
    open: i > 0 ? prices[i - 1] : p,
    close: p,
    high: p + 1.5,
    low: p - 1.5,
    volume: 2000000,
  }));

  const zones = computeSupportResistanceZones(candles, { maxResistance: 2, maxSupport: 2 });
  const resistances = zones.filter((z) => z.type === 'resistance');
  const supports = zones.filter((z) => z.type === 'support');

  assert.equal(resistances.length, 2, `Expected 2 resistance zones, got ${resistances.length}`);
  assert.equal(supports.length, 2, `Expected 2 support zones, got ${supports.length}`);

  // Resistance zones should be above last close (105) and ordered closest first (R1 < R2)
  assert.ok(resistances[0].bottom > 105, 'R1 should be above last close');
  assert.ok(resistances[1].bottom > resistances[0].top, 'R2 should be above R1 without overlapping');
  assert.equal(resistances[0].rank, 1);
  assert.equal(resistances[1].rank, 2);

  // Support zones should be below last close (105) and ordered closest first (S1 > S2)
  assert.ok(supports[0].top < 105, 'S1 should be below last close');
  assert.ok(supports[1].top < supports[0].bottom, 'S2 should be below S1 without overlapping');
  assert.equal(supports[0].rank, 1);
  assert.equal(supports[1].rank, 2);

  // Each zone must have valid bounds, positive touches, and valid startTime
  for (const z of zones) {
    assert.ok(z.top > z.bottom, 'Zone top must be strictly greater than bottom');
    assert.ok(z.touches >= 1, 'Zone must have at least 1 touch');
    assert.ok(z.startTime >= candles[0].date && z.startTime <= candles[candles.length - 1].date);
  }
}

// 3. Works at market index scale (~23,000 points) with ATR-adaptive thickness
{
  const indexCandles = makeWaveCandles(100, { base: 23000, amp: 600, period: 24, lastOverride: 23000 });
  const zones = computeSupportResistanceZones(indexCandles);
  assert.ok(zones.length >= 2, 'Should detect zones on market index scale');
  for (const z of zones) {
    const height = z.top - z.bottom;
    assert.ok(height > 10 && height < 800, `Index zone thickness (${height}) should scale with ATR`);
  }
}

// 4. Fixed lookback ignores ancient prices outside lookback window
{
  const oldHighs = makeWaveCandles(80, { base: 300, amp: 20, period: 18 });
  const recentWave = makeWaveCandles(100, { base: 100, amp: 8, period: 20, lastOverride: 100 }).map((c, i) => ({
    ...c,
    date: makeDate(80 + i),
  }));
  const combined = [...oldHighs, ...recentWave];
  const zones = computeSupportResistanceZones(combined, { lookback: 100 });
  for (const z of zones) {
    assert.ok(z.top < 130 && z.bottom > 70, `Zone [${z.bottom}, ${z.top}] should stay within recent wave, not ancient 300s`);
    assert.ok(z.startTime >= recentWave[0].date, 'startTime must be within the lookback window');
  }
}

// 5. High-volatility mid/small-cap (e.g. 4916 ~45-60 TWD with 6-8% daily swings) stays compact (<= 2.6% band)
{
  const volatile = makeWaveCandles(100, { base: 50, amp: 8, period: 16, lastOverride: 51 }).map((c) => ({
    ...c,
    high: Number((Math.max(c.open, c.close) + 2.4).toFixed(2)),
    low: Number((Math.min(c.open, c.close) - 2.4).toFixed(2)),
  }));
  const zones = computeSupportResistanceZones(volatile);
  assert.ok(zones.length >= 2, 'Should detect zones on high-volatility stock');
  for (const z of zones) {
    const mid = (z.top + z.bottom) / 2;
    const widthPct = (z.top - z.bottom) / mid;
    assert.ok(
      widthPct <= 0.026,
      `Volatile stock zone [${z.bottom}, ${z.top}] width ${(widthPct * 100).toFixed(2)}% exceeds 2.6% cap`
    );
  }
}

console.log('ALL SUPPORT/RESISTANCE TESTS PASSED');
