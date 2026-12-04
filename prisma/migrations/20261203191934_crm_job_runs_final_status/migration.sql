-- CreateEnum
CREATE TYPE "freelance"."JobRunFinalStatus" AS ENUM ('DONE', 'FAILED', 'INTERRUPTED');

-- AlterTable
ALTER TABLE "freelance"."CrmJobRun" ADD COLUMN     "finalStatus" "freelance"."JobRunFinalStatus";
