import IORedis from 'ioredis';
import { env } from './env';

let redisClient: IORedis | null = null;
let redisAvailable = false;

export function getRedisConnection(): IORedis | null {
  if (
    process.env.DISABLE_REDIS === 'true' ||
    process.env.NODE_ENV === 'test' ||
    (process.env.VERCEL && !process.env.REDIS_URL)
  ) {
    return null;
  }
  if (!redisClient) {
    redisClient = new IORedis(env.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: true,
      retryStrategy(times) {
        if (times > 3) return null;
        return Math.min(times * 200, 1000);
      },
    });
    redisClient.on('ready', () => {
      redisAvailable = true;
    });
    redisClient.on('error', () => {
      redisAvailable = false;
    });
  }
  return redisClient;
}

export function isRedisAvailable(): boolean {
  return redisAvailable;
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    await redisClient.quit().catch(() => undefined);
    redisClient = null;
    redisAvailable = false;
  }
}
