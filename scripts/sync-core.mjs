/**
 * 跨 Repo 共用量化核心同步腳本（方案一：Single Source of Truth）
 * 來源：cloud-stock-chooser/src/core/
 * 目標：stock-review/src/core/
 *
 * 使用方式：
 *   node scripts/sync-core.mjs           # 從後端 repo 同步共用核心檔案
 *   node scripts/sync-core.mjs --check   # 檢查前後端核心是否完全一致（有漂移時 exit 1）
 *   CORE_SOURCE_DIR=/path/to/core node scripts/sync-core.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const TARGET_DIR = path.join(ROOT, 'src', 'core');

const argSource = process.argv.find((a) => a.startsWith('--source='))?.slice('--source='.length);
const SOURCE_DIR = path.resolve(
  argSource ||
    process.env.CORE_SOURCE_DIR ||
    path.join(ROOT, '..', 'cloud-stock-chooser', 'src', 'core')
);

const CORE_FILES = [
  'dividendAdjust.ts',
  'instFifo.ts',
  'monthlyMacdEngine.ts',
  'marketEngine.ts',
  'trendEngine.ts',
];

const isCheck = process.argv.includes('--check');
const ifPresent = process.argv.includes('--if-present');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

if (!fs.existsSync(SOURCE_DIR)) {
  if (ifPresent) {
    console.log(`ℹ️  Core source not found (${SOURCE_DIR}), using committed src/core/.`);
    process.exit(0);
  }
  console.error(`❌ Core source directory not found: ${SOURCE_DIR}`);
  console.error('   Set CORE_SOURCE_DIR or pass --source=/path/to/cloud-stock-chooser/src/core');
  process.exit(1);
}

fs.mkdirSync(TARGET_DIR, { recursive: true });

let drifted = 0;
let updated = 0;

for (const file of CORE_FILES) {
  const srcPath = path.join(SOURCE_DIR, file);
  const dstPath = path.join(TARGET_DIR, file);

  if (!fs.existsSync(srcPath)) {
    console.error(`❌ Missing source core file: ${srcPath}`);
    process.exit(1);
  }

  const srcBuf = fs.readFileSync(srcPath);
  const dstBuf = fs.existsSync(dstPath) ? fs.readFileSync(dstPath) : null;
  const same = dstBuf !== null && sha256(srcBuf) === sha256(dstBuf);

  if (isCheck) {
    if (!same) {
      console.error(`⚠️  Drift detected: src/core/${file}`);
      drifted++;
    } else {
      console.log(`✅ In sync: src/core/${file}`);
    }
  } else {
    if (!same) {
      fs.writeFileSync(dstPath, srcBuf);
      console.log(`🔄 Synced: src/core/${file}`);
      updated++;
    } else {
      console.log(`✅ Up to date: src/core/${file}`);
    }
  }
}

if (isCheck) {
  if (drifted > 0) {
    console.error(`\n❌ ${drifted} core file(s) out of sync. Run "npm run sync-core" to update.`);
    process.exit(1);
  }
  console.log('\n✅ All core files match cloud-stock-chooser/src/core/ 100%.');
} else {
  console.log(`\n✅ Core sync complete (${updated} updated, ${CORE_FILES.length - updated} unchanged).`);
}
