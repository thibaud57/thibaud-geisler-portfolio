-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "freelance"."CrmJob" ADD VALUE 'MISSION_DAILY_REVIEW';
ALTER TYPE "freelance"."CrmJob" ADD VALUE 'MISSION_DAILY_WRAP';
ALTER TYPE "freelance"."CrmJob" ADD VALUE 'MISSION_CRA';

-- AlterTable
ALTER TABLE "freelance"."CrmJobRun" ADD COLUMN     "opportunityId" TEXT;

-- AddForeignKey
ALTER TABLE "freelance"."CrmJobRun" ADD CONSTRAINT "CrmJobRun_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "freelance"."Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
