-- CreateEnum
CREATE TYPE "dev_tracking"."DevFindingSeverity" AS ENUM ('CRITIQUE', 'HAUTE', 'MOYENNE', 'BASSE');

-- CreateEnum
CREATE TYPE "dev_tracking"."DevFindingCategory" AS ENUM ('SECURITY', 'DEPENDENCY', 'QUALITY', 'TESTS', 'DOCS', 'FEATURE');

-- CreateEnum
CREATE TYPE "dev_tracking"."DevFindingState" AS ENUM ('OUVERT', 'CORRIGE', 'ACCEPTE');

-- CreateTable
CREATE TABLE "dev_tracking"."DevAudit" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "status" "dev_tracking"."DevRunStatus" NOT NULL,
    "failureReason" TEXT,
    "findingsReadAt" TIMESTAMPTZ,
    "runCreatedAt" TIMESTAMPTZ NOT NULL,
    "startedAt" TIMESTAMPTZ,
    "finishedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "DevAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dev_tracking"."DevFinding" (
    "id" TEXT NOT NULL,
    "auditId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "severity" "dev_tracking"."DevFindingSeverity" NOT NULL,
    "category" "dev_tracking"."DevFindingCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "path" TEXT,
    "line" INTEGER,
    "state" "dev_tracking"."DevFindingState" NOT NULL DEFAULT 'OUVERT',
    "cardId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "DevFinding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dev_tracking"."DevIgnoredRun" (
    "runId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DevIgnoredRun_pkey" PRIMARY KEY ("runId")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevAudit_runId_key" ON "dev_tracking"."DevAudit"("runId");

-- CreateIndex
CREATE INDEX "DevAudit_projectId_runCreatedAt_idx" ON "dev_tracking"."DevAudit"("projectId", "runCreatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DevFinding_cardId_key" ON "dev_tracking"."DevFinding"("cardId");

-- CreateIndex
CREATE UNIQUE INDEX "DevFinding_auditId_position_key" ON "dev_tracking"."DevFinding"("auditId", "position");

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevAudit" ADD CONSTRAINT "DevAudit_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "dev_tracking"."DevProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevFinding" ADD CONSTRAINT "DevFinding_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "dev_tracking"."DevAudit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevFinding" ADD CONSTRAINT "DevFinding_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "dev_tracking"."DevCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;
