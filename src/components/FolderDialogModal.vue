<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { FolderPlus, Edit2, Trash2, X } from '@lucide/vue';

export type FolderDialogMode =
  | { type: 'create' }
  | { type: 'rename'; folderId: string; currentName: string }
  | { type: 'delete'; folderId: string; currentName: string };

const props = defineProps<{
  mode: FolderDialogMode | null;
}>();

const emit = defineEmits<{
  close: [];
  confirmCreate: [name: string];
  confirmRename: [folderId: string, newName: string];
  confirmDelete: [folderId: string];
}>();

const nameInput = ref('');
const errorMsg = ref('');
const inputRef = ref<HTMLInputElement | null>(null);

watch(
  () => props.mode,
  (nextMode) => {
    if (!nextMode) return;
    nameInput.value = nextMode.type === 'rename' ? nextMode.currentName : '';
    errorMsg.value = '';
    if (nextMode.type !== 'delete') {
      void nextTick(() => inputRef.value?.focus());
    }
  },
  { immediate: true }
);

const handleSubmit = () => {
  const mode = props.mode;
  if (!mode) return;
  if (mode.type === 'delete') {
    emit('confirmDelete', mode.folderId);
    emit('close');
    return;
  }

  const trimmed = nameInput.value.trim();
  if (!trimmed) {
    errorMsg.value = '請輸入資料夾名稱';
    return;
  }
  if (trimmed.length > 20) {
    errorMsg.value = '資料夾名稱最多 20 個字';
    return;
  }

  if (mode.type === 'create') {
    emit('confirmCreate', trimmed);
  } else {
    emit('confirmRename', mode.folderId, trimmed);
  }
  emit('close');
};
</script>

<template>
  <div
    v-if="mode"
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
    @click="emit('close')"
  >
    <div
      class="w-full max-w-sm rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden"
      @click.stop
    >
      <div class="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-700">
        <div class="flex items-center gap-2 font-bold text-gray-900 dark:text-white text-sm">
          <FolderPlus v-if="mode.type === 'create'" :size="18" class="text-blue-500" />
          <Edit2 v-if="mode.type === 'rename'" :size="18" class="text-blue-500" />
          <Trash2 v-if="mode.type === 'delete'" :size="18" class="text-red-500" />
          <span>
            {{
              mode.type === 'create'
                ? '新增自選資料夾'
                : mode.type === 'rename'
                  ? '重新命名資料夾'
                  : '刪除資料夾'
            }}
          </span>
        </div>
        <button
          type="button"
          class="p-1 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
          aria-label="關閉視窗"
          @click="emit('close')"
        >
          <X :size="18" />
        </button>
      </div>

      <form class="p-5 space-y-4" @submit.prevent="handleSubmit">
        <p
          v-if="mode.type === 'delete'"
          class="text-sm text-gray-600 dark:text-gray-300 leading-relaxed"
        >
          確定要刪除資料夾
          <strong class="text-gray-900 dark:text-white">「{{ mode.currentName }}」</strong>
          嗎？此資料夾內的自選追蹤項目也會一併移除。
        </p>

        <div v-else class="space-y-1.5">
          <label class="block text-xs font-medium text-gray-600 dark:text-gray-300">
            資料夾名稱
          </label>
          <input
            ref="inputRef"
            v-model="nameInput"
            type="text"
            placeholder="例如：AI 伺服器、高殖利率、觀察中"
            class="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            @input="errorMsg = ''"
          />
          <p v-if="errorMsg" class="text-xs text-red-500">{{ errorMsg }}</p>
        </div>

        <div class="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            class="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
            @click="emit('close')"
          >
            取消
          </button>
          <button
            type="submit"
            :class="[
              'px-4 py-2 rounded-xl text-xs font-semibold text-white transition-colors cursor-pointer',
              mode.type === 'delete'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-blue-600 hover:bg-blue-700',
            ]"
          >
            {{ mode.type === 'create' ? '建立' : mode.type === 'rename' ? '儲存' : '確定刪除' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
