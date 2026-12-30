import React, { useState } from 'react';
import { PieChart, BarChart3, TrendingUp, Wallet } from 'lucide-react';
import type { ComprehensiveFinancials } from '../../api';

interface StockFinancialsSectionProps {
  financials: ComprehensiveFinancials;
  finLoading: boolean;
  latestClose: number | null;
}

const formatMoney = (val: number | null | undefined): string => {
  if (val === null || val === undefined || !Number.isFinite(val)) return '-';
  const abs = Math.abs(val);
  if (abs >= 1e8) return `${(val / 1e8).toFixed(2)} 億`;
  return `${(val / 1e6).toLocaleString(undefined, { maximumFractionDigits: 1 })} 百萬`;
};

const formatPctBadge = (pct: number | null | undefined, suffix = '%') => {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) {
    return <span className="text-gray-400 dark:text-gray-500">-</span>;
  }
  const isPos = pct > 0;
  const isNeg = pct < 0;
  return (
    <span
      className={
        isPos
          ? 'text-red-500 font-semibold'
          : isNeg
            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
            : 'text-gray-500 dark:text-gray-400'
      }
    >
      {isPos ? '+' : ''}
      {pct.toFixed(2)}
      {suffix}
    </span>
  );
};

export const StockFinancialsSection: React.FC<StockFinancialsSectionProps> = ({
  financials,
  finLoading,
  latestClose,
}) => {
  const [finTab, setFinTab] = useState<'monthly' | 'profit' | 'health'>('monthly');

  if (finLoading) {
    return (
      <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 animate-pulse space-y-4">
        <div className="h-5 w-48 rounded bg-gray-200 dark:bg-gray-700" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-xl bg-gray-100 dark:bg-gray-900/50" />
          ))}
        </div>
      </div>
    );
  }

  const summary = financials.summary;
  const monthlyRev = financials.monthlyRevenue || [];
  const quarterly = financials.quarterly || [];
  const peRatio =
    latestClose && latestClose > 0 && summary?.ttmEps && summary.ttmEps > 0
      ? latestClose / summary.ttmEps
      : null;

  const recent12Months = monthlyRev.slice(-12);
  const maxMonthRev = recent12Months.reduce((m, r) => Math.max(m, r.revenue || 0), 0);

  return (
    <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-2 text-gray-700 dark:text-gray-200 font-bold border-l-4 border-purple-500 pl-3">
          <PieChart size={20} className="text-purple-500" />
          <h3>基本面與財務分析</h3>
        </div>
        <div className="flex bg-gray-100 dark:bg-gray-700 p-1 rounded-lg self-start max-w-full overflow-x-auto scrollbar-hide whitespace-nowrap">
          <button
            type="button"
            onClick={() => setFinTab('monthly')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1 shrink-0 cursor-pointer ${
              finTab === 'monthly'
                ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 shadow-sm'
                : 'text-gray-500 dark:text-gray-400'
            }`}
          >
            <BarChart3 size={14} /> 月營收動能
          </button>
          <button
            type="button"
            onClick={() => setFinTab('profit')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1 shrink-0 cursor-pointer ${
              finTab === 'profit'
                ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 shadow-sm'
                : 'text-gray-500 dark:text-gray-400'
            }`}
          >
            <TrendingUp size={14} /> 獲利與三率
          </button>
          <button
            type="button"
            onClick={() => setFinTab('health')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1 shrink-0 cursor-pointer ${
              finTab === 'health'
                ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 shadow-sm'
                : 'text-gray-500 dark:text-gray-400'
            }`}
          >
            <Wallet size={14} /> 體質與現金流
          </button>
        </div>
      </div>

      {/* 核心基本面摘要卡 (4 格) */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
            <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
              <span>最新月營收</span>
              {summary.latestRevenuePeriod && (
                <span className="font-mono text-[10px]">{summary.latestRevenuePeriod}</span>
              )}
            </div>
            <div className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
              {formatMoney(summary.latestRevenue)}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
              <span className="text-gray-500 dark:text-gray-400">
                YoY {formatPctBadge(summary.latestRevenueYoyPct)}
              </span>
              <span className="text-gray-500 dark:text-gray-400">
                MoM {formatPctBadge(summary.latestRevenueMomPct)}
              </span>
            </div>
          </div>

          <div className="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
            <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
              <span>本益比 (PE)</span>
              {summary.latestQuarter && (
                <span className="font-mono text-[10px]">{summary.latestQuarter}</span>
              )}
            </div>
            <div className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
              {peRatio !== null ? `${peRatio.toFixed(1)} 倍` : '-'}
            </div>
            <div className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
              近四季 EPS：
              <strong className="text-gray-700 dark:text-gray-200">
                {summary.ttmEps !== null && summary.ttmEps !== undefined
                  ? `${summary.ttmEps.toFixed(2)} 元`
                  : '-'}
              </strong>
            </div>
          </div>

          <div className="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
            <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
              <span>毛利率 / 營益率</span>
              {summary.grossMarginQoqDiff !== null && summary.grossMarginQoqDiff !== undefined && (
                <span className="text-[10px]">
                  季 {formatPctBadge(summary.grossMarginQoqDiff, 'pt')}
                </span>
              )}
            </div>
            <div className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
              {summary.latestGrossMargin !== null && summary.latestGrossMargin !== undefined
                ? `${summary.latestGrossMargin.toFixed(1)}%`
                : '-'}
              <span className="text-xs font-normal text-gray-400 mx-1">/</span>
              <span className="text-sm sm:text-base font-semibold text-gray-700 dark:text-gray-200">
                {summary.latestOperatingMargin !== null && summary.latestOperatingMargin !== undefined
                  ? `${summary.latestOperatingMargin.toFixed(1)}%`
                  : '-'}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
              淨利率：
              <strong className="text-gray-700 dark:text-gray-200">
                {summary.latestNetMargin !== null && summary.latestNetMargin !== undefined
                  ? `${summary.latestNetMargin.toFixed(1)}%`
                  : '-'}
              </strong>
            </div>
          </div>

          <div className="p-3 sm:p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70">
            <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1">
              <span>年化 ROE</span>
              <span className="text-[10px]">近4季推算</span>
            </div>
            <div
              className={`text-base sm:text-lg font-bold ${
                summary.annualizedRoe !== null &&
                summary.annualizedRoe !== undefined &&
                summary.annualizedRoe >= 15
                  ? 'text-red-500'
                  : 'text-gray-900 dark:text-white'
              }`}
            >
              {summary.annualizedRoe !== null && summary.annualizedRoe !== undefined
                ? `${summary.annualizedRoe.toFixed(1)}%`
                : '-'}
            </div>
            <div className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
              負債比：
              <strong
                className={
                  summary.latestDebtRatio !== null &&
                  summary.latestDebtRatio !== undefined &&
                  summary.latestDebtRatio > 60
                    ? 'text-red-500'
                    : 'text-gray-700 dark:text-gray-200'
                }
              >
                {summary.latestDebtRatio !== null && summary.latestDebtRatio !== undefined
                  ? `${summary.latestDebtRatio.toFixed(1)}%`
                  : '-'}
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* Tab 1: 月營收動能 */}
      {finTab === 'monthly' && (
        <div className="space-y-4">
          {recent12Months.length > 0 ? (
            <>
              <div className="p-3 sm:p-4 rounded-xl bg-gray-50/70 dark:bg-gray-900/40 border border-gray-100 dark:border-gray-700/60">
                <div className="flex items-center justify-between mb-3 text-xs text-gray-500 dark:text-gray-400">
                  <span className="font-medium">
                    近 12 個月營收趨勢（紅柱：YoY 成長／綠柱：YoY 衰退）
                  </span>
                  {summary?.latestYtdYoyPct !== null && summary?.latestYtdYoyPct !== undefined && (
                    <span>今年累計 YoY {formatPctBadge(summary.latestYtdYoyPct)}</span>
                  )}
                </div>
                <div className="flex items-end gap-1.5 sm:gap-2 h-28 sm:h-32 pt-4">
                  {recent12Months.map((m) => {
                    const heightPct =
                      maxMonthRev > 0 ? Math.max(8, (m.revenue / maxMonthRev) * 100) : 8;
                    const isGrow = (m.yoyPct ?? 0) >= 0;
                    return (
                      <div
                        key={m.period}
                        className="flex-1 flex flex-col items-center gap-1 min-w-0 h-full justify-end group"
                      >
                        <div
                          title={`${m.period}：${formatMoney(m.revenue)}（YoY ${m.yoyPct !== null ? `${m.yoyPct > 0 ? '+' : ''}${m.yoyPct.toFixed(1)}%` : '-'}）`}
                          style={{ height: `${heightPct}%` }}
                          className={`w-full max-w-[28px] rounded-t-md transition-all ${
                            isGrow
                              ? 'bg-red-400/85 dark:bg-red-500/80 group-hover:bg-red-500'
                              : 'bg-emerald-400/85 dark:bg-emerald-500/80 group-hover:bg-emerald-500'
                          }`}
                        />
                        <span className="text-[10px] text-gray-400 dark:text-gray-500 font-mono truncate">
                          {m.period.slice(5)}月
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left whitespace-nowrap">
                  <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400">
                    <tr>
                      <th className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-3 sm:px-4 py-2.5 rounded-l-lg">
                        月份
                      </th>
                      <th className="px-3 sm:px-4 py-2.5 text-purple-600 dark:text-purple-400 font-bold">
                        單月營收
                      </th>
                      <th className="px-3 sm:px-4 py-2.5">月增率 (MoM)</th>
                      <th className="px-3 sm:px-4 py-2.5">年增率 (YoY)</th>
                      <th className="px-3 sm:px-4 py-2.5 rounded-r-lg">累計年增率</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50 dark:divide-gray-700">
                    {monthlyRev
                      .slice()
                      .reverse()
                      .map((m) => (
                        <tr
                          key={m.period}
                          className="hover:bg-gray-50 dark:hover:bg-gray-700/50 group"
                        >
                          <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-3 sm:px-4 py-2.5 font-mono font-medium text-gray-900 dark:text-white">
                            {m.period}
                          </td>
                          <td className="px-3 sm:px-4 py-2.5 font-mono font-semibold text-gray-900 dark:text-gray-100">
                            {formatMoney(m.revenue)}
                          </td>
                          <td className="px-3 sm:px-4 py-2.5 font-mono">{formatPctBadge(m.momPct)}</td>
                          <td className="px-3 sm:px-4 py-2.5 font-mono">{formatPctBadge(m.yoyPct)}</td>
                          <td className="px-3 sm:px-4 py-2.5 font-mono">
                            {formatPctBadge(m.ytdYoyPct)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="text-center py-12 text-gray-400 dark:text-gray-500 text-sm">
              暫無月營收資料
            </div>
          )}
        </div>
      )}

      {/* Tab 2: 獲利與三率 */}
      {finTab === 'profit' && (
        <div className="overflow-x-auto">
          {quarterly.length > 0 ? (
            <table className="w-full text-xs sm:text-sm text-left whitespace-nowrap">
              <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400">
                <tr>
                  <th className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-3 sm:px-4 py-2.5 rounded-l-lg">
                    季度
                  </th>
                  <th className="px-3 sm:px-4 py-2.5 text-purple-600 dark:text-purple-400 font-bold">
                    單季營收
                  </th>
                  <th className="px-3 sm:px-4 py-2.5">營收 YoY</th>
                  <th className="px-3 sm:px-4 py-2.5">EPS (元)</th>
                  <th className="px-3 sm:px-4 py-2.5">EPS YoY</th>
                  <th className="px-3 sm:px-4 py-2.5">毛利率</th>
                  <th className="px-3 sm:px-4 py-2.5">營益率</th>
                  <th className="px-3 sm:px-4 py-2.5 rounded-r-lg">淨利率</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-700">
                {quarterly
                  .slice()
                  .reverse()
                  .map((q) => (
                    <tr key={q.date} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 group">
                      <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-3 sm:px-4 py-2.5 font-mono font-medium text-gray-900 dark:text-white">
                        {q.quarter}
                      </td>
                      <td className="px-3 sm:px-4 py-2.5 font-mono text-gray-900 dark:text-gray-100">
                        {formatMoney(q.revenue)}
                      </td>
                      <td className="px-3 sm:px-4 py-2.5 font-mono">
                        {formatPctBadge(q.revenueYoyPct)}
                      </td>
                      <td
                        className={`px-3 sm:px-4 py-2.5 font-mono font-bold ${
                          q.eps !== null && q.eps < 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-gray-900 dark:text-gray-100'
                        }`}
                      >
                        {q.eps !== null ? q.eps.toFixed(2) : '-'}
                      </td>
                      <td className="px-3 sm:px-4 py-2.5 font-mono">
                        {formatPctBadge(q.epsYoyPct)}
                      </td>
                      <td className="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
                        {q.grossMargin !== null ? `${q.grossMargin.toFixed(2)}%` : '-'}
                      </td>
                      <td className="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
                        {q.operatingMargin !== null ? `${q.operatingMargin.toFixed(2)}%` : '-'}
                      </td>
                      <td className="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
                        {q.netMargin !== null ? `${q.netMargin.toFixed(2)}%` : '-'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : (
            <div className="text-center py-12 text-gray-400 dark:text-gray-500 text-sm">
              暫無季度獲利資料
            </div>
          )}
        </div>
      )}

      {/* Tab 3: 體質與現金流 */}
      {finTab === 'health' && (
        <div className="overflow-x-auto">
          {quarterly.length > 0 ? (
            <table className="w-full text-xs sm:text-sm text-left whitespace-nowrap">
              <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400">
                <tr>
                  <th className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 px-3 sm:px-4 py-2.5 rounded-l-lg">
                    季度
                  </th>
                  <th className="px-3 sm:px-4 py-2.5">年化 ROE</th>
                  <th className="px-3 sm:px-4 py-2.5">負債比率</th>
                  <th className="px-3 sm:px-4 py-2.5">本期淨利</th>
                  <th className="px-3 sm:px-4 py-2.5">營業現金流 (OCF)</th>
                  <th className="px-3 sm:px-4 py-2.5 rounded-r-lg">獲利含金量 (OCF/淨利)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-700">
                {quarterly
                  .slice()
                  .reverse()
                  .map((q) => (
                    <tr key={q.date} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 group">
                      <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 group-hover:bg-gray-50 dark:group-hover:bg-gray-700/50 px-3 sm:px-4 py-2.5 font-mono font-medium text-gray-900 dark:text-white">
                        {q.quarter}
                      </td>
                      <td className="px-3 sm:px-4 py-2.5 font-mono font-semibold text-gray-900 dark:text-gray-100">
                        {q.annualizedRoe !== null ? `${q.annualizedRoe.toFixed(2)}%` : '-'}
                      </td>
                      <td
                        className={`px-3 sm:px-4 py-2.5 font-mono ${
                          q.debtRatio !== null && q.debtRatio > 60
                            ? 'text-red-500 font-bold'
                            : 'text-gray-600 dark:text-gray-400'
                        }`}
                      >
                        {q.debtRatio !== null ? `${q.debtRatio.toFixed(2)}%` : '-'}
                      </td>
                      <td className="px-3 sm:px-4 py-2.5 font-mono text-gray-700 dark:text-gray-300">
                        {formatMoney(q.netIncome)}
                      </td>
                      <td
                        className={`px-3 sm:px-4 py-2.5 font-mono font-medium ${
                          q.ocf !== null && q.ocf < 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-gray-900 dark:text-gray-100'
                        }`}
                      >
                        {formatMoney(q.ocf)}
                      </td>
                      <td
                        className={`px-3 sm:px-4 py-2.5 font-mono font-semibold ${
                          q.ocfToNetIncome !== null && q.ocfToNetIncome >= 100
                            ? 'text-red-500'
                            : q.ocfToNetIncome !== null && q.ocfToNetIncome < 50
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-gray-700 dark:text-gray-300'
                        }`}
                      >
                        {q.ocfToNetIncome !== null ? `${q.ocfToNetIncome.toFixed(0)}%` : '-'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : (
            <div className="text-center py-12 text-gray-400 dark:text-gray-500 text-sm">
              暫無財務結構與現金流資料
            </div>
          )}
        </div>
      )}
    </div>
  );
};
