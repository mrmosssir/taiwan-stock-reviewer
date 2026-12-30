import { computed, ref } from 'vue';
import { acceptHMRUpdate, defineStore } from 'pinia';
import {
  CLOUD_WORKER_BASE,
  getAuthToken,
  setAuthToken,
  clearAuthToken,
  subscribeAuthInvalid,
  type AuthInvalidReason,
} from '../utils/authClient';
import { clearPageCache } from '../utils/navigation';
import { clearStockDirectoryCache } from '../utils/stockDirectory';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null);
  const isCheckingAuth = ref<boolean>(Boolean(getAuthToken()));
  const authNotice = ref<string | null>(null);
  const loginModalOpen = ref<boolean>(false);

  const isAuthenticated = computed(() => Boolean(user.value));

  let initialized = false;
  let initPromise: Promise<void> | null = null;
  let unsubInvalid: (() => void) | null = null;

  const handleSessionInvalid = (reason: AuthInvalidReason) => {
    clearPageCache();
    clearStockDirectoryCache();
    user.value = null;
    authNotice.value = reason.message || '登入狀態已失效，請重新登入';
    if (reason.code === 'SESSION_KICKED') {
      loginModalOpen.value = true;
    }
  };

  const verifyCurrentSession = async (silent = false) => {
    const token = getAuthToken();
    if (!token) {
      user.value = null;
      isCheckingAuth.value = false;
      return;
    }

    if (!silent) isCheckingAuth.value = true;
    try {
      const res = await fetch(`${CLOUD_WORKER_BASE}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success && data?.user) {
        user.value = data.user;
      } else if (res.status === 401 || res.status === 403) {
        clearAuthToken();
        user.value = null;
        if (data?.code === 'SESSION_KICKED') {
          authNotice.value = data?.error || '您的帳號已在其他裝置登入，目前已自動登出';
          loginModalOpen.value = true;
        } else if (silent && data?.error) {
          authNotice.value = data.error;
        }
      }
    } catch {
      // 網路暫時異常時保留目前狀態，避免誤登出
    } finally {
      if (!silent) isCheckingAuth.value = false;
    }
  };

  const initAuth = (): Promise<void> => {
    if (!initialized) {
      initialized = true;
      unsubInvalid = subscribeAuthInvalid(handleSessionInvalid);

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && getAuthToken()) {
            void verifyCurrentSession(true);
          }
        });
      }

      initPromise = verifyCurrentSession(false);
    }
    return initPromise ?? Promise.resolve();
  };

  const login = async (
    username: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(`${CLOUD_WORKER_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.token || !data?.user) {
        return { ok: false, error: data?.error || '登入失敗，請確認帳號與密碼' };
      }

      setAuthToken(data.token);
      user.value = data.user;
      authNotice.value = null;
      loginModalOpen.value = false;
      return { ok: true };
    } catch {
      return { ok: false, error: '無法連線至伺服器，請稍後再試' };
    }
  };

  const logout = async () => {
    const token = getAuthToken();
    clearAuthToken();
    clearPageCache();
    clearStockDirectoryCache();
    user.value = null;
    authNotice.value = null;
    if (token) {
      try {
        await fetch(`${CLOUD_WORKER_BASE}/api/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // 忽略登出請求網路錯誤
      }
    }
  };

  const clearAuthNotice = () => {
    authNotice.value = null;
  };

  const openLoginModal = () => {
    loginModalOpen.value = true;
  };

  const closeLoginModal = () => {
    loginModalOpen.value = false;
  };

  const dispose = () => {
    unsubInvalid?.();
    unsubInvalid = null;
  };

  return {
    user,
    isAuthenticated,
    isCheckingAuth,
    authNotice,
    loginModalOpen,
    initAuth,
    verifyCurrentSession,
    login,
    logout,
    clearAuthNotice,
    openLoginModal,
    closeLoginModal,
    dispose,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useAuthStore, import.meta.hot));
}
