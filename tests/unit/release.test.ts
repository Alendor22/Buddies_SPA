import { expect, it, vi } from 'vitest';
import { allowsChat, releaseDestination } from '../../src/lib/release';

it.each(['/dashboard/social#packs', '/dashboard/check-ins', '/dashboard/account/tokens', '/dashboard/lost-dog-matches/a/b'])('isolates %s', path => {
  expect(releaseDestination(path, true)).toBe('/dashboard');
  expect(releaseDestination(path, false)).toBeNull();
});

it.each(['/api/mcp', '/api/social/packs/suggestions', '/api/recognition/search', '/api/account/tokens/id', '/api/social-map/presence'])('blocks %s only on mobile', path => {
  expect(releaseDestination(path, true)).toBe('disabled');
  expect(releaseDestination(path, false)).toBeNull();
});

it.each(['/scanner', '/dogs/a/sighting', '/dashboard/lost/report', '/api/maps/config', '/api/social/moderation', '/api/social/privacy', '/account/social-login', '/data-deletion'])('retains %s', path => {
  expect(releaseDestination(path, true)).toBeNull();
});

it('redirects legacy map and recognition links to Explore', () => {
  for (const path of ['/map/', '/find-dog?photo=1']) expect(releaseDestination(path, true)).toBe('/dogs?view=lost');
});

it('restricts mobile chat to direct threads', () => {
  expect(allowsChat('DIRECT', true)).toBe(true);
  for (const kind of ['PACK', 'EVENT']) {
    expect(allowsChat(kind, true)).toBe(false);
    expect(allowsChat(kind, false)).toBe(true);
  }
});

it('scopes notification reads and updates to visible conversations', async () => {
  vi.resetModules();
  vi.doMock('@/lib/db', () => ({ prisma: { conversation: { findMany: async () => [{ id: 'direct' }] } } }));
  vi.doMock('@/lib/release', () => ({ iosRelease: true, restricted: ['/dashboard/social'] }));
  try {
    const { releaseNotifications } = await import('../../src/lib/releaseNotifications');
    expect(await releaseNotifications('owner')).toMatchObject({
      OR: [
        { NOT: { href: { startsWith: '/dashboard/messages?conversation=' } } },
        { href: { in: ['/dashboard/messages?conversation=direct'] } }
      ]
    });
  } finally {
    vi.doUnmock('@/lib/db');
    vi.doUnmock('@/lib/release');
    vi.resetModules();
  }
});
