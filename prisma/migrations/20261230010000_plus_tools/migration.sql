CREATE TABLE "CareItem" (
  "id" TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "dogId" TEXT NOT NULL REFERENCES "Dog"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL, "title" TEXT NOT NULL, "due" TIMESTAMP(3), "content" BYTEA,
  "recipient" TEXT REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "CareItem_ownerId_dogId_idx" ON "CareItem"("ownerId","dogId");
CREATE INDEX "CareItem_recipient_due_idx" ON "CareItem"("recipient","due");
CREATE TABLE "DeletionRequest" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
