-- AlterTable
ALTER TABLE "dev_tracking"."DevCard" ADD COLUMN     "specSessionId" TEXT;

-- AlterTable
ALTER TABLE "dev_tracking"."DevSpecSession" ADD COLUMN     "pullRequestId" TEXT;

-- CreateTable
CREATE TABLE "dev_tracking"."DevSpecTurn" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "abandonedAt" TIMESTAMPTZ,
    "runCreatedAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DevSpecTurn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevSpecTurn_runId_key" ON "dev_tracking"."DevSpecTurn"("runId");

-- CreateIndex
CREATE INDEX "DevSpecTurn_sessionId_runCreatedAt_idx" ON "dev_tracking"."DevSpecTurn"("sessionId", "runCreatedAt");

-- CreateIndex
CREATE INDEX "DevCard_specSessionId_idx" ON "dev_tracking"."DevCard"("specSessionId");

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevCard" ADD CONSTRAINT "DevCard_specSessionId_fkey" FOREIGN KEY ("specSessionId") REFERENCES "dev_tracking"."DevSpecSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevSpecSession" ADD CONSTRAINT "DevSpecSession_pullRequestId_fkey" FOREIGN KEY ("pullRequestId") REFERENCES "dev_tracking"."DevPullRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevSpecTurn" ADD CONSTRAINT "DevSpecTurn_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "dev_tracking"."DevSpecSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reprise : chaque session existante reçoit son premier tour, celui de son run.
INSERT INTO "dev_tracking"."DevSpecTurn" ("id", "sessionId", "runId", "abandonedAt", "runCreatedAt")
SELECT gen_random_uuid()::text, "id", "runId", "abandonedAt", "runCreatedAt"
FROM "dev_tracking"."DevSpecSession";
