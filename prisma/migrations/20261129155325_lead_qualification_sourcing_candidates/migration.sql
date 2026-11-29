-- CreateEnum
CREATE TYPE "freelance"."CandidateFamily" AS ENUM ('OFFRE_MISSION', 'SIGNAL_ENTREPRISE');

-- CreateEnum
CREATE TYPE "freelance"."CandidateRelevance" AS ENUM ('HAUTE', 'MOYENNE', 'FAIBLE');

-- CreateEnum
CREATE TYPE "freelance"."CandidateStatus" AS ENUM ('A_TRIER', 'GARDE', 'ECARTE');

-- AlterTable
ALTER TABLE "freelance"."Lead" ADD COLUMN     "authorityPoints" INTEGER,
ADD COLUMN     "budgetPoints" INTEGER,
ADD COLUMN     "fitPoints" INTEGER,
ADD COLUMN     "needPoints" INTEGER;

-- CreateTable
CREATE TABLE "freelance"."SourcingCandidate" (
    "id" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "family" "freelance"."CandidateFamily" NOT NULL,
    "signalType" "freelance"."SignalType" NOT NULL,
    "occurredOn" DATE NOT NULL,
    "relevance" "freelance"."CandidateRelevance" NOT NULL,
    "zone" "freelance"."Zone",
    "contactName" TEXT,
    "contactJobTitle" TEXT,
    "matchReason" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "status" "freelance"."CandidateStatus" NOT NULL DEFAULT 'A_TRIER',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SourcingCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SourcingCandidate_sourceUrl_key" ON "freelance"."SourcingCandidate"("sourceUrl");

-- Bornes des paliers, que Prisma ne sait pas écrire
ALTER TABLE "freelance"."Lead" ADD CONSTRAINT "Lead_qualification_points_check" CHECK (
  ("budgetPoints" IS NULL OR "budgetPoints" BETWEEN 0 AND 3)
  AND ("needPoints" IS NULL OR "needPoints" BETWEEN 0 AND 3)
  AND ("authorityPoints" IS NULL OR "authorityPoints" BETWEEN 0 AND 2)
  AND ("fitPoints" IS NULL OR "fitPoints" BETWEEN 0 AND 2)
);
