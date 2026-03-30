import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../shared/errors/appError.js';

export type Role = 'ADMIN' | 'GERENTE' | 'SUPERVISOR' | 'AUDITOR' | 'CONSULTOR';

/**
 * Require the authenticated user to have one of the specified roles.
 * Must be used after the `authenticate` middleware.
 */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(AppError.unauthorized());
    }

    if (!roles.includes(req.user.role as Role)) {
      return next(AppError.forbidden('No tienes permisos para acceder a este recurso'));
    }

    next();
  };
}

/**
 * Allow access if the user has one of the specified roles OR is the resource owner.
 * Ownership is determined by comparing req.user.userId with the param specified by `ownerParam`.
 * Must be used after the `authenticate` middleware.
 */
export function requireOwnerOrRole(ownerParam: string, ...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(AppError.unauthorized());
    }

    const resourceOwnerId = req.params[ownerParam];

    // Allow if user is the resource owner
    if (resourceOwnerId && resourceOwnerId === req.user.userId) {
      return next();
    }

    // Allow if user has a permitted role
    if (roles.includes(req.user.role as Role)) {
      return next();
    }

    next(AppError.forbidden('No tienes permisos para acceder a este recurso'));
  };
}
