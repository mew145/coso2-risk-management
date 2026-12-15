import { Redis } from 'ioredis';
import { env } from './env.js';
import { logger } from '../shared/utils/logger.js';

let redisClient: Redis | null = null;

export function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 3,
    });

    redisClient.on('error', (err) => {
      logger.error('redis: error', { error: err.message });
    });

    redisClient.on('connect', () => {
      logger.info('redis: connected');
    });
  }
  return redisClient;
}

/** Cierra la conexión si se abrió (scripts CLI: sin esto el proceso no termina). */
export async function closeRedis(): Promise<void> {
  if (!redisClient) return;
  const c = redisClient;
  redisClient = null;
  await c.quit().catch(() => c.disconnect());
}
