import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api, refreshTokens } from '../lib/api.js';
import { connectSocket, disconnectSocket } from '../lib/socket.js';
import type { User } from '../types/index.js';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string, totpCode?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  setTokens: (accessToken: string, refreshToken: string) => void;
  setUser: (user: User) => void;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,

      setTokens: (accessToken, refreshToken) => {
        localStorage.setItem('accessToken', accessToken);
        localStorage.setItem('refreshToken', refreshToken);
        set({ accessToken, refreshToken, isAuthenticated: true });
      },

      setUser: (user) => set({ user }),

      clearAuth: () => {
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        set({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false });
      },

      login: async (email, password, totpCode) => {
        const payload: { email: string; password: string; totpCode?: string } = { email, password };
        if (totpCode) payload.totpCode = totpCode;
        const { data } = await api.post('/auth/login', payload);
        const { accessToken, refreshToken } = data.data;
        // Evita que RoleGuard lea el usuario de una sesión anterior mientras llega /users/me
        set({ user: null });
        get().setTokens(accessToken, refreshToken);

        try {
          const meRes = await api.get('/users/me', {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          set({ user: meRes.data.data });
        } catch {
          // If fetching user profile fails, still authenticated but user data missing
        }

        connectSocket();
      },

      // Comparte el mutex de refresh del interceptor (lib/api): nunca dos
      // refresh concurrentes con el mismo refresh token rotativo.
      refreshSession: async () => {
        await refreshTokens();
      },

      logout: async () => {
        try {
          await api.post('/auth/logout');
        } finally {
          disconnectSocket();
          get().clearAuth();
        }
      },
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
);
