import React from 'react';
import { FolderSync, Folder, Check, Trash2 } from 'lucide-react';
import { useWatchlist } from '../context/WatchlistContext';

export const WatchlistImportModal: React.FC = () => {
  const {
    pendingLocalImport,
    isImportingLocal,
    confirmLocalImport,
    dismissLocalImport,
  } = useWatchlist();

  if (!pendingLocalImport || pendingLocalImport.length === 0) return null;

  const totalStocks = pendingLocalImport.reduce((sum, f) => sum + f.stocks.length, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100 dark:border-gray-700">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <FolderSync size={18} />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-gray-900 dark:text-white">
              偵測到未登入時的本機自選股紀錄
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              共 {pendingLocalImport.length} 個清單、{totalStocks} 檔自選股，是否匯入到目前帳號？
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="max-h-48 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
            {pendingLocalImport.map((folder) => (
              <div
                key={folder.id}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/70 text-xs sm:text-sm"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Folder size={15} className="text-blue-500 shrink-0" />
                  <span className="font-semibold text-gray-800 dark:text-gray-200 truncate">
                    {folder.name}
                  </span>
                </div>
                <span className="text-xs text-gray-500 dark:text-gray-400 shrink-0">
                  {folder.stocks.length} 檔
                </span>
              </div>
            ))}
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
            選擇「是」時，若本機清單名稱與帳號內既有清單相同，將自動合併個股並去除重複；無論選擇「是」或「否」，完成後皆會清除本機未登入的暫存清單。
          </p>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isImportingLocal}
              onClick={dismissLocalImport}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Trash2 size={15} />
              <span>否，略過並清除</span>
            </button>
            <button
              type="button"
              disabled={isImportingLocal}
              onClick={confirmLocalImport}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isImportingLocal ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  <span>匯入中...</span>
                </>
              ) : (
                <>
                  <Check size={15} />
                  <span>是，加入帳號清單</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
