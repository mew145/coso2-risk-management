import { Router } from 'express';
import passport from 'passport';
import { env } from '../../config/env.js';
import {
  authRateLimiter,
  loginRateLimiter,
  passwordResetRateLimiter,
} from '../../middleware/rateLimiter.middleware.js';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate } from '../../middleware/validation.middleware.js';
import {
  LoginDto,
  RefreshTokenDto,
  ResetPasswordRequestDto,
  ResetPasswordDto,
  ChangePasswordDto,
  SetPasswordDto,
  TotpVerifyDto,
  InviteUserDto,
  AcceptInviteDto,
  VerifyEmailDto,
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

authRouter.post('/login', loginRateLimiter, validate(LoginDto), (req, res, next) =>
  authController.login(req, res, next),
);

authRouter.post('/refresh', validate(RefreshTokenDto), (req, res, next) =>
  authController.refresh(req, res, next),
);

authRouter.post('/forgot-password', passwordResetRateLimiter, validate(ResetPasswordRequestDto), (req, res, next) =>
  authController.forgotPassword(req, res, next),
);

authRouter.post('/reset-password', passwordResetRateLimiter, validate(ResetPasswordDto), (req, res, next) =>
  authController.resetPassword(req, res, next),
);

authRouter.post('/accept-invite', validate(AcceptInviteDto), (req, res, next) =>
  authController.acceptInvite(req, res, next),
);

authRouter.post('/verify-email', validate(VerifyEmailDto), (req, res, next) =>
  authController.verifyEmail(req, res, next),
);

// ── Protected routes ───────────────────────────────────────────────────────

authRouter.post('/logout', authenticate, (req, res, next) =>
  authController.logout(req, res, next),
);

authRouter.put('/change-password', authenticate, validate(ChangePasswordDto), (req, res, next) =>
  authController.changePassword(req, res, next),
);

authRouter.post('/set-password', authenticate, validate(SetPasswordDto), (req, res, next) =>
  authController.setPassword(req, res, next),
);

authRouter.post('/resend-verification', authenticate, (req, res, next) =>
  authController.resendVerification(req, res, next),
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

// ── TOTP routes (authenticated) ────────────────────────────────────────────

authRouter.get('/totp/setup', authenticate, (req, res, next) =>
  authController.totpSetup(req, res, next),
);

authRouter.post('/totp/enable', authenticate, validate(TotpVerifyDto), (req, res, next) =>
  authController.totpEnable(req, res, next),
);

authRouter.delete('/totp', authenticate, validate(TotpVerifyDto), (req, res, next) =>
  authController.totpDisable(req, res, next),
);

authRouter.post('/totp/regenerate-backup-codes', authenticate, validate(TotpVerifyDto), (req, res, next) =>
  authController.totpRegenerateBackupCodes(req, res, next),
);

authRouter.get('/totp/backup-codes/status', authenticate, (req, res, next) =>
  authController.totpBackupCodesStatus(req, res, next),
);

// ── Invitation (admin-only via users router, public accept-invite already above)

authRouter.post('/invite', authenticate, requireRole('ADMIN'), validate(InviteUserDto), (req, res, next) =>
  authController.inviteUser(req, res, next),
);

// ── OAuth routes ───────────────────────────────────────────────────────────

function oauthNotConfigured(provider: string) {
  return (_req: import('express').Request, res: import('express').Response) => {
    res.redirect(
      `${env.FRONTEND_URL}/auth/oauth/callback?error=${encodeURIComponent(`Autenticación con ${provider} no está configurada`)}`,
    );
  };
}

// Google
if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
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
} else {
  authRouter.get('/google', oauthNotConfigured('Google'));
  authRouter.get('/google/callback', oauthNotConfigured('Google'));
}

// Microsoft
if (env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET) {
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
} else {
  authRouter.get('/microsoft', oauthNotConfigured('Microsoft'));
  authRouter.get('/microsoft/callback', oauthNotConfigured('Microsoft'));
}

// LinkedIn
if (env.LINKEDIN_CLIENT_ID && env.LINKEDIN_CLIENT_SECRET) {
  authRouter.get('/linkedin', passport.authenticate('linkedin', { session: false }));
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
} else {
  authRouter.get('/linkedin', oauthNotConfigured('LinkedIn'));
  authRouter.get('/linkedin/callback', oauthNotConfigured('LinkedIn'));
}
