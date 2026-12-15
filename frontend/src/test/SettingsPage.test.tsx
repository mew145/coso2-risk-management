import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ──
vi.mock('@lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('@lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
  toastError: vi.fn(),
}));
vi.mock('@hooks/useTheme', () => ({
  useTheme: () => ({ theme: 'light', toggle: vi.fn(), isDark: false }),
}));

const authState: { user: { role: string } | null; setUser: ReturnType<typeof vi.fn> } = {
  user: { role: 'AUDITOR' },
  setUser: vi.fn(),
};
vi.mock('../stores/authStore.js', () => ({
  useAuthStore: (sel: (s: typeof authState) => unknown) => sel(authState),
}));

import { api } from '@lib/api';
import SettingsPage from '../pages/settings/SettingsPage';

const mockGet = vi.mocked(api.get);

function meResponse(hasPassword: boolean, oauthProviders: string[] = []) {
  return {
    data: {
      success: true,
      data: {
        id: 'u1',
        email: 'a@b.co',
        fullName: 'Tester',
        role: 'AUDITOR',
        isActive: true,
        hasPassword,
        oauthProviders,
        createdAt: new Date().toISOString(),
      },
    },
  };
}

describe('<SettingsPage /> — tab Seguridad (bug OAuth)', () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it('cuenta solo-OAuth (hasPassword=false) muestra "Establecer contraseña"', async () => {
    mockGet.mockResolvedValue(meResponse(false, ['google']) as never);
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    // "Establecer contraseña" aparece en el encabezado y en el botón
    expect((await screen.findAllByText('Establecer contraseña')).length).toBeGreaterThan(0);
    // Menciona el proveedor
    expect(screen.getByText(/Google/)).toBeInTheDocument();
    // NO debe ofrecer "Cambiar contraseña"
    expect(screen.queryByText('Cambiar contraseña')).not.toBeInTheDocument();
  });

  it('cuenta con contraseña (hasPassword=true) muestra "Cambiar contraseña"', async () => {
    mockGet.mockResolvedValue(meResponse(true) as never);
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Cambiar contraseña')).toBeInTheDocument();
    expect(screen.queryByText('Establecer contraseña')).not.toBeInTheDocument();
  });

  it('consulta /users/me al montar la pestaña de seguridad', async () => {
    mockGet.mockResolvedValue(meResponse(true) as never);
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/users/me'));
  });
});
