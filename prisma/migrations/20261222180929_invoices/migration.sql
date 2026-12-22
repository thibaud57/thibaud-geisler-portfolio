-- CreateEnum
CREATE TYPE "freelance"."InvoiceUnit" AS ENUM ('JOUR', 'HEURE');

-- CreateTable
CREATE TABLE "freelance"."Invoice" (
    "id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "number" TEXT NOT NULL,
    "issuedOn" DATE NOT NULL,
    "paidOn" DATE,
    "unit" "freelance"."InvoiceUnit" NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "dailyRate" INTEGER NOT NULL,
    "vatRateBp" INTEGER,
    "vatBaseCents" INTEGER,
    "notes" TEXT,
    "fileKey" TEXT,
    "fileName" TEXT,
    "size" INTEGER,
    "opportunityId" TEXT NOT NULL,
    "phaseId" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."AccountingRate" (
    "id" TEXT NOT NULL,
    "validFrom" DATE NOT NULL,
    "contributionRateBp" INTEGER NOT NULL,
    "withAcre" BOOLEAN NOT NULL,
    "taxProvisionRateBp" INTEGER NOT NULL,
    "publisherId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AccountingRate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_number_key" ON "freelance"."Invoice"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_fileKey_key" ON "freelance"."Invoice"("fileKey");

-- CreateIndex
CREATE INDEX "Invoice_phaseId_idx" ON "freelance"."Invoice"("phaseId");

-- CreateIndex
CREATE INDEX "Invoice_contractorId_idx" ON "freelance"."Invoice"("contractorId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_opportunityId_month_key" ON "freelance"."Invoice"("opportunityId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingRate_publisherId_validFrom_key" ON "freelance"."AccountingRate"("publisherId", "validFrom");

-- AddForeignKey
ALTER TABLE "freelance"."Invoice" ADD CONSTRAINT "Invoice_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "freelance"."Opportunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."Invoice" ADD CONSTRAINT "Invoice_phaseId_fkey" FOREIGN KEY ("phaseId") REFERENCES "freelance"."MissionPhase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."Invoice" ADD CONSTRAINT "Invoice_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "freelance"."Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelance"."AccountingRate" ADD CONSTRAINT "AccountingRate_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Centièmes comparés en `numeric` (`quantity * 100` est inexact en float8) ; `IS NOT NULL` explicite, un CHECK qui vaut NULL passant.
ALTER TABLE "freelance"."Invoice" ADD CONSTRAINT "Invoice_quantity_check" CHECK ("quantity" > 0 AND "quantity"::numeric = round("quantity"::numeric, 2));
ALTER TABLE "freelance"."Invoice" ADD CONSTRAINT "Invoice_dailyRate_check" CHECK ("dailyRate" > 0);
ALTER TABLE "freelance"."Invoice" ADD CONSTRAINT "Invoice_vatRateBp_check" CHECK ("vatRateBp" IS NULL OR "vatRateBp" BETWEEN 0 AND 10000);
ALTER TABLE "freelance"."Invoice" ADD CONSTRAINT "Invoice_vatBaseCents_check" CHECK ("vatBaseCents" IS NULL OR ("vatBaseCents" > 0 AND "vatRateBp" IS NOT NULL AND "vatRateBp" > 0));
ALTER TABLE "freelance"."Invoice" ADD CONSTRAINT "Invoice_paidOn_check" CHECK ("paidOn" IS NULL OR "paidOn" >= "issuedOn");
ALTER TABLE "freelance"."Invoice" ADD CONSTRAINT "Invoice_issuedOn_check" CHECK ("issuedOn" >= "month");
ALTER TABLE "freelance"."Invoice" ADD CONSTRAINT "Invoice_size_check" CHECK ("size" IS NULL OR "size" > 0);
ALTER TABLE "freelance"."AccountingRate" ADD CONSTRAINT "AccountingRate_contributionRateBp_check" CHECK ("contributionRateBp" BETWEEN 0 AND 10000);
ALTER TABLE "freelance"."AccountingRate" ADD CONSTRAINT "AccountingRate_taxProvisionRateBp_check" CHECK ("taxProvisionRateBp" BETWEEN 0 AND 10000);
