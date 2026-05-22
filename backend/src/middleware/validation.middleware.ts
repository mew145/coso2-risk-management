import type { NextFunction, Request, Response } from 'express';
import type { ZodSchema } from 'zod';
import { AppError } from '../shared/errors/appError.js';

export function validate(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      // Zod v4 uses .issues, Zod v3 uses .errors — handle both
      const rawIssues = (result.error as unknown as { issues?: unknown[]; errors?: unknown[] });
      const issues = rawIssues?.issues ?? rawIssues?.errors ?? [];
      const errors = (issues as Array<{ path: (string | number)[]; code: string; message: string }>).map((e) => ({
        field: Array.isArray(e.path) ? e.path.join('.') : '',
        code: e.code ?? 'VALIDATION_ERROR',
        message: e.message ?? 'Campo inválido',
      }));
      return next(
        Object.assign(AppError.badRequest('Datos de entrada inválidos', 'VALIDATION_ERROR'), {
          errors,
        }),
      );
    }

    req.body = result.data;
    next();
  };
}

export function validateQuery(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);

    if (!result.success) {
      const rawIssues = (result.error as unknown as { issues?: unknown[]; errors?: unknown[] });
      const issues = rawIssues?.issues ?? rawIssues?.errors ?? [];
      const errors = (issues as Array<{ path: (string | number)[]; code: string; message: string }>).map((e) => ({
        field: Array.isArray(e.path) ? e.path.join('.') : '',
        code: e.code ?? 'VALIDATION_ERROR',
        message: e.message ?? 'Parámetro inválido',
      }));
      return next(
        Object.assign(AppError.badRequest('Parámetros de consulta inválidos', 'VALIDATION_ERROR'), {
          errors,
        }),
      );
    }

    Object.defineProperty(req, 'query', { value: result.data, writable: true, configurable: true });
    next();
  };
}
