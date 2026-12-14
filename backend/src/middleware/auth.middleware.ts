import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../shared/errors/appError.js';
import { setUserContext } from '../shared/context/requestContext.js';
import { getCachedSession, setCachedSession } from '../shared/utils/session-cache.js';
import { logger } from '../shared/utils/logger.js';

export interface JwtPayload {
  userId: string;
  role: string;
  sessionId: string;
}

declare global {
  namespace Express {
    // Augment passport's User to match our JWT payload shape.
    interface User extends JwtPayload {}
  }
}

export const SESSION_REVOKED_MESSAGE = 'Sesión inválida o revocada; vuelva a iniciar sesión';
export const SESSION_CHECK_UNAVAILABLE_MESSAGE =
  'No se pudo verificar la sesión en este momento; intente nuevamente en unos segundos';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Extract and validate Bearer token from Authorization header.
 * Returns the decoded payload or null if no token is present.
 */
function extractToken(req: Request): JwtPayload | null {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7);
  return jwt.verify(token, env.JWT_SECRET) as JwtPayload;
}

/**
 * Verifica que la sesión del JWT siga vigente: existe Session(sessionId) del mismo
 * usuario, no expiró, el usuario está activo y no eliminado, y el rol del token
 * coincide con el rol actual. Resultados positivos se cachean 30 s (ver session-cache).
 *
 * Lanza AppError 401 si la sesión no es válida, 503 si no se puede consultar la DB
 * (fail-closed: nunca deja pasar sin verificar).
 */
export async function verifySessionActive(payload: JwtPayload): Promise<void> {
  const { userId, role, sessionId } = payload ?? ({} as JwtPayload);
  if (typeof userId !== 'string' || typeof role !== 'string' || typeof sessionId !== 'string' || !UUID_RE.test(sessionId)) {
    throw AppError.unauthorized(SESSION_REVOKED_MESSAGE);
  }

  const cached = await getCachedSession(sessionId);
  if (cached && cached.userId === userId && cached.role === role) return;

  let session: {
    userId: string;
    expiresAt: Date;
    user: { role: string; isActive: boolean; deletedAt: Date | null };
  } | null;
  try {
    session = await prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        userId: true,
        expiresAt: true,
        user: { select: { role: true, isActive: true, deletedAt: true } },
      },
    });
  } catch (err) {
    logger.error('auth: no se pudo verificar la sesión (DB)', {
      error: err instanceof Error ? err.message : String(err),
    });
    throw new AppError(SESSION_CHECK_UNAVAILABLE_MESSAGE, 503, 'SERVICE_UNAVAILABLE');
  }

  if (
    !session ||
    session.userId !== userId ||
    session.expiresAt.getTime() <= Date.now() ||
    !session.user.isActive ||
    session.user.deletedAt !== null ||
    session.user.role !== role
  ) {
    throw AppError.unauthorized(SESSION_REVOKED_MESSAGE);
  }

  await setCachedSession(sessionId, { userId, role });
}

/**
 * Verifica firma/expiración del access token Y que la sesión siga activa.
 * Usado por sockets (y cualquier transporte fuera de Express).
 */
export async function verifyAccessToken(token: string): Promise<JwtPayload> {
  let payload: JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
  } catch {
    throw AppError.unauthorized('Token inválido o expirado');
  }
  await verifySessionActive(payload);
  return payload;
}

/**
 * Require a valid JWT access token on every request AND an active session.
 * Extracts userId, role, and sessionId into req.user.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  let payload: JwtPayload | null;
  try {
    payload = extractToken(req);
  } catch {
    return next(AppError.unauthorized('Token inválido o expirado'));
  }

  if (!payload) {
    return next(AppError.unauthorized('Token de acceso requerido'));
  }

  try {
    await verifySessionActive(payload);
  } catch (err) {
    return next(err);
  }

  req.user = { userId: payload.userId, role: payload.role, sessionId: payload.sessionId };
  setUserContext({ userId: payload.userId, sessionId: payload.sessionId, role: payload.role });
  next();
}

/**
 * Optionally authenticate: if a valid token with an active session is present,
 * attach user to req. Otherwise continue without setting req.user.
 */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = extractToken(req);
    if (payload) {
      await verifySessionActive(payload);
      req.user = { userId: payload.userId, role: payload.role, sessionId: payload.sessionId };
      setUserContext({ userId: payload.userId, sessionId: payload.sessionId, role: payload.role });
    }
  } catch {
    // Token inválido o sesión revocada — continuar sin contexto de usuario
  }
  next();
}
