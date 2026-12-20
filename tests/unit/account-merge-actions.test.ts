import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), stepUp: vi.fn(), actor: vi.fn(), intent: vi.fn(), query: vi.fn(),
  create: vi.fn(), deleteMany: vi.fn(), get: vi.fn(), set: vi.fn(), delete: vi.fn(), revalidate: vi.fn()
}));
vi.mock('@clerk/nextjs/server', () => ({ auth: mocks.auth, reverificationError: mocks.stepUp }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: mocks.get, set: mocks.set, delete: mocks.delete }) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));
vi.mock('@/lib/db', () => ({
  prisma: { accountMergeIntent: { create: mocks.create, deleteMany: mocks.deleteMany }, $queryRaw: mocks.query }
}));
vi.mock('@/lib/accountMerge', async () => ({
  MERGE_COOKIE: 'merge-cookie', MERGE_LIFETIME_MS: 600_000,
  hashMergeToken: (token?: string) => token ? 'hashed-' + token : null,
  newMergeToken: () => 'random-token', mergeCookieOptions: () => ({ httpOnly: true }),
  readMergeActor: mocks.actor, readMergeIntent: mocks.intent
}));

import { cancelAccountMerge, completeAccountMerge, startAccountMerge } from '@/app/account/merge/actions';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ userId: 'clerk-source', sessionId: 'session-source', has: () => true });
  mocks.actor.mockResolvedValue({ status: 'ready', userId: 'source', clerkId: 'clerk-source', sessionId: 'session-source' });
  mocks.intent.mockResolvedValue({ tokenHash: 'hash', primaryUserId: 'primary', primaryClerkId: 'clerk-primary' });
});

describe('verified merge actions', () => {
  it('requires an authenticated, recently verified, non-impersonated first profile', async () => {
    mocks.auth.mockResolvedValueOnce({ userId: null });
    expect(await startAccountMerge()).toMatchObject({ ok: false });
    mocks.auth.mockResolvedValueOnce({ userId: 'u', sessionId: 's', actor: { sub: 'impersonator' } });
    expect(await startAccountMerge()).toMatchObject({ ok: false });
    mocks.auth.mockResolvedValueOnce({ userId: 'u', sessionId: 's', has: () => false });
    mocks.stepUp.mockReturnValueOnce({ stepUp: true });
    expect(await startAccountMerge()).toEqual({ stepUp: true });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('creates a short-lived intent bound to the verified first profile and sets an opaque cookie', async () => {
    expect(await startAccountMerge()).toEqual({ ok: true });
    expect(mocks.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      tokenHash: 'hashed-random-token', primaryUserId: 'source',
      primaryClerkId: 'clerk-source', primarySessionId: 'session-source', expiresAt: expect.any(Date)
    }) });
    expect(mocks.set).toHaveBeenCalledWith('merge-cookie', 'random-token', { httpOnly: true });
  });

  it('requires a distinct, verified second identity and the same previewed profile', async () => {
    mocks.auth.mockResolvedValueOnce({ userId: 'clerk-source', sessionId: 's', has: () => false });
    mocks.stepUp.mockReturnValueOnce({ stepUp: true });
    expect(await completeAccountMerge('source', 'clerk-source')).toEqual({ stepUp: true });
    mocks.intent.mockResolvedValueOnce(null);
    expect(await completeAccountMerge('source', 'clerk-source')).toMatchObject({ ok: false });
    expect(await completeAccountMerge('other', 'clerk-source')).toMatchObject({ ok: false });
    expect(await completeAccountMerge('source', 'clerk-other')).toMatchObject({ ok: false });
    mocks.actor.mockResolvedValueOnce({ status: 'ready', userId: 'primary', clerkId: 'clerk-source' });
    expect(await completeAccountMerge('primary', 'clerk-source')).toMatchObject({ ok: false });
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('merges only after both proofs and clears the cookie on success', async () => {
    expect(await completeAccountMerge('source', 'clerk-source')).toEqual({ ok: true });
    expect(mocks.query).toHaveBeenCalledOnce();
    expect(mocks.query.mock.calls[0].slice(1)).toEqual(['hash', 'clerk-source', 'source', false, '[]']);
    expect(mocks.delete).toHaveBeenCalledWith('merge-cookie');
    expect(mocks.revalidate).toHaveBeenCalledWith('/dashboard', 'layout');
  });

  it('keeps the intent and hides database details if the transaction fails', async () => {
    mocks.query.mockRejectedValueOnce(new Error('MERGE_MEMBERSHIP_CONFLICT private detail'));
    const result = await completeAccountMerge('source', 'clerk-source');
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('No changes were made') });
    expect(JSON.stringify(result)).not.toContain('private detail');
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it('returns specific safe guidance for blocks and conflicting requests', async () => {
    mocks.query.mockRejectedValueOnce(new Error('MERGE_BLOCK_CONFLICT private detail'));
    expect(await completeAccountMerge('source', 'clerk-source', true))
      .toMatchObject({ ok: false, error: expect.stringContaining('safety review') });
    expect(mocks.query.mock.calls[0].slice(1)).toEqual(['hash', 'clerk-source', 'source', true, '[]']);
    mocks.query.mockRejectedValueOnce(new Error('MERGE_REQUEST_CONFLICT private detail'));
    const result = await completeAccountMerge('source', 'clerk-source');
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('different statuses') });
    expect(JSON.stringify(result)).not.toContain('private detail');
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it('validates membership choices and passes them to the transaction', async () => {
    const choice = { kind: 'event' as const, resourceId: 'event', primaryValue: 'GOING', sourceValue: 'DECLINED', value: 'DECLINED' };
    expect(await completeAccountMerge('source', 'clerk-source', false, [choice])).toEqual({ ok: true });
    expect(mocks.query.mock.calls[0].slice(1)).toEqual(['hash', 'clerk-source', 'source', false, JSON.stringify([choice])]);
    mocks.query.mockClear();
    expect(await completeAccountMerge('source', 'clerk-source', false, [{ ...choice, value: '' }]))
      .toMatchObject({ ok: false, error: expect.stringContaining('Refresh the preview') });
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('asks the user to check history when the database outcome is uncertain', async () => {
    mocks.query.mockRejectedValueOnce(new Error('Connection lost'));
    expect(await completeAccountMerge('source', 'clerk-source'))
      .toMatchObject({ ok: false, error: expect.stringContaining('Check Profile merge history') });
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it('cancels the browser-bound intent', async () => {
    mocks.get.mockReturnValue({ value: 'token' });
    expect(await cancelAccountMerge()).toEqual({ ok: true });
    expect(mocks.deleteMany).toHaveBeenCalledWith({ where: { tokenHash: 'hashed-token' } });
    expect(mocks.delete).toHaveBeenCalledWith('merge-cookie');
  });
});
