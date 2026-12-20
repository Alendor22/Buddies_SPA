import { Redis } from '@upstash/redis';

export type RedisClient = Pick<Redis, 'get' | 'set' | 'del' | 'incr' | 'expire' | 'ping'>;

let singleton: Redis | null | undefined;

export function redisConfigState(): 'configured' | 'missing' | 'invalid' {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url && !token) return 'missing';
  if (!url || !token || token === '[SENSITIVE]') return 'invalid';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname && !parsed.username && !parsed.password
      ? 'configured' : 'invalid';
  } catch {
    return 'invalid';
  }
}

export function getRedis(): Redis | null {
  if (singleton !== undefined) return singleton;
  singleton = redisConfigState() === 'configured'
    ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL!.trim(), token: process.env.UPSTASH_REDIS_REST_TOKEN!.trim() })
    : null;
  return singleton;
}

export function resetRedisForTests() { singleton = undefined; }
