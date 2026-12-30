import React, { useMemo, useState } from 'react';
import { Users, CreditCard, ShieldAlert, ShieldCheck } from 'lucide-react';
import type {
  InstitutionalData,
  MarginData,
  SingleStockChipCleanlinessResponse,
} from '../../api';
import { MarginChart } from '../MarginChart';

interface StockChipsSectionProps {
  chipCleanliness: SingleStockChipCleanlinessResponse | null;
  chipLoading: boolean;
  institutional: InstitutionalData[];
  margin: MarginData[];
  marginLoading: boolean;
}

const formatInstLots = (shares: number): string => {
  const lots = shares / 1000;
  const absLots = Math.abs(lots);
  if (absLots < 0.05) return '0 張';
  const sign = lots > 0 ? '+' : '-';
  if (absLots >= 1) {
    return `${sign}${Math.round(absLots).toLocaleString()} 張`;
  }
  return `${sign}${absLots.toFixed(1)} 張`;
};

export const StockChipsSection: React.FC<StockChipsSectionProps> = ({
  chipCleanliness,
  chipLoading,
  institutional,
  margin,
  marginLoading,
}) => {
  const [instTab, setInstTab] = useState<'all' | 'foreign' | 'trust' | 'dealer'>('all');

  const instViewData = useMemo(() => {
    const pickValue = (item: InstitutionalData) => {
      if (instTab === 'foreign') return item.netForeign;
      if (instTab === 'trust') return item.netTrust;
      if (instTab === 'dealer') return item.netDealer;
      return item.net;
    };

    const recent30 = institutional
      .slice(-30)
      .reverse()
      .map((item) => ({
        date: item.date,
        value: pickValue(item),
      }));

    const sum5 = institutional.slice(-5).reduce((acc, item) => acc + pickValue(item), 0);
    const sum20 = institutional.slice(-20).reduce((acc, item) => acc + pickValue(item), 0);

    let streakDir: 'buy' | 'sell' | 'flat' = 'flat';
    let streakDays = 0;
    for (let i = institutional.length - 1; i >= 0; i--) {
      const v = pickValue(institutional[i]);
      const lots = v / 1000;
      if (Math.abs(lots) < 0.05) {
        break;
      }
      const curDir = lots > 0 ? 'buy' : 'sell';
      if (streakDays === 0) {
        streakDir = curDir;
        streakDays = 1;
      } else if (curDir === streakDir) {
        streakDays++;
      } else {
        break;
      }
    }

    const maxAbs = Math.max(...recent30.map((r) => Math.abs(r.value)), 1);

    return {
      recent30,
      sum5,
      sum20,
      streakDir,
      streakDays,
      maxAbs,
    };
  }, [institutional, instTab]);

  return (
    <>
      {/* 籌碼潔淨度 0~100 評分卡 */}
      {chipLoading ? (
        <div className="bg-white dark:bg-gray-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-6 sm:mb-8 animate-pulse space-y-3">
          <div className="h-5 w-44 rounded bg-gray-200 dark:bg-gray-700" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-gray-100 dark:bg-gray-900/50" />
            ))}
          </div>
        </div>
      ) : (
        chipCleanliness?.item &&
        (() => {
          const c = chipCleanliness.item;
          const badgeClass =
            c.status === 'ultra_clean'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
              : c.status === 'clean'
                ? 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60'
                : c.status === 'neutral'
                  ? 'bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-900/50 dark:text-gray-300 dark:border-gray-700'
                  : c.status === 'messy'
                    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60'
                    : 'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/60';
          const scoreColor =
            c.score >= 70
              ? 'text-emerald-600 dark:text-emerald-400'
              : c.score >= 45
                ? 'text-gray-800 dark:text-gray-100'
                : 'text-red-600 dark:text-red-400';

          const pillars = [
            {
              label: '大戶集中與動向',
              score: c.breakdown.majorScore,
              max: 35,
              detail: `400張大戶 ${c.latestRatio400.toFixed(1)}% (${c.diff400 >= 0 ? '+' : ''}${c.diff400.toFixed(2)}%)`,
              barColor: 'bg-violet-500',
            },
            {
              label: '散戶清洗程度',
              score: c.breakdown.retailScore,
              max: 25,
              detail: `股東 ${c.latestTotalHolders.toLocaleString()} 人 (${c.holdersChangePct >= 0 ? '+' : ''}${c.holdersChangePct.toFixed(1)}%)`,
              barColor: 'bg-sky-500',
            },
            {
              label: '融資乾淨度',
              score: c.breakdown.marginScore,
              max: 25,
              detail: c.hasMarginData
                ? `使用率 ${c.marginUsagePct.toFixed(1)}% · 近5日 ${c.marginDiff5d >= 0 ? '+' : ''}${c.marginDiff5d.toLocaleString()}張`
                : '無信用交易資料（中性分）',
              barColor: 'bg-amber-500',
            },
            {
              label: '法人同步度',
              score: c.breakdown.instScore,
              max: 15,
              detail: `近6日外投 ${c.instNet6dLots >= 0 ? '+' : ''}${c.instNet6dLots.toLocaleString()}張 (${c.instRatio6d >= 0 ? '+' : ''}${c.instRatio6d.toFixed(2)}%)`,
              barColor: 'bg-rose-500',
            },
          ];

          return (
            <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-6 sm:mb-8">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2 border-l-4 border-emerald-500 pl-3">
                  <ShieldCheck size={20} className="text-emerald-500 shrink-0" />
                  <div>
                    <h3 className="font-bold text-gray-800 dark:text-gray-100 leading-tight">
                      籌碼潔淨度評分
                    </h3>
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
                      集保 {chipCleanliness.tdccPrevDate} → {chipCleanliness.tdccDate}
                      {chipCleanliness.marginDate ? ` ｜ 融資 ${chipCleanliness.marginDate}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-baseline gap-1">
                    <span className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${scoreColor}`}>
                      {c.score}
                    </span>
                    <span className="text-xs text-gray-400">/ 100</span>
                  </div>
                  <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${badgeClass}`}>
                    {c.statusLabel}
                  </span>
                  {c.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-gray-100 text-gray-600 dark:bg-gray-700/70 dark:text-gray-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {c.breakdown.dumpPenalty > 0 && (
                <div className="mb-4 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                  <ShieldAlert size={15} className="shrink-0" />
                  <span>
                    偵測到「拉高偷烙跑」結構：近 5 日股價 {c.priceChange5dPct >= 0 ? '+' : ''}
                    {c.priceChange5dPct.toFixed(1)}%，但 400 張大戶減碼 {c.diff400.toFixed(2)}% 且散戶／融資同步增加（已扣 {c.breakdown.dumpPenalty} 分）。
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {pillars.map((p) => {
                  const pct = Math.max(0, Math.min(100, (p.score / p.max) * 100));
                  return (
                    <div
                      key={p.label}
                      className="p-3 rounded-xl bg-gray-50/80 dark:bg-gray-900/40 border border-gray-100 dark:border-gray-700/60"
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-semibold text-gray-700 dark:text-gray-200">{p.label}</span>
                        <span className="font-bold tabular-nums text-gray-900 dark:text-white">
                          {p.score.toFixed(1)}{' '}
                          <span className="text-[11px] font-normal text-gray-400">/ {p.max}</span>
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden mb-1.5">
                        <div
                          className={`h-full rounded-full ${p.barColor} transition-all`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate" title={p.detail}>
                        {p.detail}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()
      )}

      {/* Info Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8">
        {/* Institutional Investors */}
        <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 border-l-4 border-blue-500 pl-3">
            <div className="flex items-center gap-2 text-gray-700 dark:text-gray-200 font-bold">
              <Users size={20} className="text-blue-500" />
              <h3>三大法人買賣超</h3>
            </div>
            {institutional.length > 0 && (
              <span className="text-[11px] text-gray-400 dark:text-gray-500">
                最後更新: {institutional[institutional.length - 1].date}
              </span>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1 bg-gray-100 dark:bg-gray-900/60 p-1 rounded-xl mb-3">
            {(
              [
                { id: 'all', label: '總額' },
                { id: 'foreign', label: '外資' },
                { id: 'trust', label: '投信' },
                { id: 'dealer', label: '自營' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInstTab(tab.id)}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  instTab === tab.id
                    ? 'bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {institutional.length > 0 && (
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/60 px-2.5 py-2">
                <div className="text-[11px] text-gray-400 dark:text-gray-500">近 5 日累計</div>
                <div
                  className={`text-xs sm:text-sm font-bold tabular-nums mt-0.5 truncate ${
                    instViewData.sum5 / 1000 >= 0.05
                      ? 'text-red-500'
                      : instViewData.sum5 / 1000 <= -0.05
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-gray-500 dark:text-gray-400'
                  }`}
                >
                  {formatInstLots(instViewData.sum5)}
                </div>
              </div>
              <div className="rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/60 px-2.5 py-2">
                <div className="text-[11px] text-gray-400 dark:text-gray-500">近 20 日累計</div>
                <div
                  className={`text-xs sm:text-sm font-bold tabular-nums mt-0.5 truncate ${
                    instViewData.sum20 / 1000 >= 0.05
                      ? 'text-red-500'
                      : instViewData.sum20 / 1000 <= -0.05
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-gray-500 dark:text-gray-400'
                  }`}
                >
                  {formatInstLots(instViewData.sum20)}
                </div>
              </div>
              <div className="rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/60 px-2.5 py-2">
                <div className="text-[11px] text-gray-400 dark:text-gray-500">連續動向</div>
                <div className="mt-0.5">
                  {instViewData.streakDir === 'buy' ? (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] sm:text-xs font-bold bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                      連買 {instViewData.streakDays} 日
                    </span>
                  ) : instViewData.streakDir === 'sell' ? (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] sm:text-xs font-bold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                      連賣 {instViewData.streakDays} 日
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] sm:text-xs font-medium bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                      持平
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-1 max-h-[300px] overflow-y-auto pr-1.5 custom-scrollbar">
            {instViewData.recent30.length > 0 ? (
              instViewData.recent30.map((item) => {
                const lots = item.value / 1000;
                const isPos = lots >= 0.05;
                const isNeg = lots <= -0.05;
                const barWidth =
                  isPos || isNeg
                    ? Math.max(
                        4,
                        Math.min(100, Math.round((Math.abs(item.value) / instViewData.maxAbs) * 100))
                      )
                    : 0;

                return (
                  <div
                    key={item.date}
                    className="grid grid-cols-[84px_1fr_92px] sm:grid-cols-[90px_1fr_104px] items-center gap-2 py-2 border-b border-gray-50 dark:border-gray-700/70 last:border-0"
                  >
                    <span className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 tabular-nums">
                      {item.date}
                    </span>
                    <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-900/60 overflow-hidden">
                      {barWidth > 0 && (
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isPos
                              ? 'bg-red-400/80 dark:bg-red-500/70'
                              : 'bg-emerald-400/80 dark:bg-emerald-500/70'
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      )}
                    </div>
                    <span
                      className={`text-right text-xs sm:text-sm font-bold tabular-nums ${
                        isPos
                          ? 'text-red-500'
                          : isNeg
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-gray-400 dark:text-gray-500 font-medium'
                      }`}
                    >
                      {formatInstLots(item.value)}
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-10 text-gray-400 dark:text-gray-500 text-sm">
                暫無籌碼資料
              </div>
            )}
          </div>
        </div>

        {/* Margin Trading */}
        <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700">
          <div className="flex flex-wrap items-center justify-between gap-1 mb-4 border-l-4 border-orange-500 pl-3">
            <div className="flex items-center gap-2 text-gray-700 dark:text-gray-200 font-bold">
              <CreditCard size={20} className="text-orange-500" />
              <h3>融資融券趨勢 (近一個月)</h3>
            </div>
            {margin.length > 0 && (
              <span className="text-[10px] text-gray-400 dark:text-gray-500">
                資料日期: {margin[margin.length - 1].date}
              </span>
            )}
          </div>
          <div className="mb-6 h-[200px]">
            {marginLoading ? (
              <div className="h-full flex items-center justify-center gap-2 text-gray-400 dark:text-gray-500 text-xs bg-gray-50 dark:bg-gray-900/50 rounded-xl animate-pulse">
                載入融資融券趨勢中...
              </div>
            ) : margin.length > 0 ? (
              <MarginChart data={margin} />
            ) : (
              <div className="h-full flex items-center justify-center text-gray-400 dark:text-gray-500 text-sm bg-gray-50 dark:bg-gray-900/50 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
                暫無圖表資料
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap">
              <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 font-medium">
                <tr>
                  <th className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-2 py-2">日期</th>
                  <th className="px-2 py-2 text-orange-600 dark:text-orange-400">融資餘額</th>
                  <th className="px-2 py-2">增減</th>
                  <th className="px-2 py-2 text-blue-600 dark:text-blue-400">融券餘額</th>
                  <th className="px-2 py-2">增減</th>
                  <th className="px-2 py-2">券資比</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-700">
                {margin
                  .slice()
                  .reverse()
                  .slice(0, 5)
                  .map((row, i) => (
                    <tr key={i} className="group hover:bg-gray-50 dark:hover:bg-gray-700/50">
                      <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-2 py-2 text-gray-400 dark:text-gray-500 font-mono">
                        {row.date.slice(5)}
                      </td>
                      <td className="px-2 py-2 font-medium dark:text-gray-200">
                        {row.marginBalance.toLocaleString()}
                      </td>
                      <td
                        className={`px-2 py-2 font-bold ${
                          row.marginChange >= 0 ? 'text-red-500' : 'text-green-500 dark:text-green-400'
                        }`}
                      >
                        {row.marginChange > 0 ? '+' : ''}
                        {row.marginChange.toLocaleString()}
                      </td>
                      <td className="px-2 py-2 font-medium dark:text-gray-200">
                        {row.shortBalance.toLocaleString()}
                      </td>
                      <td
                        className={`px-2 py-2 font-bold ${
                          row.shortChange >= 0 ? 'text-red-500' : 'text-green-500 dark:text-green-400'
                        }`}
                      >
                        {row.shortChange > 0 ? '+' : ''}
                        {row.shortChange.toLocaleString()}
                      </td>
                      <td className="px-2 py-2 text-gray-600 dark:text-gray-400 font-medium">
                        {row.ratio.toFixed(2)}%
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
};
