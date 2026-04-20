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
} from './auth.dto.js';

export class AuthController {
  /**
   * POST /auth/login
   */
  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password } = req.body as LoginInput;
      const sessionInfo = {
        ipAddress: req.ip,
        deviceInfo: req.headers['user-agent'] ?? undefined,
      };
      const tokenPair = await authService.login(email, password, sessionInfo);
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
      await authService.changePassword(user.userId, currentPassword, newPassword);
      res.json(successResponse(null, 'Contraseña actualizada exitosamente'));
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

  /**
   * OAuth callback handler — shared by Google, Microsoft, LinkedIn.
   * The passport strategy puts the TokenPair in req.user.
   */
  handleOAuthCallback(req: Request, res: Response): void {
    const tokenPair = req.user as unknown as { accessToken: string; refreshToken: string };
    // Redirect to frontend with tokens as query params
    const redirectUrl = new URL('/auth/oauth/callback', env.FRONTEND_URL);
    redirectUrl.searchParams.set('accessToken', tokenPair.accessToken);
    redirectUrl.searchParams.set('refreshToken', tokenPair.refreshToken);
    res.redirect(redirectUrl.toString());
  }
}

export const authController = new AuthController();
