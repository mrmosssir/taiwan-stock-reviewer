/**
 * 前端 Golden Snapshot 回歸測試腳本
 * 鎖定重構前 signals.ts / monthlyMacdSignals.ts / marketEngine.ts 的實際輸出，確保重構後 100% 一致
 * 使用方式：
 *   node scripts/test_core_golden.mjs           # 比對現有 Golden Snapshot
 *   node scripts/test_core_golden.mjs --update  # 更新 Golden Snapshot
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

const ROOT = path.resolve(import.meta.dirname, '..');
const BACKEND_DATA_DIR = path.resolve(ROOT, '..', 'cloud-stock-chooser', 'data', 'stocks_10y');
const SNAPSHOT_PATH = path.join(ROOT, 'tests', 'golden_frontend_snapshot.json');

const jiti = createJiti(import.meta.url, { interopDefault: true });

function loadGzipStock(symbol) {
  const filePath = path.join(BACKEND_DATA_DIR, `${symbol}.json.gz`);
  const gz = fs.readFileSync(filePath);
  return JSON.parse(zlib.gunzipSync(gz).toString('utf8'));
}

function buildDeterministicMarketSeries() {
  const records = [];
  let close = 16000;
  const start = new Date('2024-01-02T00:00:00Z');
  for (let i = 0; i < 90; i++) {
    const dt = new Date(start.getTime() + i * 24 * 60 * 60 * 1000);
    const date = dt.toISOString().split('T')[0];
    const wave = Math.sin(i / 7) * 180 + (i > 45 ? 12 : -5);
    const prev = close;
    close = Math.round((close + wave) * 100) / 100;
    const change = Math.round((close - prev) * 100) / 100;
    const isPureTech = i < 20;
    const isIntraday = i === 89;
    records.push({
      date,
      open: Math.round((prev + wave * 0.3) * 100) / 100,
      high: Math.round((Math.max(prev, close) + 90) * 100) / 100,
      low: Math.round((Math.min(prev, close) - 85) * 100) / 100,
      close,
      volume: 4_500_000_000 + (i % 5) * 300_000_000,
      tradeValue: 350_000_000_000 + (i % 7) * 20_000_000_000,
      change,
      foreignNet: isPureTech || isIntraday ? 0 : (i % 3 === 0 ? -8e9 : 12e9),
      trustNet: isPureTech || isIntraday ? 0 : (i % 4 === 0 ? -1.5e9 : 3.2e9),
      dealerNet: isPureTech || isIntraday ? 0 : (i % 2 === 0 ? 1e9 : -1e9),
      totalInstNet: 0,
      foreignFuturesOI: isPureTech || isIntraday ? 0 : -28000 + Math.round(Math.sin(i / 5) * 6000),
      marginBalance: isPureTech || isIntraday ? 0 : 280000000 + i * 150000,
      marginDiff: isPureTech || isIntraday ? 0 : (i % 2 === 0 ? 1200000 : -900000),
      shortBalance: isPureTech || isIntraday ? 0 : 250000,
      shortDiff: 0,
      isIntraday,
      score: 0,
      status: 'consolidation',
      statusText: '',
      summary: '',
    });
  }
  return records;
}

async function computeOutputs() {
  const signalsMod = await jiti.import(path.join(ROOT, 'src/utils/signals.ts'));
  const monthlyMod = await jiti.import(path.join(ROOT, 'src/utils/monthlyMacdSignals.ts'));
  const marketMod = await jiti.import(path.join(ROOT, 'src/utils/marketEngine.ts'));
  const resampleMod = await jiti.import(path.join(ROOT, 'src/utils/resample.ts'));

  const data2330 = loadGzipStock('2330');
  const data3035 = loadGzipStock('3035');

  const toCandlesAndInst = (raw) => ({
    candles: raw.map((d) => ({
      date: d.date,
      open: d.open,
      high: d.high,
      low: d.low,
      close: d.close,
      volume: d.volume,
      tradeValue: d.tradeValue || 0,
    })),
    institutional: raw.map((d) => ({
      date: d.date,
      net: (d.netForeign || 0) + (d.netTrust || 0) + (d.netDealer || 0),
      netForeign: d.netForeign || 0,
      netTrust: d.netTrust || 0,
      netDealer: d.netDealer || 0,
    })),
  });

  const s2330 = toCandlesAndInst(data2330.slice(-400));
  const s3035 = toCandlesAndInst(data3035.slice(-400));

  const ticker2330 = {
    symbol: '2330',
    name: '台積電',
    type: 'twse',
    exchange: '半導體業',
    market: 'TSE',
    issuedShares: 25_932_733_242,
  };
  const ticker3035 = {
    symbol: '3035',
    name: '智原',
    type: 'twse',
    exchange: '半導體業',
    market: 'TSE',
    issuedShares: 260_622_000,
  };

  const trend2330 = signalsMod.calculateSignalsWithExitHint(
    'trend_v1',
    s2330.candles,
    s2330.institutional,
    ticker2330
  );
  const trend3035 = signalsMod.calculateSignalsWithExitHint(
    'trend_v1',
    s3035.candles,
    s3035.institutional,
    ticker3035
  );

  const monthlyCandles2330 = resampleMod.aggregateCandles(
    toCandlesAndInst(data2330).candles,
    'M'
  );
  const monthly2330 = monthlyMod.calculateMonthlyMacdSignals(monthlyCandles2330);

  const marketOut = marketMod.calculateMarketSignals(buildDeterministicMarketSeries());

  return {
    trend: {
      '2330': trend2330,
      '3035': trend3035,
    },
    monthlyMacd: {
      '2330': monthly2330,
    },
    market: marketOut.map((r) => ({
      date: r.date,
      ma5: r.ma5,
      ma20: r.ma20,
      ma60: r.ma60,
      rsi14: r.rsi14,
      kdK: r.kdK,
      kdD: r.kdD,
      macdHist: r.macdHist,
      score: r.score,
      status: r.status,
      statusText: r.statusText,
      summary: r.summary,
    })),
  };
}

const actual = await computeOutputs();
const isUpdate = process.argv.includes('--update');

if (isUpdate) {
  fs.mkdirSync(path.dirname(SNAPSHOT_PATH), { recursive: true });
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(actual, null, 2) + '\n', 'utf8');
  console.log(`✅ Updated frontend golden snapshot at ${path.relative(ROOT, SNAPSHOT_PATH)}`);
  console.log(
    `   2330 markers=${actual.trend['2330'].markers.length}, 3035 markers=${actual.trend['3035'].markers.length}, monthly2330 markers=${actual.monthlyMacd['2330'].markers.length}, market=${actual.market.length}`
  );
} else {
  assert.ok(fs.existsSync(SNAPSHOT_PATH), 'Golden snapshot missing! Run with --update first.');
  const expected = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  assert.deepStrictEqual(actual, expected);
  console.log('✅ All frontend engines match Golden Snapshot 100%!');
}
