import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ aliases: vi.fn(), primary: vi.fn(), users: vi.fn() }));
vi.mock('@/lib/db', () => ({ prisma: {
  clerkLoginIdentity: { findMany: mocks.aliases }, user: { findUnique: mocks.primary }
} }));
vi.mock('@clerk/nextjs/server', () => ({
  clerkClient: async () => ({ users: { getUserList: mocks.users } })
}));
import { readOtherLinkedLogins } from '@/lib/linkedSocialLogins';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.aliases.mockResolvedValue([{ clerkId: 'alias', approvedSocialAccountIds: ['facebook'] }]);
  mocks.primary.mockResolvedValue({ approvedSocialAccountIds: ['google'] });
});

describe('linked login display', () => {
  it('shows only verified, approved accounts from the other identities', async () => {
    mocks.users.mockResolvedValue({ data: [{
      id: 'alias', externalAccounts: [
        { id: 'facebook', provider: 'facebook', verification: { status: 'verified' } },
        { id: 'unapproved', provider: 'google', verification: { status: 'verified' } }
      ]
    }] });
    expect(await readOtherLinkedLogins('user', 'primary', 'primary')).toEqual({
      accounts: [{ id: 'facebook', provider: 'facebook' }], count: 1, available: true
    });
    expect(mocks.users).toHaveBeenCalledWith({ userId: ['alias'], limit: 100 });
  });

  it('includes the primary identity when the active login is an alias', async () => {
    mocks.users.mockResolvedValue({ data: [{
      id: 'primary', externalAccounts: [{ id: 'google', provider: 'google', verification: { status: 'verified' } }]
    }] });
    expect(await readOtherLinkedLogins('user', 'primary', 'alias')).toMatchObject({
      accounts: [{ id: 'google', provider: 'google' }], count: 1, available: true
    });
  });

  it('hides connection options if Clerk cannot verify the other identities', async () => {
    mocks.users.mockRejectedValue(new Error('unavailable'));
    expect(await readOtherLinkedLogins('user', 'primary', 'primary')).toEqual({
      accounts: [], count: 1, available: false
    });
  });
});
