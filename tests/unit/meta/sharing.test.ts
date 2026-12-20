import { beforeEach, describe, expect, it, vi } from 'vitest';
const db = vi.hoisted(() => ({
  metaShare: { create: vi.fn(), findFirst: vi.fn() },
  dog: { findFirst: vi.fn() }, walk: { findFirst: vi.fn() }, socialEvent: { findFirst: vi.fn() }
}));
vi.mock('@/lib/db', () => ({ prisma: db }));
import { createShare, getSharePreview, publicPhotoUrl } from '@/lib/meta/sharing';
import { publicEventVisibility } from '@/lib/social/publicEvent';

const id = '123e4567-e89b-42d3-a456-426614174000';
beforeEach(() => {
  vi.stubEnv('META_CORE_ENABLED', 'true');
  vi.stubEnv('META_SHARING_ENABLED', 'true');
  vi.stubEnv('META_APP_ORIGIN', 'https://app.test');
});

describe('public share previews', () => {
  it('requires ownership and stores a resource reference only with preview consent', async () => {
    db.dog.findFirst.mockResolvedValue({ name: 'Max' });
    db.metaShare.create.mockImplementation(({ data }) => Promise.resolve(data));
    await createShare('owner', 'profile', 'dog', true);
    expect(db.dog.findFirst).toHaveBeenCalledWith({ where: { id: 'dog', ownerId: 'owner' }, select: { name: true } });
    expect(db.metaShare.create).toHaveBeenCalledWith({ data: expect.objectContaining({ resourceKind: 'profile', resourceId: 'dog' }) });
    await createShare('owner', 'profile', 'dog');
    expect(db.metaShare.create.mock.calls[1][0].data).not.toHaveProperty('resourceId');
  });
  it('never shares a private or non-owned event', async () => {
    db.socialEvent.findFirst.mockResolvedValue(null);
    await expect(createShare('owner', 'event', 'event', true)).rejects.toThrow('Public event not found');
    expect(db.socialEvent.findFirst).toHaveBeenCalledWith({ where: { id: 'event', hostId: 'owner', ...publicEventVisibility }, select: { title: true } });
    expect(db.metaShare.create).not.toHaveBeenCalled();
  });
  it('rechecks public visibility when a link is opened', async () => {
    db.metaShare.findFirst.mockResolvedValue({ ownerId: 'owner', title: 'Old title', resourceKind: 'event', resourceId: 'event' });
    db.socialEvent.findFirst.mockResolvedValue(null);
    expect(await getSharePreview(id)).toBeNull();
    expect(db.socialEvent.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'event', hostId: 'owner', ...publicEventVisibility } }));
  });
  it('returns only approved preview fields and retains title-only legacy links', async () => {
    db.metaShare.findFirst.mockResolvedValueOnce({ ownerId: 'owner', title: 'Old', resourceKind: 'profile', resourceId: 'dog' })
      .mockResolvedValueOnce({ ownerId: 'owner', title: 'Legacy', resourceKind: null, resourceId: null });
    db.dog.findFirst.mockResolvedValue({ name: 'Max', photoUrl: 'https://images.test/max.png' });
    expect(await getSharePreview(id)).toEqual({
      kind: 'profile', title: 'Meet Max on Buddies', photoUrl: 'https://images.test/max.png', startsAt: null, locationName: null, eventId: null, upcoming: false
    });
    expect(await getSharePreview(id)).toMatchObject({ kind: 'summary', title: 'Legacy' });
  });
  it('rejects malformed or expired links and unsafe image URLs', async () => {
    expect(await getSharePreview('bad')).toBeNull();
    db.metaShare.findFirst.mockResolvedValue(null);
    expect(await getSharePreview(id)).toBeNull();
    expect(publicPhotoUrl('javascript:alert(1)')).toBeNull();
    expect(publicPhotoUrl('https://user:pass@images.test/a')).toBeNull();
  });
});
