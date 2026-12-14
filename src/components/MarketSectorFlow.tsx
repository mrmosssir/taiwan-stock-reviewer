import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Flame,
  Building2,
  PieChart,
  Zap,
  Sparkles,
  LayoutGrid,
} from 'lucide-react';
import type { SectorFlowItem, ConceptFlowItem, SectorStockRepresentative } from '../api';

interface MarketSectorFlowProps {
  date: string;
  sectors: SectorFlowItem[];
  isLoading: boolean;
  onRefresh: (rebuild?: boolean) => void;
  conceptDate: string;
  concepts: ConceptFlowItem[];
  isConceptLoading: boolean;
  onRefreshConcepts: (rebuild?: boolean) => void;
  onGroupModeChange?: (mode: 'concepts' | 'sectors') => void;
}

interface UnifiedFlowItem {
  id: string;
  label: string;
  kind?: 'theme' | 'chain';
  navigateTo: string;
  stockCount: number;
  upCount: number;
  downCount: number;
  avgChangePct: number;
  turnover: number;
  turnoverRatio: number;
  ratioDiff1d: number;
  ratioDiff5d: number;
  instNetAmount: number;
  foreignNetAmount: number;
  trustNetAmount: number;
  topInflowStocks: SectorStockRepresentative[];
  topOutflowStocks: SectorStockRepresentative[];
}

const BAR_COLORS = [
  'bg-blue-500',
  'bg-indigo-500',
  'bg-purple-500',
  'bg-pink-500',
  'bg-rose-500',
  'bg-orange-500',
  'bg-amber-500',
  'bg-teal-500',
];

export const MarketSectorFlow: React.FC<MarketSectorFlowProps> = ({
  date,
  sectors,
  isLoading,
  onRefresh,
  conceptDate,
  concepts,
  isConceptLoading,
  onRefreshConcepts,
  onGroupModeChange,
}) => {
  const navigate = useNavigate();
  const [groupMode, setGroupMode] = useState<'concepts' | 'sectors'>('concepts');
  const [conceptKind, setConceptKind] = useState<'all' | 'theme' | 'chain'>('all');
  const [flowMode, setFlowMode] = useState<'composite' | 'inst' | 'turnover'>('composite');

  const handleGroupSwitch = (next: 'concepts' | 'sectors') => {
    setGroupMode(next);
    onGroupModeChange?.(next);
  };

  const activeDate = groupMode === 'concepts' ? conceptDate : date;
  const activeLoading = groupMode === 'concepts' ? isConceptLoading : isLoading;

  const activeItems = useMemo<UnifiedFlowItem[]>(() => {
    if (groupMode === 'concepts') {
      return concepts
        .filter((c) => conceptKind === 'all' || c.kind === conceptKind)
        .map((c) => ({
          id: c.conceptId,
          label: c.conceptName,
          kind: c.kind,
          navigateTo: `/concepts/${encodeURIComponent(c.conceptId)}`,
          stockCount: c.stockCount,
          upCount: c.upCount,
          downCount: c.downCount,
          avgChangePct: c.avgChangePct,
          turnover: c.turnover,
          turnoverRatio: c.turnoverRatio,
          ratioDiff1d: c.ratioDiff1d,
          ratioDiff5d: c.ratioDiff5d,
          instNetAmount: c.instNetAmount,
          foreignNetAmount: c.foreignNetAmount,
          trustNetAmount: c.trustNetAmount,
          topInflowStocks: c.topInflowStocks,
          topOutflowStocks: c.topOutflowStocks,
        }));
    }
    return sectors.map((s) => ({
      id: s.industry,
      label: s.industry,
      navigateTo: `/industries/${encodeURIComponent(s.industry)}`,
      stockCount: s.stockCount,
      upCount: s.upCount,
      downCount: s.downCount,
      avgChangePct: s.avgChangePct,
      turnover: s.turnover,
      turnoverRatio: s.turnoverRatio,
      ratioDiff1d: s.ratioDiff1d,
      ratioDiff5d: s.ratioDiff5d,
      instNetAmount: s.instNetAmount,
      foreignNetAmount: s.foreignNetAmount,
      trustNetAmount: s.trustNetAmount,
      topInflowStocks: s.topInflowStocks,
      topOutflowStocks: s.topOutflowStocks,
    }));
  }, [groupMode, conceptKind, concepts, sectors]);

  // 依成交佔比排序的前 8 大主流族群 / 概念
  const topShareItems = useMemo(() => {
    return [...activeItems].sort((a, b) => b.turnoverRatio - a.turnoverRatio).slice(0, 8);
  }, [activeItems]);

  const maxTopShareRatio = useMemo(() => {
    return topShareItems.length > 0 ? Math.max(1, topShareItems[0].turnoverRatio) : 1;
  }, [topShareItems]);

  const otherShareRatio = useMemo(() => {
    if (groupMode !== 'sectors') return 0;
    const topSum = topShareItems.reduce((acc, s) => acc + s.turnoverRatio, 0);
    return Math.max(0, Number((100 - topSum).toFixed(2)));
  }, [groupMode, topShareItems]);

  // 計算「資金流入 Top 10」與「資金流出 Top 10」
  const { inflowList, outflowList } = useMemo(() => {
    const getDiff = (s: UnifiedFlowItem) =>
      s.ratioDiff5d !== 0 ? s.ratioDiff5d : s.ratioDiff1d;

    const calcInflowStrength = (s: UnifiedFlowItem) => {
      const diff = getDiff(s);
      const instBillion = s.instNetAmount / 1e8;
      const instToTurnoverPct = s.turnover > 0 ? (s.instNetAmount / s.turnover) * 100 : 0;
      const breadthRatio = s.stockCount > 0 ? (s.upCount - s.downCount) / s.stockCount : 0;

      return (
        s.avgChangePct * 12 +
        breadthRatio * 18 +
        Math.max(-15, Math.min(25, instBillion * 1.2)) +
        Math.max(-15, Math.min(20, instToTurnoverPct * 1.5)) +
        diff * 6
      );
    };

    const calcOutflowWeakness = (s: UnifiedFlowItem) => {
      const diff = getDiff(s);
      const instBillion = s.instNetAmount / 1e8;
      const instToTurnoverPct = s.turnover > 0 ? (s.instNetAmount / s.turnover) * 100 : 0;
      const breadthRatio = s.stockCount > 0 ? (s.upCount - s.downCount) / s.stockCount : 0;

      const panicVolumePenalty = s.avgChangePct < -0.5 && diff > 0 ? -diff * 5 : diff * 4;
      return (
        s.avgChangePct * 12 +
        breadthRatio * 18 +
        Math.max(-25, Math.min(15, instBillion * 1.2)) +
        Math.max(-20, Math.min(15, instToTurnoverPct * 1.5)) +
        panicVolumePenalty
      );
    };

    if (flowMode === 'composite') {
      const inflow = [...activeItems]
        .filter(
          (s) =>
            (s.avgChangePct > -0.3 && (s.instNetAmount > 0 || getDiff(s) > 0 || s.avgChangePct > 0.3)) ||
            calcInflowStrength(s) > 0
        )
        .sort((a, b) => calcInflowStrength(b) - calcInflowStrength(a))
        .slice(0, 10);

      const inflowSet = new Set(inflow.map((s) => s.id));

      const outflow = [...activeItems]
        .filter(
          (s) =>
            !inflowSet.has(s.id) &&
            (s.avgChangePct < 0 || s.instNetAmount < 0 || getDiff(s) < 0)
        )
        .sort((a, b) => calcOutflowWeakness(a) - calcOutflowWeakness(b))
        .slice(0, 10);

      return { inflowList: inflow, outflowList: outflow };
    } else if (flowMode === 'inst') {
      const inflow = [...activeItems]
        .filter((s) => s.instNetAmount > 0)
        .sort((a, b) => {
          const scoreA = a.instNetAmount / 1e8 + a.avgChangePct * 3;
          const scoreB = b.instNetAmount / 1e8 + b.avgChangePct * 3;
          return scoreB - scoreA;
        })
        .slice(0, 10);

      const outflow = [...activeItems]
        .filter((s) => s.instNetAmount < 0)
        .sort((a, b) => {
          const scoreA = a.instNetAmount / 1e8 + a.avgChangePct * 3;
          const scoreB = b.instNetAmount / 1e8 + b.avgChangePct * 3;
          return scoreA - scoreB;
        })
        .slice(0, 10);

      return { inflowList: inflow, outflowList: outflow };
    } else {
      const inflow = [...activeItems]
        .filter(
          (s) =>
            getDiff(s) > 0 && (s.avgChangePct >= -0.3 || s.upCount >= s.downCount)
        )
        .sort((a, b) => {
          const scoreA = getDiff(a) * 4 + a.avgChangePct * 1.5;
          const scoreB = getDiff(b) * 4 + b.avgChangePct * 1.5;
          return scoreB - scoreA;
        })
        .slice(0, 10);

      const inflowSet = new Set(inflow.map((s) => s.id));

      const outflow = [...activeItems]
        .filter(
          (s) =>
            !inflowSet.has(s.id) &&
            (getDiff(s) < 0 || (getDiff(s) > 0 && s.avgChangePct < -0.5))
        )
        .sort((a, b) => {
          const scoreA = getDiff(a) * 3 + a.avgChangePct * 2;
          const scoreB = getDiff(b) * 3 + b.avgChangePct * 2;
          return scoreA - scoreB;
        })
        .slice(0, 10);

      return { inflowList: inflow, outflowList: outflow };
    }
  }, [activeItems, flowMode]);

  const formatBillion = (val: number) => {
    const b = val / 1e8;
    const sign = b > 0 ? '+' : '';
    return `${sign}${b.toFixed(1)}億`;
  };

  const unitLabel = groupMode === 'concepts' ? '概念' : '族群';

  const renderStockChips = (stocks: SectorStockRepresentative[], isOutflow: boolean) => {
    if (!stocks || stocks.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-gray-100 dark:border-gray-700/60">
        <span className="text-[11px] text-gray-400 dark:text-gray-500">
          {isOutflow ? '領跌調節：' : '領漲吸金：'}
        </span>
        {stocks.slice(0, 3).map((st) => {
          const isUp = st.changePct >= 0;
          const instM = st.instNetAmount / 1e8;
          return (
            <button
              key={st.symbol}
              onClick={() => navigate(`/stock/${st.symbol}`)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-white dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-gray-200 dark:border-gray-700 transition-colors cursor-pointer"
              title={`點擊查看 ${st.symbol} ${st.name} K線 | 漲跌 ${st.changePct >= 0 ? '+' : ''}${st.changePct.toFixed(2)}% | 外投 ${formatBillion(st.instNetAmount)}`}
            >
              <span className="font-semibold text-gray-800 dark:text-gray-200">{st.name}</span>
              <span className="text-gray-400 font-mono">{st.symbol}</span>
              <span className={`font-bold ${isUp ? 'text-red-500' : 'text-emerald-500'}`}>
                {isUp ? '+' : ''}
                {st.changePct.toFixed(1)}%
              </span>
              {Math.abs(instM) >= 0.1 && (
                <span className="text-[10px] text-gray-400 dark:text-gray-500">
                  ({instM > 0 ? '+' : ''}
                  {instM.toFixed(1)}億)
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-2xl p-5 border border-gray-200 dark:border-gray-700 shadow-sm space-y-5">
      {/* 標題與控制列 */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100 dark:border-gray-700">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
            <PieChart size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-gray-900 dark:text-white">
                大盤資金流向佔比與流入／流出排行
              </h2>
              {activeDate && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                  統計日：{activeDate}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              結合全市場「加權漲跌幅 ＋ 漲跌家數比 ＋ 成交比重變化 ＋ 外投買賣超」綜合排序，過濾假流入與冷門雜訊
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 概念題材 vs 官方產業 切換 */}
          <div className="flex items-center bg-gray-100 dark:bg-gray-700/80 p-1 rounded-lg text-xs">
            <button
              onClick={() => handleGroupSwitch('concepts')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                groupMode === 'concepts'
                  ? 'bg-white dark:bg-gray-600 text-purple-600 dark:text-purple-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Sparkles size={13} />
              概念題材
            </button>
            <button
              onClick={() => handleGroupSwitch('sectors')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                groupMode === 'sectors'
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid size={13} />
              官方產業
            </button>
          </div>

          {/* 排行依據切換 */}
          <div className="flex items-center bg-gray-100 dark:bg-gray-700/80 p-1 rounded-lg text-xs">
            <button
              onClick={() => setFlowMode('composite')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                flowMode === 'composite'
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Zap size={13} />
              價量籌碼綜合
            </button>
            <button
              onClick={() => setFlowMode('inst')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                flowMode === 'inst'
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Building2 size={13} />
              外投主力＋漲跌
            </button>
            <button
              onClick={() => setFlowMode('turnover')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                flowMode === 'turnover'
                  ? 'bg-white dark:bg-gray-600 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Flame size={13} />
              成交佔比＋價向
            </button>
          </div>

          <button
            onClick={() => (groupMode === 'concepts' ? onRefreshConcepts(true) : onRefresh(true))}
            disabled={activeLoading}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 cursor-pointer"
            title={`從 R2 最新選股快照重新計算${unitLabel}流向`}
          >
            <RefreshCw size={13} className={activeLoading ? 'animate-spin' : ''} />
            重算流向
          </button>
        </div>
      </div>

      {/* 概念模式次篩選：全部 / 概念題材 / 產業鏈 */}
      {groupMode === 'concepts' && (
        <div className="flex flex-wrap items-center justify-between gap-2 -mt-2">
          <div className="flex items-center gap-1.5 text-xs">
            {(
              [
                { key: 'all', label: '全部概念' },
                { key: 'theme', label: '熱門題材' },
                { key: 'chain', label: '產業鏈' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                onClick={() => setConceptKind(opt.key)}
                className={`px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                  conceptKind === opt.key
                    ? 'bg-purple-50 dark:bg-purple-950/50 border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-300 font-bold'
                    : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700/50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-gray-400">
            已自動過濾成分股 &lt; 3 檔之概念（共 {activeItems.length} 個）
          </span>
        </div>
      )}

      {activeLoading && activeItems.length === 0 ? (
        <div className="py-10 text-center text-gray-400 text-xs">
          <RefreshCw size={22} className="animate-spin mx-auto mb-2 text-blue-500" />
          正在統計全市場{groupMode === 'concepts' ? '概念題材' : '產業族群'}資金流向...
        </div>
      ) : activeItems.length === 0 ? (
        <div className="py-8 text-center text-gray-400 text-xs">
          尚無當日{unitLabel}資金流向資料，請點擊右上角「重算流向」從選股快照生成。
        </div>
      ) : (
        <>
          {/* 1. 前 8 大主流資金佔比區塊 */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
              <span className="font-bold text-gray-800 dark:text-gray-200">
                {groupMode === 'concepts'
                  ? '📊 當日最吸金概念題材 Top 8（佔全市場成交比重）'
                  : '📊 當日大盤成交資金佔比結構（前 8 大主流族群）'}
              </span>
              <span className="text-gray-400 text-[11px]">
                {groupMode === 'concepts'
                  ? '個股可跨題材重疊，佔比總和可 > 100%；括號為較近 5 日均佔比增減 (Δ%)'
                  : '括號內為較近 5 日平均成交佔比之增減 (Δ%)'}
              </span>
            </div>

            {/* 官方產業：合計 100% 橫向堆疊進度條 */}
            {groupMode === 'sectors' && (
              <div className="w-full h-3.5 rounded-full overflow-hidden flex bg-gray-100 dark:bg-gray-700">
                {topShareItems.map((s, idx) => (
                  <div
                    key={s.id}
                    style={{ width: `${Math.max(1.5, s.turnoverRatio)}%` }}
                    className={`${BAR_COLORS[idx % BAR_COLORS.length]} h-full transition-all border-r border-white/20`}
                    title={`${s.label}: ${s.turnoverRatio.toFixed(1)}% (成交 ${(s.turnover / 1e8).toFixed(0)} 億)`}
                  />
                ))}
                {otherShareRatio > 0 && (
                  <div
                    style={{ width: `${otherShareRatio}%` }}
                    className="bg-gray-300 dark:bg-gray-600 h-full"
                    title={`其他族群合計: ${otherShareRatio}%`}
                  />
                )}
              </div>
            )}

            {/* 前 8 大主流小卡網格 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              {topShareItems.map((s, idx) => {
                const diff = s.ratioDiff5d !== 0 ? s.ratioDiff5d : s.ratioDiff1d;
                const relWidth = Math.min(100, Math.max(8, (s.turnoverRatio / maxTopShareRatio) * 100));
                return (
                  <button
                    key={s.id}
                    onClick={() => navigate(s.navigateTo)}
                    className="text-left p-2.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 hover:bg-blue-50/60 dark:hover:bg-blue-950/30 border border-gray-200/70 dark:border-gray-700/70 flex flex-col justify-between text-xs transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span className="inline-flex items-center gap-1.5 font-bold text-gray-800 dark:text-gray-100 truncate">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${BAR_COLORS[idx % BAR_COLORS.length]}`}
                        />
                        {s.label}
                      </span>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          s.avgChangePct >= 0 ? 'text-red-500' : 'text-emerald-500'
                        }`}
                      >
                        {s.avgChangePct >= 0 ? '+' : ''}
                        {s.avgChangePct.toFixed(2)}%
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between mt-1.5 w-full">
                      <div>
                        <span className="text-base font-black text-gray-900 dark:text-white">
                          {s.turnoverRatio.toFixed(1)}%
                        </span>
                        <span
                          className={`ml-1 text-[11px] font-semibold ${
                            diff > 0
                              ? 'text-red-500'
                              : diff < 0
                              ? 'text-emerald-500'
                              : 'text-gray-400'
                          }`}
                        >
                          ({diff > 0 ? '+' : ''}
                          {diff.toFixed(1)}%)
                        </span>
                      </div>
                      <span className="text-[11px] text-gray-400">
                        {(s.turnover / 1e8).toFixed(0)}億
                      </span>
                    </div>

                    {/* 概念模式：顯示相對進度條取代 100% 堆疊條 */}
                    {groupMode === 'concepts' && (
                      <div className="w-full h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden mt-1.5">
                        <div
                          style={{ width: `${relWidth}%` }}
                          className={`h-full rounded-full ${BAR_COLORS[idx % BAR_COLORS.length]}`}
                        />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. 資金流入 vs 資金流出 雙欄對照排行榜 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {/* 左欄：資金流入排行 */}
            <div className="rounded-xl border border-red-200/70 dark:border-red-900/50 bg-red-50/20 dark:bg-red-950/10 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-red-100 dark:border-red-900/40">
                <div className="flex items-center gap-1.5 font-bold text-red-600 dark:text-red-400 text-sm">
                  <ArrowUpRight size={18} />
                  {flowMode === 'composite'
                    ? `強勢資金流入${unitLabel} Top 10 (價漲＋量增＋外投買)`
                    : flowMode === 'inst'
                    ? `主力資金淨流入${unitLabel} Top 10 (外投買超＋漲幅加權)`
                    : `人氣資金湧入${unitLabel} Top 10 (佔比擴張＋價強)`}
                </div>
                <span className="text-[11px] text-gray-400">漲跌家數 / 加權均漲幅</span>
              </div>

              <div className="space-y-2">
                {inflowList.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-400">無明顯強勢流入{unitLabel}</div>
                ) : (
                  inflowList.map((item, idx) => {
                    const diff = item.ratioDiff5d !== 0 ? item.ratioDiff5d : item.ratioDiff1d;
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-white dark:bg-gray-800/90 border border-gray-200/80 dark:border-gray-700/80 shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-5 h-5 rounded-full bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-400 text-xs font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <button
                              onClick={() => navigate(item.navigateTo)}
                              className="font-bold text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400 text-sm truncate cursor-pointer text-left"
                              title={`點擊查看 ${item.label} 成分股`}
                            >
                              {item.label}
                            </button>
                            {item.kind && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                                  item.kind === 'chain'
                                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
                                    : 'bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300'
                                }`}
                              >
                                {item.kind === 'chain' ? '鏈' : '題材'}
                              </span>
                            )}
                            <span className="text-xs font-bold text-red-500 shrink-0">
                              {flowMode === 'turnover'
                                ? `佔比 ${item.turnoverRatio.toFixed(1)}% (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%)`
                                : `外投 ${formatBillion(item.instNetAmount)}`}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-xs shrink-0">
                            <span className="text-[11px] text-gray-400">
                              <strong className="text-red-500">{item.upCount}</strong>漲 /{' '}
                              <strong className="text-emerald-500">{item.downCount}</strong>跌
                            </span>
                            <span
                              className={`font-bold px-1.5 py-0.5 rounded text-[11px] ${
                                item.avgChangePct >= 0
                                  ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400'
                                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {item.avgChangePct >= 0 ? '+' : ''}
                              {item.avgChangePct.toFixed(2)}%
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                          <span>
                            成交佔比：<strong>{item.turnoverRatio.toFixed(1)}%</strong> (
                            {diff >= 0 ? '+' : ''}
                            {diff.toFixed(2)}%)
                          </span>
                          <span>
                            外資：
                            <strong
                              className={
                                item.foreignNetAmount >= 0 ? 'text-red-500' : 'text-emerald-500'
                              }
                            >
                              {formatBillion(item.foreignNetAmount)}
                            </strong>
                          </span>
                          <span>
                            投信：
                            <strong
                              className={
                                item.trustNetAmount >= 0 ? 'text-red-500' : 'text-emerald-500'
                              }
                            >
                              {formatBillion(item.trustNetAmount)}
                            </strong>
                          </span>
                        </div>

                        {renderStockChips(item.topInflowStocks, false)}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* 右欄：資金流出排行 */}
            <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/20 dark:bg-emerald-950/10 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-emerald-100 dark:border-emerald-900/40">
                <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  <ArrowDownRight size={18} />
                  {flowMode === 'composite'
                    ? `弱勢資金流出${unitLabel} Top 10 (價跌＋外投賣／退潮)`
                    : flowMode === 'inst'
                    ? `主力資金淨流出${unitLabel} Top 10 (外投賣超＋跌幅加權)`
                    : `人氣資金退潮${unitLabel} Top 10 (佔比萎縮／爆量跌)`}
                </div>
                <span className="text-[11px] text-gray-400">漲跌家數 / 加權均漲幅</span>
              </div>

              <div className="space-y-2">
                {outflowList.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-400">無明顯弱勢流出{unitLabel}</div>
                ) : (
                  outflowList.map((item, idx) => {
                    const diff = item.ratioDiff5d !== 0 ? item.ratioDiff5d : item.ratioDiff1d;
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-white dark:bg-gray-800/90 border border-gray-200/80 dark:border-gray-700/80 shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <button
                              onClick={() => navigate(item.navigateTo)}
                              className="font-bold text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400 text-sm truncate cursor-pointer text-left"
                              title={`點擊查看 ${item.label} 成分股`}
                            >
                              {item.label}
                            </button>
                            {item.kind && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                                  item.kind === 'chain'
                                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
                                    : 'bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300'
                                }`}
                              >
                                {item.kind === 'chain' ? '鏈' : '題材'}
                              </span>
                            )}
                            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                              {flowMode === 'turnover'
                                ? `佔比 ${item.turnoverRatio.toFixed(1)}% (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%)`
                                : `外投 ${formatBillion(item.instNetAmount)}`}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-xs shrink-0">
                            <span className="text-[11px] text-gray-400">
                              <strong className="text-red-500">{item.upCount}</strong>漲 /{' '}
                              <strong className="text-emerald-500">{item.downCount}</strong>跌
                            </span>
                            <span
                              className={`font-bold px-1.5 py-0.5 rounded text-[11px] ${
                                item.avgChangePct >= 0
                                  ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400'
                                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {item.avgChangePct >= 0 ? '+' : ''}
                              {item.avgChangePct.toFixed(2)}%
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                          <span>
                            成交佔比：<strong>{item.turnoverRatio.toFixed(1)}%</strong> (
                            {diff >= 0 ? '+' : ''}
                            {diff.toFixed(2)}%)
                          </span>
                          <span>
                            外資：
                            <strong
                              className={
                                item.foreignNetAmount >= 0 ? 'text-red-500' : 'text-emerald-500'
                              }
                            >
                              {formatBillion(item.foreignNetAmount)}
                            </strong>
                          </span>
                          <span>
                            投信：
                            <strong
                              className={
                                item.trustNetAmount >= 0 ? 'text-red-500' : 'text-emerald-500'
                              }
                            >
                              {formatBillion(item.trustNetAmount)}
                            </strong>
                          </span>
                        </div>

                        {renderStockChips(item.topOutflowStocks, true)}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
