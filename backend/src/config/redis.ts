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
