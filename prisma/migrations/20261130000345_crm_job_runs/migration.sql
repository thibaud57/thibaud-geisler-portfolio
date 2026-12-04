-- CreateEnum
CREATE TYPE "freelance"."CrmJob" AS ENUM ('SOURCE_LEADS', 'ADD_LEAD', 'ENRICH_COMPANY', 'QUALIFY_LEAD', 'PREFILL_LEGAL_ENTITY', 'DAILY_REVIEW', 'WEEKLY_REVIEW');

-- CreateTable
CREATE TABLE "freelance"."CrmJobRun" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "job" "freelance"."CrmJob" NOT NULL,
    "companyId" TEXT,
    "personId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmJobRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CrmJobRun_runId_key" ON "freelance"."CrmJobRun"("runId");

-- CreateIndex
CREATE INDEX "CrmJobRun_job_companyId_createdAt_idx" ON "freelance"."CrmJobRun"("job", "companyId", "createdAt");

-- AddForeignKey
ALTER TABLE "freelance"."CrmJobRun" ADD CONSTRAINT "CrmJobRun_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "freelance"."Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."CrmJobRun" ADD CONSTRAINT "CrmJobRun_personId_fkey" FOREIGN KEY ("personId") REFERENCES "freelance"."Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
