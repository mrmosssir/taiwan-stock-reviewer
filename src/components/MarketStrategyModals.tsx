import React from 'react';
import { BookOpen, PieChart, X, Zap, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { MarketStrategyResult } from '../utils/signals';

interface MarketStrategyModalsProps {
  showLogicModal: boolean;
  onCloseLogicModal: () => void;
  showAllocationModal: boolean;
  onCloseAllocationModal: () => void;
  strategyResult: MarketStrategyResult;
}

export const MarketStrategyModals: React.FC<MarketStrategyModalsProps> = ({
  showLogicModal,
  onCloseLogicModal,
  showAllocationModal,
  onCloseAllocationModal,
  strategyResult,
}) => {
  const pos = strategyResult.currentPosition;

  return (
    <>
      {showLogicModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
          onClick={onCloseLogicModal}
        >
          <div
            className="bg-white dark:bg-gray-800 rounded-2xl max-w-3xl w-full max-h-[88vh] overflow-y-auto border border-gray-200 dark:border-gray-700 shadow-2xl p-6 space-y-5 text-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-700 sticky top-0 bg-white dark:bg-gray-800 z-10">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
                  <BookOpen size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                    台股大盤低頻大波段策略 — 運作邏輯說明
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    結合「5日平均多空分數 (Score_MA5)」與「月線乖離率 (Bias20)」之買低賣高波段系統
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseLogicModal}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="bg-indigo-50/70 dark:bg-indigo-950/30 p-4 rounded-xl border border-indigo-100 dark:border-indigo-900/50 space-y-2">
              <div className="font-bold text-indigo-900 dark:text-indigo-300 flex items-center gap-1.5">
                <Zap size={16} /> 核心設計理念：不追高殺低！起漲直接抱正二、回測月線才加碼融資、高乖離逢高鎖利
              </div>
              <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                傳統策略若看「單日分數」進出，容易在長紅大漲高點追買、隔天黑K拉回又砍在低點。本系統改採<strong>「5日均分 (Score_MA5) + 月線乖離率 (Bias20)」</strong>雙重控制：在<strong>剛站上月線起漲點（低乖離）直接一步建倉 2x 正二現股</strong>；<strong>融資 (3x) 只在指數拉回貼近月線支撐收紅時「逢低加碼」</strong>；當<strong>急漲正乖離超過 +5.5% 時「逢高獲利了結融資」</strong>，只要月線未連續跌破就一路死抱整個大波段（平均近一個月才需調整一次）！
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="font-bold text-gray-900 dark:text-white text-sm flex items-center gap-1.5">
                📌 每日決策 4 大核心指標
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200 dark:border-gray-700">
                  <div className="font-bold text-gray-900 dark:text-gray-100">1. 月線生命線 (MA20) 與乖離率 (Bias20)</div>
                  <div className="text-gray-500 dark:text-gray-400 mt-0.5">
                    <code>Bias20 = (收盤 - MA20) / MA20</code>。用來確保「只在貼近月線低位階時加碼 (`0% ~ +2.2%`)」，並在「正乖離過大 (`≥ +5.5%`) 時逢高退融資鎖利」。
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200 dark:border-gray-700">
                  <div className="font-bold text-gray-900 dark:text-gray-100">2. 分數 5 日移動平均 (Score_MA5)</div>
                  <div className="text-gray-500 dark:text-gray-400 mt-0.5">
                    徹底過濾單日外資買賣超忽大忽小的雜訊！只要還在月線之上，單日黑K拉回絕不會被洗出場。
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200 dark:border-gray-700">
                  <div className="font-bold text-gray-900 dark:text-gray-100">3. 連續跌破月線確認 (2~3日確認制)</div>
                  <div className="text-gray-500 dark:text-gray-400 mt-0.5">
                    多頭常有單日假跌破月線洗盤。系統要求「連續 2~3 日跌破 MA20 且 5日均分轉弱」才降檔或清倉。
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200 dark:border-gray-700">
                  <div className="font-bold text-gray-900 dark:text-gray-100">4. 大盤融資日增減 (MarginDiff)</div>
                  <div className="text-gray-500 dark:text-gray-400 mt-0.5">
                    用於左側「破底翻」抄底確認：暴跌後散戶融資斷頭減少（≤ 0）且收盤站回 5 日線，精準抄底。
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-bold text-gray-900 dark:text-white text-sm">
                ⚙️ 四段式低頻波段進出場條件（買在起漲與支撐、賣在高乖離與破線）
              </h3>

              <div className="space-y-2.5 text-xs">
                <div className="p-3.5 rounded-xl border-l-4 border-red-500 bg-gray-50 dark:bg-gray-900/50 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-red-600 dark:text-red-400 text-sm">
                      ① 波段起漲建倉：0x ➔ 2.0x 或 1.0x（Buy x2 / Buy x1）
                    </span>
                    <span className="px-2 py-0.5 rounded bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 font-semibold">
                      100% 正二現股 (一步到位)
                    </span>
                  </div>
                  <ul className="list-disc list-inside text-gray-600 dark:text-gray-300 space-y-1">
                    <li>
                      <strong>初站上月線起漲點（直接 `Buy x2`）</strong>：當空手時，大盤<code>收盤站上 MA20</code>、<code>5日均分 Score_MA5 ≥ 53</code>，且<code>月線正乖離 ≤ +3.5%</code>（剛起漲尚未暴漲），直接買進 <strong>100% 正二現股 (2.0x)</strong>，不用分好幾天追高！
                    </li>
                    <li>
                      <strong>高乖離站上月線或左側破底翻（先建 `Buy x1`）</strong>：若站上月線時乖離已大 (&gt;3.5%)，或月線下恐慌急跌後單日急彈 +15分、融資斷頭減少且站上 5 日線（<code>Buy x1(底)</code>），先買進 <strong>50% 正二 + 50% 現金 (1.0x)</strong>。
                    </li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl border-l-4 border-purple-500 bg-gray-50 dark:bg-gray-900/50 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-purple-600 dark:text-purple-400 text-sm">
                      ② 多頭回測月線支撐「逢低加碼融資」：➔ 3.0x / 2.5x（Buy x3）
                    </span>
                    <span className="px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-semibold">
                      67% 正二現股 + 33% 正二融資
                    </span>
                  </div>
                  <p className="text-gray-600 dark:text-gray-300">
                    <strong>絕不在長紅暴漲高點追買融資！</strong>只有當大盤處於多頭趨勢（<code>MA20 月線向上</code> 且 <code>Score_MA5 ≥ 56</code>），且指數<strong>拉回貼近月線支撐低位階（乖離率收斂至 <code>0% ~ +2.2%</code>）並收紅 K 止跌轉強（<code>Score ≥ 60</code>）</strong>時，才在支撐處開融資升至 3.0x！
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border-l-4 border-amber-500 bg-gray-50 dark:bg-gray-900/50 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-600 dark:text-amber-400 text-sm">
                      ③ 急漲正乖離過大「逢高鎖利退融資」：3x ➔ 2.0x（Sell x2(高檔鎖利)）
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-semibold">
                      賣在波段高點！
                    </span>
                  </div>
                  <p className="text-gray-600 dark:text-gray-300">
                    當持有 3x 融資滿倉，而指數急漲遠離月線（<strong>月線正乖離率 <code>Bias20 ≥ +5.5%</code></strong>）且短線出現收黑 K 或分數回落 (&lt; 68) 時，<strong>在波段高點將融資全數獲利了結</strong>，退回 100% 正二現股 (2x) 繼續抱波段。
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border-l-4 border-emerald-500 bg-gray-50 dark:bg-gray-900/50 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                      ④ 連續跌破月線防守與波段清倉：➔ 1.0x / 0x（Sell x1 / Sell All）
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-semibold">
                      波段結束退場
                    </span>
                  </div>
                  <ul className="list-disc list-inside text-gray-600 dark:text-gray-300 space-y-1">
                    <li>
                      <strong>波段續抱原則</strong>：只要收盤未連續跌破 MA20 月線，就算中間出現單日長黑或分數波動，<strong>2x 正二現股一股都不賣，可連續抱數個月吃完整波段</strong>！
                    </li>
                    <li>
                      <strong>Sell x1（連破月線減半防守）</strong>：連續 2 日收盤跌破 MA20 且 <code>Score_MA5</code> 落在 <code>42 ~ 48</code> 整理區，先降回 50% 正二 + 50% 現金 (1x)。
                    </li>
                    <li>
                      <strong>Sell All（波段趨勢結束清倉）</strong>：<code>連續 2 日跌破 MA20 且 Score_MA5 &lt; 42</code>（或連 3 日破 MA20 且 <code>Score_MA5 &lt; 45</code>），確認波段結束，全數清倉抱 100% 現金避開主跌段！
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2.5 text-xs text-gray-700 dark:text-gray-300">
              <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-300 text-sm">
                <AlertTriangle size={18} className="text-amber-500 shrink-0" />
                🕒 盤後才出完整分數，實戰該怎麼買賣？（平均近 1 個月才動一次！）
              </div>
              <p className="leading-relaxed">
                系統於每日 <strong>16:00</strong> 先結算 90% 權重（價量+法人+期貨），並於 <strong>22:00</strong> 補齊大盤融資餘額（10% 權重）完成最終算分。由於本策略屬於<strong>低頻大波段策略</strong>（兩年僅約 25~28 次調倉，平均近一個月才換檔一次），一律採<strong>「當晚 22:00 後看訊號 ➔ 隔日 (T+1) 早上 09:00~09:05 開盤下單」</strong>即可：
              </p>
              <ul className="list-disc list-inside space-y-1.5 pl-1">
                <li>
                  <strong>遇到「減碼 / 清倉訊號」（Sell x2(高檔鎖利) / Sell x1 / Sell All）👉 隔日早盤直接賣出：</strong>
                  高檔鎖利或破線清倉皆於隔天早上 <strong>09:00~09:05 開盤直接依比例賣出</strong>。
                </li>
                <li>
                  <strong>遇到「買進 / 加碼訊號」（Buy x1 / Buy x2 / Buy x3）👉 隔日早盤買進：</strong>
                  因為本系統只在「剛站上月線低乖離」或「回測月線支撐」時才會發出買進訊號，位階本身就很安全，隔日早上 <strong>09:00~09:05 開盤買進</strong>即可（若隔日巧遇美股暴漲跳空超過 +2%，可早盤買一半、13:20 尾盤買另一半）。
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {showAllocationModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
          onClick={onCloseAllocationModal}
        >
          <div
            className="bg-white dark:bg-gray-800 rounded-2xl max-w-4xl w-full max-h-[88vh] overflow-y-auto border border-gray-200 dark:border-gray-700 shadow-2xl p-6 space-y-5 text-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-700 sticky top-0 bg-white dark:bg-gray-800 z-10">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-purple-100 dark:bg-purple-950 text-purple-600 dark:text-purple-400">
                  <PieChart size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                    K 線訊號文字 (x1 ~ x3) 與資金配比速查表
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    對照圖表上的買賣標記，一眼確認每種訊號應持有的「0050正二現股、正二融資、現金」比例
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseAllocationModal}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-purple-600 dark:text-purple-400" />
                  <span className="text-xs font-bold text-purple-900 dark:text-purple-300">
                    當前大盤最新對應檔位：{pos.tierName}
                  </span>
                </div>
                <div className="text-sm font-black text-gray-900 dark:text-white">
                  {pos.allocationText}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  最近一次訊號：<span className="font-semibold text-gray-700 dark:text-gray-200">{pos.lastSignalDate} ({pos.lastSignalText})</span> — {pos.lastSignalReason}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-xs">
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-center">
                  <div className="text-gray-400 text-[10px]">正二現股</div>
                  <div className="font-black text-red-500 text-sm">{pos.spot2xPct}%</div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-center">
                  <div className="text-gray-400 text-[10px]">正二融資自備款</div>
                  <div className="font-black text-purple-500 text-sm">{pos.margin2xPct}%</div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-center">
                  <div className="text-gray-400 text-[10px]">保留現金</div>
                  <div className="font-black text-emerald-500 text-sm">{pos.cashPct}%</div>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-100 dark:bg-gray-700/70 text-gray-700 dark:text-gray-200 border-b border-gray-200 dark:border-gray-700">
                    <th className="py-2.5 px-3 font-bold">K 線訊號文字</th>
                    <th className="py-2.5 px-3 font-bold">目標曝險</th>
                    <th className="py-2.5 px-3 font-bold">標準配比 (0050正二 + 現金 + 融資)</th>
                    <th className="py-2.5 px-3 font-bold">以 100 萬本金為例 (實戰部位)</th>
                    <th className="py-2.5 px-3 font-bold">觸發時機 / 維持率</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700/70">
                  <tr className={pos.exposure === 1.0 && pos.lastSignalText.startsWith('Buy') ? 'bg-pink-50/40 dark:bg-pink-950/20' : ''}>
                    <td className="py-3 px-3 font-mono font-bold">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-pink-500 text-white">
                        ▲ Buy x1 / Buy x1(底)
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-gray-900 dark:text-white">1.0x (左側抄底 / 試單)</td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-gray-900 dark:text-gray-100">50% 正二現股 + 50% 現金</div>
                      <div className="text-[11px] text-gray-400">（或 100% 買進 0050 現股）</div>
                    </td>
                    <td className="py-3 px-3 text-gray-700 dark:text-gray-300">
                      買 <strong>50 萬</strong> 正二現股 + 留 <strong>50 萬</strong> 現金
                    </td>
                    <td className="py-3 px-3 text-gray-500 dark:text-gray-400">
                      恐慌急跌破底翻且站上5日線（0 融資風險）
                    </td>
                  </tr>

                  <tr className={pos.exposure === 2.0 && pos.lastSignalText === 'Buy x2' ? 'bg-red-50/40 dark:bg-red-950/20' : ''}>
                    <td className="py-3 px-3 font-mono font-bold">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500 text-white">
                        ▲ Buy x2
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-gray-900 dark:text-white">2.0x (波段起漲主力倉)</td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-gray-900 dark:text-gray-100">100% 正二現股 + 0% 現金</div>
                      <div className="text-[11px] text-gray-400">初站上月線起漲點一步到位買滿正二現股</div>
                    </td>
                    <td className="py-3 px-3 text-gray-700 dark:text-gray-300">
                      持有 <strong>100 萬</strong> 正二現股（等效 200 萬大盤）
                    </td>
                    <td className="py-3 px-3 text-gray-500 dark:text-gray-400">
                      剛站上月線 (乖離≤3.5%) 且5日均分≥53
                    </td>
                  </tr>

                  <tr className={pos.exposure >= 2.5 ? 'bg-purple-50/40 dark:bg-purple-950/20' : ''}>
                    <td className="py-3 px-3 font-mono font-bold">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-600 text-white">
                        ▲ Buy x3 / Buy x2.5
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-purple-600 dark:text-purple-400">
                      3.0x 進階 / 2.5x 穩健 (回檔逢低加碼)
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-gray-900 dark:text-gray-100">
                        【3.0x】67% 正二現股 + 33% 自備款正二融資
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400">
                        【2.5x】83% 正二現股 + 17% 自備款正二融資
                      </div>
                    </td>
                    <td className="py-3 px-3 text-gray-700 dark:text-gray-300">
                      <div>【3.0x】<strong>67 萬</strong> 正二現股 + <strong>33 萬</strong>自備款融資買 <strong>83 萬</strong>正二（總持倉 150 萬正二）</div>
                      <div className="text-[11px] text-gray-400 mt-0.5">
                        【2.5x】<strong>83 萬</strong> 正二現股 + <strong>17 萬</strong>自備款融資買 <strong>42 萬</strong>正二（總持倉 125 萬正二）
                      </div>
                    </td>
                    <td className="py-3 px-3 text-gray-500 dark:text-gray-400">
                      <div>多頭回測月線低乖離 (≤2.2%) 收紅加碼</div>
                      <div>維持率 <strong>250% / 357%</strong></div>
                    </td>
                  </tr>

                  <tr className={pos.exposure === 2.0 && pos.lastSignalText.startsWith('Sell x2') ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''}>
                    <td className="py-3 px-3 font-mono font-bold">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500 text-white">
                        ▼ Sell x2(高檔鎖利)
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-gray-900 dark:text-white">2.0x (高乖離獲利了結融資)</td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-gray-900 dark:text-gray-100">100% 正二現股 (退掉全數融資)</div>
                      <div className="text-[11px] text-gray-400">急漲遠離月線時在波段高點把融資賣出鎖利，保留現股續抱</div>
                    </td>
                    <td className="py-3 px-3 text-gray-700 dark:text-gray-300">
                      持有 <strong>100 萬</strong> 正二現股 + <strong>0</strong> 融資
                    </td>
                    <td className="py-3 px-3 text-gray-500 dark:text-gray-400">
                      月線正乖離 ≥ +5.5% 逢高鎖利
                    </td>
                  </tr>

                  <tr className={pos.exposure === 1.0 && pos.lastSignalText === 'Sell x1' ? 'bg-cyan-50/40 dark:bg-cyan-950/20' : ''}>
                    <td className="py-3 px-3 font-mono font-bold">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500 text-white">
                        ▼ Sell x1
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-gray-900 dark:text-white">1.0x (跌破月線減半防守)</td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-gray-900 dark:text-gray-100">50% 正二現股 + 50% 現金</div>
                      <div className="text-[11px] text-gray-400">連續兩日跌破月線 MA20 但 5日均分仍在 42~48，先砍半防守</div>
                    </td>
                    <td className="py-3 px-3 text-gray-700 dark:text-gray-300">
                      持有 <strong>50 萬</strong> 正二現股 + 留 <strong>50 萬</strong> 現金
                    </td>
                    <td className="py-3 px-3 text-gray-500 dark:text-gray-400">
                      進可攻、退可守
                    </td>
                  </tr>

                  <tr className={pos.exposure === 0 ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''}>
                    <td className="py-3 px-3 font-mono font-bold">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white">
                        ▼ Sell All
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-emerald-600 dark:text-emerald-400">0x (波段結束清倉)</td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-gray-900 dark:text-gray-100">100% 現金 (全數出清觀望)</div>
                      <div className="text-[11px] text-gray-400">連續跌破月線且 5日均分 &lt; 42，波段結束避開主跌段</div>
                    </td>
                    <td className="py-3 px-3 text-gray-700 dark:text-gray-300">
                      持有 <strong>100 萬</strong> 現金（0 持股）
                    </td>
                    <td className="py-3 px-3 text-gray-500 dark:text-gray-400">
                      等待下次起漲 Buy x2 或破底翻
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {strategyResult.events.length > 0 && (
              <div className="space-y-2">
                <h3 className="font-bold text-gray-900 dark:text-white text-xs flex items-center justify-between">
                  <span>🕒 近期大盤實際觸發訊號紀錄（最新 10 筆）</span>
                  <span className="text-gray-400 font-normal">可對照 K 線圖標記位置</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {strategyResult.events
                    .slice(-10)
                    .reverse()
                    .map((ev, idx) => (
                      <div
                        key={`${ev.date}-${idx}`}
                        className="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-700 flex items-start justify-between gap-2"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-gray-800 dark:text-gray-200">{ev.date}</span>
                            <span
                              className="px-1.5 py-0.5 rounded text-[11px] font-mono font-bold text-white"
                              style={{ backgroundColor: ev.color }}
                            >
                              {ev.signalText}
                            </span>
                            <span className="text-gray-400 text-[11px]">
                              ({ev.fromExposure}x ➔ {ev.toExposure}x)
                            </span>
                          </div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400">{ev.reason}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono font-semibold text-gray-800 dark:text-gray-200">
                            {ev.close.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-gray-400">
                            乖離 {ev.bias20Pct >= 0 ? '+' : ''}{ev.bias20Pct}% | 評分 {ev.score}
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
