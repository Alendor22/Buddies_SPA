import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ prisma: { $queryRaw: vi.fn() } }));
vi.mock('@/lib/redis', () => ({ redis: null }));

import { GET } from '@/app/api/health/route';

const ABLY_KEYS = ['ABLY_API_KEY', 'NEXT_PUBLIC_ABLY_KEY'] as const;

function setAblyEnv(values: Partial<Record<(typeof ABLY_KEYS)[number], string>>) {
  for (const key of ABLY_KEYS) {
    if (key in values) process.env[key] = values[key];
    else delete process.env[key];
  }
}

function healthRequest() {
  return new NextRequest(new URL('/api/health', 'http://localhost:3000'));
}

describe('GET /api/health ably readiness', () => {
  const original = Object.fromEntries(ABLY_KEYS.map((key) => [key, process.env[key]]));

  afterEach(() => {
    for (const key of ABLY_KEYS) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });

  it('reports configured when ABLY_API_KEY is set, with no other Ably variable present', async () => {
    setAblyEnv({ ABLY_API_KEY: 'fake-app.fake-key:fake-secret' });

    const response = await GET(healthRequest());
    const payload = await response.json();

    expect(payload.checks.ably).toEqual({ status: 'configured' });
  });

  it('reports not_configured when ABLY_API_KEY is missing, even if NEXT_PUBLIC_ABLY_KEY is set', async () => {
    setAblyEnv({ NEXT_PUBLIC_ABLY_KEY: 'some-public-looking-value' });

    const response = await GET(healthRequest());
    const payload = await response.json();

    expect(payload.checks.ably).toEqual({ status: 'not_configured' });
  });

  it('reports not_configured when ABLY_API_KEY is only whitespace', async () => {
    setAblyEnv({ ABLY_API_KEY: '   ' });

    const response = await GET(healthRequest());
    const payload = await response.json();

    expect(payload.checks.ably).toEqual({ status: 'not_configured' });
  });
});
