-- CreateEnum
CREATE TYPE "freelance"."WorkstreamStatus" AS ENUM ('BACKLOG', 'EN_COURS', 'FAIT', 'EN_PAUSE', 'ABANDONNE');

-- CreateEnum
CREATE TYPE "freelance"."WorkstreamPriority" AS ENUM ('HAUTE', 'MOYENNE', 'BASSE');

-- CreateEnum
CREATE TYPE "freelance"."WorkstreamType" AS ENUM ('ANALYSE', 'ARCHITECTURE', 'DEVELOPPEMENT', 'CADRAGE', 'MENTORAT', 'OFFRES', 'FORMATION', 'SUPPORT', 'INFRA');

-- CreateEnum
CREATE TYPE "freelance"."DeliverableStatus" AS ENUM ('PREVU', 'EN_COURS', 'EN_PAUSE', 'FAIT');

-- CreateTable
CREATE TABLE "freelance"."Workstream" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "freelance"."WorkstreamStatus" NOT NULL DEFAULT 'BACKLOG',
    "priority" "freelance"."WorkstreamPriority" NOT NULL,
    "types" "freelance"."WorkstreamType"[],
    "estimatedDays" DOUBLE PRECISION,
    "takenOn" DATE NOT NULL,
    "details" TEXT,
    "opportunityId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Workstream_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."WorkstreamTask" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "group" TEXT,
    "ticketRef" TEXT,
    "ticketUrl" TEXT,
    "doneOn" DATE,
    "workstreamId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "WorkstreamTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."WorkstreamDeliverable" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "group" TEXT,
    "status" "freelance"."DeliverableStatus" NOT NULL DEFAULT 'PREVU',
    "statusChangedOn" DATE NOT NULL,
    "url" TEXT,
    "reference" TEXT,
    "fileKey" TEXT,
    "fileName" TEXT,
    "contentType" TEXT,
    "size" INTEGER,
    "workstreamId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "WorkstreamDeliverable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."WorkstreamOpenPoint" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "openedOn" DATE NOT NULL,
    "resolvedOn" DATE,
    "resolution" TEXT,
    "workstreamId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "WorkstreamOpenPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."WorkstreamNote" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "text" TEXT NOT NULL,
    "workstreamId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "WorkstreamNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."WorkstreamLink" (
    "id" TEXT NOT NULL,
    "aId" TEXT NOT NULL,
    "bId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkstreamLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Workstream_opportunityId_idx" ON "freelance"."Workstream"("opportunityId");

-- CreateIndex
CREATE INDEX "WorkstreamTask_workstreamId_idx" ON "freelance"."WorkstreamTask"("workstreamId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkstreamDeliverable_fileKey_key" ON "freelance"."WorkstreamDeliverable"("fileKey");

-- CreateIndex
CREATE INDEX "WorkstreamDeliverable_workstreamId_idx" ON "freelance"."WorkstreamDeliverable"("workstreamId");

-- CreateIndex
CREATE INDEX "WorkstreamOpenPoint_workstreamId_idx" ON "freelance"."WorkstreamOpenPoint"("workstreamId");

-- CreateIndex
CREATE INDEX "WorkstreamNote_workstreamId_idx" ON "freelance"."WorkstreamNote"("workstreamId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkstreamLink_aId_bId_key" ON "freelance"."WorkstreamLink"("aId", "bId");

-- AddForeignKey
ALTER TABLE "freelance"."Workstream" ADD CONSTRAINT "Workstream_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "freelance"."Opportunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."WorkstreamTask" ADD CONSTRAINT "WorkstreamTask_workstreamId_fkey" FOREIGN KEY ("workstreamId") REFERENCES "freelance"."Workstream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."WorkstreamDeliverable" ADD CONSTRAINT "WorkstreamDeliverable_workstreamId_fkey" FOREIGN KEY ("workstreamId") REFERENCES "freelance"."Workstream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."WorkstreamOpenPoint" ADD CONSTRAINT "WorkstreamOpenPoint_workstreamId_fkey" FOREIGN KEY ("workstreamId") REFERENCES "freelance"."Workstream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."WorkstreamNote" ADD CONSTRAINT "WorkstreamNote_workstreamId_fkey" FOREIGN KEY ("workstreamId") REFERENCES "freelance"."Workstream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."WorkstreamLink" ADD CONSTRAINT "WorkstreamLink_aId_fkey" FOREIGN KEY ("aId") REFERENCES "freelance"."Workstream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."WorkstreamLink" ADD CONSTRAINT "WorkstreamLink_bId_fkey" FOREIGN KEY ("bId") REFERENCES "freelance"."Workstream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Demi-journées : un multiple de 0,5 est exact en virgule flottante, la comparaison à `round` est donc sûre.
ALTER TABLE "freelance"."Workstream" ADD CONSTRAINT "Workstream_types_check" CHECK (cardinality("types") > 0);
ALTER TABLE "freelance"."Workstream" ADD CONSTRAINT "Workstream_estimatedDays_check" CHECK ("estimatedDays" IS NULL OR ("estimatedDays" >= 0 AND "estimatedDays" * 2 = round("estimatedDays" * 2)));
ALTER TABLE "freelance"."WorkstreamDeliverable" ADD CONSTRAINT "WorkstreamDeliverable_location_check" CHECK (num_nonnulls("url", "reference", "fileKey") <= 1);
ALTER TABLE "freelance"."WorkstreamOpenPoint" ADD CONSTRAINT "WorkstreamOpenPoint_resolution_check" CHECK ("resolvedOn" IS NOT NULL OR "resolution" IS NULL);
-- Collation C : l'ordre des ids doit être celui de `Array.prototype.sort` côté domaine, pas celui de la locale de la base.
ALTER TABLE "freelance"."WorkstreamLink" ADD CONSTRAINT "WorkstreamLink_order_check" CHECK ("aId" COLLATE "C" < "bId" COLLATE "C");
