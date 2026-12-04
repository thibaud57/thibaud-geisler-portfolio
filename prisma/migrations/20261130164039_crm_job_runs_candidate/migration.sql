-- AlterTable
ALTER TABLE "freelance"."CrmJobRun" ADD COLUMN     "candidateId" TEXT;

-- AddForeignKey
ALTER TABLE "freelance"."CrmJobRun" ADD CONSTRAINT "CrmJobRun_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "freelance"."SourcingCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
