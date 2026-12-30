import { onBeforeUnmount, onMounted, toValue, watch, type MaybeRefOrGetter } from 'vue';
import { useRouter } from 'vue-router';

export { getPageCache, setPageCache, clearPageCache } from '../utils/navigation';

/**
 * 智慧返回上一頁 Composable：
 * - 若站內瀏覽歷史存在，呼叫 router.back() 與瀏覽器上一頁完全一致
 * - 若為外部連結直接進入（無站內上一頁），則安全導向 fallbackUrl
 */
export function useSmartBack(fallbackUrl = '/') {
  const router = useRouter();

  return () => {
    const historyBack =
      typeof window !== 'undefined' &&
      window.history.state &&
      typeof window.history.state.back === 'string' &&
      window.history.state.back.length > 0;

    if (historyBack) {
      router.back();
    } else {
      void router.replace(fallbackUrl);
    }
  };
}

/**
 * 頁面捲動位置記憶與還原 Composable
 */
export function useScrollRestoration(
  storageKey: MaybeRefOrGetter<string>,
  isReady: MaybeRefOrGetter<boolean>
) {
  let restoredKey: string | null = null;
  let rafId: number | null = null;

  const getFullKey = () => `scroll_pos:${toValue(storageKey)}`;

  const saveScroll = () => {
    try {
      sessionStorage.setItem(getFullKey(), String(window.scrollY));
    } catch {
      // 忽略無痕模式或儲存空間限制錯誤
    }
  };

  const handleScroll = () => {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      saveScroll();
      rafId = null;
    });
  };

  onMounted(() => {
    window.addEventListener('scroll', handleScroll, { passive: true });
  });

  onBeforeUnmount(() => {
    window.removeEventListener('scroll', handleScroll);
    if (rafId !== null) cancelAnimationFrame(rafId);
    saveScroll();
  });

  watch(
    [() => toValue(storageKey), () => toValue(isReady)],
    ([, ready]) => {
      const fullKey = getFullKey();
      if (!ready || restoredKey === fullKey) return;
      restoredKey = fullKey;

      try {
        const saved = sessionStorage.getItem(fullKey);
        if (!saved) return;
        const y = Number(saved);
        if (Number.isFinite(y) && y > 0) {
          requestAnimationFrame(() => {
            window.scrollTo({ top: y, behavior: 'auto' });
          });
        }
      } catch {
        // 忽略錯誤
      }
    },
    { immediate: true }
  );
}
