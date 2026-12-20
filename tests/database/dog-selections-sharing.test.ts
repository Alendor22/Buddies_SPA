import { afterAll, expect, it } from 'vitest';
import { publicEventVisibility } from '@/lib/social/publicEvent';
import { createTestPrismaClient } from '../support/test-database';
import { uniqueTestId } from '../support/unique';

const db = createTestPrismaClient();
afterAll(() => db.$disconnect());

it('persists mixed breeds and attributes public RSVPs while excluding private groups and packs', async () => {
  const owner = await db.user.create({ data: { email: uniqueTestId('host') + '@example.test', displayName: 'Host' } });
  const guest = await db.user.create({ data: { email: uniqueTestId('guest') + '@example.test', displayName: 'Guest' } });
  try {
    const dog = await db.dog.create({ data: {
      ownerId: owner.id, name: 'Max', slug: uniqueTestId('max'),
      breed: 'Pug / Beagle', breeds: ['Pug', 'Beagle'], birthDate: new Date('2023-01-01T12:00:00Z'), birthDateEstimated: true
    } });
    expect(await db.dog.findUnique({ where: { id: dog.id } })).toMatchObject({ breeds: ['Pug', 'Beagle'], birthDateEstimated: true });
    const group = await db.socialGroup.create({ data: { ownerId: owner.id, name: 'Private group', visibility: 'PRIVATE' } });
    const pack = await db.dogPack.create({ data: { ownerId: owner.id, name: 'Private pack', visibility: 'PRIVATE' } });
    const startsAt = new Date(Date.now() + 86400000);
    const publicEvent = await db.socialEvent.create({ data: { hostId: owner.id, title: 'Public walk', startsAt } });
    const groupEvent = await db.socialEvent.create({ data: { hostId: owner.id, title: 'Group walk', groupId: group.id, startsAt } });
    const packEvent = await db.socialEvent.create({ data: { hostId: owner.id, title: 'Pack walk', packId: pack.id, startsAt } });
    const visible = await db.socialEvent.findMany({ where: { hostId: owner.id, ...publicEventVisibility }, select: { id: true } });
    expect(visible.map(event => event.id)).toEqual([publicEvent.id]);
    expect(visible.map(event => event.id)).not.toContain(groupEvent.id);
    expect(visible.map(event => event.id)).not.toContain(packEvent.id);
    const share = await db.metaShare.create({ data: { id: crypto.randomUUID(), ownerId: owner.id, title: 'Public walk', resourceKind: 'event', resourceId: publicEvent.id, expiresAt: new Date(Date.now() + 60000) } });
    await db.socialEventAttendee.create({ data: { eventId: publicEvent.id, userId: guest.id, referralShareId: share.id } });
    expect(await db.socialEventAttendee.count({ where: { referralShareId: share.id } })).toBe(1);
    await db.metaShare.delete({ where: { id: share.id } });
    expect(await db.socialEventAttendee.count({ where: { referralShareId: share.id } })).toBe(1);
  } finally {
    await db.user.deleteMany({ where: { id: { in: [owner.id, guest.id] } } });
  }
});
