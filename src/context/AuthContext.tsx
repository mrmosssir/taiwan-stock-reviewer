import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react';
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

interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isCheckingAuth: boolean;
  authNotice: string | null;
  clearAuthNotice: () => void;
  loginModalOpen: boolean;
  openLoginModal: () => void;
  closeLoginModal: () => void;
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(() => Boolean(getAuthToken()));
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const handleSessionInvalid = useCallback((reason: AuthInvalidReason) => {
    clearPageCache();
    clearStockDirectoryCache();
    setUser(null);
    setAuthNotice(reason.message || '登入狀態已失效，請重新登入');
    if (reason.code === 'SESSION_KICKED') {
      setLoginModalOpen(true);
    }
  }, []);

  useEffect(() => {
    return subscribeAuthInvalid(handleSessionInvalid);
  }, [handleSessionInvalid]);

  const verifyCurrentSession = useCallback(async (silent = false) => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setIsCheckingAuth(false);
      return;
    }

    if (!silent) setIsCheckingAuth(true);
    try {
      const res = await fetch(`${CLOUD_WORKER_BASE}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success && data?.user) {
        setUser(data.user);
      } else if (res.status === 401 || res.status === 403) {
        clearAuthToken();
        setUser(null);
        if (data?.code === 'SESSION_KICKED') {
          setAuthNotice(data?.error || '您的帳號已在其他裝置登入，目前已自動登出');
          setLoginModalOpen(true);
        } else if (silent && data?.error) {
          setAuthNotice(data.error);
        }
      }
    } catch {
      // 網路暫時異常時保留目前狀態，避免誤登出
    } finally {
      if (!silent) setIsCheckingAuth(false);
    }
  }, []);

  // 初次載入驗證既有 Token
  useEffect(() => {
    verifyCurrentSession(false);
  }, [verifyCurrentSession]);

  // 切回分頁時靜默驗證 Session，即時偵測「後踢前」
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && getAuthToken()) {
        verifyCurrentSession(true);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [verifyCurrentSession]);

  const login = useCallback(async (username: string, password: string) => {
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
      setUser(data.user);
      setAuthNotice(null);
      setLoginModalOpen(false);
      return { ok: true };
    } catch {
      return { ok: false, error: '無法連線至伺服器，請稍後再試' };
    }
  }, []);

  const logout = useCallback(async () => {
    const token = getAuthToken();
    clearAuthToken();
    clearPageCache();
    clearStockDirectoryCache();
    setUser(null);
    setAuthNotice(null);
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
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isCheckingAuth,
        authNotice,
        clearAuthNotice: () => setAuthNotice(null),
        loginModalOpen,
        openLoginModal: () => setLoginModalOpen(true),
        closeLoginModal: () => setLoginModalOpen(false),
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};
