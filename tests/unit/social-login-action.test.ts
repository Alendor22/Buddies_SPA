import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), review: vi.fn(), updateMany: vi.fn(), updateAlias: vi.fn(), revalidate: vi.fn(), stepUp: vi.fn(), deleteLogin: vi.fn(), create: vi.fn()
}));
vi.mock('@clerk/nextjs/server', () => ({ auth: mocks.auth, reverificationError: mocks.stepUp, clerkClient: async () => ({ users: { deleteUserExternalAccount: mocks.deleteLogin } }) }));
vi.mock('@/lib/socialLoginReview', () => ({ readSocialLoginReview: mocks.review }));
vi.mock('@/lib/db', () => ({ prisma: {
  user: { updateMany: mocks.updateMany, create: mocks.create },
  clerkLoginIdentity: { updateMany: mocks.updateAlias }
} }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));
import { confirmSocialLogin, createSocialProfile, removeUnconfirmedSocialLogins } from '@/app/account/social-login/actions';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ userId: 'clerk-1', has: () => true });
  mocks.review.mockResolvedValue({
    userId: 'clerk-1', conflict: false,
    approvedIds: ['google-1'],
    profile: { id: 'user-1', clerkId: 'clerk-1', approvedSocialAccountIds: ['google-1'] },
    pending: [{ id: 'facebook-1', provider: 'facebook' }]
  });
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

describe('social login confirmation', () => {
  it('creates a new social profile only after the user chooses it', async () => {
    mocks.review.mockResolvedValueOnce({
      userId: 'clerk-new', email: 'new@example.test', displayName: 'New Owner', avatarUrl: null,
      profile: null, accounts: [{ id: 'google-1', provider: 'google' }]
    });
    expect(await createSocialProfile(['google-1'])).toEqual({ ok: true });
    expect(mocks.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      clerkId: 'clerk-new', email: 'new@example.test', approvedSocialAccountIds: ['google-1']
    }) });
    expect(await createSocialProfile(['facebook-1'])).toMatchObject({ ok: false });
  });

  it('approves only the reviewed identities on the existing profile', async () => {
    expect(await confirmSocialLogin(['facebook-1'])).toEqual({ ok: true });
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-1', clerkId: 'clerk-1', approvedSocialAccountIds: { equals: ['google-1'] } },
      data: { clerkId: 'clerk-1', approvedSocialAccountIds: { set: ['google-1', 'facebook-1'] } }
    });
  });

  it('requires recent verification and rejects changed or conflicting connections', async () => {
    mocks.auth.mockResolvedValueOnce({ userId: 'clerk-1', has: () => false });
    mocks.stepUp.mockReturnValue({ stepUp: true });
    expect(await confirmSocialLogin(['facebook-1'])).toEqual({ stepUp: true });
    expect(await confirmSocialLogin(['different'])).toMatchObject({ ok: false });
    mocks.review.mockResolvedValueOnce({ conflict: true, profile: { id: 'other' } });
    expect(await confirmSocialLogin(['facebook-1'])).toMatchObject({ ok: false });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('updates the active alias approvals without changing the primary identity', async () => {
    mocks.review.mockResolvedValueOnce({
      userId: 'clerk-alias', conflict: false, isAlias: true, approvedIds: ['google-1'],
      profile: { id: 'user-1', clerkId: 'clerk-primary' },
      pending: [{ id: 'facebook-1', provider: 'facebook' }]
    });
    mocks.updateAlias.mockResolvedValueOnce({ count: 1 });
    expect(await confirmSocialLogin(['facebook-1'])).toEqual({ ok: true });
    expect(mocks.updateAlias).toHaveBeenCalledWith({
      where: { clerkId: 'clerk-alias', userId: 'user-1', approvedSocialAccountIds: { equals: ['google-1'] } },
      data: { approvedSocialAccountIds: { set: ['google-1', 'facebook-1'] } }
    });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('removes only unconfirmed logins when another sign-in remains', async () => {
    mocks.review.mockResolvedValueOnce({
      userId: 'clerk-1', conflict: false, canRemovePending: true,
      profile: { id: 'user-1', clerkId: 'clerk-1', approvedSocialAccountIds: ['google-1'] },
      pending: [{ id: 'facebook-1', provider: 'facebook' }]
    });
    expect(await removeUnconfirmedSocialLogins(['facebook-1'])).toEqual({ ok: true });
    expect(mocks.deleteLogin).toHaveBeenCalledExactlyOnceWith({ userId: 'clerk-1', externalAccountId: 'facebook-1' });
  });

  it('does not remove the only sign-in or a changed connection', async () => {
    expect(await removeUnconfirmedSocialLogins(['facebook-1'])).toMatchObject({ ok: false });
    mocks.review.mockResolvedValueOnce({
      userId: 'clerk-1', conflict: false, canRemovePending: true,
      profile: { id: 'user-1', clerkId: 'clerk-1', approvedSocialAccountIds: ['google-1'] },
      pending: [{ id: 'facebook-1', provider: 'facebook' }]
    });
    expect(await removeUnconfirmedSocialLogins(['google-1'])).toMatchObject({ ok: false });
    expect(mocks.deleteLogin).not.toHaveBeenCalled();
  });

  it('links a legacy profile only if it is still unclaimed', async () => {
    mocks.review.mockResolvedValueOnce({
      userId: 'clerk-1', conflict: false,
      approvedIds: [],
      profile: { id: 'legacy', clerkId: null, approvedSocialAccountIds: [] },
      pending: [{ id: 'google-1', provider: 'google' }]
    });
    mocks.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await confirmSocialLogin(['google-1'])).toMatchObject({ ok: false });
    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'legacy', clerkId: null, approvedSocialAccountIds: { equals: [] } }
    }));
  });
});
