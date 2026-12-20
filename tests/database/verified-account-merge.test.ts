import { afterAll, expect, it } from 'vitest';
import { createTestPrismaClient } from '../support/test-database';
import { uniqueTestId } from '../support/unique';

const db = createTestPrismaClient();
afterAll(() => db.$disconnect());

it('reconciles verified profiles through the PostgreSQL Prisma adapter', async () => {
  const primary = await db.user.create({ data: {
    email: uniqueTestId('primary') + '@example.test', displayName: 'Primary', clerkId: uniqueTestId('clerk-primary')
  } });
  const source = await db.user.create({ data: {
    email: uniqueTestId('source') + '@example.test', displayName: 'Source', clerkId: uniqueTestId('clerk-source')
  } });
  const token = uniqueTestId('intent');
  try {
    await db.accountMergeIntent.create({ data: {
      tokenHash: token, primaryUserId: primary.id, primaryClerkId: primary.clerkId!,
      primarySessionId: 'test-session', expiresAt: new Date(Date.now() + 600_000)
    } });
    const dog = await db.dog.create({ data: { ownerId: source.id, name: 'Nutty', slug: uniqueTestId('nutty') } });
    await db.buddyRequest.create({ data: { senderId: source.id, receiverId: primary.id } });
    const merge = (archive: boolean) => db.$queryRaw<Array<{ userId: string }>>`
      SELECT merge_buddies_profiles_v2(${token}, ${source.clerkId!}, ${source.id}, ${archive}) AS "userId"
    `;

    await expect(merge(false)).rejects.toThrow('MERGE_ARCHIVE_REQUIRED');
    expect(await db.dog.findUnique({ where: { id: dog.id }, select: { ownerId: true } })).toEqual({ ownerId: source.id });
    expect(await merge(true)).toEqual([{ userId: primary.id }]);
    expect(await db.dog.findUnique({ where: { id: dog.id }, select: { ownerId: true } })).toEqual({ ownerId: primary.id });
    expect(await db.clerkLoginIdentity.findUnique({ where: { clerkId: source.clerkId! }, select: { userId: true } }))
      .toEqual({ userId: primary.id });
    const history = await db.accountMergeRecord.findUnique({ where: { sourceUserId: source.id } });
    expect(history?.sourceProfile).toMatchObject({ archivedBuddyRequests: [expect.objectContaining({ senderId: source.id })] });
  } finally {
    await db.user.deleteMany({ where: { id: { in: [primary.id, source.id] } } });
  }
});
