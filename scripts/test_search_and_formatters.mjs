import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, { interopDefault: true });
const { searchStockDirectory } = await jiti.import('../src/utils/stockDirectory.ts');
const { formatBillion, formatPrice, formatSignedPct, formatSignedNumber } = await jiti.import(
  '../src/utils/formatters.ts'
);

const sampleDir = [
  { symbol: '0050', name: '元大台灣50', industry: 'ETF', type: 'twse' },
  { symbol: '00631L', name: '元大台灣50正2', industry: 'ETF', type: 'twse' },
  { symbol: '2330', name: '台積電', industry: '半導體業', type: 'twse' },
  { symbol: '2337', name: '旺宏', industry: '半導體業', type: 'twse' },
  { symbol: '2317', name: '鴻海', industry: '其他電子業', type: 'twse' },
  { symbol: '2454', name: '聯發科', industry: '半導體業', type: 'twse' },
  { symbol: '3034', name: '聯詠', industry: '半導體業', type: 'twse' },
];

// Exact match ranked first
assert.equal(searchStockDirectory(sampleDir, '2330')[0].symbol, '2330');
// ETF alphanumeric search
assert.equal(searchStockDirectory(sampleDir, '00631l')[0].symbol, '00631L');
// Chinese name prefix & substring
assert.equal(searchStockDirectory(sampleDir, '台積')[0].symbol, '2330');
assert.deepEqual(
  searchStockDirectory(sampleDir, '聯').map((x) => x.symbol),
  ['2454', '3034']
);
// Industry match
assert.ok(searchStockDirectory(sampleDir, '半導體').length >= 4);
// Empty query returns empty
assert.deepEqual(searchStockDirectory(sampleDir, '   '), []);

// Formatters: no negative zero, proper commas
assert.equal(formatSignedPct(-0.0001), '0.00%');
assert.equal(formatSignedPct(3.456), '+3.46%');
assert.equal(formatSignedNumber(-0.001), '0.00');
assert.equal(formatBillion(-100), '0.0億');
assert.equal(formatBillion(1234567890), '+12.3億');
assert.equal(formatPrice(1085), '1,085');
assert.equal(formatPrice(152.346, 'US'), '152.35');

console.log('✅ All stockDirectory & formatter tests passed!');
