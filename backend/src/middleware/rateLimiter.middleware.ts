import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { errorResponse } from '../shared/dto/response.dto.js';
import type { Request } from 'express';
import type { JwtPayload } from './auth.middleware.js';

function rateLimitHandler(message: string) {
  return (_req: Request, res: import('express').Response) => {
    res.status(429).json(
      errorResponse(message, [
        { code: 'RATE_LIMIT_EXCEEDED', message: 'Límite de solicitudes excedido' },
      ]),
    );
  };
}

/**
 * Rate limit general para todas las rutas /auth/*. Protege contra abuse genérico.
 */
export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler('Demasiadas solicitudes. Intenta nuevamente en un minuto.'),
});

/**
 * Rate limit ESTRICTO para login (anti brute-force). 5 intentos/min por IP.
 */
const rateLimitDisabled = process.env['NODE_ENV'] === 'test' || process.env['DISABLE_RATE_LIMIT'] === 'true';

export const loginRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // no contar logins exitosos
  skip: () => rateLimitDisabled,
  handler: rateLimitHandler('Demasiados intentos de inicio de sesión. Espera 1 minuto.'),
});

/**
 * Rate limit para password reset y forgot-password. Anti enumeration + spam de emails.
 */
export const passwordResetRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler('Demasiadas solicitudes de restablecimiento. Espera 1 minuto.'),
});

/**
 * Key generator por usuario autenticado (cae a IP IPv6-safe si no hay user).
 * `ipKeyGenerator` normaliza IPv6 al /64 prefix para evitar bypass por suffix manipulation.
 */
function userKey(req: Request): string {
  const user = req.user as unknown as JwtPayload | undefined;
  if (user?.userId) return `user:${user.userId}`;
  return ipKeyGenerator(req.ip ?? '0.0.0.0');
}

/**
 * Rate limit para uploads de archivos. 10/min por usuario.
 */
export const uploadRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userKey,
  handler: rateLimitHandler('Demasiados archivos subidos. Espera 1 minuto.'),
});

/**
 * Rate limit para generación de reportes (heavy). 5/min por usuario.
 */
export const reportRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userKey,
  handler: rateLimitHandler('Demasiados reportes generados. Espera 1 minuto.'),
});
