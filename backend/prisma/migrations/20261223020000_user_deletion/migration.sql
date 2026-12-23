ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMPTZ;
CREATE INDEX "User_deletedAt_role_idx" ON "User"("deletedAt", "role");
