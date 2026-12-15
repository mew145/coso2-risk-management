import type { Request, Response, NextFunction } from 'express';
import { createHash } from 'node:crypto';
import { getRedisClient } from '../config/redis.js';
import { logger } from '../shared/utils/logger.js';
import { errorResponse } from '../shared/dto/response.dto.js';

/**
 * Middleware de idempotency keys.
 *
 * Cliente envía header `Idempotency-Key: <uuid>`. Si la misma key se reenvía
 * (network retry, doble-click, etc.), middleware devuelve la respuesta cacheada
 * en lugar de crear un duplicado.
 *
 * TTL: 24h. Espacio: Redis.
 * Si Redis cae, middleware skip-through (no rompe la app).
 *
 * Aplicar SOLO a routes POST/PUT/PATCH que crean/mutan recursos.
 * NUNCA a DELETE (delete es naturalmente idempotente) ni GET (no muta).
 */

const TTL_SECONDS = 24 * 60 * 60;
const KEY_PREFIX = 'idem:';
const PENDING_PLACEHOLDER = '__pending__';

interface CachedResponse {
  statusCode: number;
  body: unknown;
}

function buildCacheKey(req: Request, idemKey: string, userId: string | undefined): string {
  // Incluir userId + method + path en el hash para evitar collisions cross-user
  const composite = `${userId ?? 'anon'}:${req.method}:${req.originalUrl}:${idemKey}`;
  const hash = createHash('sha256').update(composite).digest('hex').slice(0, 32);
  return `${KEY_PREFIX}${hash}`;
}

export function idempotency(req: Request, res: Response, next: NextFunction): void {
  const idemKey = req.header('Idempotency-Key');
  if (!idemKey) return next();

  // Validar formato (UUID-like, 8-128 chars alfanuméricos+guiones)
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(idemKey)) {
    res.status(400).json(errorResponse('Idempotency-Key inválido (8-128 caracteres alfanuméricos)', [
      { code: 'INVALID_IDEMPOTENCY_KEY', message: 'Idempotency-Key inválido' },
    ]));
    return;
  }

  const userId = (req.user as { userId?: string } | undefined)?.userId;
  const cacheKey = buildCacheKey(req, idemKey, userId);
  const redis = getRedisClient();

  // SET NX EX: solo escribe si no existe. Retorna 'OK' si fue first writer.
  redis.set(cacheKey, PENDING_PLACEHOLDER, 'EX', TTL_SECONDS, 'NX')
    .then(async (setResult) => {
      if (setResult !== 'OK') {
        // Key ya existía: leer respuesta cacheada
        const cached = await redis.get(cacheKey);
        if (cached === PENDING_PLACEHOLDER) {
          // Otro request en curso. 409 Conflict.
          res.status(409).json(errorResponse(
            'Otra operación con la misma Idempotency-Key está en curso',
            [{ code: 'IDEMPOTENCY_IN_PROGRESS', message: 'Espera unos segundos y reintenta' }],
          ));
          return;
        }
        if (cached) {
          try {
            const parsed: CachedResponse = JSON.parse(cached);
            logger.info('idempotency: cache hit', { key: idemKey, status: parsed.statusCode });
            res.setHeader('X-Idempotent-Replay', 'true');
            res.status(parsed.statusCode).json(parsed.body);
            return;
          } catch {
            // Cache corrupto: continuar y sobrescribir
            logger.warn('idempotency: corrupt cache entry', { key: idemKey });
          }
        }
      }

      // First writer (o cache corrupto): interceptar response para cachear
      const originalJson = res.json.bind(res);
      let captured = false;
      res.json = function (body: unknown) {
        if (!captured && res.statusCode < 500) {
          captured = true;
          // No await — fire and forget, no bloquear response
          void redis.set(
            cacheKey,
            JSON.stringify({ statusCode: res.statusCode, body }),
            'EX', TTL_SECONDS,
          ).catch((err) => logger.warn('idempotency: cache write failed', {
            key: idemKey, error: err instanceof Error ? err.message : String(err),
          }));
        }
        return originalJson(body);
      };

      next();
    })
    .catch((err) => {
      // Redis falló: skip-through (degradación grácil, no romper la app)
      logger.warn('idempotency: redis unavailable, skipping', {
        error: err instanceof Error ? err.message : String(err),
      });
      next();
    });
}
