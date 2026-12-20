import { PGlite } from '@electric-sql/pglite';
import { readdir, readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  const migrations = (await readdir('prisma/migrations', { withFileTypes: true }))
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  for (const migration of migrations) {
    await db.exec(await readFile(`prisma/migrations/${migration}/migration.sql`, 'utf8'));
  }
}, 60_000);

afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await db.exec(`
    TRUNCATE "User" CASCADE;
    INSERT INTO "User" ("id", "email", "displayName", "clerkId", "approvedSocialAccountIds", "updatedAt") VALUES
      ('primary', 'primary@example.test', 'Primary', 'clerk-primary', ARRAY['google-primary'], now()),
      ('source', 'source@example.test', 'Source', 'clerk-source', ARRAY['facebook-source'], now()),
      ('other', 'other@example.test', 'Other', 'clerk-other', ARRAY[]::text[], now());
    INSERT INTO "AccountMergeIntent" ("tokenHash", "primaryUserId", "primaryClerkId", "primarySessionId", "expiresAt")
      VALUES ('intent', 'primary', 'clerk-primary', 'session-primary', now() + interval '10 minutes');
  `);
});

const merge = (source = 'source', clerk = 'clerk-source', token = 'intent') =>
  db.query('SELECT merge_buddies_profiles($1, $2, $3) AS id', [token, clerk, source]);
const mergeReviewed = (archive = false) =>
  db.query('SELECT merge_buddies_profiles_v2($1, $2, $3, $4) AS id', ['intent', 'clerk-source', 'source', archive]);

describe('verified profile merge transaction', () => {
  it('archives direct buddy links only with explicit consent and preserves their history', async () => {
    await db.exec(`
      INSERT INTO "Buddy" ("id", "userAId", "userBId") VALUES ('buddy-direct', 'primary', 'source');
      INSERT INTO "BuddyRequest" ("id", "senderId", "receiverId", "status", "message", "updatedAt")
        VALUES ('request-direct', 'source', 'primary', 'PENDING', 'Hello', now());
      INSERT INTO "Notification" ("id", "userId", "type", "routeKey", "href", "title", "buddyRequestId")
        VALUES ('notice', 'primary', 'BUDDY_REQUEST', 'request-direct', '/', 'Request', 'request-direct');
    `);
    await expect(mergeReviewed()).rejects.toThrow('MERGE_ARCHIVE_REQUIRED');
    expect((await mergeReviewed(true)).rows).toEqual([{ id: 'primary' }]);
    const records = (await db.query<{ sourceProfile: { archivedBuddyLinks: unknown[]; archivedBuddyRequests: unknown[] } }>(
      'SELECT "sourceProfile" FROM "AccountMergeRecord"'
    )).rows;
    expect(records[0].sourceProfile.archivedBuddyLinks).toHaveLength(1);
    expect(records[0].sourceProfile.archivedBuddyRequests).toHaveLength(1);
    expect((await db.query('SELECT "buddyRequestId" FROM "Notification"')).rows).toEqual([{ buddyRequestId: null }]);
  });

  it('reconciles matching third-party requests and retains notification links', async () => {
    await db.exec(`
      INSERT INTO "BuddyRequest" ("id", "senderId", "receiverId", "status", "updatedAt") VALUES
        ('request-p', 'primary', 'other', 'PENDING', now()), ('request-s', 'source', 'other', 'PENDING', now());
      INSERT INTO "Notification" ("id", "userId", "type", "routeKey", "href", "title", "buddyRequestId")
        VALUES ('notice', 'other', 'BUDDY_REQUEST', 'request-s', '/', 'Request', 'request-s');
    `);
    await mergeReviewed();
    expect((await db.query('SELECT "id" FROM "BuddyRequest"')).rows).toEqual([{ id: 'request-p' }]);
    expect((await db.query('SELECT "buddyRequestId" FROM "Notification"')).rows).toEqual([{ buddyRequestId: 'request-p' }]);
    const rows = (await db.query<{ requests: unknown[] }>(`SELECT "sourceProfile"->'archivedBuddyRequests' AS requests FROM "AccountMergeRecord"`)).rows;
    expect(rows[0].requests).toHaveLength(1);
  });

  it('rolls back differing request statuses and never removes a block', async () => {
    await db.exec(`
      INSERT INTO "BuddyRequest" ("id", "senderId", "receiverId", "status", "updatedAt") VALUES
        ('request-p', 'primary', 'other', 'ACCEPTED', now()), ('request-s', 'source', 'other', 'DECLINED', now());
      INSERT INTO "Buddy" ("id", "userAId", "userBId") VALUES ('buddy-direct', 'primary', 'source');
    `);
    await expect(mergeReviewed(true)).rejects.toThrow('MERGE_REQUEST_CONFLICT');
    expect((await db.query('SELECT "id" FROM "Buddy"')).rows).toEqual([{ id: 'buddy-direct' }]);
    await db.exec(`INSERT INTO "SocialBlock" ("id", "blockerId", "blockedId") VALUES ('block', 'source', 'primary')`);
    await expect(mergeReviewed(true)).rejects.toThrow('MERGE_BLOCK_CONFLICT');
    expect((await db.query('SELECT "id" FROM "SocialBlock"')).rows).toEqual([{ id: 'block' }]);
  });

  it('transfers content, preserves both logins and restrictive settings, and revokes access', async () => {
    await db.exec(`
      INSERT INTO "Dog" ("id", "ownerId", "name", "slug", "updatedAt") VALUES ('dog', 'source', 'Nutty', 'nutty', now());
      INSERT INTO "Conversation" ("id", "updatedAt") VALUES ('conversation', now());
      INSERT INTO "ConversationMember" ("id", "conversationId", "userId", "mutedAt")
        VALUES ('member-p', 'conversation', 'primary', NULL), ('member-s', 'conversation', 'source', now());
      INSERT INTO "SocialMessage" ("id", "conversationId", "senderId", "senderDogId", "body")
        VALUES ('message', 'conversation', 'source', 'dog', 'Hello');
      INSERT INTO "SocialPrivacy" ("userId", "allowMessages") VALUES ('primary', true), ('source', false);
      INSERT INTO "Buddy" ("id", "userAId", "userBId") VALUES ('buddy', 'other', 'source');
      INSERT INTO "PersonalAccessToken" ("id", "userId", "name", "tokenHash")
        VALUES ('pat-p', 'primary', 'Primary token', 'hash-p'), ('pat-s', 'source', 'Source token', 'hash-s');
      INSERT INTO "DogShareGrant" ("id", "dogId", "grantedById", "tokenHash", "expiresAt")
        VALUES ('share', 'dog', 'source', 'share-hash', now() + interval '1 day');
      INSERT INTO "ClerkLoginIdentity" ("clerkId", "userId", "approvedSocialAccountIds")
        VALUES ('clerk-source-alias', 'source', ARRAY['alias-google']);
    `);
    expect((await merge()).rows).toEqual([{ id: 'primary' }]);
    expect((await db.query('SELECT "ownerId" FROM "Dog"')).rows).toEqual([{ ownerId: 'primary' }]);
    expect((await db.query('SELECT "senderId", "senderDogId" FROM "SocialMessage"')).rows)
      .toEqual([{ senderId: 'primary', senderDogId: 'dog' }]);
    const members = (await db.query<{ userId: string; mutedAt: Date | null }>('SELECT "userId", "mutedAt" FROM "ConversationMember"')).rows;
    expect(members).toHaveLength(1);
    expect(members[0]).toMatchObject({ userId: 'primary', mutedAt: expect.any(Date) });
    expect((await db.query('SELECT "userId", "allowMessages" FROM "SocialPrivacy"')).rows)
      .toEqual([{ userId: 'primary', allowMessages: false }]);
    expect((await db.query('SELECT "userAId", "userBId" FROM "Buddy"')).rows)
      .toEqual([{ userAId: 'other', userBId: 'primary' }]);
    expect((await db.query('SELECT "clerkId", "userId", "approvedSocialAccountIds" FROM "ClerkLoginIdentity" ORDER BY "clerkId"')).rows)
      .toEqual([
        { clerkId: 'clerk-source', userId: 'primary', approvedSocialAccountIds: ['facebook-source'] },
        { clerkId: 'clerk-source-alias', userId: 'primary', approvedSocialAccountIds: ['alias-google'] }
      ]);
    const tokens = (await db.query<{ revokedAt: Date | null }>('SELECT "revokedAt" FROM "PersonalAccessToken"')).rows;
    expect(tokens).toHaveLength(2);
    expect(tokens.every((token) => token.revokedAt instanceof Date)).toBe(true);
    expect((await db.query<{ revokedAt: Date | null }>('SELECT "revokedAt" FROM "DogShareGrant"')).rows[0].revokedAt).toBeInstanceOf(Date);
    expect((await db.query('SELECT "id" FROM "User" WHERE "id" = $1', ['source'])).rows).toEqual([]);
    expect((await db.query<{ sessionsValidAfter: Date | null }>('SELECT "sessionsValidAfter" FROM "User" WHERE "id" = $1', ['primary'])).rows[0].sessionsValidAfter).toBeInstanceOf(Date);
    expect((await db.query('SELECT "sourceProfile"->>\'email\' AS email FROM "AccountMergeRecord"')).rows)
      .toEqual([{ email: 'source@example.test' }]);
    await expect(merge()).rejects.toThrow('MERGE_EXPIRED_OR_SAME');
  });

  it('rejects expired, same-profile and changed-profile requests', async () => {
    await expect(merge('other')).rejects.toThrow('MERGE_PROFILE_CHANGED');
    await expect(merge('primary', 'clerk-primary')).rejects.toThrow('MERGE_EXPIRED_OR_SAME');
    await db.exec(`UPDATE "AccountMergeIntent" SET "expiresAt" = now() - interval '1 second'`);
    await expect(merge()).rejects.toThrow('MERGE_EXPIRED_OR_SAME');
    expect((await db.query('SELECT "id" FROM "User" WHERE "id" = $1', ['source'])).rows).toHaveLength(1);
  });

  it('refuses privileged profiles and rolls back all changes on conflicting memberships', async () => {
    await db.exec(`UPDATE "User" SET "role" = 'ADMIN' WHERE "id" = 'source'`);
    await expect(merge()).rejects.toThrow('MERGE_PROFILE_CHANGED');
    await db.exec(`
      UPDATE "User" SET "role" = 'OWNER' WHERE "id" = 'source';
      INSERT INTO "Dog" ("id", "ownerId", "name", "slug", "updatedAt") VALUES ('dog', 'source', 'Nutty', 'nutty', now());
      INSERT INTO "DogCustodian" ("id", "dogId", "userId", "role", "updatedAt") VALUES
        ('c1', 'dog', 'primary', 'VIEWER', now()), ('c2', 'dog', 'source', 'OWNER', now());
      INSERT INTO "SocialPrivacy" ("userId", "allowMessages") VALUES ('primary', true), ('source', false);
    `);
    await expect(merge()).rejects.toThrow('MERGE_MEMBERSHIP_CONFLICT');
    expect((await db.query('SELECT "userId", "allowMessages" FROM "SocialPrivacy" ORDER BY "userId"')).rows)
      .toEqual([{ userId: 'primary', allowMessages: true }, { userId: 'source', allowMessages: false }]);
    expect((await db.query('SELECT "ownerId" FROM "Dog"')).rows).toEqual([{ ownerId: 'source' }]);
    expect((await db.query('SELECT * FROM "AccountMergeRecord"')).rows).toEqual([]);
  });

  it('fails closed for new user references and direct relationships', async () => {
    await db.exec('CREATE TABLE "FutureReference" ("userId" TEXT REFERENCES "User"("id") ON DELETE CASCADE)');
    try { await expect(merge()).rejects.toThrow('MERGE_UNKNOWN_REFERENCE'); }
    finally { await db.exec('DROP TABLE "FutureReference"'); }
    await db.exec(`INSERT INTO "SocialBlock" ("id", "blockerId", "blockedId") VALUES ('block', 'source', 'primary')`);
    await expect(merge()).rejects.toThrow('MERGE_RELATIONSHIP_CONFLICT');
    expect((await db.query('SELECT "id" FROM "User" WHERE "id" = $1', ['source'])).rows).toHaveLength(1);
  });
});

describe('reviewed membership reconciliation', () => {
  async function conflictingMemberships() {
    await db.exec(`
      INSERT INTO "Dog" ("id", "ownerId", "name", "slug", "updatedAt") VALUES ('dog', 'primary', 'Nutty', 'nutty', now());
      INSERT INTO "DogCustodian" ("id", "dogId", "userId", "role", "updatedAt") VALUES
        ('dc-p', 'dog', 'primary', 'OWNER', now()), ('dc-s', 'dog', 'source', 'VIEWER', now());
      INSERT INTO "Conversation" ("id", "title", "updatedAt") VALUES ('conversation', 'Walk chat', now());
      INSERT INTO "ConversationMember" ("id", "conversationId", "userId", "role") VALUES
        ('cm-p', 'conversation', 'primary', 'MEMBER'), ('cm-s', 'conversation', 'source', 'OWNER');
      INSERT INTO "SocialGroup" ("id", "ownerId", "name", "updatedAt") VALUES ('group', 'primary', 'Park group', now());
      INSERT INTO "SocialGroupMember" ("id", "groupId", "userId", "role") VALUES
        ('gm-p', 'group', 'primary', 'OWNER'), ('gm-s', 'group', 'source', 'MEMBER');
      INSERT INTO "SocialEvent" ("id", "hostId", "title", "startsAt", "updatedAt") VALUES
        ('event', 'other', 'Park walk', now(), now());
      INSERT INTO "SocialEventAttendee" ("id", "eventId", "userId", "status") VALUES
        ('ea-p', 'event', 'primary', 'GOING'), ('ea-s', 'event', 'source', 'DECLINED');
    `);
  }

  const choices = [
    { kind: 'dog', resourceId: 'dog', primaryValue: 'OWNER', sourceValue: 'VIEWER', value: 'OWNER' },
    { kind: 'conversation', resourceId: 'conversation', primaryValue: 'MEMBER', sourceValue: 'OWNER', value: 'OWNER' },
    { kind: 'group', resourceId: 'group', primaryValue: 'OWNER', sourceValue: 'MEMBER', value: 'OWNER' },
    { kind: 'event', resourceId: 'event', primaryValue: 'GOING', sourceValue: 'DECLINED', value: 'DECLINED' }
  ];
  const mergeMemberships = (decisions: unknown) =>
    db.query('SELECT merge_buddies_profiles_v3($1, $2, $3, $4, $5::jsonb) AS id',
      ['intent', 'clerk-source', 'source', false, JSON.stringify(decisions)]);

  it('previews each conflict and applies only the reviewed existing values', async () => {
    await conflictingMemberships();
    const preview = (await db.query<{ kind: string; reviewable: boolean }>(
      "SELECT * FROM preview_buddies_merge_memberships('primary', 'source') ORDER BY kind"
    )).rows;
    expect(preview.map((row) => row.kind)).toEqual(['conversation', 'dog', 'event', 'group']);
    expect(preview.every((row) => row.reviewable)).toBe(true);
    expect((await mergeMemberships(choices)).rows).toEqual([{ id: 'primary' }]);
    expect((await db.query('SELECT role::text AS role, "userId" FROM "DogCustodian"')).rows).toEqual([{ role: 'OWNER', userId: 'primary' }]);
    expect((await db.query('SELECT role, "userId" FROM "ConversationMember"')).rows).toEqual([{ role: 'OWNER', userId: 'primary' }]);
    expect((await db.query('SELECT role, "userId" FROM "SocialGroupMember"')).rows).toEqual([{ role: 'OWNER', userId: 'primary' }]);
    expect((await db.query('SELECT status, "userId" FROM "SocialEventAttendee"')).rows).toEqual([{ status: 'DECLINED', userId: 'primary' }]);
    const record = (await db.query<{ reviewed: unknown[] }>(`SELECT "sourceProfile"->'reviewedMemberships' AS reviewed FROM "AccountMergeRecord"`)).rows[0];
    expect(record.reviewed).toHaveLength(4);
    await expect(mergeMemberships(choices)).rejects.toThrow('MERGE_EXPIRED_OR_SAME');
  });

  it('rejects missing, duplicate, stale, or invented choices and rolls back earlier changes', async () => {
    await conflictingMemberships();
    await expect(mergeMemberships(choices.slice(0, 3))).rejects.toThrow('MERGE_MEMBERSHIP_CHANGED');
    await expect(mergeMemberships([...choices, choices[0]])).rejects.toThrow('MERGE_MEMBERSHIP_CHANGED');
    await expect(mergeMemberships(choices.map((c) => c.kind === 'event' ? { ...c, value: 'INVITED' } : c)))
      .rejects.toThrow('MERGE_MEMBERSHIP_CHANGED');
    await db.exec(`UPDATE "SocialEventAttendee" SET status = 'INTERESTED' WHERE id = 'ea-s'`);
    await expect(mergeMemberships(choices)).rejects.toThrow('MERGE_MEMBERSHIP_CHANGED');
    expect((await db.query('SELECT role FROM "ConversationMember" ORDER BY id')).rows)
      .toEqual([{ role: 'MEMBER' }, { role: 'OWNER' }]);
    expect((await db.query('SELECT id FROM "User" ORDER BY id')).rows)
      .toEqual([{ id: 'other' }, { id: 'primary' }, { id: 'source' }]);
    expect((await db.query('SELECT id FROM "AccountMergeRecord"')).rows).toEqual([]);
  });

  it('blocks unknown roles and rolls back membership updates if a later safety check fails', async () => {
    await conflictingMemberships();
    await db.exec(`UPDATE "SocialGroupMember" SET role = 'UNRECOGNIZED' WHERE id = 'gm-s'`);
    await expect(mergeMemberships(choices)).rejects.toThrow('MERGE_MEMBERSHIP_REVIEW');
    await db.exec(`
      UPDATE "SocialGroupMember" SET role = 'MEMBER' WHERE id = 'gm-s';
      INSERT INTO "SocialBlock" ("id", "blockerId", "blockedId") VALUES ('block', 'primary', 'source');
    `);
    await expect(mergeMemberships(choices)).rejects.toThrow('MERGE_BLOCK_CONFLICT');
    expect((await db.query('SELECT role FROM "ConversationMember" ORDER BY id')).rows)
      .toEqual([{ role: 'MEMBER' }, { role: 'OWNER' }]);
  });

  it('merges without membership choices when no conflicts exist', async () => {
    expect((await mergeMemberships([])).rows).toEqual([{ id: 'primary' }]);
  });
});
