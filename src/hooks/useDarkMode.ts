import { useEffect, useState } from 'react';

/**
 * 監聽 <html> 的 dark class 變化（含 ThemeToggle 切換），供所有圖表元件共用
 */
export function useDarkMode(): boolean {
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  useEffect(() => {
    const sync = () => setIsDarkMode(document.documentElement.classList.contains('dark'));
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.attributeName === 'class') {
          sync();
          break;
        }
      }
    });

    observer.observe(document.documentElement, { attributes: true });
    window.addEventListener('theme-change', sync);

    return () => {
      observer.disconnect();
      window.removeEventListener('theme-change', sync);
    };
  }, []);

  return isDarkMode;
}
