import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '../stores/authStore';

// Default mismo origen: en dev lo resuelve el proxy de Vite (/api → backend),
// en prod nginx. VITE_API_URL sigue permitiendo apuntar a otro host.
const API_URL = import.meta.env.VITE_API_URL || '/api/v1';

export const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
});

// ── Tokens ──────────────────────────────────────────────────────────────────
// Las claves `accessToken`/`refreshToken` de localStorage son la fuente de
// verdad (compartidas entre pestañas). Toda escritura pasa por
// `useAuthStore.setTokens`, que actualiza localStorage y el store a la vez,
// así ambos no divergen tras una rotación de refresh token.

function getAccessToken(): string | null {
  return localStorage.getItem('accessToken') ?? useAuthStore.getState().accessToken;
}

function getRefreshToken(): string | null {
  return localStorage.getItem('refreshToken') ?? useAuthStore.getState().refreshToken;
}

// Attach JWT to every request
api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ── Refresh con mutex ───────────────────────────────────────────────────────
// El backend rota el refresh token en cada uso: si N requests reciben 401 a la
// vez y cada una refresca, solo la primera gana y el resto tumba la sesión.
// Se comparte una única promesa de refresh en vuelo; las demás la esperan y
// reintentan con el token nuevo.

let refreshInFlight: Promise<string> | null = null;
let sessionExpiredAt = 0;

/** Refresca tokens una sola vez aunque se invoque en paralelo. Devuelve el access token nuevo. */
export function refreshTokens(): Promise<string> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const refreshToken = getRefreshToken();
      if (!refreshToken) throw new Error('No refresh token');
      // axios "pelado" para no pasar por estos interceptores.
      const { data } = await axios.post(
        `${API_URL}/auth/refresh`,
        { refreshToken },
        { withCredentials: true },
      );
      const { accessToken, refreshToken: newRefresh } = data.data as {
        accessToken: string;
        refreshToken: string;
      };
      useAuthStore.getState().setTokens(accessToken, newRefresh);
      return accessToken;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

function handleSessionExpired(): void {
  // Varias requests pueden fallar a la vez: limpiar y redirigir una sola vez.
  const now = Date.now();
  if (now - sessionExpiredAt < 3000) return;
  sessionExpiredAt = now;
  useAuthStore.getState().clearAuth();
  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
}

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as RetriableConfig | undefined;

    // No intentar refresh en los propios endpoints de auth: un 401 de
    // /auth/login (credenciales inválidas) debe propagarse al formulario,
    // no disparar refresh + redirect. Igual para /auth/refresh.
    const url: string = original?.url ?? '';
    const isAuthEndpoint = url.includes('/auth/login') || url.includes('/auth/refresh');

    if (!original || error.response?.status !== 401 || original._retry || isAuthEndpoint) {
      return Promise.reject(error);
    }
    original._retry = true;

    // Si otra request ya refrescó mientras esta viajaba con el token viejo,
    // basta con reintentar con el token vigente (sin gastar otro refresh).
    const sentAuth = String(original.headers?.Authorization ?? '');
    const current = getAccessToken();
    if (!refreshInFlight && current && sentAuth && sentAuth !== `Bearer ${current}`) {
      original.headers.Authorization = `Bearer ${current}`;
      return api(original);
    }

    let accessToken: string;
    try {
      accessToken = await refreshTokens();
    } catch {
      // Sesión expirada: limpiar storage + authStore antes de redirigir
      // así no quedan datos del usuario anterior visibles en memoria/UI.
      handleSessionExpired();
      return Promise.reject(error);
    }

    original.headers.Authorization = `Bearer ${accessToken}`;
    return api(original);
  },
);
