export const CLOUD_WORKER_BASE = 'https://cloud-stock-chooser.mrmosssir.workers.dev';
const AUTH_TOKEN_KEY = 'stock_review_auth_token';

export interface AuthInvalidReason {
  code?: string;
  message?: string;
}

type AuthInvalidListener = (reason: AuthInvalidReason) => void;
const listeners = new Set<AuthInvalidListener>();

export function getAuthToken(): string {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token: string): void {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // 忽略儲存限制
  }
}

export function clearAuthToken(): void {
  setAuthToken('');
}

export function subscribeAuthInvalid(listener: AuthInvalidListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyAuthInvalid(reason: AuthInvalidReason): void {
  clearAuthToken();
  for (const listener of listeners) {
    listener(reason);
  }
}

/**
 * 專用於呼叫 cloud-stock-chooser Worker 的 fetch 包裝：
 * - 自動附加 Authorization: Bearer <token>
 * - 若收到 401（包含後踢前 SESSION_KICKED），自動通知 AuthContext 登出並顯示提示
 */
export async function workerFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...init, headers });

  if (res.status === 401 && token) {
    try {
      const cloned = res.clone();
      const body = await cloned.json();
      notifyAuthInvalid({
        code: body?.code,
        message: body?.error || '登入階段已失效，請重新登入',
      });
    } catch {
      notifyAuthInvalid({
        code: 'UNAUTHORIZED',
        message: '登入階段已失效，請重新登入',
      });
    }
  }

  return res;
}
