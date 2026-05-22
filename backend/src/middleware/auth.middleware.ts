import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../shared/errors/appError.js';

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
 * Require a valid JWT access token on every request.
 * Extracts userId, role, and sessionId into req.user.
 */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  try {
    const payload = extractToken(req);

    if (!payload) {
      return next(AppError.unauthorized('Token de acceso requerido'));
    }

    req.user = payload;
    next();
  } catch {
    next(AppError.unauthorized('Token inválido o expirado'));
  }
}

/**
 * Optionally authenticate: if a valid token is present, attach user to req.
 * If no token or invalid token, continue without setting req.user.
 */
export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  try {
    const payload = extractToken(req);
    if (payload) {
      req.user = payload;
    }
  } catch {
    // Invalid token — continue without user context
  }
  next();
}
