-- Review conflicting memberships only after both profiles have been verified.
CREATE FUNCTION preview_buddies_merge_memberships(target_id TEXT, source_id TEXT)
RETURNS TABLE(kind TEXT, resource_id TEXT, primary_value TEXT, source_value TEXT, label TEXT, reviewable BOOLEAN)
LANGUAGE sql STABLE AS $$
  SELECT 'dog', t."dogId", t."role"::text, s."role"::text, d."name", true
  FROM "DogCustodian" t JOIN "DogCustodian" s ON s."dogId" = t."dogId"
  JOIN "Dog" d ON d.id = t."dogId"
  WHERE t."userId" = target_id AND s."userId" = source_id AND t."role" <> s."role"
  UNION ALL
  SELECT 'conversation', t."conversationId", t.role, s.role, COALESCE(c.title, 'Conversation'),
    t.role IN ('OWNER', 'ADMIN', 'MEMBER') AND s.role IN ('OWNER', 'ADMIN', 'MEMBER')
  FROM "ConversationMember" t JOIN "ConversationMember" s ON s."conversationId" = t."conversationId"
  JOIN "Conversation" c ON c.id = t."conversationId"
  WHERE t."userId" = target_id AND s."userId" = source_id AND t.role <> s.role
  UNION ALL
  SELECT 'group', t."groupId", t.role, s.role, g.name,
    t.role IN ('OWNER', 'ADMIN', 'MEMBER') AND s.role IN ('OWNER', 'ADMIN', 'MEMBER')
  FROM "SocialGroupMember" t JOIN "SocialGroupMember" s ON s."groupId" = t."groupId"
  JOIN "SocialGroup" g ON g.id = t."groupId"
  WHERE t."userId" = target_id AND s."userId" = source_id AND t.role <> s.role
  UNION ALL
  SELECT 'event', t."eventId", t.status, s.status, e.title,
    t.status ~ '^[A-Z_]{1,32}$' AND s.status ~ '^[A-Z_]{1,32}$'
  FROM "SocialEventAttendee" t JOIN "SocialEventAttendee" s ON s."eventId" = t."eventId"
  JOIN "SocialEvent" e ON e.id = t."eventId"
  WHERE t."userId" = target_id AND s."userId" = source_id AND t.status <> s.status
$$;

CREATE FUNCTION merge_buddies_profiles_v3(
  intent_hash TEXT, secondary_clerk TEXT, expected_source TEXT, archive_direct BOOLEAN, decisions JSONB
) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
  intent "AccountMergeIntent"%ROWTYPE;
  target_id TEXT;
  source_id TEXT;
  conflict RECORD;
  decision JSONB;
  matched INTEGER;
  conflict_count INTEGER := 0;
  reviewed JSONB := '[]'::jsonb;
  selected_value TEXT;
  result_id TEXT;
BEGIN
  SELECT * INTO intent FROM "AccountMergeIntent" WHERE "tokenHash" = intent_hash FOR UPDATE;
  IF NOT FOUND OR intent."consumedAt" IS NOT NULL OR intent."expiresAt" <= timezone('UTC', clock_timestamp())
     OR intent."primaryClerkId" = secondary_clerk THEN
    RAISE EXCEPTION 'MERGE_EXPIRED_OR_SAME';
  END IF;
  SELECT COALESCE((SELECT id FROM "User" WHERE "clerkId" = intent."primaryClerkId"),
    (SELECT "userId" FROM "ClerkLoginIdentity" WHERE "clerkId" = intent."primaryClerkId")) INTO target_id;
  SELECT COALESCE((SELECT id FROM "User" WHERE "clerkId" = secondary_clerk),
    (SELECT "userId" FROM "ClerkLoginIdentity" WHERE "clerkId" = secondary_clerk)) INTO source_id;
  IF target_id IS NULL OR source_id IS NULL OR target_id <> intent."primaryUserId"
     OR source_id <> expected_source OR source_id = target_id THEN
    RAISE EXCEPTION 'MERGE_PROFILE_CHANGED';
  END IF;

  -- Lock the profiles and existing memberships before comparing the preview.
  -- Foreign keys prevent new memberships from being attached during the merge.
  PERFORM 1 FROM "User" WHERE id IN (target_id, source_id) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM "DogCustodian" WHERE "userId" IN (target_id, source_id) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM "ConversationMember" WHERE "userId" IN (target_id, source_id) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM "SocialGroupMember" WHERE "userId" IN (target_id, source_id) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM "SocialEventAttendee" WHERE "userId" IN (target_id, source_id) ORDER BY id FOR UPDATE;

  IF decisions IS NULL OR jsonb_typeof(decisions) <> 'array' THEN
    RAISE EXCEPTION 'MERGE_MEMBERSHIP_CHANGED';
  END IF;
  FOR conflict IN SELECT * FROM preview_buddies_merge_memberships(target_id, source_id) LOOP
    conflict_count := conflict_count + 1;
    IF NOT conflict.reviewable THEN RAISE EXCEPTION 'MERGE_MEMBERSHIP_REVIEW'; END IF;
    SELECT count(*) INTO matched FROM jsonb_array_elements(decisions) d
      WHERE d->>'kind' = conflict.kind AND d->>'resourceId' = conflict.resource_id
        AND d->>'primaryValue' = conflict.primary_value AND d->>'sourceValue' = conflict.source_value;
    IF matched <> 1 THEN RAISE EXCEPTION 'MERGE_MEMBERSHIP_CHANGED'; END IF;
    SELECT d INTO decision FROM jsonb_array_elements(decisions) d
      WHERE d->>'kind' = conflict.kind AND d->>'resourceId' = conflict.resource_id
        AND d->>'primaryValue' = conflict.primary_value AND d->>'sourceValue' = conflict.source_value;
    selected_value := decision->>'value';
    IF selected_value IS NULL OR selected_value NOT IN (conflict.primary_value, conflict.source_value) THEN
      RAISE EXCEPTION 'MERGE_MEMBERSHIP_CHANGED';
    END IF;

    -- Only either of the two verified, existing values may be selected.
    CASE conflict.kind
      WHEN 'dog' THEN
        UPDATE "DogCustodian" SET role = selected_value::"DogCustodianRole", "updatedAt" = CURRENT_TIMESTAMP
          WHERE "dogId" = conflict.resource_id AND "userId" IN (target_id, source_id);
      WHEN 'conversation' THEN
        UPDATE "ConversationMember" SET role = selected_value
          WHERE "conversationId" = conflict.resource_id AND "userId" IN (target_id, source_id);
      WHEN 'group' THEN
        UPDATE "SocialGroupMember" SET role = selected_value
          WHERE "groupId" = conflict.resource_id AND "userId" IN (target_id, source_id);
      WHEN 'event' THEN
        UPDATE "SocialEventAttendee" SET status = selected_value
          WHERE "eventId" = conflict.resource_id AND "userId" IN (target_id, source_id);
    END CASE;
    reviewed := reviewed || jsonb_build_array(jsonb_build_object(
      'kind', conflict.kind, 'resourceId', conflict.resource_id, 'label', conflict.label,
      'primaryValue', conflict.primary_value, 'sourceValue', conflict.source_value, 'value', selected_value));
  END LOOP;
  IF jsonb_array_length(decisions) <> conflict_count THEN RAISE EXCEPTION 'MERGE_MEMBERSHIP_CHANGED'; END IF;

  -- The previous merge validates identities and transfers data. Any failure
  -- rolls back the membership changes and archival in the same statement.
  result_id := merge_buddies_profiles_v2(intent_hash, secondary_clerk, expected_source, archive_direct);
  UPDATE "AccountMergeRecord" SET "sourceProfile" = "sourceProfile" || jsonb_build_object('reviewedMemberships', reviewed)
    WHERE "sourceUserId" = source_id AND "primaryUserId" = result_id;
  RETURN result_id;
END;
$$;
