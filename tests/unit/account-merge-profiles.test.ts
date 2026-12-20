import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: vi.fn(), alias: vi.fn(), session: vi.fn()
}));
vi.mock('@/lib/db', () => ({
  prisma: { user: { findUnique: mocks.user }, clerkLoginIdentity: { findUnique: mocks.alias } }
}));
vi.mock('@clerk/nextjs/server', () => ({
  clerkClient: async () => ({ sessions: { getSession: mocks.session } })
}));
import { findClerkProfile } from '@/lib/clerkProfiles';

const profile = {
  id: 'primary', email: 'primary@example.test', displayName: 'Primary', role: 'OWNER',
  clerkId: 'clerk-primary', approvedSocialAccountIds: ['google'], sessionsValidAfter: null as Date | null
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue(null);
  mocks.alias.mockResolvedValue({ user: profile, approvedSocialAccountIds: ['facebook'] });
});

describe('merged Clerk identity resolution', () => {
  it('resolves aliases to the canonical profile with separate login approvals', async () => {
    expect(await findClerkProfile('clerk-source', 'session')).toMatchObject({
      profile: { id: 'primary' }, approvedIds: ['facebook'], isAlias: true, sessionValid: true
    });
    expect(mocks.session).not.toHaveBeenCalled();
  });

  it('rejects sessions created before the merge and accepts a new session for the same identity', async () => {
    const cutoff = new Date('2026-12-20T12:00:00Z');
    mocks.alias.mockResolvedValue({ user: { ...profile, sessionsValidAfter: cutoff }, approvedSocialAccountIds: ['facebook'] });
    mocks.session.mockResolvedValueOnce({ userId: 'clerk-source', status: 'active', createdAt: cutoff.getTime() - 1 });
    expect(await findClerkProfile('clerk-source', 'old')).toMatchObject({ sessionValid: false });
    mocks.session.mockResolvedValueOnce({ userId: 'clerk-source', status: 'active', createdAt: cutoff.getTime() + 1 });
    expect(await findClerkProfile('clerk-source', 'new')).toMatchObject({ sessionValid: true });
  });

  it('fails closed if the session is missing, revoked, belongs to another user, or Clerk fails', async () => {
    mocks.alias.mockResolvedValue({ user: { ...profile, sessionsValidAfter: new Date(1000) }, approvedSocialAccountIds: [] });
    expect(await findClerkProfile('clerk-source')).toMatchObject({ sessionValid: false });
    mocks.session.mockResolvedValueOnce({ userId: 'clerk-source', status: 'revoked', createdAt: 2000 });
    expect(await findClerkProfile('clerk-source', 'revoked')).toMatchObject({ sessionValid: false });
    mocks.session.mockResolvedValueOnce({ userId: 'other', status: 'active', createdAt: 2000 });
    expect(await findClerkProfile('clerk-source', 'wrong')).toMatchObject({ sessionValid: false });
    mocks.session.mockRejectedValueOnce(new Error('Clerk unavailable'));
    expect(await findClerkProfile('clerk-source', 'unknown')).toMatchObject({ sessionValid: false });
  });
});
