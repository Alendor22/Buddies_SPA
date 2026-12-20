-- Additional Clerk identities are linked only after both profiles are verified.
ALTER TABLE "User" ADD COLUMN "sessionsValidAfter" TIMESTAMP(3);

CREATE TABLE "ClerkLoginIdentity" (
  "clerkId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "approvedSocialAccountIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClerkLoginIdentity_pkey" PRIMARY KEY ("clerkId"),
  CONSTRAINT "ClerkLoginIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ClerkLoginIdentity_userId_idx" ON "ClerkLoginIdentity"("userId");

CREATE TABLE "AccountMergeIntent" (
  "tokenHash" TEXT NOT NULL,
  "primaryUserId" TEXT NOT NULL,
  "primaryClerkId" TEXT NOT NULL,
  "primarySessionId" TEXT NOT NULL,
  "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  CONSTRAINT "AccountMergeIntent_pkey" PRIMARY KEY ("tokenHash"),
  CONSTRAINT "AccountMergeIntent_primaryUserId_fkey" FOREIGN KEY ("primaryUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AccountMergeIntent_primaryUserId_expiresAt_idx" ON "AccountMergeIntent"("primaryUserId", "expiresAt");

CREATE TABLE "AccountMergeRecord" (
  "id" TEXT NOT NULL,
  "primaryUserId" TEXT NOT NULL,
  "sourceUserId" TEXT NOT NULL,
  "primaryClerkId" TEXT NOT NULL,
  "secondaryClerkId" TEXT NOT NULL,
  "sourceProfile" JSONB NOT NULL,
  "verifiedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AccountMergeRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AccountMergeRecord_primaryUserId_fkey" FOREIGN KEY ("primaryUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AccountMergeRecord_sourceUserId_key" ON "AccountMergeRecord"("sourceUserId");
CREATE INDEX "AccountMergeRecord_primaryUserId_createdAt_idx" ON "AccountMergeRecord"("primaryUserId", "createdAt");

-- Runs inside the caller's transaction. The caller supplies a verified Clerk
-- subject and a hash of the browser's single-use intent cookie.
CREATE FUNCTION merge_buddies_profiles(intent_hash TEXT, secondary_clerk TEXT, expected_source TEXT)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
  intent "AccountMergeIntent"%ROWTYPE;
  source_id TEXT;
  target_id TEXT;
  source_user "User"%ROWTYPE;
  target_user "User"%ROWTYPE;
  fk RECORD;
  merged_at TIMESTAMP(3) := timezone('UTC', clock_timestamp());
BEGIN
  SELECT * INTO intent FROM "AccountMergeIntent" WHERE "tokenHash" = intent_hash FOR UPDATE;
  IF NOT FOUND OR intent."consumedAt" IS NOT NULL OR intent."expiresAt" <= timezone('UTC', clock_timestamp())
     OR intent."primaryClerkId" = secondary_clerk THEN
    RAISE EXCEPTION 'MERGE_EXPIRED_OR_SAME';
  END IF;

  SELECT COALESCE((SELECT "id" FROM "User" WHERE "clerkId" = intent."primaryClerkId"),
                  (SELECT "userId" FROM "ClerkLoginIdentity" WHERE "clerkId" = intent."primaryClerkId"))
    INTO target_id;
  SELECT COALESCE((SELECT "id" FROM "User" WHERE "clerkId" = secondary_clerk),
                  (SELECT "userId" FROM "ClerkLoginIdentity" WHERE "clerkId" = secondary_clerk))
    INTO source_id;
  IF target_id IS NULL OR source_id IS NULL OR target_id <> intent."primaryUserId"
     OR source_id <> expected_source OR source_id = target_id THEN
    RAISE EXCEPTION 'MERGE_PROFILE_CHANGED';
  END IF;

  -- Lock in a stable order. Deleting the source at the end also prevents
  -- concurrent writes from attaching new records to the old user ID.
  PERFORM 1 FROM "User" WHERE "id" IN (target_id, source_id) ORDER BY "id" FOR UPDATE;
  SELECT * INTO target_user FROM "User" WHERE "id" = target_id;
  SELECT * INTO source_user FROM "User" WHERE "id" = source_id;
  IF target_user."id" IS NULL OR source_user."id" IS NULL
     OR target_user."role"::text NOT IN ('OWNER', 'WALKER') OR source_user."role" IS DISTINCT FROM target_user."role"
     OR source_user."clerkId" IS NULL OR target_user."clerkId" IS NULL
     OR COALESCE((SELECT "id" FROM "User" WHERE "clerkId" = intent."primaryClerkId"),
                 (SELECT "userId" FROM "ClerkLoginIdentity" WHERE "clerkId" = intent."primaryClerkId")) IS DISTINCT FROM target_id
     OR COALESCE((SELECT "id" FROM "User" WHERE "clerkId" = secondary_clerk),
                 (SELECT "userId" FROM "ClerkLoginIdentity" WHERE "clerkId" = secondary_clerk)) IS DISTINCT FROM source_id THEN
    RAISE EXCEPTION 'MERGE_PROFILE_CHANGED';
  END IF;

  -- Preserve the more restrictive privacy and notification settings.
  UPDATE "SocialPrivacy" t SET
    "discoverable" = t."discoverable" AND s."discoverable",
    "showCity" = t."showCity" AND s."showCity",
    "allowBuddyRequests" = t."allowBuddyRequests" AND s."allowBuddyRequests",
    "allowWalkInvites" = t."allowWalkInvites" AND s."allowWalkInvites",
    "allowMessages" = t."allowMessages" AND s."allowMessages",
    "showCheckIns" = t."showCheckIns" AND s."showCheckIns",
    "showActivity" = t."showActivity" AND s."showActivity"
  FROM "SocialPrivacy" s WHERE t."userId" = target_id AND s."userId" = source_id;
  DELETE FROM "SocialPrivacy" s WHERE s."userId" = source_id
    AND EXISTS (SELECT 1 FROM "SocialPrivacy" t WHERE t."userId" = target_id);

  UPDATE "UserPreference" t SET
    "marketingEmails" = t."marketingEmails" AND s."marketingEmails",
    "safetyAlerts" = t."safetyAlerts" AND s."safetyAlerts",
    "marketplaceMessages" = t."marketplaceMessages" AND s."marketplaceMessages"
  FROM "UserPreference" s WHERE t."userId" = target_id AND s."userId" = source_id;
  DELETE FROM "UserPreference" s WHERE s."userId" = source_id
    AND EXISTS (SELECT 1 FROM "UserPreference" t WHERE t."userId" = target_id);

  -- A relationship between the two profiles would become a self relationship.
  -- Stop for review instead of silently changing its meaning.
  IF EXISTS (SELECT 1 FROM "Buddy" WHERE ("userAId", "userBId") IN ((source_id, target_id), (target_id, source_id)))
     OR EXISTS (SELECT 1 FROM "BuddyRequest" WHERE ("senderId", "receiverId") IN ((source_id, target_id), (target_id, source_id)))
     OR EXISTS (SELECT 1 FROM "SocialBlock" WHERE ("blockerId", "blockedId") IN ((source_id, target_id), (target_id, source_id))) THEN
    RAISE EXCEPTION 'MERGE_RELATIONSHIP_CONFLICT';
  END IF;

  -- Equivalent block edges can be consolidated without weakening a block.
  DELETE FROM "SocialBlock" s USING "SocialBlock" t
   WHERE (s."blockerId" = source_id OR s."blockedId" = source_id)
     AND t."blockerId" = CASE WHEN s."blockerId" = source_id THEN target_id ELSE s."blockerId" END
     AND t."blockedId" = CASE WHEN s."blockedId" = source_id THEN target_id ELSE s."blockedId" END;
  DELETE FROM "HouseholdMember" s USING "HouseholdMember" t WHERE s."userId" = source_id
    AND t."userId" = target_id AND s."householdId" = t."householdId";

  IF EXISTS (SELECT 1 FROM "DogCustodian" s JOIN "DogCustodian" t ON t."dogId" = s."dogId"
    WHERE s."userId" = source_id AND t."userId" = target_id AND s."role" IS DISTINCT FROM t."role") THEN
    RAISE EXCEPTION 'MERGE_MEMBERSHIP_CONFLICT';
  END IF;
  DELETE FROM "DogCustodian" s USING "DogCustodian" t WHERE s."userId" = source_id
    AND t."userId" = target_id AND s."dogId" = t."dogId";

  IF EXISTS (SELECT 1 FROM "ConversationMember" s JOIN "ConversationMember" t ON t."conversationId" = s."conversationId"
    WHERE s."userId" = source_id AND t."userId" = target_id AND s."role" IS DISTINCT FROM t."role") THEN
    RAISE EXCEPTION 'MERGE_MEMBERSHIP_CONFLICT';
  END IF;

  UPDATE "ConversationMember" t SET
    "mutedAt" = COALESCE(t."mutedAt", s."mutedAt"),
    "lastReadAt" = CASE WHEN t."lastReadAt" IS NULL OR s."lastReadAt" IS NULL THEN NULL
                        ELSE LEAST(t."lastReadAt", s."lastReadAt") END,
    "joinedAt" = LEAST(t."joinedAt", s."joinedAt")
  FROM "ConversationMember" s WHERE s."userId" = source_id AND t."userId" = target_id
    AND t."conversationId" = s."conversationId";
  DELETE FROM "ConversationMember" s USING "ConversationMember" t WHERE s."userId" = source_id
    AND t."userId" = target_id AND s."conversationId" = t."conversationId";

  IF EXISTS (SELECT 1 FROM "SocialGroupMember" s JOIN "SocialGroupMember" t ON t."groupId" = s."groupId"
    WHERE s."userId" = source_id AND t."userId" = target_id AND s."role" IS DISTINCT FROM t."role") THEN
    RAISE EXCEPTION 'MERGE_MEMBERSHIP_CONFLICT';
  END IF;
  DELETE FROM "SocialGroupMember" s USING "SocialGroupMember" t WHERE s."userId" = source_id
    AND t."userId" = target_id AND s."groupId" = t."groupId";

  IF EXISTS (SELECT 1 FROM "SocialEventAttendee" s JOIN "SocialEventAttendee" t ON t."eventId" = s."eventId"
    WHERE s."userId" = source_id AND t."userId" = target_id AND s."status" IS DISTINCT FROM t."status") THEN
    RAISE EXCEPTION 'MERGE_MEMBERSHIP_CONFLICT';
  END IF;

  UPDATE "SocialEventAttendee" t SET
    "referralShareId" = COALESCE(t."referralShareId", s."referralShareId"),
    "createdAt" = LEAST(t."createdAt", s."createdAt")
  FROM "SocialEventAttendee" s WHERE s."userId" = source_id AND t."userId" = target_id
    AND t."eventId" = s."eventId";
  DELETE FROM "SocialEventAttendee" s USING "SocialEventAttendee" t WHERE s."userId" = source_id
    AND t."userId" = target_id AND s."eventId" = t."eventId";

  -- Buddy pairs are stored in lexical order. Consolidate identical links.
  DELETE FROM "Buddy" s USING "Buddy" t
   WHERE (s."userAId" = source_id OR s."userBId" = source_id)
     AND t."userAId" = LEAST(CASE WHEN s."userAId" = source_id THEN target_id ELSE s."userAId" END,
                              CASE WHEN s."userBId" = source_id THEN target_id ELSE s."userBId" END)
     AND t."userBId" = GREATEST(CASE WHEN s."userAId" = source_id THEN target_id ELSE s."userAId" END,
                                 CASE WHEN s."userBId" = source_id THEN target_id ELSE s."userBId" END);
  UPDATE "Buddy" SET
    "userAId" = LEAST(CASE WHEN "userAId" = source_id THEN target_id ELSE "userAId" END,
                      CASE WHEN "userBId" = source_id THEN target_id ELSE "userBId" END),
    "userBId" = GREATEST(CASE WHEN "userAId" = source_id THEN target_id ELSE "userAId" END,
                         CASE WHEN "userBId" = source_id THEN target_id ELSE "userBId" END)
  WHERE "userAId" = source_id OR "userBId" = source_id;
  UPDATE "BuddyRequest" SET
    "senderId" = CASE WHEN "senderId" = source_id THEN target_id ELSE "senderId" END,
    "receiverId" = CASE WHEN "receiverId" = source_id THEN target_id ELSE "receiverId" END
  WHERE "senderId" = source_id OR "receiverId" = source_id;
  UPDATE "SocialBlock" SET
    "blockerId" = CASE WHEN "blockerId" = source_id THEN target_id ELSE "blockerId" END,
    "blockedId" = CASE WHEN "blockedId" = source_id THEN target_id ELSE "blockedId" END
  WHERE "blockerId" = source_id OR "blockedId" = source_id;

  -- Existing API tokens must not inherit access to the combined profile.
  UPDATE "PersonalAccessToken" SET "revokedAt" = COALESCE("revokedAt", merged_at)
    WHERE "userId" IN (source_id, target_id);
  -- Sharing and Meta credentials from the second profile require renewal.
  UPDATE "DogShareGrant" SET "revokedAt" = COALESCE("revokedAt", merged_at) WHERE "grantedById" = source_id;
  UPDATE "MetaConnection" SET "enabled" = false, "token" = '' WHERE "ownerId" = source_id;
  UPDATE "MetaOAuthState" SET "expiresAt" = merged_at WHERE "ownerId" = source_id;

  -- Outstanding intents for the retired profile cannot be used again.
  DELETE FROM "AccountMergeIntent" WHERE "primaryUserId" = source_id;
  UPDATE "ClerkLoginIdentity" SET "userId" = target_id WHERE "userId" = source_id;
  INSERT INTO "ClerkLoginIdentity" ("clerkId", "userId", "approvedSocialAccountIds")
    VALUES (source_user."clerkId", target_id, source_user."approvedSocialAccountIds");

  -- Check the database's foreign keys against an explicit list. Unknown
  -- references stop the merge so a future migration cannot silently lose data.
  -- Consolidated rows must not have dependent records that could be cascaded.
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE contype = 'f' AND confrelid IN (
      '"SocialPrivacy"'::regclass, '"UserPreference"'::regclass, '"HouseholdMember"'::regclass,
      '"DogCustodian"'::regclass, '"ConversationMember"'::regclass, '"SocialGroupMember"'::regclass,
      '"SocialEventAttendee"'::regclass, '"Buddy"'::regclass, '"SocialBlock"'::regclass
    )
  ) THEN
    RAISE EXCEPTION 'MERGE_UNKNOWN_REFERENCE';
  END IF;
  FOR fk IN
    SELECT n.nspname AS schema_name, c.relname AS table_name, a.attname AS column_name,
           cardinality(con.conkey) AS column_count
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
    WHERE con.contype = 'f' AND con.confrelid = '"User"'::regclass
  LOOP
    IF fk.schema_name <> current_schema() OR fk.column_count <> 1 THEN
      RAISE EXCEPTION 'MERGE_UNKNOWN_REFERENCE';
    END IF;
    IF (fk.table_name || '.' || fk.column_name) IN (
      'AccountMergeIntent.primaryUserId', 'ClerkLoginIdentity.userId',
      'Buddy.userAId', 'Buddy.userBId', 'BuddyRequest.senderId', 'BuddyRequest.receiverId',
      'SocialBlock.blockerId', 'SocialBlock.blockedId'
    ) THEN
      CONTINUE;
    END IF;
    IF (fk.table_name || '.' || fk.column_name) <> ALL (ARRAY[
      'AccountMergeRecord.primaryUserId',
      'ActivityFeedItem.actorId',
      'AuditEvent.userId',
      'CheckIn.userId',
      'ConsentGrant.grantedById',
      'ConversationMember.userId',
      'Dog.ownerId',
      'DogCustodian.userId',
      'DogPack.ownerId',
      'DogPackMember.userId',
      'DogPresence.ownerId',
      'DogShareGrant.grantedById',
      'FavoriteRoute.ownerId',
      'HouseholdMember.userId',
      'MapReport.reporterId',
      'Message.senderId',
      'MetaConnection.ownerId',
      'MetaOAuthState.ownerId',
      'MetaShare.ownerId',
      'ModerationReport.reporterId',
      'ModerationReport.targetUserId',
      'Notification.userId',
      'PersonalAccessToken.userId',
      'RecognitionEnrollment.ownerId',
      'RecognitionEvent.reporterUserId',
      'RecognitionMatchMessage.senderId',
      'ReputationEvent.actorId',
      'ReputationEvent.userId',
      'SocialEvent.hostId',
      'SocialEventAttendee.userId',
      'SocialGroup.ownerId',
      'SocialGroupMember.userId',
      'SocialMessage.senderId',
      'SocialPrivacy.userId',
      'UserPreference.userId',
      'VetRecord.ownerId',
      'Walk.requesterId',
      'Walk.walkerId'
    ]) THEN
      RAISE EXCEPTION 'MERGE_UNKNOWN_REFERENCE';
    END IF;
    EXECUTE format('UPDATE %I.%I SET %I = $1 WHERE %I = $2',
                   fk.schema_name, fk.table_name, fk.column_name, fk.column_name)
      USING target_id, source_id;
  END LOOP;

  INSERT INTO "AccountMergeRecord" ("id", "primaryUserId", "sourceUserId", "primaryClerkId",
    "secondaryClerkId", "sourceProfile", "verifiedAt", "createdAt")
  VALUES (gen_random_uuid()::text, target_id, source_id, intent."primaryClerkId", secondary_clerk,
    jsonb_build_object('email', source_user."email", 'displayName', source_user."displayName",
      'bio', source_user."bio", 'city', source_user."city", 'phone', source_user."phone",
      'avatarUrl', source_user."avatarUrl", 'latitude', source_user."latitude", 'longitude', source_user."longitude"),
    intent."verifiedAt", merged_at);
  UPDATE "AccountMergeIntent" SET "consumedAt" = merged_at WHERE "tokenHash" = intent_hash;
  UPDATE "User" SET "sessionsValidAfter" = timezone('UTC', clock_timestamp()),
    "sessionVersion" = "sessionVersion" + 1, "updatedAt" = merged_at WHERE "id" = target_id;
  -- Every source reference was transferred or explicitly consolidated above.
  DELETE FROM "User" WHERE "id" = source_id;
  RETURN target_id;
END;
$$;
