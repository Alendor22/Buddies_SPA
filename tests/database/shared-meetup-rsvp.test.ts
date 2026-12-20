import { afterAll, expect, it, vi } from 'vitest';
import { createTestPrismaClient } from '../support/test-database';
import { uniqueTestId } from '../support/unique';
import { jsonRequest } from '../support/next-request';

const db = createTestPrismaClient();
afterAll(() => db.$disconnect());

it('creates one host notification for concurrent shared meetup RSVPs', async () => {
  const host = await db.user.create({ data: { email: uniqueTestId('host') + '@example.test', displayName: 'Host' } });
  const guest = await db.user.create({ data: { email: uniqueTestId('guest') + '@example.test', displayName: 'Guest' } });
  try {
    const event = await db.socialEvent.create({ data: { hostId: host.id, title: 'Park meetup', startsAt: new Date(Date.now() + 86400000) } });
    const share = await db.metaShare.create({ data: {
      id: crypto.randomUUID(), ownerId: host.id, title: event.title,
      resourceKind: 'event', resourceId: event.id, expiresAt: new Date(Date.now() + 60000)
    } });
    vi.doMock('@/lib/db', () => ({ prisma: db }));
    vi.doMock('@/lib/auth', () => ({ getCurrentUser: async () => guest }));
    vi.doMock('@/lib/rateLimit', () => ({ rateLimit: async () => ({ allowed: true }) }));
    vi.doMock('@/lib/realtimeServer', () => ({ publishRealtime: async () => true }));
    vi.doMock('@/lib/social/repository', () => ({
      addFeedItem: vi.fn(), createEvent: vi.fn(), listEvents: vi.fn(), syncEventConversation: async () => 'conversation'
    }));
    const { POST } = await import('@/app/api/social/events/route');
    const request = () => jsonRequest('/api/social/events', { action: 'join', eventId: event.id, shareId: share.id });
    const responses = await Promise.all([POST(request()), POST(request())]);
    expect(responses.map(response => response.status)).toEqual([200, 200]);
    expect(await db.socialEventAttendee.count({ where: { eventId: event.id, userId: guest.id, referralShareId: share.id } })).toBe(1);
    expect(await db.notification.count({ where: { userId: host.id, routeKey: `meetup:${event.id}` } })).toBe(1);
  } finally {
    await db.user.deleteMany({ where: { id: { in: [host.id, guest.id] } } });
  }
});
