import { getRedisClient } from '../../config/redis.js';
import { logger } from './logger.js';

/**
 * Cache wrapper genérico con Redis. Si Redis falla, fallback transparente al fetcher.
 *
 * Uso:
 *   const data = await cached('dashboard:summary:p123', 300, () => loadFromDb());
 *
 * Patrón: cache-aside (lazy load). Invalidation explícita con `invalidate(key)`.
 */
export async function cached<T>(
  key: string,
  ttlSec: number,
  fetcher: () => Promise<T>,
): Promise<T> {
  const redis = getRedisClient();

  // Intentar leer cache
  try {
    const hit = await redis.get(key);
    if (hit !== null) {
      try {
        return JSON.parse(hit) as T;
      } catch {
        // Cache corrupto, ignorar y refrescar
        logger.warn('cache: corrupt entry, refreshing', { key });
      }
    }
  } catch (err) {
    // Redis down: log y continuar sin cache (no degradar features)
    logger.warn('cache: read failed', { key, error: err instanceof Error ? err.message : String(err) });
    return fetcher();
  }

  // Miss → ejecutar fetcher + guardar
  const value = await fetcher();
  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSec);
  } catch (err) {
    logger.warn('cache: write failed', { key, error: err instanceof Error ? err.message : String(err) });
  }
  return value;
}

/**
 * Invalida una key específica.
 */
export async function invalidate(key: string): Promise<void> {
  try {
    await getRedisClient().del(key);
  } catch (err) {
    logger.warn('cache: invalidate failed', { key, error: err instanceof Error ? err.message : String(err) });
  }
}

/**
 * Invalida todas las keys que matchean un patrón.
 * Ej. `invalidatePattern('dashboard:*:p-123')` borra todos los cache del proyecto.
 * Usa SCAN para no bloquear Redis con KEYS.
 */
export async function invalidatePattern(pattern: string): Promise<number> {
  const redis = getRedisClient();
  let count = 0;
  try {
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = next;
      if (keys.length > 0) {
        await redis.del(...keys);
        count += keys.length;
      }
    } while (cursor !== '0');
  } catch (err) {
    logger.warn('cache: invalidatePattern failed', { pattern, error: err instanceof Error ? err.message : String(err) });
  }
  return count;
}

/**
 * Builders de keys (centralizado para evitar typos).
 */
export const cacheKeys = {
  dashboardSummary: (projectId: string) => `dashboard:summary:${projectId}`,
  dashboardRadar: (projectId: string) => `dashboard:radar:${projectId}`,
  dashboardHeatmap: (projectId: string) => `dashboard:heatmap:${projectId}`,
  dashboardActivity: (projectId: string) => `dashboard:activity:${projectId}`,
  dashboardAlerts: (projectId: string) => `dashboard:alerts:${projectId}`,
  dashboardCgr: (projectId: string) => `dashboard:cgr:${projectId}`,
  projectAllDashboard: (projectId: string) => `dashboard:*:${projectId}`,
};
