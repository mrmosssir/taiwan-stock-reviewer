import React from 'react';
import { CalendarCheck, X } from 'lucide-react';

interface MonthlyMacdGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MonthlyMacdGuideModal: React.FC<MonthlyMacdGuideModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white/95 dark:bg-gray-800/95 backdrop-blur-xs border-b border-gray-100 dark:border-gray-700">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-pink-50 dark:bg-pink-950/60 border border-pink-200 dark:border-pink-800/60 text-pink-600 dark:text-pink-400 flex items-center justify-center">
              <CalendarCheck size={17} />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                月 K MACD 第一根小紅柱策略說明
              </h3>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                策略 G（50% 縮柱鎖利 ＋ 50% 翻綠抱波段）｜3 檔高量複利模式
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
            aria-label="關閉策略說明"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs sm:text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
          <section className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/80 space-y-2">
            <h4 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-pink-100 dark:bg-pink-900/50 text-pink-700 dark:text-pink-300 text-xs">1</span>
              進場與選股條件（低勝率、高賠率長波段）
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-gray-600 dark:text-gray-300">
              <li><strong>連續整理後轉強</strong>：月 K MACD 柱狀體先前已連續 <strong>≥ 3 個月為綠柱</strong>，本月出現第 1 根翻紅柱。</li>
              <li><strong>小小紅柱不過熱</strong>：當月漲幅介於 <strong>0% ～ +20%</strong>，且柱狀體佔股價比 <strong>≤ 1.5%</strong>（避免單月暴漲追高在山頭）。</li>
              <li><strong>多頭趨勢過濾</strong>：當月收盤價需 <strong>站上 12 月均線（年線之上）</strong>，剔除長空深水區的弱勢反彈。</li>
              <li><strong>流動性與排序</strong>：股價 ≥ 10 元、當月日均成交量 ≥ 200 張，並依 <strong>日均成交張數由高至低排序</strong>（名次 #1、#2、#3 優先）。</li>
            </ul>
          </section>

          <section className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/80 space-y-2">
            <h4 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs">2</span>
              自動掃描與進場時機
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-gray-600 dark:text-gray-300">
              <li>系統會自動對照證交所開休市日曆（含農曆年假與國定假日），於 <strong>每月最後一個後面仍有交易日的週日</strong> 自動掃描全市場並更新本清單。</li>
              <li>請於 <strong>月底最後幾個交易日</strong> 觀察清單前段標的，確認 <strong>月底收盤仍維持翻紅且未過熱</strong> 時進場買進（不盤中提早追價）。</li>
              <li>實戰挑選時，建議點進個股順手檢視 <strong>「籌碼潔淨度」</strong>，優先避開融資暴增或大戶烙跑的假翻紅標的。</li>
            </ul>
          </section>

          <section className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/80 space-y-2">
            <h4 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 text-xs">3</span>
              停損與分批出場（策略 G）
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-gray-600 dark:text-gray-300">
              <li><strong>防守停損（全數出場）</strong>：進場後隔月即翻綠，或持股期間任何一個月<strong>月收盤跌破進場月最低價</strong>，果斷停損。</li>
              <li><strong>第一批鎖利（減碼 50%）</strong>：持倉中首次出現 <strong>月 MACD 紅柱縮小（本月柱體 &lt; 上月柱體）</strong> 時，先賣出 50% 鎖住獲利；<strong>已減碼的標的不補倉</strong>。</li>
              <li><strong>第二批抱波段（清倉 50%）</strong>：剩餘 50% 倉位抱住大魚，直到 <strong>月 MACD 紅柱翻綠</strong> 時全數清倉。</li>
            </ul>
          </section>

          <section className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/50 space-y-2">
            <h4 className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-200/80 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-xs">4</span>
              資金管理與複利規則（3 檔上限 ＋ 單檔 50% 天花板）
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-emerald-950/80 dark:text-emerald-100/85">
              <li><strong>最多同時持有 3 檔</strong>：當場上滿 3 檔時（即使其中 1～2 檔已減碼 50%），收回來的現金先保留在帳上，<strong>不開第 4 檔</strong>。</li>
              <li><strong>有空位就填（閒錢滾動複利）</strong>：當有標的清倉、持股降為 ≤ 2 檔出現空位時，將「<strong>手上全部可用現金 ÷ 空位數</strong>」投入清單排名前段的新股。</li>
              <li><strong>單檔上限 50% 安全鎖</strong>：單一新開倉金額 <strong>最高不超過當下總資產的 50%</strong>，超過的部分留作現金等下一個空位再投入，避免單股過度集中。</li>
            </ul>
          </section>
        </div>

        <div className="sticky bottom-0 flex justify-end px-5 py-3.5 bg-white/95 dark:bg-gray-800/95 backdrop-blur-xs border-t border-gray-100 dark:border-gray-700">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-gray-900 dark:bg-pink-600 hover:bg-gray-800 dark:hover:bg-pink-500 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            了解，關閉說明
          </button>
        </div>
      </div>
    </div>
  );
};
