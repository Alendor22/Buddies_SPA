import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), profile: vi.fn() }));
vi.mock('@clerk/nextjs/server', () => ({ auth: mocks.auth, currentUser: mocks.currentUser }));
vi.mock('@/lib/clerkProfiles', () => ({ findClerkProfile: mocks.profile }));
vi.mock('@/lib/db', () => ({ prisma: {} }));
import { hashMergeToken, newMergeToken, readMergeActor } from '@/lib/accountMerge';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ userId: 'clerk-1', sessionId: 'session-1' });
  mocks.currentUser.mockResolvedValue({
    primaryEmailAddressId: 'email-1',
    emailAddresses: [{ id: 'email-1', verification: { status: 'verified' } }],
    externalAccounts: [{ id: 'google-1', provider: 'google', verification: { status: 'verified' } }]
  });
  mocks.profile.mockResolvedValue({
    profile: { id: 'user-1', displayName: 'Owner', email: 'owner@example.test', role: 'OWNER' },
    approvedIds: ['google-1'], sessionValid: true
  });
});

describe('merge identity proof', () => {
  it('uses opaque, well-formed tokens and never accepts arbitrary cookie values', () => {
    const token = newMergeToken();
    expect(token).toHaveLength(43);
    expect(hashMergeToken(token)).toHaveLength(64);
    expect(hashMergeToken('short')).toBeNull();
    expect(hashMergeToken(undefined)).toBeNull();
    expect(hashMergeToken(token)).not.toBe(hashMergeToken(newMergeToken()));
  });

  it('requires an existing profile and verified email and rejects impersonation', async () => {
    mocks.auth.mockResolvedValueOnce({ userId: null });
    expect(await readMergeActor()).toEqual({ status: 'signed-out' });
    mocks.auth.mockResolvedValueOnce({ userId: 'clerk-1', sessionId: 'session-1', actor: { sub: 'admin' } });
    expect(await readMergeActor()).toEqual({ status: 'unavailable' });
    mocks.currentUser.mockResolvedValueOnce({ primaryEmailAddressId: 'e', emailAddresses: [{ id: 'e', verification: { status: 'unverified' } }] });
    expect(await readMergeActor()).toEqual({ status: 'unavailable' });
    mocks.profile.mockResolvedValueOnce(null);
    expect(await readMergeActor()).toEqual({ status: 'no-profile' });
  });

  it('rejects stale sessions, unapproved social logins and admin roles', async () => {
    const linked = await mocks.profile();
    mocks.profile.mockResolvedValueOnce({ ...linked, sessionValid: false });
    expect(await readMergeActor()).toEqual({ status: 'stale-session' });
    mocks.profile.mockResolvedValueOnce({ ...linked, approvedIds: [] });
    expect(await readMergeActor()).toEqual({ status: 'login-review' });
    mocks.profile.mockResolvedValueOnce({ ...linked, profile: { ...linked.profile, role: 'ADMIN' } });
    expect(await readMergeActor()).toEqual({ status: 'unavailable' });
    expect(await readMergeActor()).toMatchObject({ status: 'ready', userId: 'user-1', clerkId: 'clerk-1' });
  });
});
