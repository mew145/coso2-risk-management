import { Router } from 'express';
import passport from 'passport';
import { env } from '../../config/env.js';
import { authRateLimiter } from '../../middleware/rateLimiter.middleware.js';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validation.middleware.js';
import {
  LoginDto,
  RefreshTokenDto,
  ResetPasswordRequestDto,
  ResetPasswordDto,
  ChangePasswordDto,
} from './auth.dto.js';
import { authController } from './auth.controller.js';

// Import strategies to ensure they are registered with passport
import './strategies/local.strategy.js';
import './strategies/google.strategy.js';
import './strategies/microsoft.strategy.js';
import './strategies/linkedin.strategy.js';

export const authRouter: Router = Router();

// Apply rate limiter to all auth routes
authRouter.use(authRateLimiter);

// ── Public routes ──────────────────────────────────────────────────────────

authRouter.post('/login', validate(LoginDto), (req, res, next) =>
  authController.login(req, res, next),
);

authRouter.post('/refresh', validate(RefreshTokenDto), (req, res, next) =>
  authController.refresh(req, res, next),
);

authRouter.post('/forgot-password', validate(ResetPasswordRequestDto), (req, res, next) =>
  authController.forgotPassword(req, res, next),
);

authRouter.post('/reset-password', validate(ResetPasswordDto), (req, res, next) =>
  authController.resetPassword(req, res, next),
);

// ── Protected routes ───────────────────────────────────────────────────────

authRouter.post('/logout', authenticate, (req, res, next) =>
  authController.logout(req, res, next),
);

authRouter.put('/change-password', authenticate, validate(ChangePasswordDto), (req, res, next) =>
  authController.changePassword(req, res, next),
);

authRouter.get('/sessions', authenticate, (req, res, next) =>
  authController.listSessions(req, res, next),
);

authRouter.delete('/sessions/:id', authenticate, (req, res, next) =>
  authController.revokeSession(req, res, next),
);

authRouter.delete('/sessions', authenticate, (req, res, next) =>
  authController.revokeAllSessions(req, res, next),
);

// ── OAuth routes ───────────────────────────────────────────────────────────

// Google
authRouter.get(
  '/google',
  passport.authenticate('google', { scope: ['profile', 'email'], session: false }),
);

authRouter.get(
  '/google/callback',
  (req, res, next) =>
    passport.authenticate('google', { session: false }, (err: Error | null, user: unknown) => {
      if (err || !user) {
        const msg = err?.message ?? 'Error de autenticación con Google';
        return res.redirect(
          `${env.FRONTEND_URL}/auth/oauth/callback?error=${encodeURIComponent(msg)}`,
        );
      }
      req.user = user as Express.User;
      return authController.handleOAuthCallback(req, res);
    })(req, res, next),
);

// Microsoft
authRouter.get(
  '/microsoft',
  passport.authenticate('microsoft', { scope: ['user.read'], session: false }),
);

authRouter.get(
  '/microsoft/callback',
  (req, res, next) =>
    passport.authenticate('microsoft', { session: false }, (err: Error | null, user: unknown) => {
      if (err || !user) {
        const msg = err?.message ?? 'Error de autenticación con Microsoft';
        return res.redirect(
          `${env.FRONTEND_URL}/auth/oauth/callback?error=${encodeURIComponent(msg)}`,
        );
      }
      req.user = user as Express.User;
      return authController.handleOAuthCallback(req, res);
    })(req, res, next),
);

// LinkedIn
authRouter.get(
  '/linkedin',
  passport.authenticate('linkedin', { session: false }),
);

authRouter.get(
  '/linkedin/callback',
  (req, res, next) =>
    passport.authenticate('linkedin', { session: false }, (err: Error | null, user: unknown) => {
      if (err || !user) {
        const msg = err?.message ?? 'Error de autenticación con LinkedIn';
        return res.redirect(
          `${env.FRONTEND_URL}/auth/oauth/callback?error=${encodeURIComponent(msg)}`,
        );
      }
      req.user = user as Express.User;
      return authController.handleOAuthCallback(req, res);
    })(req, res, next),
);
