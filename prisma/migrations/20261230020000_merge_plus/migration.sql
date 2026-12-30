-- Keep the existing merge function's fail-closed foreign key policy.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('merge_buddies_profiles(text,text,text)'::regprocedure);
  revised text;
BEGIN
  revised := replace(definition, '''AccountMergeRecord.primaryUserId'',',
    '''AccountMergeRecord.primaryUserId'', ''BillingAccount.userId'', ''CareItem.ownerId'', ''CareItem.recipient'', ''DeletionRequest.userId'',');
  IF revised = definition THEN RAISE EXCEPTION 'Merge allowlist not found'; END IF;
  -- Never merge into an account queued for deletion or lose either purchase binding.
  definition := replace(revised, 'FOR fk IN', $guard$
    IF EXISTS (SELECT FROM "DeletionRequest" WHERE "userId" IN (source_id, target_id))
      OR EXISTS (SELECT FROM "BillingAccount" WHERE "userId" IN (source_id, target_id)
                 GROUP BY "environment" HAVING count(*) > 1) THEN
      RAISE EXCEPTION 'MERGE_ACCOUNT_REVIEW_REQUIRED';
    END IF;
    FOR fk IN$guard$);
  IF revised = definition THEN RAISE EXCEPTION 'Merge loop not found'; END IF;
  EXECUTE definition;
END;
$migration$;
