import React, { useState } from 'react';
import { FolderPlus, Edit2, Trash2, X } from 'lucide-react';

export type FolderDialogMode =
  | { type: 'create' }
  | { type: 'rename'; folderId: string; currentName: string }
  | { type: 'delete'; folderId: string; currentName: string };

interface FolderDialogModalProps {
  mode: FolderDialogMode | null;
  onClose: () => void;
  onConfirmCreate: (name: string) => void;
  onConfirmRename: (folderId: string, newName: string) => void;
  onConfirmDelete: (folderId: string) => void;
}

const FolderDialogInner: React.FC<{
  mode: FolderDialogMode;
  onClose: () => void;
  onConfirmCreate: (name: string) => void;
  onConfirmRename: (folderId: string, newName: string) => void;
  onConfirmDelete: (folderId: string) => void;
}> = ({ mode, onClose, onConfirmCreate, onConfirmRename, onConfirmDelete }) => {
  const [nameInput, setNameInput] = useState(() =>
    mode.type === 'rename' ? mode.currentName : ''
  );
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode.type === 'delete') {
      onConfirmDelete(mode.folderId);
      onClose();
      return;
    }

    const trimmed = nameInput.trim();
    if (!trimmed) {
      setErrorMsg('請輸入資料夾名稱');
      return;
    }
    if (trimmed.length > 20) {
      setErrorMsg('資料夾名稱最多 20 個字');
      return;
    }

    if (mode.type === 'create') {
      onConfirmCreate(trimmed);
    } else {
      onConfirmRename(mode.folderId, trimmed);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-700">
          <div className="flex items-center gap-2 font-bold text-gray-900 dark:text-white text-sm">
            {mode.type === 'create' && <FolderPlus size={18} className="text-blue-500" />}
            {mode.type === 'rename' && <Edit2 size={18} className="text-blue-500" />}
            {mode.type === 'delete' && <Trash2 size={18} className="text-red-500" />}
            <span>
              {mode.type === 'create'
                ? '新增自選資料夾'
                : mode.type === 'rename'
                ? '重新命名資料夾'
                : '刪除資料夾'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
            aria-label="關閉視窗"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {mode.type === 'delete' ? (
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              確定要刪除資料夾 <strong className="text-gray-900 dark:text-white">「{mode.currentName}」</strong> 嗎？此資料夾內的自選追蹤項目也會一併移除。
            </p>
          ) : (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">
                資料夾名稱
              </label>
              <input
                type="text"
                autoFocus
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="例如：AI 伺服器、高殖利率、觀察中"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {errorMsg && <p className="text-xs text-red-500">{errorMsg}</p>}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className={`px-4 py-2 rounded-xl text-xs font-semibold text-white transition-colors cursor-pointer ${
                mode.type === 'delete'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {mode.type === 'create' ? '建立' : mode.type === 'rename' ? '儲存' : '確定刪除'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const FolderDialogModal: React.FC<FolderDialogModalProps> = (props) => {
  if (!props.mode) return null;
  const dialogKey =
    props.mode.type === 'create'
      ? 'create'
      : `${props.mode.type}:${props.mode.folderId}:${props.mode.currentName}`;
  return <FolderDialogInner key={dialogKey} {...props} mode={props.mode} />;
};
