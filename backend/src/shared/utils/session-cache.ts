import { getRedisClient } from '../../config/redis.js';
import { logger } from './logger.js';

/**
 * Cache de validez de sesión para `authenticate` (evita 1 query por request).
 *
 * - Clave Redis `session:valid:<sessionId>` → JSON `{ userId, role }`, TTL 30 s.
 * - Índice por usuario `session:user:<userId>` (SET de sessionIds) para revocar
 *   todas las sesiones de un usuario de una vez (desactivación, cambio de rol,
 *   cambio/reset de contraseña, reuso de refresh token).
 * - Si Redis no responde (timeout corto + circuit breaker), cae a un Map en
 *   memoria con TTL corto (5 s): en multi-réplica la revocación puede tardar
 *   como máximo ese TTL en propagarse.
 *
 * Solo se cachean resultados POSITIVOS (sesión válida). Un miss siempre va a DB.
 */

export const SESSION_CACHE_TTL_SEC = 30;
export const SESSION_MEMORY_TTL_MS = 5_000;
const USER_INDEX_TTL_SEC = SESSION_CACHE_TTL_SEC * 2;
const REDIS_TIMEOUT_MS = 150;
const REDIS_BACKOFF_MS = 5_000;
const MEMORY_MAX_ENTRIES = 10_000;

export interface CachedSession {
  userId: string;
  role: string;
}

export const sessionCacheKeys = {
  valid: (sessionId: string) => `session:valid:${sessionId}`,
  userIndex: (userId: string) => `session:user:${userId}`,
  /** Tombstone por usuario: mientras exista, no se cachean sesiones de ese usuario. */
  userRevoked: (userId: string) => `session:user-revoked:${userId}`,
};

/** Valor tombstone por sesión: bloquea que un request en vuelo re-cachee una sesión recién revocada. */
const REVOKED = 'revoked';

/**
 * SET atómico: no cachea si hay tombstone de usuario, ni pisa un tombstone de sesión (NX).
 * KEYS: [valid, userIndex, userRevoked] · ARGV: [json, ttl, sessionId, indexTtl]
 */
const SET_SCRIPT = `
if redis.call('EXISTS', KEYS[3]) == 1 then return 0 end
local ok = redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2], 'NX')
if ok then
  redis.call('SADD', KEYS[2], ARGV[3])
  redis.call('EXPIRE', KEYS[2], ARGV[4])
  return 1
end
return 0
`;

const memory = new Map<string, CachedSession & { expiresAt: number }>();
let redisDownUntil = 0;
let redisWarned = false;

async function withRedis<T>(fn: (r: ReturnType<typeof getRedisClient>) => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  if (Date.now() < redisDownUntil) return { ok: false };
  let timer: NodeJS.Timeout | undefined;
  try {
    const value = await Promise.race([
      fn(getRedisClient()),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), REDIS_TIMEOUT_MS);
      }),
    ]);
    redisWarned = false;
    return { ok: true, value };
  } catch (err) {
    redisDownUntil = Date.now() + REDIS_BACKOFF_MS;
    if (!redisWarned) {
      logger.warn('session-cache: Redis no disponible, fallback a memoria', {
        error: err instanceof Error ? err.message : String(err),
      });
      redisWarned = true;
    }
    return { ok: false };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function memoryGet(sessionId: string): CachedSession | null {
  const hit = memory.get(sessionId);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    memory.delete(sessionId);
    return null;
  }
  return { userId: hit.userId, role: hit.role };
}

function memorySet(sessionId: string, value: CachedSession): void {
  if (memory.size >= MEMORY_MAX_ENTRIES) {
    // Map conserva orden de inserción: descartar la entrada más antigua.
    const oldest = memory.keys().next().value;
    if (oldest !== undefined) memory.delete(oldest);
  }
  memory.set(sessionId, { ...value, expiresAt: Date.now() + SESSION_MEMORY_TTL_MS });
}

function parse(raw: string | null): CachedSession | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<CachedSession>;
    return typeof v.userId === 'string' && typeof v.role === 'string' ? { userId: v.userId, role: v.role } : null;
  } catch {
    return null;
  }
}

/** Lee la validez cacheada de una sesión (Redis → memoria si Redis cae). */
export async function getCachedSession(sessionId: string): Promise<CachedSession | null> {
  const res = await withRedis((r) => r.get(sessionCacheKeys.valid(sessionId)));
  if (res.ok) return parse(res.value);
  return memoryGet(sessionId);
}

/** Cachea una sesión validada contra DB. */
export async function setCachedSession(sessionId: string, value: CachedSession): Promise<void> {
  const res = await withRedis((r) =>
    r.eval(
      SET_SCRIPT,
      3,
      sessionCacheKeys.valid(sessionId),
      sessionCacheKeys.userIndex(value.userId),
      sessionCacheKeys.userRevoked(value.userId),
      JSON.stringify(value),
      SESSION_CACHE_TTL_SEC,
      sessionId,
      USER_INDEX_TTL_SEC,
    ),
  );
  if (!res.ok) memorySet(sessionId, value);
}

/**
 * Invalida la cache de UNA sesión (logout, rotación/revocación de refresh token).
 * Llamar DESPUÉS de borrar/actualizar la fila Session en DB.
 */
export async function invalidateSessionCache(sessionId: string): Promise<void> {
  memory.delete(sessionId);
  // Tombstone (no DEL): un authenticate en vuelo que leyó DB antes de la revocación no puede re-cachearla.
  await withRedis((r) => r.set(sessionCacheKeys.valid(sessionId), REVOKED, 'EX', SESSION_CACHE_TTL_SEC));
}

/**
 * Invalida la cache de TODAS las sesiones de un usuario (desactivación, borrado,
 * cambio de rol, cambio/reset de contraseña, logout-all, reuso de refresh token).
 * Llamar DESPUÉS de commitear el cambio en DB.
 */
export async function invalidateUserSessionsCache(userId: string): Promise<void> {
  for (const [sid, v] of memory) {
    if (v.userId === userId) memory.delete(sid);
  }
  await withRedis(async (r) => {
    const indexKey = sessionCacheKeys.userIndex(userId);
    const sids = await r.smembers(indexKey);
    const tx = r.multi().set(sessionCacheKeys.userRevoked(userId), '1', 'EX', SESSION_CACHE_TTL_SEC).del(indexKey);
    for (const sid of sids) tx.set(sessionCacheKeys.valid(sid), REVOKED, 'EX', SESSION_CACHE_TTL_SEC);
    return tx.exec();
  });
}

/** Solo tests: resetea estado interno (memoria + circuit breaker). */
export function __resetSessionCacheForTests(): void {
  memory.clear();
  redisDownUntil = 0;
  redisWarned = false;
}
