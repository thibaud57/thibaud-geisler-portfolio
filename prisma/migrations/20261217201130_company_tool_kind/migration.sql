-- CreateEnum
CREATE TYPE "freelance"."CompanyToolKind" AS ENUM ('PRESENCE', 'TEMPS', 'AUTRE');

-- AlterTable
ALTER TABLE "freelance"."CompanyTool" ADD COLUMN     "kind" "freelance"."CompanyToolKind" NOT NULL DEFAULT 'AUTRE';
