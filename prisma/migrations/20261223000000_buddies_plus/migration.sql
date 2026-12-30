CREATE TABLE "BillingAccount" (
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "environment" TEXT NOT NULL,
  "appAccountToken" UUID NOT NULL,
  "originalTransactionId" TEXT,
  PRIMARY KEY ("userId", "environment")
);
CREATE UNIQUE INDEX "BillingAccount_appAccountToken_key" ON "BillingAccount"("appAccountToken");
CREATE UNIQUE INDEX "BillingAccount_environment_originalTransactionId_key"
  ON "BillingAccount"("environment", "originalTransactionId");
