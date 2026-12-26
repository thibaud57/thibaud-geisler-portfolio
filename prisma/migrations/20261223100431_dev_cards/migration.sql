-- CreateEnum
CREATE TYPE "dev_tracking"."DevCardType" AS ENUM ('FEATURE', 'BUG', 'AUDIT', 'DETTE', 'DOCS');

-- CreateEnum
CREATE TYPE "dev_tracking"."DevCardPriority" AS ENUM ('HAUTE', 'MOYENNE', 'BASSE');

-- CreateEnum
CREATE TYPE "dev_tracking"."DevCardStatus" AS ENUM ('BACKLOG', 'PRET', 'EN_COURS', 'EN_REVUE', 'FAIT');

-- CreateEnum
CREATE TYPE "dev_tracking"."DevCardOrigin" AS ENUM ('ADMIN', 'CLAUDE_CODE');

-- CreateTable
CREATE TABLE "dev_tracking"."DevCard" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" "dev_tracking"."DevCardType" NOT NULL,
    "priority" "dev_tracking"."DevCardPriority" NOT NULL,
    "status" "dev_tracking"."DevCardStatus" NOT NULL DEFAULT 'BACKLOG',
    "subproject" TEXT,
    "sentryIssue" TEXT,
    "origin" "dev_tracking"."DevCardOrigin" NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "DevCard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevCard_number_key" ON "dev_tracking"."DevCard"("number");

-- CreateIndex
CREATE INDEX "DevCard_status_idx" ON "dev_tracking"."DevCard"("status");

-- CreateIndex
CREATE UNIQUE INDEX "DevCard_projectId_subproject_key" ON "dev_tracking"."DevCard"("projectId", "subproject");

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevCard" ADD CONSTRAINT "DevCard_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "dev_tracking"."DevProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
