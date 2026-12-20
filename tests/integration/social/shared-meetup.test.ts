import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonRequest } from '../../support/next-request';
const mocks = vi.hoisted(() => ({
  user: vi.fn(), rate: vi.fn(), event: vi.fn(), share: vi.fn(), attendee: vi.fn(),
  update: vi.fn(), notification: vi.fn(), publish: vi.fn(), sync: vi.fn()
}));
vi.mock('@/lib/auth', () => ({ getCurrentUser: mocks.user }));
vi.mock('@/lib/rateLimit', () => ({ rateLimit: mocks.rate }));
vi.mock('@/lib/db', () => ({ prisma: {
  socialEvent: { findFirst: mocks.event }, metaShare: { findFirst: mocks.share },
  $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback({
    socialEventAttendee: { createMany: mocks.attendee, updateMany: mocks.update },
    notification: { create: mocks.notification }
  })
} }));
vi.mock('@/lib/realtimeServer', () => ({ publishRealtime: mocks.publish }));
vi.mock('@/lib/social/repository', () => ({ addFeedItem: vi.fn(), createEvent: vi.fn(), listEvents: vi.fn(), syncEventConversation: mocks.sync }));
import { POST } from '@/app/api/social/events/route';
import { publicEventVisibility } from '@/lib/social/publicEvent';

const shareId = '123e4567-e89b-42d3-a456-426614174000';
beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ id: 'guest', displayName: 'Guest' });
  mocks.rate.mockResolvedValue({ allowed: true });
  mocks.event.mockResolvedValue({ id: 'event', title: 'Park meetup', hostId: 'host', startsAt: new Date(Date.now() + 3600000) });
  mocks.share.mockResolvedValue({ id: shareId });
  mocks.attendee.mockResolvedValue({ count: 1 });
  mocks.notification.mockResolvedValue({ id: 'notice', href: '/dashboard/social#events', title: 'New RSVP', body: 'Guest joined' });
  mocks.sync.mockResolvedValue('conversation');
});

describe('shared meetup RSVP', () => {
  it('records attribution only for a valid public event share', async () => {
    const response = await POST(jsonRequest('/api/social/events', { action: 'join', eventId: 'event', shareId }));
    expect(response.status).toBe(200);
    expect(mocks.event).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'event', ...publicEventVisibility } }));
    expect(mocks.share).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: shareId, ownerId: 'host', resourceId: 'event', resourceKind: 'event' }) }));
    expect(mocks.attendee).toHaveBeenCalledWith({ data: [{ eventId: 'event', userId: 'guest', status: 'GOING', referralShareId: shareId }], skipDuplicates: true });
    expect(mocks.notification).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 'host', title: 'New RSVP for Park meetup' }) });
    expect(mocks.publish).toHaveBeenCalledOnce();
  });
  it('does not duplicate notifications or change attribution on a repeated RSVP', async () => {
    mocks.attendee.mockResolvedValueOnce({ count: 0 });
    expect((await POST(jsonRequest('/api/social/events', { action: 'join', eventId: 'event', shareId }))).status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ where: { eventId: 'event', userId: 'guest' }, data: { status: 'GOING' } });
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.publish).not.toHaveBeenCalled();
  });
  it('rejects revoked or mismatched links before writing attendance', async () => {
    mocks.share.mockResolvedValue(null);
    const response = await POST(jsonRequest('/api/social/events', { action: 'join', eventId: 'event', shareId }));
    expect(response.status).toBe(404);
    expect(mocks.attendee).not.toHaveBeenCalled();
  });
  it('rejects private or past events', async () => {
    mocks.event.mockResolvedValueOnce(null);
    expect((await POST(jsonRequest('/api/social/events', { action: 'join', eventId: 'event', shareId }))).status).toBe(404);
    mocks.event.mockResolvedValueOnce({ id: 'event', startsAt: new Date(0) });
    expect((await POST(jsonRequest('/api/social/events', { action: 'join', eventId: 'event' }))).status).toBe(404);
    expect(mocks.attendee).not.toHaveBeenCalled();
  });
});
