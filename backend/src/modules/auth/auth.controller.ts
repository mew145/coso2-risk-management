import type { NextFunction, Request, Response } from 'express';
import passport from 'passport';
import { env } from '../../config/env.js';
import { successResponse, errorResponse } from '../../shared/dto/response.dto.js';
import { AppError } from '../../shared/errors/appError.js';
import { authService } from './auth.service.js';
import { authRepository } from './auth.repository.js';
import type {
  LoginInput,
  RefreshTokenInput,
  ResetPasswordRequestInput,
  ResetPasswordInput,
  ChangePasswordInput,
  SetPasswordInput,
  TotpVerifyInput,
  InviteUserInput,
  AcceptInviteInput,
  VerifyEmailInput,
} from './auth.dto.js';

export class AuthController {
  /**
   * POST /auth/login
   */
  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password, totpCode } = req.body as LoginInput;
      const sessionInfo = {
        ipAddress: req.ip,
        deviceInfo: req.headers['user-agent'] ?? undefined,
      };
      const tokenPair = await authService.login(email, password, sessionInfo, totpCode);
      res.json(successResponse(tokenPair, 'Inicio de sesión exitoso'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /auth/refresh
   */
  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { refreshToken } = req.body as RefreshTokenInput;
      const tokenPair = await authService.refreshToken(refreshToken);
      res.json(successResponse(tokenPair, 'Token renovado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /auth/logout
   */
  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user!;
      await authService.logout(user.userId, user.sessionId);
      res.json(successResponse(null, 'Sesión cerrada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /auth/forgot-password
   */
  async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email } = req.body as ResetPasswordRequestInput;
      // Always return success to prevent email enumeration
      try {
        await authService.resetPasswordRequest(email);
      } catch {
        // Silently ignore errors to prevent email enumeration
      }
      res.json(
        successResponse(
          null,
          'Si el correo existe, recibirás un enlace para restablecer tu contraseña',
        ),
      );
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /auth/reset-password
   */
  async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { token, newPassword } = req.body as ResetPasswordInput;
      await authService.resetPassword(token, newPassword);
      res.json(successResponse(null, 'Contraseña restablecida exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * PUT /auth/change-password
   */
  async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user!;
      const { currentPassword, newPassword } = req.body as ChangePasswordInput;
      // Pasar sessionId actual para no auto-deslogear al usuario en este dispositivo
      await authService.changePassword(user.userId, currentPassword, newPassword, user.sessionId);
      res.json(successResponse(null, 'Contraseña actualizada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /auth/set-password — establece contraseña por primera vez (cuentas OAuth)
   */
  async setPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user!;
      const { newPassword } = req.body as SetPasswordInput;
      await authService.setPassword(user.userId, newPassword);
      res.json(successResponse(null, 'Contraseña establecida exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /auth/sessions
   */
  async listSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user!;
      const sessions = await authRepository.findSessionsByUserId(user.userId);
      res.json(successResponse(sessions, 'Sesiones activas'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /auth/sessions/:id
   */
  async revokeSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user!;
      const sessionId = req.params.id as string;
      await authService.logout(user.userId, sessionId);
      res.json(successResponse(null, 'Sesión revocada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /auth/sessions
   */
  async revokeAllSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user!;
      await authService.logoutAllSessions(user.userId, user.sessionId);
      res.json(successResponse(null, 'Todas las sesiones han sido cerradas excepto la actual'));
    } catch (err) {
      next(err);
    }
  }

  // ── TOTP ─────────────────────────────────────────────────────────────────

  async totpSetup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.user!;
      const result = await authService.setupTotp(userId);
      res.json(successResponse(result, 'Configuración TOTP iniciada'));
    } catch (err) {
      next(err);
    }
  }

  async totpEnable(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.user!;
      const { code } = req.body as TotpVerifyInput;
      const result = await authService.enableTotp(userId, code);
      res.json(successResponse(result, 'Autenticación de dos factores habilitada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async totpDisable(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.user!;
      const { code } = req.body as TotpVerifyInput;
      await authService.disableTotp(userId, code);
      res.json(successResponse(null, 'Autenticación de dos factores deshabilitada'));
    } catch (err) {
      next(err);
    }
  }

  async totpRegenerateBackupCodes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.user!;
      const { code } = req.body as TotpVerifyInput;
      const result = await authService.regenerateBackupCodes(userId, code);
      res.json(successResponse(result, 'Códigos de recuperación regenerados'));
    } catch (err) {
      next(err);
    }
  }

  async totpBackupCodesStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.user!;
      const status = await authService.getBackupCodesStatus(userId);
      res.json(successResponse(status, 'Estado de códigos de recuperación'));
    } catch (err) {
      next(err);
    }
  }

  // ── Invitation ────────────────────────────────────────────────────────────

  async inviteUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as InviteUserInput;
      const { userId: inviterId } = req.user!;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      await authService.inviteUser(dto, inviterId, ipAddress);
      res.status(201).json(successResponse(null, 'Invitación enviada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async acceptInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { token, newPassword } = req.body as AcceptInviteInput;
      await authService.acceptInvite(token, newPassword);
      res.json(successResponse(null, 'Cuenta activada exitosamente. Ya puedes iniciar sesión'));
    } catch (err) {
      next(err);
    }
  }

  // ── Email Verification ────────────────────────────────────────────────────

  async verifyEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { token } = req.body as VerifyEmailInput;
      await authService.verifyEmail(token);
      res.json(successResponse(null, 'Correo electrónico verificado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async resendVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.user!;
      await authService.sendEmailVerification(userId);
      res.json(successResponse(null, 'Correo de verificación enviado'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * OAuth callback handler — shared by Google, Microsoft, LinkedIn.
   * The passport strategy puts the TokenPair in req.user.
   */
  handleOAuthCallback(req: Request, res: Response): void {
    const tokenPair = req.user as unknown as { accessToken: string; refreshToken: string };
    // Use URL fragment (#) so tokens are never sent to servers, never logged by proxies,
    // and don't appear in server access logs or referrer headers.
    const base = new URL('/auth/oauth/callback', env.FRONTEND_URL);
    base.hash = `accessToken=${encodeURIComponent(tokenPair.accessToken)}&refreshToken=${encodeURIComponent(tokenPair.refreshToken)}`;
    res.redirect(base.toString());
  }
}

export const authController = new AuthController();
