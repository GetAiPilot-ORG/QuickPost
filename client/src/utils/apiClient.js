import axios from 'axios';
import { supabase } from '../lib/supabase';

// In dev, use empty base URL so requests go through Vite's proxy (avoids ngrok CORS/interstitial).
// In production, use the full API URL from the env.
const API_BASE_URL = import.meta.env.DEV ? '' : (import.meta.env.VITE_API_URL || '');

const ACTIVE_WORKSPACE_KEY = 'qp_active_workspace_id';

export function getActiveWorkspaceId() {
  try {
    return localStorage.getItem(ACTIVE_WORKSPACE_KEY) || null;
  } catch {
    return null;
  }
}

export function setActiveWorkspaceId(workspaceId) {
  try {
    if (workspaceId) {
      localStorage.setItem(ACTIVE_WORKSPACE_KEY, String(workspaceId));
    } else {
      localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
    }
  } catch {}
}

export function buildOAuthUrl(endpoint, token, extraParams = {}) {
  const apiUrl = import.meta.env.DEV ? '' : (import.meta.env.VITE_API_URL || '');
  const qs = new URLSearchParams();
  if (token) qs.set('token', token);
  const wsId = getActiveWorkspaceId();
  if (wsId) qs.set('workspaceId', wsId);
  Object.entries(extraParams || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  });
  return `${apiUrl}/api/auth/${endpoint}?${qs.toString()}`;
}

// Create axios instance with base configuration
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    'ngrok-skip-browser-warning': 'true',
  },
});

export const isUsableAuthToken = (token) => {
  if (!token || typeof token !== 'string') return false;
  const trimmed = token.trim();
  return trimmed !== 'null' && trimmed !== 'undefined' && trimmed.split('.').length === 3;
};

function decodeJwtPayload(token) {
  if (!isUsableAuthToken(token)) return null;
  const parts = token.trim().split('.');
  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  try {
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    try {
      return JSON.parse(atob(base64));
    } catch {
      return null;
    }
  }
}

export function getTokenExp(token) {
  const payload = decodeJwtPayload(token);
  return payload?.exp ? Number(payload.exp) : 0;
}

const isTokenValid = (token, marginSeconds = 30) => {
  const payload = decodeJwtPayload(token);
  if (!payload) return false;
  if (typeof payload.exp !== 'number') {
    return true; // No expiration claim, consider usable
  }
  const now = Math.floor(Date.now() / 1000);
  return payload.exp - now > marginSeconds;
};

// In-memory token cache to avoid hammering Supabase Auth on every HTTP request
let cachedToken = null;
let cachedExpiresAt = 0;
let refreshPromise = null;

export function clearTokenCache() {
  cachedToken = null;
  cachedExpiresAt = 0;
}

export function setCachedToken(token, expiresAt = null) {
  if (isUsableAuthToken(token)) {
    cachedToken = token;
    cachedExpiresAt = expiresAt || getTokenExp(token) || (Math.floor(Date.now() / 1000) + 3600);
    localStorage.setItem('quickpost_token', token);
  } else {
    clearTokenCache();
  }
}

async function getOrRefreshValidToken() {
  const now = Math.floor(Date.now() / 1000);

  if (cachedToken && cachedExpiresAt - now > 30 && isTokenValid(cachedToken, 30)) {
    const local = localStorage.getItem('quickpost_token');
    // Invalidate in-memory cache if localStorage was cleared or swapped out
    if (!local || local === cachedToken) {
      return cachedToken;
    }
  }

  if (refreshPromise) {
    return await refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();

      if (!sessionError && session?.access_token && isTokenValid(session.access_token, 30)) {
        setCachedToken(session.access_token, session.expires_at);
        return session.access_token;
      }

      // If session is expired or within margin, refresh it proactively
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      if (!refreshError && refreshed?.session?.access_token && isTokenValid(refreshed.session.access_token, 10)) {
        const token = refreshed.session.access_token;
        setCachedToken(token, refreshed.session.expires_at);
        return token;
      }

      const fallback = localStorage.getItem('quickpost_token');
      if (isTokenValid(fallback, 10)) {
        const exp = getTokenExp(fallback);
        setCachedToken(fallback, exp || (Math.floor(Date.now() / 1000) + 60));
        return fallback;
      }

      clearTokenCache();
      return null;
    } catch (err) {
      console.warn('[apiClient] Error resolving session:', err);
      const fallback = localStorage.getItem('quickpost_token');
      if (isTokenValid(fallback, 10)) {
        const exp = getTokenExp(fallback);
        setCachedToken(fallback, exp || (Math.floor(Date.now() / 1000) + 60));
        return fallback;
      }
      clearTokenCache();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return await refreshPromise;
}

// Request interceptor to add auth token dynamically from Supabase session
apiClient.interceptors.request.use(
  async (config) => {
    // If request already has an explicitly refreshed Authorization header, don't overwrite it
    if (config._skipTokenInterceptor && config.headers?.Authorization) {
      return config;
    }

    try {
      const token = await getOrRefreshValidToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      } else {
        delete config.headers.Authorization;
      }
      const workspaceId = getActiveWorkspaceId();
      if (workspaceId && !config.headers['X-Workspace-Id']) {
        config.headers['X-Workspace-Id'] = workspaceId;
      }
    } catch (err) {
      console.error('[apiClient] Error attaching auth header:', err);
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle errors and auto-recover on 401
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      // Immediately clear stale in-memory token so subsequent calls don't resend it
      clearTokenCache();

      try {
        if (!refreshPromise) {
          refreshPromise = (async () => {
            try {
              const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
              if (!refreshErr && refreshed?.session?.access_token && isTokenValid(refreshed.session.access_token, 10)) {
                return refreshed.session.access_token;
              }
              return null;
            } catch (err) {
              return null;
            } finally {
              refreshPromise = null;
            }
          })();
        }

        const newToken = await refreshPromise;
        if (newToken) {
          setCachedToken(newToken);
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          originalRequest._skipTokenInterceptor = true;
          return apiClient(originalRequest);
        }
      } catch (retryErr) {
        console.warn('[apiClient] Session refresh retry failed:', retryErr);
      }

      // If refresh failed completely
      clearTokenCache();
      console.warn('[apiClient] 401 Unauthorized received:', originalRequest.url);
      const isPublicPage = window.location.pathname === '/login' || 
                           window.location.pathname === '/register' || 
                           window.location.pathname === '/' ||
                           window.location.pathname.startsWith('/auth/callback');

      if (!isPublicPage) {
        localStorage.removeItem('quickpost_token');
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
