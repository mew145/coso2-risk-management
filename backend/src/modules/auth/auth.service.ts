import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { createHash, randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { authRepository } from './auth.repository.js';
import { sendEmail, buildPasswordResetEmail } from '../../shared/utils/email.js';

const BCRYPT_COST_FACTOR = 12;
const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days in ms
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes in ms
const PASSWORD_RESET_EXPIRY_MS = 60 * 60 * 1000; // 1 hour in ms

const PASSWORD_COMPLEXITY_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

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
  ): Promise<TokenPair> {
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || !user.passwordHash) {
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
    const resetToken = await authRepository.findPasswordResetTokenByHash(tokenHash);

    if (!resetToken) {
      throw AppError.badRequest('Token de restablecimiento inválido');
    }

    if (resetToken.usedAt) {
      throw AppError.badRequest('Este enlace de restablecimiento ya fue utilizado. Solicita uno nuevo');
    }

    if (resetToken.expiresAt < new Date()) {
      throw AppError.badRequest('Este enlace de restablecimiento ha expirado. Solicita uno nuevo');
    }

    const passwordHash = await this.hashPassword(newPassword);
    await authRepository.updateUserPassword(resetToken.userId, passwordHash);
    await authRepository.markPasswordResetTokenUsed(resetToken.id);

    // Audit log
    await prisma.auditLog.create({
      data: {
        userId: resetToken.userId,
        action: 'UPDATE',
        entityType: 'User',
        entityId: resetToken.userId,
        metadata: { type: 'password_reset_completed' },
      },
    });
  }

  /**
   * Change password for an authenticated user.
   * Verifies the current password before accepting the new one.
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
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
    await authRepository.updateUserPassword(userId, passwordHash);

    // Audit log
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE',
        entityType: 'User',
        entityId: userId,
        metadata: { type: 'password_changed' },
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
