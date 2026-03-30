import { Router } from 'express';
import passport from 'passport';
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
  passport.authenticate('google', { session: false, failureRedirect: '/auth/login' }),
  (req, res) => authController.handleOAuthCallback(req, res),
);

// Microsoft
authRouter.get(
  '/microsoft',
  passport.authenticate('microsoft', { scope: ['user.read'], session: false }),
);

authRouter.get(
  '/microsoft/callback',
  passport.authenticate('microsoft', { session: false, failureRedirect: '/auth/login' }),
  (req, res) => authController.handleOAuthCallback(req, res),
);

// LinkedIn
authRouter.get(
  '/linkedin',
  passport.authenticate('linkedin', { session: false }),
);

authRouter.get(
  '/linkedin/callback',
  passport.authenticate('linkedin', { session: false, failureRedirect: '/auth/login' }),
  (req, res) => authController.handleOAuthCallback(req, res),
);
