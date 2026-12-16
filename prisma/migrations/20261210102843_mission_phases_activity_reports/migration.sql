-- CreateEnum
CREATE TYPE "freelance"."ContractDocumentKind" AS ENUM ('CONTRAT_CADRE', 'CONTRAT', 'BON_DE_COMMANDE', 'AVENANT', 'FEUILLE_DE_MISSION', 'ACCORD_CONFIDENTIALITE');

-- CreateTable
CREATE TABLE "freelance"."ContractDocument" (
    "id" TEXT NOT NULL,
    "kind" "freelance"."ContractDocumentKind" NOT NULL,
    "reference" TEXT,
    "signedAt" DATE,
    "fileKey" TEXT,
    "fileName" TEXT,
    "contentType" TEXT,
    "size" INTEGER,
    "companyId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ContractDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."MissionPhase" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "dailyRate" INTEGER NOT NULL,
    "soldDays" DOUBLE PRECISION NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "documentId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "MissionPhase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."ActivityReport" (
    "id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "workedDays" DOUBLE PRECISION NOT NULL,
    "sentAt" DATE,
    "content" TEXT,
    "opportunityId" TEXT NOT NULL,
    "phaseId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ActivityReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."CompanyTool" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "companyId" TEXT NOT NULL,

    CONSTRAINT "CompanyTool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."ActivityReportDocument" (
    "id" TEXT NOT NULL,
    "toolName" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "reportId" TEXT NOT NULL,
    "toolId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityReportDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."_ActivityReportRecipients" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ActivityReportRecipients_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContractDocument_fileKey_key" ON "freelance"."ContractDocument"("fileKey");

-- CreateIndex
CREATE INDEX "ContractDocument_companyId_idx" ON "freelance"."ContractDocument"("companyId");

-- CreateIndex
CREATE INDEX "MissionPhase_opportunityId_startDate_idx" ON "freelance"."MissionPhase"("opportunityId", "startDate");

-- CreateIndex
CREATE INDEX "MissionPhase_contractorId_idx" ON "freelance"."MissionPhase"("contractorId");

-- CreateIndex
CREATE INDEX "MissionPhase_documentId_idx" ON "freelance"."MissionPhase"("documentId");

-- CreateIndex
CREATE INDEX "ActivityReport_phaseId_idx" ON "freelance"."ActivityReport"("phaseId");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityReport_opportunityId_month_key" ON "freelance"."ActivityReport"("opportunityId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyTool_companyId_name_key" ON "freelance"."CompanyTool"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityReportDocument_fileKey_key" ON "freelance"."ActivityReportDocument"("fileKey");

-- CreateIndex
CREATE INDEX "ActivityReportDocument_toolId_idx" ON "freelance"."ActivityReportDocument"("toolId");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityReportDocument_reportId_toolId_key" ON "freelance"."ActivityReportDocument"("reportId", "toolId");

-- CreateIndex
CREATE INDEX "_ActivityReportRecipients_B_index" ON "freelance"."_ActivityReportRecipients"("B");

-- AddForeignKey
ALTER TABLE "freelance"."ContractDocument" ADD CONSTRAINT "ContractDocument_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "freelance"."Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."MissionPhase" ADD CONSTRAINT "MissionPhase_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "freelance"."Opportunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."MissionPhase" ADD CONSTRAINT "MissionPhase_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "freelance"."Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."MissionPhase" ADD CONSTRAINT "MissionPhase_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "freelance"."ContractDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."ActivityReport" ADD CONSTRAINT "ActivityReport_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "freelance"."Opportunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."ActivityReport" ADD CONSTRAINT "ActivityReport_phaseId_fkey" FOREIGN KEY ("phaseId") REFERENCES "freelance"."MissionPhase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."CompanyTool" ADD CONSTRAINT "CompanyTool_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "freelance"."Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."ActivityReportDocument" ADD CONSTRAINT "ActivityReportDocument_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "freelance"."ActivityReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."ActivityReportDocument" ADD CONSTRAINT "ActivityReportDocument_toolId_fkey" FOREIGN KEY ("toolId") REFERENCES "freelance"."CompanyTool"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."_ActivityReportRecipients" ADD CONSTRAINT "_ActivityReportRecipients_A_fkey" FOREIGN KEY ("A") REFERENCES "freelance"."ActivityReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."_ActivityReportRecipients" ADD CONSTRAINT "_ActivityReportRecipients_B_fkey" FOREIGN KEY ("B") REFERENCES "freelance"."Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Demi-journées : un multiple de 0,5 est exact en virgule flottante, la comparaison à `round` est donc sûre.
ALTER TABLE "freelance"."MissionPhase" ADD CONSTRAINT "MissionPhase_period_check" CHECK ("endDate" >= "startDate");
ALTER TABLE "freelance"."MissionPhase" ADD CONSTRAINT "MissionPhase_dailyRate_check" CHECK ("dailyRate" > 0);
ALTER TABLE "freelance"."MissionPhase" ADD CONSTRAINT "MissionPhase_soldDays_check" CHECK ("soldDays" > 0 AND "soldDays" * 2 = round("soldDays" * 2));
ALTER TABLE "freelance"."ActivityReport" ADD CONSTRAINT "ActivityReport_workedDays_check" CHECK ("workedDays" >= 0 AND "workedDays" * 2 = round("workedDays" * 2));
ALTER TABLE "freelance"."ContractDocument" ADD CONSTRAINT "ContractDocument_size_check" CHECK ("size" IS NULL OR "size" > 0);
ALTER TABLE "freelance"."ActivityReportDocument" ADD CONSTRAINT "ActivityReportDocument_size_check" CHECK ("size" > 0);
