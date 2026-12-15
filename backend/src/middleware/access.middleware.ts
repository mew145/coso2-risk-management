import type { NextFunction, Request, Response } from 'express';
import type { JwtPayload } from './auth.middleware.js';
import { AppError } from '../shared/errors/appError.js';
import {
  assertProjectAccess,
  assertInstanceAccess,
  assertClientAccess,
  isReportStageAtLeast,
  REPORT_STAGE_ORDER,
} from '../shared/utils/access.js';
import { prisma } from '../config/prisma.js';

/**
 * Middlewares de tenancy por proyecto. Deben usarse después de `authenticate`.
 * ADMIN/GERENTE pasan siempre; el resto debe estar asignado al proyecto.
 */

function user(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function paramId(req: Request, param: string): string {
  const v = String(req.params[param] ?? '');
  if (!UUID_RE.test(v)) throw AppError.notFound('Recurso no encontrado');
  return v;
}

/** Verifica acceso al proyecto indicado en `req.params[param]`. */
export function requireProjectAccess(param = 'id') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const { userId, role } = user(req);
    Promise.resolve()
      .then(() => assertProjectAccess(paramId(req, param), userId, role))
      .then(() => next(), next);
  };
}

/** Verifica acceso a la instancia de cuestionario indicada en `req.params[param]`. */
export function requireInstanceAccess(param = 'id') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const { userId, role } = user(req);
    Promise.resolve()
      .then(() => assertInstanceAccess(paramId(req, param), userId, role))
      .then(() => next(), next);
  };
}

/** Verifica acceso al cliente indicado en `req.params[param]`. */
export function requireClientAccess(param = 'id') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const { userId, role } = user(req);
    Promise.resolve()
      .then(() => assertClientAccess(paramId(req, param), userId, role))
      .then(() => next(), next);
  };
}

/**
 * Gating por etapa del ciclo de informe para roles restringidos (por defecto CONSULTOR).
 * Si el rol del usuario está en `roles`, exige que `AuditProject.reportStage` del proyecto
 * `req.params[param]` sea ≥ `minStage`. El resto de roles pasa sin chequeo.
 * Usar DESPUÉS de requireProjectAccess (no valida tenancy por sí mismo).
 */
export function requireReportStageFor(
  minStage: (typeof REPORT_STAGE_ORDER)[number],
  roles: string[] = ['CONSULTOR'],
  param = 'id',
) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const { role } = user(req);
    if (!roles.includes(role)) return next();
    Promise.resolve()
      .then(async () => {
        const project = await prisma.auditProject.findFirst({
          where: { id: paramId(req, param), deletedAt: null },
          select: { reportStage: true },
        });
        if (!project) throw AppError.notFound('Proyecto no encontrado');
        if (!isReportStageAtLeast(project.reportStage, minStage)) {
          throw AppError.forbidden(
            'El informe aún no está disponible: requiere revisión del supervisor (etapa INFORME_REVISADO o posterior)',
          );
        }
      })
      .then(() => next(), next);
  };
}
