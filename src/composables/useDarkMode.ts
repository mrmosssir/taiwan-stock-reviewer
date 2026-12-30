import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

/**
 * 切換全域深／淺色模式並持久化至 localStorage，同步通知所有監聽元件與圖表
 */
export function toggleDarkMode(): boolean {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  const next = !root.classList.contains('dark');
  root.classList.toggle('dark', next);
  try {
    localStorage.setItem('theme', next ? 'dark' : 'light');
  } catch {
    // 忽略儲存限制錯誤
  }
  window.dispatchEvent(new Event('theme-change'));
  return next;
}

/**
 * 監聽 <html> 的 dark class 變化（含 ThemeToggle 與側邊欄切換），供所有元件與圖表共用
 */
export function useDarkMode(): Ref<boolean> {
  const isDarkMode = ref<boolean>(
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  let observer: MutationObserver | null = null;
  const sync = () => {
    isDarkMode.value = document.documentElement.classList.contains('dark');
  };

  onMounted(() => {
    sync();
    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.attributeName === 'class') {
          sync();
          break;
        }
      }
    });
    observer.observe(document.documentElement, { attributes: true });
    window.addEventListener('theme-change', sync);
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    observer = null;
    window.removeEventListener('theme-change', sync);
  });

  return isDarkMode;
}
