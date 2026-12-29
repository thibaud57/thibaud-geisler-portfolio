-- CreateEnum
CREATE TYPE "finances"."PlacementCategory" AS ENUM ('ACTIONS', 'OR', 'CRYPTO', 'EPARGNE', 'RETRAITE');

-- CreateEnum
CREATE TYPE "finances"."PlacementStatus" AS ENUM ('EN_COURS', 'EN_PAUSE', 'CLOTURE');

-- CreateTable
CREATE TABLE "finances"."Placement" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "category" "finances"."PlacementCategory" NOT NULL,
    "vehicle" TEXT NOT NULL,
    "targetShare" INTEGER,
    "monthlyPaymentCents" INTEGER NOT NULL DEFAULT 0,
    "paymentDay" INTEGER,
    "status" "finances"."PlacementStatus" NOT NULL DEFAULT 'EN_COURS',
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Placement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finances"."PlacementStatement" (
    "id" TEXT NOT NULL,
    "placementId" TEXT NOT NULL,
    "on" DATE NOT NULL,
    "valueCents" INTEGER NOT NULL,
    "paidInCents" INTEGER,
    "fileKey" TEXT,
    "fileName" TEXT,
    "size" INTEGER,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "PlacementStatement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Placement_companyId_idx" ON "finances"."Placement"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "PlacementStatement_fileKey_key" ON "finances"."PlacementStatement"("fileKey");

-- CreateIndex
CREATE UNIQUE INDEX "PlacementStatement_placementId_on_key" ON "finances"."PlacementStatement"("placementId", "on");

-- AddForeignKey
ALTER TABLE "finances"."Placement" ADD CONSTRAINT "Placement_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "freelance"."Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finances"."PlacementStatement" ADD CONSTRAINT "PlacementStatement_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "finances"."Placement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "finances"."Placement" ADD CONSTRAINT "Placement_targetShare_check" CHECK ("targetShare" BETWEEN 1 AND 100);
ALTER TABLE "finances"."Placement" ADD CONSTRAINT "Placement_monthlyPaymentCents_check" CHECK ("monthlyPaymentCents" >= 0);
ALTER TABLE "finances"."Placement" ADD CONSTRAINT "Placement_paymentDay_range_check" CHECK ("paymentDay" BETWEEN 1 AND 31);
ALTER TABLE "finances"."Placement" ADD CONSTRAINT "Placement_paymentDay_check" CHECK ("monthlyPaymentCents" = 0 OR "paymentDay" IS NOT NULL);
ALTER TABLE "finances"."PlacementStatement" ADD CONSTRAINT "PlacementStatement_valueCents_check" CHECK ("valueCents" >= 0);
ALTER TABLE "finances"."PlacementStatement" ADD CONSTRAINT "PlacementStatement_file_check" CHECK (("fileKey" IS NULL) = ("fileName" IS NULL) AND ("fileKey" IS NULL) = ("size" IS NULL));
ALTER TABLE "finances"."PlacementStatement" ADD CONSTRAINT "PlacementStatement_size_check" CHECK ("size" > 0);
