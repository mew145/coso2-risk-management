import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateSecret, generateSync } from 'otplib';

vi.mock('../config/prisma.js', () => {
  const prismaMock: Record<string, unknown> = {
    user: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), create: vi.fn() },
    invitationToken: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    totpBackupCode: { createMany: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn(), update: vi.fn(), count: vi.fn() },
    auditLog: { create: vi.fn(), findFirst: vi.fn().mockResolvedValue(null) },
    $executeRaw: vi.fn(),
    $transaction: vi.fn((cb: (tx: unknown) => Promise<unknown>) => cb(prismaMock)),
  };
  return { prisma: prismaMock };
});

vi.mock('../shared/utils/email.js', () => ({
  sendEmail: vi.fn().mockResolvedValue(undefined),
  buildInvitationEmail: vi.fn().mockReturnValue({ subject: 'Invite', html: '<p>Invite</p>' }),
  buildPasswordResetEmail: vi.fn().mockReturnValue({ subject: 'Reset', html: '<p>Reset</p>' }),
}));

vi.mock('bcrypt', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('$2b$12$hashedpassword'),
    compare: vi.fn(),
  },
}));

vi.mock('jsonwebtoken', () => ({
  default: {
    sign: vi.fn().mockReturnValue('mock.jwt.token'),
    verify: vi.fn(),
  },
}));

// Do NOT mock otplib — use real TOTP logic for correctness tests
import { AuthService } from '../modules/auth/auth.service.js';
import { prisma } from '../config/prisma.js';
import { sendEmail } from '../shared/utils/email.js';

describe('AuthService — 2FA TOTP', () => {
  let authService: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    authService = new AuthService();
  });

  describe('setupTotp', () => {
    it('generates secret and QR code for user without 2FA', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'u1',
        email: 'test@delta.bo',
        totpEnabled: false,
      } as never);
      vi.mocked(prisma.user.update).mockResolvedValue({} as never);

      const result = await authService.setupTotp('u1');

      expect(result.secret).toBeTruthy();
      expect(result.otpauthUrl).toContain('otpauth://totp/');
      expect(result.qrDataUrl).toMatch(/^data:image\/png;base64,/);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { totpSecret: result.secret },
      });
    });

    it('rejects if 2FA already enabled', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'u1',
        email: 'test@delta.bo',
        totpEnabled: true,
      } as never);

      await expect(authService.setupTotp('u1')).rejects.toThrow('ya está habilitada');
    });
  });

  describe('enableTotp', () => {
    it('enables 2FA when correct code is provided', async () => {
      const secret = generateSecret();
      const code = generateSync({ secret });

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'u1',
        totpSecret: secret,
        totpEnabled: false,
      } as never);
      vi.mocked(prisma.user.update).mockResolvedValue({} as never);

      await authService.enableTotp('u1', code);

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { totpEnabled: true },
      });
    });

    it('rejects invalid TOTP code', async () => {
      const secret = generateSecret();

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'u1',
        totpSecret: secret,
        totpEnabled: false,
      } as never);

      await expect(authService.enableTotp('u1', '000000')).rejects.toThrow('inválido');
    });

    it('rejects if setup not initiated (no secret)', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'u1',
        totpSecret: null,
        totpEnabled: false,
      } as never);

      await expect(authService.enableTotp('u1', '123456')).rejects.toThrow('Inicie la configuración');
    });
  });

  describe('disableTotp', () => {
    it('disables 2FA when correct code is provided', async () => {
      const secret = generateSecret();
      const code = generateSync({ secret });

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'u1',
        totpSecret: secret,
        totpEnabled: true,
      } as never);
      vi.mocked(prisma.user.update).mockResolvedValue({} as never);

      await authService.disableTotp('u1', code);

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { totpEnabled: false, totpSecret: null },
      });
    });

    it('rejects invalid code when disabling', async () => {
      const secret = generateSecret();

      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'u1',
        totpSecret: secret,
        totpEnabled: true,
      } as never);

      await expect(authService.disableTotp('u1', '000000')).rejects.toThrow('inválido');
    });

    it('rejects if 2FA not enabled', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'u1',
        totpSecret: null,
        totpEnabled: false,
      } as never);

      await expect(authService.disableTotp('u1', '123456')).rejects.toThrow('no está habilitada');
    });
  });
});

describe('AuthService — Invitation', () => {
  let authService: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    authService = new AuthService();
  });

  describe('inviteUser', () => {
    beforeEach(() => {
      // Invitador ADMIN activo por defecto (defensa en profundidad del servicio)
      vi.mocked(prisma.user.findFirst).mockResolvedValue({ role: 'ADMIN' } as never);
    });

    it('rechaza si el invitador no es ADMIN (escalada de privilegios)', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce({ role: 'CONSULTOR' } as never);
      vi.mocked(prisma.user.create).mockClear();

      await expect(
        authService.inviteUser({ email: 'x@delta.bo', fullName: 'Hacker', role: 'ADMIN' }, 'consultor-1'),
      ).rejects.toThrow('No tienes permisos para invitar usuarios');
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rechaza si el invitador no existe o está inactivo', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.user.create).mockClear();

      await expect(
        authService.inviteUser({ email: 'x@delta.bo', fullName: 'Nadie', role: 'AUDITOR' }, 'ghost'),
      ).rejects.toThrow('No tienes permisos');
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('creates pending user, invitation token, and sends email', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(null); // email check
      vi.mocked(prisma.user.create).mockResolvedValue({ id: 'new-user-id', fullName: 'Juan Pérez' } as never);
      vi.mocked(prisma.invitationToken.create).mockResolvedValue({} as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ id: 'inv-1', fullName: 'Admin User' } as never); // inviter
      vi.mocked(prisma.auditLog.create).mockResolvedValue({} as never);

      await authService.inviteUser(
        { email: 'nuevo@delta.bo', fullName: 'Juan Pérez', role: 'AUDITOR' },
        'inv-1',
      );

      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          email: 'nuevo@delta.bo',
          fullName: 'Juan Pérez',
          isActive: false,
        }),
      });
      expect(prisma.invitationToken.create).toHaveBeenCalled();
      expect(sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'nuevo@delta.bo' }),
      );
    });

    it('rejects if email already in use', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'existing' } as never);

      await expect(
        authService.inviteUser({ email: 'taken@delta.bo', fullName: 'X', role: 'AUDITOR' }, 'inv-1'),
      ).rejects.toThrow('Ya existe un usuario');
    });
  });

  describe('acceptInvite', () => {
    it('activates user account with valid token', async () => {
      const invitation = {
        id: 'tok-1',
        userId: 'u1',
        tokenHash: expect.any(String),
        email: 'nuevo@delta.bo',
        usedAt: null,
        expiresAt: new Date(Date.now() + 3_600_000),
      };

      vi.mocked(prisma.invitationToken.findUnique).mockResolvedValue(invitation as never);
      vi.mocked(prisma.user.update).mockResolvedValue({} as never);
      vi.mocked(prisma.invitationToken.update).mockResolvedValue({} as never);
      vi.mocked(prisma.auditLog.create).mockResolvedValue({} as never);

      await authService.acceptInvite('some-valid-token', 'SecurePass1!');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { passwordHash: '$2b$12$hashedpassword', isActive: true, emailVerified: expect.any(Date) },
      });
      expect(prisma.invitationToken.update).toHaveBeenCalledWith({
        where: { id: 'tok-1' },
        data: { usedAt: expect.any(Date) },
      });
    });

    it('rejects expired invitation', async () => {
      vi.mocked(prisma.invitationToken.findUnique).mockResolvedValue({
        id: 'tok-1',
        userId: 'u1',
        usedAt: null,
        expiresAt: new Date(Date.now() - 1000),
      } as never);

      await expect(authService.acceptInvite('token', 'SecurePass1!')).rejects.toThrow('expirado');
    });

    it('rejects already used invitation', async () => {
      vi.mocked(prisma.invitationToken.findUnique).mockResolvedValue({
        id: 'tok-1',
        userId: 'u1',
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 3_600_000),
      } as never);

      await expect(authService.acceptInvite('token', 'SecurePass1!')).rejects.toThrow('ya fue utilizada');
    });

    it('rejects weak password', async () => {
      await expect(authService.acceptInvite('token', 'weak')).rejects.toThrow('al menos 8 caracteres');
    });
  });
});
