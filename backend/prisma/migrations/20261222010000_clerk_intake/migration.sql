BEGIN;
ALTER TABLE "Request"
  ADD COLUMN "submittedById" uuid,
  ADD COLUMN "externalCountry" text,
  ADD COLUMN "externalBar" text,
  ALTER COLUMN "lawyerId" DROP NOT NULL,
  ALTER COLUMN "lawyerRegistrationSnapshot" DROP NOT NULL;
UPDATE "Request" SET "submittedById" = "lawyerId";
ALTER TABLE "Request"
  ALTER COLUMN "submittedById" SET NOT NULL,
  ADD CONSTRAINT "Request_submittedById_fkey" FOREIGN KEY ("submittedById")
    REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Request_identity_check" CHECK (
    length(trim("lawyerNameSnapshot")) > 0 AND
    ("lawyerId" IS NULL OR ("externalCountry" IS NULL AND "externalBar" IS NULL AND "lawyerRegistrationSnapshot" IS NOT NULL))
  );
DROP INDEX "Request_lawyerId_idempotencyKey_key";
CREATE UNIQUE INDEX "Request_submittedById_idempotencyKey_key"
  ON "Request"("submittedById", "idempotencyKey");
COMMIT;
