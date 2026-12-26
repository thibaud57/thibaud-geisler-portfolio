-- CreateEnum
CREATE TYPE "dev_tracking"."DevRunType" AS ENUM ('IMPLEMENTATION', 'CORRECTION', 'FINALIZE');

-- CreateEnum
CREATE TYPE "dev_tracking"."DevRunStatus" AS ENUM ('QUEUED', 'RUNNING', 'WAITING', 'DONE', 'FAILED', 'INTERRUPTED');

-- CreateTable
CREATE TABLE "dev_tracking"."DevCardRun" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "type" "dev_tracking"."DevRunType" NOT NULL,
    "branch" TEXT NOT NULL,
    "status" "dev_tracking"."DevRunStatus" NOT NULL,
    "failureReason" TEXT,
    "quotaResetsAt" TIMESTAMPTZ,
    "abandonedAt" TIMESTAMPTZ,
    "runCreatedAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "DevCardRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevCardRun_runId_key" ON "dev_tracking"."DevCardRun"("runId");

-- CreateIndex
CREATE INDEX "DevCardRun_cardId_runCreatedAt_idx" ON "dev_tracking"."DevCardRun"("cardId", "runCreatedAt");

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevCardRun" ADD CONSTRAINT "DevCardRun_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "dev_tracking"."DevCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
