-- Reconcile redundant buddy records only after the user reviews the change.
-- The original merge function still performs the final validation and transfer.
CREATE FUNCTION merge_buddies_profiles_v2(
  intent_hash TEXT, secondary_clerk TEXT, expected_source TEXT, archive_direct BOOLEAN
) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
  intent "AccountMergeIntent"%ROWTYPE;
  source_id TEXT;
  target_id TEXT;
  duplicate_request RECORD;
  archived_buddies JSONB;
  archived_requests JSONB := '[]'::jsonb;
  result_id TEXT;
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

  PERFORM 1 FROM "User" WHERE "id" IN (target_id, source_id) ORDER BY "id" FOR UPDATE;
  -- A block is a safety decision. Never remove it automatically.
  IF EXISTS (SELECT 1 FROM "SocialBlock" WHERE ("blockerId", "blockedId") IN ((source_id, target_id), (target_id, source_id))) THEN
    RAISE EXCEPTION 'MERGE_BLOCK_CONFLICT';
  END IF;
  IF NOT COALESCE(archive_direct, false) AND (
    EXISTS (SELECT 1 FROM "Buddy" WHERE ("userAId", "userBId") IN ((source_id, target_id), (target_id, source_id)))
    OR EXISTS (SELECT 1 FROM "BuddyRequest" WHERE ("senderId", "receiverId") IN ((source_id, target_id), (target_id, source_id)))
  ) THEN
    RAISE EXCEPTION 'MERGE_ARCHIVE_REQUIRED';
  END IF;

  -- Only the known notification reference may be detached when requests are archived.
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.contype = 'f' AND c.confrelid = '"BuddyRequest"'::regclass
      AND NOT (c.conrelid = '"Notification"'::regclass AND c.confdeltype = 'n'
               AND cardinality(c.conkey) = 1
               AND c.conkey[1] = (SELECT attnum FROM pg_attribute
                 WHERE attrelid = '"Notification"'::regclass AND attname = 'buddyRequestId'))
  ) THEN
    RAISE EXCEPTION 'MERGE_UNKNOWN_REFERENCE';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(b)), '[]'::jsonb) INTO archived_buddies
    FROM "Buddy" b WHERE (b."userAId", b."userBId") IN ((source_id, target_id), (target_id, source_id));
  SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb) INTO archived_requests
    FROM "BuddyRequest" r WHERE (r."senderId", r."receiverId") IN ((source_id, target_id), (target_id, source_id));
  DELETE FROM "Buddy" WHERE ("userAId", "userBId") IN ((source_id, target_id), (target_id, source_id));
  DELETE FROM "BuddyRequest" WHERE ("senderId", "receiverId") IN ((source_id, target_id), (target_id, source_id));

  -- Two requests to the same third party can become the same unique key.
  -- Keep differing statuses for manual review. Equal statuses can be archived.
  FOR duplicate_request IN
    SELECT s.id AS source_request_id, t.id AS target_request_id,
           s.status AS source_status, t.status AS target_status, to_jsonb(s) AS snapshot
    FROM "BuddyRequest" s JOIN "BuddyRequest" t ON
      (s."senderId" = source_id AND t."senderId" = target_id AND s."receiverId" = t."receiverId")
      OR (s."receiverId" = source_id AND t."receiverId" = target_id AND s."senderId" = t."senderId")
  LOOP
    IF duplicate_request.source_status IS DISTINCT FROM duplicate_request.target_status THEN
      RAISE EXCEPTION 'MERGE_REQUEST_CONFLICT';
    END IF;
    archived_requests := archived_requests || jsonb_build_array(duplicate_request.snapshot);
    UPDATE "Notification" SET "buddyRequestId" = duplicate_request.target_request_id
      WHERE "buddyRequestId" = duplicate_request.source_request_id;
    DELETE FROM "BuddyRequest" WHERE id = duplicate_request.source_request_id;
  END LOOP;

  -- Any exception rolls back the entire statement, including the archival above.
  result_id := merge_buddies_profiles(intent_hash, secondary_clerk, expected_source);
  UPDATE "AccountMergeRecord" SET "sourceProfile" = "sourceProfile" ||
    jsonb_build_object('archivedBuddyLinks', archived_buddies, 'archivedBuddyRequests', archived_requests)
    WHERE "sourceUserId" = source_id AND "primaryUserId" = result_id;
  RETURN result_id;
END;
$$;
