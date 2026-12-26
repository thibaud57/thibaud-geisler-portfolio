-- CreateEnum
CREATE TYPE "dev_tracking"."DevSpecSessionType" AS ENUM ('DOCUMENT', 'DECOUPAGE', 'SPEC_RAPIDE');

-- CreateEnum
CREATE TYPE "dev_tracking"."DevDocument" AS ENUM ('BRAINSTORM', 'ARCHITECTURE', 'DESIGN', 'PRODUCTION', 'VERSIONS');

-- CreateTable
CREATE TABLE "dev_tracking"."DevSpecSession" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "type" "dev_tracking"."DevSpecSessionType" NOT NULL,
    "feature" TEXT NOT NULL,
    "newFeature" BOOLEAN NOT NULL,
    "document" "dev_tracking"."DevDocument",
    "title" TEXT,
    "slug" TEXT,
    "instructions" TEXT,
    "sourceNames" TEXT[],
    "cardId" TEXT,
    "runId" TEXT NOT NULL,
    "status" "dev_tracking"."DevRunStatus" NOT NULL,
    "failureReason" TEXT,
    "abandonedAt" TIMESTAMPTZ,
    "runCreatedAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "DevSpecSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevSpecSession_runId_key" ON "dev_tracking"."DevSpecSession"("runId");

-- CreateIndex
CREATE INDEX "DevSpecSession_projectId_runCreatedAt_idx" ON "dev_tracking"."DevSpecSession"("projectId", "runCreatedAt");

-- CreateIndex
CREATE INDEX "DevSpecSession_cardId_idx" ON "dev_tracking"."DevSpecSession"("cardId");

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevSpecSession" ADD CONSTRAINT "DevSpecSession_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "dev_tracking"."DevProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevSpecSession" ADD CONSTRAINT "DevSpecSession_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "dev_tracking"."DevCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Contraintes hors schéma Prisma : un document pour le seul type DOCUMENT, un slug pour la seule spec rapide, qui
-- seule peut avoir un titre.
ALTER TABLE "dev_tracking"."DevSpecSession" ADD CONSTRAINT "DevSpecSession_document_check" CHECK (("type" = 'DOCUMENT') = ("document" IS NOT NULL));
ALTER TABLE "dev_tracking"."DevSpecSession" ADD CONSTRAINT "DevSpecSession_slug_check" CHECK (("type" = 'SPEC_RAPIDE') = ("slug" IS NOT NULL));
ALTER TABLE "dev_tracking"."DevSpecSession" ADD CONSTRAINT "DevSpecSession_title_check" CHECK ("title" IS NULL OR "type" = 'SPEC_RAPIDE');
