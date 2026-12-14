import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';

// Mock prisma. $transaction delega callback al mismo prisma mock (simula tx inline).
vi.mock('../config/prisma.js', () => {
  const prismaMock: Record<string, unknown> = {
    user: { findUnique: vi.fn(), update: vi.fn() },
    session: { create: vi.fn(), findUnique: vi.fn(), delete: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    passwordResetToken: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    totpBackupCode: { createMany: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn(), update: vi.fn(), count: vi.fn() },
    auditLog: { create: vi.fn(), findFirst: vi.fn().mockResolvedValue(null) },
    $executeRaw: vi.fn(),
    $transaction: vi.fn((cb: (tx: unknown) => Promise<unknown>) => cb(prismaMock)),
  };
  return { prisma: prismaMock };
});

// Mock Redis (registro de refresh tokens rotados para detección de reuso)
const redisStore = new Map<string, string>();
vi.mock('../config/redis.js', () => ({
  getRedisClient: () => ({
    set: vi.fn(async (k: string, v: string) => { redisStore.set(k, v); return 'OK'; }),
    get: vi.fn(async (k: string) => redisStore.get(k) ?? null),
  }),
}));

// Mock email
vi.mock('../shared/utils/email.js', () => ({
  sendEmail: vi.fn().mockResolvedValue(undefined),
  buildPasswordResetEmail: vi.fn().mockReturnValue({ subject: 'Reset', html: '<p>Reset</p>' }),
}));

// Mock bcrypt
vi.mock('bcrypt', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('$2b$12$hashedpassword'),
    compare: vi.fn(),
  },
}));

// Mock jsonwebtoken
vi.mock('jsonwebtoken', () => ({
  default: {
    sign: vi.fn().mockReturnValue('mock.jwt.token'),
    verify: vi.fn(),
  },
}));

import { AuthService } from '../modules/auth/auth.service.js';
import { prisma } from '../config/prisma.js';
import { sendEmail } from '../shared/utils/email.js';
import bcrypt from 'bcrypt';

describe('AuthService — Password Reset & Change', () => {
  let authService: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    authService = new AuthService();
  });

  // ── resetPasswordRequest ──────────────────────────────────────────

  describe('resetPasswordRequest', () => {
    it('should generate token, store hash, and send email for valid user', async () => {
      const mockUser = {
        id: 'user-1',
        email: 'test@delta.bo',
        isActive: true,
        deletedAt: null,
        passwordHash: '$2b$12$existing',
      };

      vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as any);
      vi.mocked(prisma.passwordResetToken.create).mockResolvedValue({} as any);
      vi.mocked(prisma.auditLog.create).mockResolvedValue({} as any);

      await authService.resetPasswordRequest('test@delta.bo');

      // Should look up user
      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'test@delta.bo' } });

      // Should create a token with a SHA-256 hash
      expect(prisma.passwordResetToken.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-1',
          tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
          expiresAt: expect.any(Date),
        }),
      });

      // Should send email
      expect(sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'test@delta.bo' }),
      );

      // Should create audit log
      expect(prisma.auditLog.create).toHaveBeenCalled();
    });

    it('should silently return if user not found (prevent email enumeration)', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      await authService.resetPasswordRequest('nonexistent@delta.bo');

      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it('should silently return if user is inactive', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'user-2',
        email: 'inactive@delta.bo',
        isActive: false,
        deletedAt: null,
      } as any);

      await authService.resetPasswordRequest('inactive@delta.bo');

      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
    });
  });

  // ── resetPassword ─────────────────────────────────────────────────

  describe('resetPassword', () => {
    const rawToken = 'some-uuid-token';
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    it('should reset password with a valid, unused, non-expired token', async () => {
      const mockResetToken = {
        id: 'token-1',
        userId: 'user-1',
        tokenHash,
        usedAt: null,
        expiresAt: new Date(Date.now() + 3600_000),
        user: { id: 'user-1', email: 'test@delta.bo' },
      };

      vi.mocked(prisma.passwordResetToken.findUnique).mockResolvedValue(mockResetToken as any);
      vi.mocked(prisma.passwordResetToken.updateMany).mockResolvedValue({ count: 1 } as any);
      vi.mocked(prisma.user.update).mockResolvedValue({} as any);
      vi.mocked(prisma.session.deleteMany).mockResolvedValue({ count: 0 } as any);
      vi.mocked(prisma.auditLog.create).mockResolvedValue({} as any);

      await authService.resetPassword(rawToken, 'NewPass1!');

      // Should update user password
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { passwordHash: '$2b$12$hashedpassword' },
      });

      // Should mark token as used (updateMany con filtro usedAt:null)
      expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'token-1', usedAt: null },
        data: { usedAt: expect.any(Date) },
      });

      // Should invalidate sessions
      expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });

      // Should create audit log
      expect(prisma.auditLog.create).toHaveBeenCalled();
    });

    it('should reject an invalid token', async () => {
      vi.mocked(prisma.passwordResetToken.findUnique).mockResolvedValue(null);

      await expect(authService.resetPassword('bad-token', 'NewPass1!')).rejects.toThrow(
        'Token de restablecimiento inválido',
      );
    });

    it('should reject an already-used token', async () => {
      vi.mocked(prisma.passwordResetToken.findUnique).mockResolvedValue({
        id: 'token-1',
        userId: 'user-1',
        tokenHash,
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 3600_000),
      } as any);

      await expect(authService.resetPassword(rawToken, 'NewPass1!')).rejects.toThrow(
        'ya fue utilizado',
      );
    });

    it('should reject an expired token', async () => {
      vi.mocked(prisma.passwordResetToken.findUnique).mockResolvedValue({
        id: 'token-1',
        userId: 'user-1',
        tokenHash,
        usedAt: null,
        expiresAt: new Date(Date.now() - 1000),
      } as any);

      await expect(authService.resetPassword(rawToken, 'NewPass1!')).rejects.toThrow(
        'ha expirado',
      );
    });

    it('should reject a weak password', async () => {
      await expect(authService.resetPassword(rawToken, 'weak')).rejects.toThrow(
        'al menos 8 caracteres',
      );
    });
  });

  // ── changePassword ────────────────────────────────────────────────

  describe('changePassword', () => {
    it('should change password when current password is correct', async () => {
      const mockUser = {
        id: 'user-1',
        email: 'test@delta.bo',
        passwordHash: '$2b$12$oldhash',
      };

      vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as any);
      vi.mocked(bcrypt.compare).mockResolvedValue(true as never);
      vi.mocked(prisma.user.update).mockResolvedValue({} as any);
      vi.mocked(prisma.session.deleteMany).mockResolvedValue({ count: 0 } as any);
      vi.mocked(prisma.auditLog.create).mockResolvedValue({} as any);

      await authService.changePassword('user-1', 'OldPass1!', 'NewPass1!');

      expect(bcrypt.compare).toHaveBeenCalledWith('OldPass1!', '$2b$12$oldhash');
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { passwordHash: '$2b$12$hashedpassword' },
      });
      // Now invalidates sessions
      expect(prisma.session.deleteMany).toHaveBeenCalled();
      expect(prisma.auditLog.create).toHaveBeenCalled();
    });

    it('should reject when current password is incorrect', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'user-1',
        passwordHash: '$2b$12$oldhash',
      } as any);
      vi.mocked(bcrypt.compare).mockResolvedValue(false as never);

      await expect(
        authService.changePassword('user-1', 'WrongPass1!', 'NewPass1!'),
      ).rejects.toThrow('contraseña actual es incorrecta');
    });

    it('should reject when user has no password (OAuth-only account)', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'user-1',
        passwordHash: null,
      } as any);

      await expect(
        authService.changePassword('user-1', 'OldPass1!', 'NewPass1!'),
      ).rejects.toThrow('No se puede cambiar la contraseña');
    });

    it('should reject a weak new password', async () => {
      await expect(
        authService.changePassword('user-1', 'OldPass1!', 'nospecial1'),
      ).rejects.toThrow('al menos 8 caracteres');
    });
  });

  // ── Password complexity validation ────────────────────────────────

  describe('password complexity', () => {
    const testCases = [
      { password: 'short1!', valid: false, reason: 'too short' },
      { password: 'nouppercase1!', valid: false, reason: 'no uppercase' },
      { password: 'NOLOWERCASE1!', valid: false, reason: 'no lowercase' },
      { password: 'NoNumber!!', valid: false, reason: 'no number' },
      { password: 'NoSpecial1a', valid: false, reason: 'no special char' },
      { password: 'Valid1Pass!', valid: true, reason: 'meets all criteria' },
      { password: 'C0mpl3x@Pwd', valid: true, reason: 'complex password' },
    ];

    for (const { password, valid, reason } of testCases) {
      it(`should ${valid ? 'accept' : 'reject'} "${password}" (${reason})`, async () => {
        if (valid) {
          // For valid passwords, we need to mock the full flow
          vi.mocked(prisma.passwordResetToken.findUnique).mockResolvedValue({
            id: 'token-1',
            userId: 'user-1',
            tokenHash: 'hash',
            usedAt: null,
            expiresAt: new Date(Date.now() + 3600_000),
          } as any);
          vi.mocked(prisma.passwordResetToken.updateMany).mockResolvedValue({ count: 1 } as any);
          vi.mocked(prisma.user.update).mockResolvedValue({} as any);
          vi.mocked(prisma.session.deleteMany).mockResolvedValue({ count: 0 } as any);
          vi.mocked(prisma.auditLog.create).mockResolvedValue({} as any);

          await expect(authService.resetPassword('any-token', password)).resolves.not.toThrow();
        } else {
          await expect(authService.resetPassword('any-token', password)).rejects.toThrow(
            'al menos 8 caracteres',
          );
        }
      });
    }
  });
});

describe('AuthService — Refresh tokens hasheados + rotación + reuso', () => {
  let authService: AuthService;
  const sha = (t: string) => createHash('sha256').update(t).digest('hex');
  const activeUser = { id: 'user-1', role: 'AUDITOR', isActive: true, deletedAt: null, fullName: 'U', email: 'u@x.bo' };

  beforeEach(() => {
    vi.clearAllMocks();
    redisStore.clear();
    authService = new AuthService();
  });

  it('createSession persiste SOLO el sha256 del refresh token (nunca el valor plano)', async () => {
    vi.mocked(prisma.session.create).mockResolvedValue({ id: 'sess-1' } as any);
    const pair = await authService.createSessionForOAuth('user-1', 'AUDITOR', {});
    const stored = (vi.mocked(prisma.session.create).mock.calls[0]![0] as { data: { refreshToken: string } }).data.refreshToken;
    expect(stored).toBe(sha(pair.refreshToken));
    expect(stored).not.toBe(pair.refreshToken);
  });

  it('refresh busca por hash y rota de forma condicional (updateMany con hash viejo)', async () => {
    vi.mocked(prisma.session.findUnique).mockResolvedValue({
      id: 'sess-1', userId: 'user-1', expiresAt: new Date(Date.now() + 60_000), user: activeUser,
    } as any);
    vi.mocked(prisma.session.updateMany).mockResolvedValue({ count: 1 } as any);

    const out = await authService.refreshToken('plain-old');

    expect(prisma.session.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { refreshToken: sha('plain-old') } }));
    const upd = vi.mocked(prisma.session.updateMany).mock.calls[0]![0] as { where: { refreshToken: string }; data: { refreshToken: string } };
    expect(upd.where.refreshToken).toBe(sha('plain-old'));
    expect(upd.data.refreshToken).toBe(sha(out.refreshToken));
    expect(redisStore.has('auth:rt:rotated:' + sha('plain-old'))).toBe(true);
  });

  it('rotación concurrente (count 0) → 401', async () => {
    vi.mocked(prisma.session.findUnique).mockResolvedValue({
      id: 'sess-1', userId: 'user-1', expiresAt: new Date(Date.now() + 60_000), user: activeUser,
    } as any);
    vi.mocked(prisma.session.updateMany).mockResolvedValue({ count: 0 } as any);
    await expect(authService.refreshToken('plain-old')).rejects.toMatchObject({ statusCode: 401 });
  });

  it('token desconocido sin rastro de rotación → 401 sin revocar nada', async () => {
    vi.mocked(prisma.session.findUnique).mockResolvedValue(null);
    await expect(authService.refreshToken('desconocido')).rejects.toMatchObject({ statusCode: 401 });
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
  });

  it('REUSO de un token ya rotado (fuera de la ventana de gracia) → revoca TODAS las sesiones del usuario', async () => {
    redisStore.set('auth:rt:rotated:' + sha('robado'), JSON.stringify({ userId: 'user-1', sessionId: 'sess-1', rotatedAt: Date.now() - 5 * 60_000 }));
    vi.mocked(prisma.session.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.session.deleteMany).mockResolvedValue({ count: 3 } as any);

    await expect(authService.refreshToken('robado')).rejects.toMatchObject({ statusCode: 401 });
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });

  it('reuso dentro de la ventana de gracia (carrera multi-pestaña) → solo rechaza', async () => {
    redisStore.set('auth:rt:rotated:' + sha('carrera'), JSON.stringify({ userId: 'user-1', sessionId: 'sess-1', rotatedAt: Date.now() - 1000 }));
    vi.mocked(prisma.session.findUnique).mockResolvedValue(null);
    await expect(authService.refreshToken('carrera')).rejects.toMatchObject({ statusCode: 401 });
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
  });
});
