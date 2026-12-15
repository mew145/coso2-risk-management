import type { NextFunction, Request, Response } from 'express';
import { errorResponse } from '../dto/response.dto.js';
import { logger } from '../utils/logger.js';
import { Sentry, isSentryEnabled } from '../../config/sentry.js';

export class AppError extends Error {
  constructor(
    public readonly message: string,
    public readonly statusCode: number = 500,
    public readonly code: string = 'INTERNAL_ERROR',
  ) {
    super(message);
    this.name = 'AppError';
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message: string, code = 'BAD_REQUEST') {
    return new AppError(message, 400, code);
  }

  static unauthorized(message = 'No autorizado') {
    return new AppError(message, 401, 'UNAUTHORIZED');
  }

  static forbidden(message = 'Acceso denegado') {
    return new AppError(message, 403, 'FORBIDDEN');
  }

  static notFound(message = 'Recurso no encontrado') {
    return new AppError(message, 404, 'NOT_FOUND');
  }

  static conflict(message: string) {
    return new AppError(message, 409, 'CONFLICT');
  }
}

// Global error handler middleware
export function globalErrorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    // validate()/validateQuery() adjuntan el detalle por campo en `errors`: devolverlo al cliente
    const detail = (err as AppError & { errors?: Array<{ field?: string; code?: string; message: string }> }).errors;
    res.status(err.statusCode).json(
      errorResponse(
        err.message,
        Array.isArray(detail) && detail.length > 0
          ? detail.map((d) => ({ code: d.code ?? err.code, message: d.field ? `${d.field}: ${d.message}` : d.message }))
          : [{ code: err.code, message: err.message }],
      ),
    );
    return;
  }

  // body-parser: payload demasiado grande → 413 (no 500). type 'entity.too.large'.
  const bodyErr = err as Error & { type?: string; status?: number; statusCode?: number };
  if (bodyErr.type === 'entity.too.large' || bodyErr.status === 413 || bodyErr.statusCode === 413) {
    res.status(413).json(
      errorResponse('Payload demasiado grande', [
        { code: 'PAYLOAD_TOO_LARGE', message: 'El cuerpo de la solicitud excede el límite permitido' },
      ]),
    );
    return;
  }

  // body-parser: JSON malformado → 400 (no 500).
  if (bodyErr.type === 'entity.parse.failed' || (bodyErr.status === 400 && err instanceof SyntaxError)) {
    res.status(400).json(
      errorResponse('JSON inválido', [{ code: 'BAD_REQUEST', message: 'El cuerpo de la solicitud no es JSON válido' }]),
    );
    return;
  }

  // Errores Prisma esperables → 400/404/409 en lugar de 500
  // PrismaClientKnownRequestError tiene .code (P2002, P2025, etc.) y .message
  const e = err as Error & { code?: string; meta?: Record<string, unknown> };
  if (e.code && typeof e.code === 'string' && e.code.startsWith('P')) {
    // P2002 unique constraint, P2003 FK constraint, P2025 record not found
    if (e.code === 'P2002') {
      res.status(409).json(errorResponse('Recurso duplicado', [{ code: 'CONFLICT', message: 'Ya existe un registro con esos valores' }]));
      return;
    }
    if (e.code === 'P2025') {
      res.status(404).json(errorResponse('Recurso no encontrado', [{ code: 'NOT_FOUND', message: 'El registro no existe' }]));
      return;
    }
    // P2023 invalid UUID, P2003 FK violation, etc.
    if (e.code === 'P2023' || e.code === 'P2003' || e.code === 'P2000') {
      res.status(400).json(errorResponse('Parámetros inválidos', [{ code: 'BAD_REQUEST', message: 'Datos de entrada inválidos' }]));
      return;
    }
  }
  // Mensajes Prisma con "Invalid input syntax for type uuid" o similar → 400
  if (err.message && /invalid input syntax for type uuid|invalid `prisma\./i.test(err.message)) {
    res.status(400).json(errorResponse('Parámetros inválidos', [{ code: 'BAD_REQUEST', message: 'ID inválido' }]));
    return;
  }

  logger.error('unhandled error', { message: err.message, stack: err.stack });

  // Capture en Sentry solo errores no esperados (no AppError 4xx)
  if (isSentryEnabled()) {
    Sentry.captureException(err);
  }

  res.status(500).json(
    errorResponse('Error interno del servidor', [
      { code: 'INTERNAL_ERROR', message: 'Ocurrió un error inesperado' },
    ]),
  );
}
