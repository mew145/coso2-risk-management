import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { runWithRequestContext } from '../shared/context/requestContext.js';

/**
 * Monta el contexto de la petición (AsyncLocalStorage) al inicio del pipeline.
 * Captura requestId, ip y user-agent; el userId/sessionId/role se añaden luego
 * en `authenticate`. Debe ir ANTES de las rutas (tras express.json).
 */
export function requestContextMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const ip = Array.isArray(req.ip) ? req.ip[0] : req.ip;
  const ua = req.headers['user-agent'];
  runWithRequestContext(
    { requestId: randomUUID(), ip, userAgent: typeof ua === 'string' ? ua.slice(0, 400) : undefined },
    () => next(),
  );
}
