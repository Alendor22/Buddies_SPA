-- Additive fields keep the existing breed and birth date values usable by older clients.
ALTER TABLE "Dog" ADD COLUMN "breeds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Dog" ADD COLUMN "birthDateEstimated" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Dog" SET "breeds" = ARRAY["breed"] WHERE "breed" IS NOT NULL AND btrim("breed") <> '';

-- Existing shares remain valid as title-only summaries until they expire.
ALTER TABLE "MetaShare" ADD COLUMN "resourceKind" TEXT;
ALTER TABLE "MetaShare" ADD COLUMN "resourceId" TEXT;
ALTER TABLE "SocialEventAttendee" ADD COLUMN "referralShareId" TEXT;
CREATE INDEX "SocialEventAttendee_referralShareId_idx" ON "SocialEventAttendee"("referralShareId");
-- Keep the opaque attribution ID on an RSVP after the expiring share is cleaned up.
