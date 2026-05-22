import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { createHash, randomUUID } from 'node:crypto';
import { generateSecret, generateURI, verifySync } from 'otplib';
import QRCode from 'qrcode';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { authRepository } from './auth.repository.js';
import { sendEmail, buildPasswordResetEmail, buildInvitationEmail, buildEmailVerificationEmail } from '../../shared/utils/email.js';
import type { InviteUserInput } from './auth.dto.js';

const BCRYPT_COST_FACTOR = 12;
const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const PASSWORD_RESET_EXPIRY_MS = 60 * 60 * 1000;
const INVITATION_EXPIRY_MS = 48 * 60 * 60 * 1000; // 48 hours
const EMAIL_VERIFICATION_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours
const VERIFICATION_RESEND_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

const PASSWORD_COMPLEXITY_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

// Hash dummy para timing-safe comparison anti email enumeration.
// Mismo cost factor 12 que en hashPassword → tiempo de comparación equivalente.
// Generado offline con bcrypt.hashSync('dummy_password_2024', 12).
const DUMMY_HASH = '$2b$12$LFqVO7CXTLkXyPhHRzkP6e8K1xPzqXPiBz9Ej7ZmM0/HrqWvBxOAS';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface SessionInfo {
  deviceInfo?: string;
  browserInfo?: string;
  ipAddress?: string;
}

export class AuthService {
  /**
   * Authenticate user with email/password and return JWT token pair.
   * Implements account lockout after 5 consecutive failed attempts (15 min).
   */
  async login(
    email: string,
    password: string,
    sessionInfo: SessionInfo = {},
    totpCode?: string,
  ): Promise<TokenPair> {
    // Normalización defensiva: DTO ya normaliza, pero por si entra desde otro punto
    const normalizedEmail = email.toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

    // 10.5: Timing-safe enumeration prevention. Si user no existe o sin password,
    // ejecutar bcrypt.compare contra hash dummy para igualar tiempo de respuesta.
    // Atacante midiendo tiempo no puede distinguir "user no existe" vs "password mala".
    if (!user || !user.passwordHash) {
      await bcrypt.compare(password, DUMMY_HASH).catch(() => false);
      throw AppError.unauthorized('Credenciales inválidas');
    }

    if (!user.isActive || user.deletedAt) {
      throw AppError.unauthorized('Cuenta desactivada');
    }

    // Check if account is locked
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const remainingMs = user.lockedUntil.getTime() - Date.now();
      const remainingMin = Math.ceil(remainingMs / 60_000);
      throw AppError.unauthorized(
        `Cuenta bloqueada temporalmente. Intente nuevamente en ${remainingMin} minuto(s)`,
      );
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);

    if (!passwordValid) {
      const newAttempts = user.failedLoginAttempts + 1;
      const updateData: { failedLoginAttempts: number; lockedUntil?: Date } = {
        failedLoginAttempts: newAttempts,
      };

      if (newAttempts >= MAX_FAILED_ATTEMPTS) {
        updateData.lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
      }

      await prisma.user.update({
        where: { id: user.id },
        data: updateData,
      });

      if (newAttempts >= MAX_FAILED_ATTEMPTS) {
        // Log account locked event in audit trail
        await prisma.auditLog.create({
          data: {
            userId: user.id,
            action: 'ACCOUNT_LOCKED',
            entityType: 'User',
            entityId: user.id,
            ipAddress: sessionInfo.ipAddress ?? null,
            metadata: { reason: 'Excedió intentos fallidos de inicio de sesión', attempts: newAttempts },
          },
        });

        throw AppError.unauthorized(
          'Cuenta bloqueada temporalmente por múltiples intentos fallidos. Intente en 15 minutos',
        );
      }

      // Log failed login attempt
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'LOGIN_FAILED',
          entityType: 'User',
          entityId: user.id,
          ipAddress: sessionInfo.ipAddress ?? null,
          metadata: { attempts: newAttempts },
        },
      });

      throw AppError.unauthorized('Credenciales inválidas');
    }

    // Check 2FA if enabled. Acepta TOTP de app o backup code (formato XXXX-XXXX)
    if (user.totpEnabled && user.totpSecret) {
      if (!totpCode) {
        throw new AppError(
          'Se requiere el código de autenticación de dos factores (2FA)',
          401,
          'TOTP_REQUIRED',
        );
      }

      // 1) Intentar como TOTP code (6 dígitos)
      const cleanCode = totpCode.replace(/\s/g, '');
      let validated = false;
      if (/^\d{6}$/.test(cleanCode)) {
        const { valid } = verifySync({ token: cleanCode, secret: user.totpSecret });
        if (valid) validated = true;
      }

      // 2) Si no es TOTP válido, intentar como backup code (formato libre uppercase)
      if (!validated) {
        const consumed = await this._consumeBackupCode(user.id, cleanCode);
        if (consumed) validated = true;
      }

      if (!validated) {
        throw new AppError('Código 2FA inválido o expirado', 401, 'TOTP_INVALID');
      }
    }

    // Reset failed attempts on successful login
    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    }

    // Create session and generate tokens
    const tokenPair = await this.createSession(user.id, user.role, sessionInfo);

    // Log successful login
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'LOGIN',
        entityType: 'User',
        entityId: user.id,
        ipAddress: sessionInfo.ipAddress ?? null,
      },
    });

    return tokenPair;
  }

  /**
   * Refresh an access token using a valid refresh token.
   * Returns a new token pair and rotates the refresh token.
   */
  async refreshToken(refreshToken: string): Promise<TokenPair> {
    const session = await prisma.session.findUnique({
      where: { refreshToken },
      include: { user: true },
    });

    if (!session) {
      throw AppError.unauthorized('Refresh token inválido');
    }

    if (session.expiresAt < new Date()) {
      // Clean up expired session
      await prisma.session.deleteMany({ where: { id: session.id } });
      throw AppError.unauthorized('Refresh token expirado');
    }

    if (!session.user.isActive || session.user.deletedAt) {
      await prisma.session.deleteMany({ where: { id: session.id } });
      throw AppError.unauthorized('Cuenta desactivada');
    }

    // Rotate refresh token: delete old session, create new one
    const newRefreshToken = randomUUID();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_MS);

    await prisma.session.update({
      where: { id: session.id },
      data: {
        refreshToken: newRefreshToken,
        expiresAt,
        lastAccessAt: new Date(),
      },
    });

    const accessToken = this.generateAccessToken(
      session.userId,
      session.user.role,
      session.id,
    );

    return { accessToken, refreshToken: newRefreshToken };
  }

  /**
   * Logout: revoke a specific session by deleting it.
   */
  async logout(userId: string, sessionId: string): Promise<void> {
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.userId !== userId) {
      throw AppError.notFound('Sesión no encontrada');
    }

    await prisma.session.delete({ where: { id: sessionId } });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'LOGOUT',
        entityType: 'Session',
        entityId: sessionId,
      },
    });
  }

  /**
   * Logout all sessions for a user, optionally keeping one session active.
   */
  async logoutAllSessions(userId: string, exceptSessionId?: string): Promise<void> {
    const where: { userId: string; id?: { not: string } } = { userId };
    if (exceptSessionId) {
      where.id = { not: exceptSessionId };
    }

    await prisma.session.deleteMany({ where });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'LOGOUT',
        entityType: 'User',
        entityId: userId,
        metadata: {
          type: 'logout_all_sessions',
          exceptSessionId: exceptSessionId ?? null,
        },
      },
    });
  }

  /**
   * Hash a password using bcrypt with cost factor 12.
   */
  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_COST_FACTOR);
  }

  /**
   * Compare a plain-text password against a bcrypt hash.
   */
  async comparePassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  /**
   * Create a session for OAuth-authenticated users (public for strategy use).
   */
  async createSessionForOAuth(
    userId: string,
    role: string,
    sessionInfo: SessionInfo = {},
  ): Promise<TokenPair> {
    return this.createSession(userId, role, sessionInfo);
  }

  /**
   * Request a password reset — generates a secure token, stores its hash in DB,
   * and sends an email with a reset link (1 hour expiration).
   */
  async resetPasswordRequest(email: string): Promise<void> {
    const user = await authRepository.findUserByEmail(email);

    // Silently return if user not found to prevent email enumeration
    if (!user || !user.isActive || user.deletedAt) {
      return;
    }

    // Generate a secure random token and hash it before storing
    const rawToken = randomUUID();
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_EXPIRY_MS);

    await authRepository.createPasswordResetToken({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    // Build reset URL and send email
    const resetUrl = `${env.FRONTEND_URL}/auth/reset-password?token=${rawToken}`;
    const { subject, html } = buildPasswordResetEmail(resetUrl);
    await sendEmail({ to: user.email, subject, html });

    // Audit log
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'UPDATE',
        entityType: 'PasswordResetToken',
        entityId: user.id,
        metadata: { type: 'password_reset_requested' },
      },
    });
  }

  /**
   * Reset password using a valid token.
   * Validates the token is not used and not expired, then sets the new password
   * with complexity validation (min 8 chars, uppercase, lowercase, number, special char).
   */
  async resetPassword(token: string, newPassword: string): Promise<void> {
    this.validatePasswordComplexity(newPassword);

    const tokenHash = createHash('sha256').update(token).digest('hex');
    const passwordHash = await this.hashPassword(newPassword);

    // Transacción atómica: prevenir race condition donde 2 requests
    // simultáneos consumen el mismo token y ambos cambian password.
    // El UPDATE filtra por usedAt=null y devuelve rowCount=0 si ya se consumió.
    await prisma.$transaction(async (tx) => {
      const resetToken = await tx.passwordResetToken.findUnique({ where: { tokenHash } });

      if (!resetToken) {
        throw AppError.badRequest('Token de restablecimiento inválido');
      }
      if (resetToken.usedAt) {
        throw AppError.badRequest('Este enlace de restablecimiento ya fue utilizado. Solicita uno nuevo');
      }
      if (resetToken.expiresAt < new Date()) {
        throw AppError.badRequest('Este enlace de restablecimiento ha expirado. Solicita uno nuevo');
      }

      // updateMany con filtro usedAt:null para race condition safety
      const marked = await tx.passwordResetToken.updateMany({
        where: { id: resetToken.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (marked.count !== 1) {
        throw AppError.badRequest('Token ya consumido por otra operación. Solicita uno nuevo');
      }

      await tx.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash },
      });

      // 10.2: invalidar TODAS las sesiones existentes al cambiar password.
      // El atacante con JWT activo pierde acceso en el próximo refresh.
      await tx.session.deleteMany({ where: { userId: resetToken.userId } });

      await tx.auditLog.create({
        data: {
          userId: resetToken.userId,
          action: 'UPDATE',
          entityType: 'User',
          entityId: resetToken.userId,
          metadata: { type: 'password_reset_completed', sessionsRevoked: true },
        },
      });
    });
  }

  /**
   * Change password for an authenticated user.
   * Verifies the current password before accepting the new one.
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentSessionId?: string,
  ): Promise<void> {
    this.validatePasswordComplexity(newPassword);

    const user = await authRepository.findUserById(userId);

    if (!user || !user.passwordHash) {
      throw AppError.badRequest('No se puede cambiar la contraseña para esta cuenta');
    }

    const isCurrentValid = await this.comparePassword(currentPassword, user.passwordHash);
    if (!isCurrentValid) {
      throw AppError.unauthorized('La contraseña actual es incorrecta');
    }

    const passwordHash = await this.hashPassword(newPassword);

    // Update + invalidate sessions atómicamente
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });

      // 10.2: invalidar todas las sesiones EXCEPTO la actual (UX: usuario sigue logueado
      // en el dispositivo donde cambió la contraseña, pero otros dispositivos pierden acceso).
      const where: { userId: string; id?: { not: string } } = { userId };
      if (currentSessionId) where.id = { not: currentSessionId };
      await tx.session.deleteMany({ where });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'UPDATE',
          entityType: 'User',
          entityId: userId,
          metadata: { type: 'password_changed', sessionsRevoked: true },
        },
      });
    });
  }

  // ── TOTP ─────────────────────────────────────────────────────────────────

  async setupTotp(userId: string): Promise<{ secret: string; otpauthUrl: string; qrDataUrl: string }> {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, totpEnabled: true } });
    if (!user) throw AppError.notFound('Usuario no encontrado');
    if (user.totpEnabled) throw AppError.badRequest('La autenticación de dos factores ya está habilitada');

    const secret = generateSecret();
    const otpauthUrl = generateURI({ issuer: 'Delta Consult', label: user.email, secret });
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl);

    await prisma.user.update({ where: { id: userId }, data: { totpSecret: secret } });

    return { secret, otpauthUrl, qrDataUrl };
  }

  async enableTotp(userId: string, code: string): Promise<{ backupCodes: string[] }> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { totpSecret: true, totpEnabled: true },
    });
    if (!user) throw AppError.notFound('Usuario no encontrado');
    if (user.totpEnabled) throw AppError.badRequest('La autenticación de dos factores ya está habilitada');
    if (!user.totpSecret) throw AppError.badRequest('Inicie la configuración TOTP primero');

    const { valid } = verifySync({ token: code, secret: user.totpSecret });
    if (!valid) throw AppError.badRequest('Código TOTP inválido');

    // Generar backup codes + activar TOTP en transacción atómica
    const backupCodes = await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { totpEnabled: true } });
      return this._generateBackupCodes(tx, userId);
    });

    return { backupCodes };
  }

  async disableTotp(userId: string, code: string): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { totpSecret: true, totpEnabled: true },
    });
    if (!user) throw AppError.notFound('Usuario no encontrado');
    if (!user.totpEnabled || !user.totpSecret) throw AppError.badRequest('La autenticación de dos factores no está habilitada');

    const { valid } = verifySync({ token: code, secret: user.totpSecret });
    if (!valid) throw AppError.badRequest('Código TOTP inválido');

    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { totpEnabled: false, totpSecret: null } });
      // Limpiar backup codes pendientes
      await tx.totpBackupCode.deleteMany({ where: { userId } });
    });
  }

  /**
   * Regenera los backup codes. Invalida todos los anteriores.
   * Requiere TOTP code activo como verificación de identidad.
   */
  async regenerateBackupCodes(userId: string, code: string): Promise<{ backupCodes: string[] }> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { totpSecret: true, totpEnabled: true },
    });
    if (!user || !user.totpEnabled || !user.totpSecret) {
      throw AppError.badRequest('La autenticación de dos factores no está habilitada');
    }
    const { valid } = verifySync({ token: code, secret: user.totpSecret });
    if (!valid) throw AppError.badRequest('Código TOTP inválido');

    const backupCodes = await prisma.$transaction(async (tx) => {
      await tx.totpBackupCode.deleteMany({ where: { userId } });
      return this._generateBackupCodes(tx, userId);
    });
    return { backupCodes };
  }

  /**
   * Verifica si quedan backup codes sin usar (para alertar al user que regenere).
   */
  async getBackupCodesStatus(userId: string): Promise<{ total: number; remaining: number }> {
    const [total, remaining] = await Promise.all([
      prisma.totpBackupCode.count({ where: { userId } }),
      prisma.totpBackupCode.count({ where: { userId, usedAt: null } }),
    ]);
    return { total, remaining };
  }

  // ── TOTP private helpers ───────────────────────────────────────────────────

  /**
   * Genera 10 backup codes formato XXXX-XXXX usando crypto. Hash con bcrypt
   * antes de guardar. Retorna plain codes para mostrar UNA vez al user.
   * `tx` puede ser prisma global o un transaction client (compatibles en API).
   */
  private async _generateBackupCodes(
    tx: { totpBackupCode: { createMany: (args: { data: { userId: string; codeHash: string }[] }) => Promise<unknown> } },
    userId: string,
  ): Promise<string[]> {
    const codes: string[] = [];
    const records: { userId: string; codeHash: string }[] = [];
    for (let i = 0; i < 10; i++) {
      const part1 = randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase();
      const part2 = randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase();
      const plain = `${part1}-${part2}`;
      codes.push(plain);
      const codeHash = await bcrypt.hash(plain, BCRYPT_COST_FACTOR);
      records.push({ userId, codeHash });
    }
    await tx.totpBackupCode.createMany({ data: records });
    return codes;
  }

  /**
   * Consume un backup code si coincide. Retorna true si lo encontró y consumió.
   * Comparación con bcrypt es O(N) — aceptable porque max 10 codes por user.
   */
  private async _consumeBackupCode(userId: string, code: string): Promise<boolean> {
    const normalized = code.trim().toUpperCase();
    // Formato esperado: XXXX-XXXX. Si no matchea, rechazar rápido (no bcrypt).
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalized)) return false;

    const unused = await prisma.totpBackupCode.findMany({
      where: { userId, usedAt: null },
      select: { id: true, codeHash: true },
    });
    for (const bc of unused) {
      if (await bcrypt.compare(normalized, bc.codeHash)) {
        await prisma.totpBackupCode.update({
          where: { id: bc.id },
          data: { usedAt: new Date() },
        });
        return true;
      }
    }
    return false;
  }

  // ── Invitation ────────────────────────────────────────────────────────────

  async inviteUser(dto: InviteUserInput, inviterId: string, ipAddress?: string): Promise<void> {
    const existing = await prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw AppError.conflict('Ya existe un usuario con ese correo electrónico');

    const user = await prisma.user.create({
      data: {
        email: dto.email,
        fullName: dto.fullName,
        role: dto.role as never,
        isActive: false,
      },
    });

    const rawToken = randomUUID();
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + INVITATION_EXPIRY_MS);

    await prisma.invitationToken.create({
      data: { userId: user.id, tokenHash, email: dto.email, expiresAt },
    });

    const inviter = await prisma.user.findUnique({ where: { id: inviterId }, select: { fullName: true } });
    const inviterName = inviter?.fullName ?? 'Delta Consult';
    const inviteUrl = `${env.FRONTEND_URL}/auth/accept-invite?token=${rawToken}`;
    const { subject, html } = buildInvitationEmail(inviteUrl, inviterName, dto.fullName);
    await sendEmail({ to: dto.email, subject, html });

    await prisma.auditLog.create({
      data: {
        userId: inviterId,
        action: 'CREATE',
        entityType: 'User',
        entityId: user.id,
        newValues: { type: 'invitation_sent', email: dto.email, role: dto.role },
        ipAddress: ipAddress ?? null,
      },
    });
  }

  async acceptInvite(token: string, newPassword: string): Promise<void> {
    this.validatePasswordComplexity(newPassword);

    const tokenHash = createHash('sha256').update(token).digest('hex');
    const invitation = await prisma.invitationToken.findUnique({ where: { tokenHash } });

    if (!invitation) throw AppError.badRequest('Invitación inválida o no encontrada');
    if (invitation.usedAt) throw AppError.badRequest('Esta invitación ya fue utilizada');
    if (invitation.expiresAt < new Date()) throw AppError.badRequest('Esta invitación ha expirado');

    const passwordHash = await this.hashPassword(newPassword);

    await prisma.user.update({
      where: { id: invitation.userId },
      data: { passwordHash, isActive: true, emailVerified: new Date() },
    });

    await prisma.invitationToken.update({
      where: { id: invitation.id },
      data: { usedAt: new Date() },
    });

    await prisma.auditLog.create({
      data: {
        userId: invitation.userId,
        action: 'UPDATE',
        entityType: 'User',
        entityId: invitation.userId,
        metadata: { type: 'invitation_accepted' },
      },
    });
  }

  // ── Email Verification ────────────────────────────────────────────────────

  async sendEmailVerification(userId: string): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, fullName: true, emailVerified: true, emailVerificationExpiresAt: true },
    });
    if (!user) throw AppError.notFound('Usuario no encontrado');
    if (user.emailVerified) throw AppError.badRequest('El correo ya está verificado');

    // Cooldown anti-spam: no permitir reenvíos en <5 min
    if (user.emailVerificationExpiresAt) {
      const lastSentAt = user.emailVerificationExpiresAt.getTime() - EMAIL_VERIFICATION_EXPIRY_MS;
      const elapsedMs = Date.now() - lastSentAt;
      if (elapsedMs < VERIFICATION_RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((VERIFICATION_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
        throw AppError.badRequest(`Espera ${waitSec} segundos antes de reenviar`);
      }
    }

    const rawToken = randomUUID();
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_EXPIRY_MS);

    await prisma.user.update({
      where: { id: userId },
      data: { emailVerificationTokenHash: tokenHash, emailVerificationExpiresAt: expiresAt },
    });

    const verifyUrl = `${env.FRONTEND_URL}/auth/verify-email?token=${rawToken}`;
    const { subject, html } = buildEmailVerificationEmail(verifyUrl, user.fullName);
    await sendEmail({ to: user.email, subject, html });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE',
        entityType: 'User',
        entityId: userId,
        metadata: { type: 'email_verification_sent' },
      },
    });
  }

  async verifyEmail(token: string): Promise<void> {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const user = await prisma.user.findUnique({
      where: { emailVerificationTokenHash: tokenHash },
      select: { id: true, emailVerified: true, emailVerificationExpiresAt: true },
    });

    if (!user) throw AppError.badRequest('Token de verificación inválido');
    if (user.emailVerified) throw AppError.badRequest('El correo ya está verificado');
    if (!user.emailVerificationExpiresAt || user.emailVerificationExpiresAt < new Date()) {
      throw AppError.badRequest('El enlace de verificación ha expirado. Solicita uno nuevo');
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: new Date(),
        emailVerificationTokenHash: null,
        emailVerificationExpiresAt: null,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'UPDATE',
        entityType: 'User',
        entityId: user.id,
        metadata: { type: 'email_verified' },
      },
    });
  }

  /**
   * Validate password complexity: min 8 chars, uppercase, lowercase, number, special char.
   */
  private validatePasswordComplexity(password: string): void {
    if (!PASSWORD_COMPLEXITY_REGEX.test(password)) {
      throw AppError.badRequest(
        'La contraseña debe tener al menos 8 caracteres, una mayúscula, una minúscula, un número y un carácter especial',
      );
    }
  }

  // ── Private helpers ──────────────────────────────────────────────────

  private async createSession(
    userId: string,
    role: string,
    sessionInfo: SessionInfo,
  ): Promise<TokenPair> {
    const refreshToken = randomUUID();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_MS);

    const session = await prisma.session.create({
      data: {
        userId,
        refreshToken,
        deviceInfo: sessionInfo.deviceInfo ?? null,
        browserInfo: sessionInfo.browserInfo ?? null,
        ipAddress: sessionInfo.ipAddress ?? null,
        expiresAt,
      },
    });

    const accessToken = this.generateAccessToken(userId, role, session.id);

    return { accessToken, refreshToken };
  }

  private generateAccessToken(userId: string, role: string, sessionId: string): string {
    return jwt.sign(
      { userId, role, sessionId },
      env.JWT_SECRET,
      { expiresIn: ACCESS_TOKEN_EXPIRY },
    );
  }
}

export const authService = new AuthService();
