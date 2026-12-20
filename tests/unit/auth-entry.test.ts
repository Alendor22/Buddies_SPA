import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authReturnPath, canonicalAuthUrl } from '@/lib/authEntry';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), redirect: vi.fn() }));
vi.mock('@clerk/nextjs/server', () => ({ auth: mocks.auth }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
import { redirectSignedInAuthEntry } from '@/lib/authEntryServer';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ userId: null });
});

describe('authentication entry', () => {
  it('returns signed-in users to the app or their safe requested destination', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user' });
    await redirectSignedInAuthEntry(undefined, '/account/merge');
    expect(mocks.redirect).toHaveBeenCalledWith('/account/merge');
    await redirectSignedInAuthEntry([], undefined);
    expect(mocks.redirect).toHaveBeenCalledWith('/dashboard');
  });

  it('leaves nested Clerk steps and signed-out users to Clerk', async () => {
    await redirectSignedInAuthEntry([], '/dashboard');
    expect(mocks.redirect).not.toHaveBeenCalled();
    mocks.auth.mockResolvedValue({ userId: 'user' });
    await redirectSignedInAuthEntry(['sso-callback'], '/dashboard');
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('rejects external, malformed and recursive return destinations', () => {
    for (const value of ['https://evil.example', '//evil.example', '/\\\\evil.example', '/sign-in', '/sign-up/verify', '/auth/login', ['x'], null]) {
      expect(authReturnPath(value)).toBe('/dashboard');
    }
    expect(authReturnPath('/dashboard/messages?tab=unread')).toBe('/dashboard/messages?tab=unread');
  });

  it('canonicalizes production auth aliases and preserves safe return paths', () => {
    const alias = new URL('https://buddies-lend-co.vercel.app/sign-in?redirect_url=https%3A%2F%2Fbuddies-lend-co.vercel.app%2Faccount%2Fmerge');
    const result = canonicalAuthUrl(alias, 'GET');
    expect(result?.origin).toBe('https://www.dogbuddies.net');
    expect(result?.searchParams.get('redirect_url')).toBe('/account/merge');
    const unsafe = canonicalAuthUrl(new URL('https://buddies-lend-co.vercel.app/sign-in?redirect_url=https%3A%2F%2Fevil.example'), 'GET');
    expect(unsafe?.searchParams.has('redirect_url')).toBe(false);
  });

  it('keeps previews, API calls, and non-navigation requests on their own origins', () => {
    const preview = new URL('https://buddies-preview-lend-co.vercel.app/sign-in');
    expect(canonicalAuthUrl(preview, 'GET', 'preview')).toBeNull();
    expect(canonicalAuthUrl(preview, 'GET', 'production')?.origin).toBe('https://www.dogbuddies.net');
    expect(canonicalAuthUrl(new URL('https://buddies-lend-co.vercel.app/api/health'), 'GET')).toBeNull();
    expect(canonicalAuthUrl(new URL('https://buddies-lend-co.vercel.app/sign-in'), 'POST')).toBeNull();
    expect(canonicalAuthUrl(new URL('https://buddies-lend-co.vercel.app/sign-in/sso-callback'), 'GET')).toBeNull();
    expect(canonicalAuthUrl(new URL('https://buddies-lend-co.vercel.app/sign-in?code=secret&state=secret'), 'GET')?.search).toBe('');
    expect(canonicalAuthUrl(new URL('https://www.dogbuddies.net/sign-in'), 'GET', 'production')).toBeNull();
  });
});
