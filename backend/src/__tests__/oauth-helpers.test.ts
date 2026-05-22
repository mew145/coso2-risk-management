import { describe, expect, it, vi, beforeEach } from 'vitest';
import { handleOAuthLogin, type OAuthProfile } from '../modules/auth/strategies/oauth-helpers.js';

// Mock prisma
vi.mock('../config/prisma.js', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    oAuthAccount: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
  },
}));

// Mock authService
vi.mock('../modules/auth/auth.service.js', () => ({
  authService: {
    createSessionForOAuth: vi.fn(),
  },
}));

import { prisma } from '../config/prisma.js';
import { authService } from '../modules/auth/auth.service.js';

const mockUser = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'auditor@deltaconsult.bo',
  fullName: 'Test Auditor',
  role: 'AUDITOR',
  isActive: true,
  deletedAt: null,
};

const baseProfile: OAuthProfile = {
  provider: 'GOOGLE',
  providerAccountId: 'google-123',
  email: 'auditor@deltaconsult.bo',
  displayName: 'Test Auditor',
};

const sessionInfo = { ipAddress: '127.0.0.1' };

describe('handleOAuthLogin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rechaza si el usuario no existe (no hay auto-registro)', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

    await expect(handleOAuthLogin(baseProfile, sessionInfo)).rejects.toThrow(
      'No existe una cuenta pre-registrada',
    );
  });

  it('rechaza si el usuario está inactivo', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      ...mockUser,
      isActive: false,
    } as any);

    await expect(handleOAuthLogin(baseProfile, sessionInfo)).rejects.toThrow(
      'Cuenta desactivada',
    );
  });

  it('rechaza si el usuario tiene soft delete', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      ...mockUser,
      deletedAt: new Date(),
    } as any);

    await expect(handleOAuthLogin(baseProfile, sessionInfo)).rejects.toThrow(
      'Cuenta desactivada',
    );
  });

  it('vincula OAuthAccount si no existe y retorna tokens', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as any);
    vi.mocked(prisma.oAuthAccount.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.oAuthAccount.create).mockResolvedValue({} as any);
    vi.mocked(authService.createSessionForOAuth).mockResolvedValue({
      accessToken: 'at',
      refreshToken: 'rt',
    });
    vi.mocked(prisma.auditLog.create).mockResolvedValue({} as any);

    const result = await handleOAuthLogin(baseProfile, sessionInfo);

    expect(result).toEqual({ accessToken: 'at', refreshToken: 'rt' });
    expect(prisma.oAuthAccount.create).toHaveBeenCalledWith({
      data: {
        userId: mockUser.id,
        provider: 'GOOGLE',
        providerAccountId: 'google-123',
      },
    });
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('no crea OAuthAccount duplicada si ya existe', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as any);
    vi.mocked(prisma.oAuthAccount.findUnique).mockResolvedValue({
      id: 'existing',
    } as any);
    vi.mocked(authService.createSessionForOAuth).mockResolvedValue({
      accessToken: 'at',
      refreshToken: 'rt',
    });
    vi.mocked(prisma.auditLog.create).mockResolvedValue({} as any);

    const result = await handleOAuthLogin(baseProfile, sessionInfo);

    expect(result).toEqual({ accessToken: 'at', refreshToken: 'rt' });
    expect(prisma.oAuthAccount.create).not.toHaveBeenCalled();
  });

  it('funciona con diferentes proveedores OAuth', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as any);
    vi.mocked(prisma.oAuthAccount.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.oAuthAccount.create).mockResolvedValue({} as any);
    vi.mocked(authService.createSessionForOAuth).mockResolvedValue({
      accessToken: 'at',
      refreshToken: 'rt',
    });
    vi.mocked(prisma.auditLog.create).mockResolvedValue({} as any);

    for (const provider of ['GOOGLE', 'MICROSOFT', 'LINKEDIN'] as const) {
      vi.clearAllMocks();
      vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as any);
      vi.mocked(prisma.oAuthAccount.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.oAuthAccount.create).mockResolvedValue({} as any);
      vi.mocked(authService.createSessionForOAuth).mockResolvedValue({
        accessToken: 'at',
        refreshToken: 'rt',
      });
      vi.mocked(prisma.auditLog.create).mockResolvedValue({} as any);

      await handleOAuthLogin(
        { ...baseProfile, provider, providerAccountId: `${provider}-id` },
        sessionInfo,
      );

      expect(prisma.oAuthAccount.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ provider }),
        }),
      );
    }
  });
});
