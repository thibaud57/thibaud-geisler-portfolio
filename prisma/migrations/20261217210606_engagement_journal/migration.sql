-- CreateTable
CREATE TABLE "freelance"."EngagementJournal" (
    "opportunityId" TEXT NOT NULL,
    "exitRole" TEXT,
    "endMonth" DATE,
    "details" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "EngagementJournal_pkey" PRIMARY KEY ("opportunityId")
);

-- CreateTable
CREATE TABLE "freelance"."EngagementNote" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "text" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "EngagementNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EngagementNote_opportunityId_idx" ON "freelance"."EngagementNote"("opportunityId");

-- AddForeignKey
ALTER TABLE "freelance"."EngagementJournal" ADD CONSTRAINT "EngagementJournal_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "freelance"."Opportunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."EngagementNote" ADD CONSTRAINT "EngagementNote_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "freelance"."EngagementJournal"("opportunityId") ON DELETE CASCADE ON UPDATE CASCADE;
