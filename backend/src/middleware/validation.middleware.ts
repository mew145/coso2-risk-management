import type { NextFunction, Request, Response } from 'express';
import type { ZodSchema } from 'zod';
import { AppError } from '../shared/errors/appError.js';

export function validate(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const errors = result.error.errors.map((e) => ({
        field: e.path.join('.'),
        code: e.code,
        message: e.message,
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
