import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

/**
 * 監聽 <html> 的 dark class 變化（含 ThemeToggle 切換），供所有圖表元件共用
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
