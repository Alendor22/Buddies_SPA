import { afterEach, describe, expect, it, vi } from 'vitest';
import { getRedis, redisConfigState, resetRedisForTests } from '@/lib/platform/redis/client';

afterEach(() => {
  vi.unstubAllEnvs();
  resetRedisForTests();
});

describe('Redis configuration', () => {
  it('does not instantiate a client for masked build values', () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '[SENSITIVE]');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '[SENSITIVE]');
    expect(redisConfigState()).toBe('invalid');
    expect(getRedis()).toBeNull();
  });

  it('rejects insecure or incomplete configuration', () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'http://example.com');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test-token');
    expect(redisConfigState()).toBe('invalid');
    expect(getRedis()).toBeNull();
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://example.upstash.io');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    expect(redisConfigState()).toBe('invalid');
  });

  it('accepts a valid HTTPS endpoint and token', () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://example.upstash.io');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test-token');
    expect(redisConfigState()).toBe('configured');
    expect(getRedis()).not.toBeNull();
  });
});
