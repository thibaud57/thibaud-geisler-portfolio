-- CreateEnum
CREATE TYPE "freelance"."PurchaseCategory" AS ENUM ('MATERIEL', 'LOGICIEL', 'TELECOM', 'ASSURANCE', 'TRANSPORT', 'HOTEL', 'REPAS', 'FORMATION', 'HONORAIRES', 'VEHICULE', 'CADEAU', 'CARBURANT', 'AUTRE');

-- CreateEnum
CREATE TYPE "freelance"."PurchaseVatKind" AS ENUM ('FACTUREE', 'AUTOLIQUIDEE', 'SANS_TVA');

-- AlterTable
ALTER TABLE "freelance"."VatDeclaration" ADD COLUMN     "declaredPurchaseVatCents" INTEGER,
ADD COLUMN     "declaredSelfAssessedCents" INTEGER;

-- CreateTable
CREATE TABLE "freelance"."Purchase" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "supplier" TEXT NOT NULL,
    "invoiceNumber" TEXT,
    "category" "freelance"."PurchaseCategory" NOT NULL,
    "vatKind" "freelance"."PurchaseVatKind" NOT NULL,
    "htCents" INTEGER NOT NULL,
    "vatCents" INTEGER,
    "professionalShare" INTEGER NOT NULL DEFAULT 100,
    "issuedOn" DATE NOT NULL,
    "paidOn" DATE,
    "notes" TEXT,
    "fileKey" TEXT,
    "fileName" TEXT,
    "size" INTEGER,
    "vatDeclarationId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Purchase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Purchase_fileKey_key" ON "freelance"."Purchase"("fileKey");

-- CreateIndex
CREATE INDEX "Purchase_vatDeclarationId_idx" ON "freelance"."Purchase"("vatDeclarationId");

-- CreateIndex
CREATE UNIQUE INDEX "Purchase_supplier_invoiceNumber_key" ON "freelance"."Purchase"("supplier", "invoiceNumber");

-- AddForeignKey
ALTER TABLE "freelance"."Purchase" ADD CONSTRAINT "Purchase_vatDeclarationId_fkey" FOREIGN KEY ("vatDeclarationId") REFERENCES "freelance"."VatDeclaration"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- `IS NOT NULL` explicite là où un NULL ferait passer la contrainte.
ALTER TABLE "freelance"."Purchase" ADD CONSTRAINT "Purchase_htCents_check" CHECK ("htCents" > 0);
ALTER TABLE "freelance"."Purchase" ADD CONSTRAINT "Purchase_vatCents_check" CHECK (("vatKind" = 'FACTUREE') = ("vatCents" IS NOT NULL) AND ("vatCents" IS NULL OR "vatCents" >= 0));
ALTER TABLE "freelance"."Purchase" ADD CONSTRAINT "Purchase_professionalShare_check" CHECK ("professionalShare" BETWEEN 1 AND 100);
ALTER TABLE "freelance"."Purchase" ADD CONSTRAINT "Purchase_size_check" CHECK ("size" IS NULL OR "size" > 0);
ALTER TABLE "freelance"."VatDeclaration" ADD CONSTRAINT "VatDeclaration_declaredSelfAssessedCents_check" CHECK ("declaredSelfAssessedCents" IS NULL OR "declaredSelfAssessedCents" >= 0);
ALTER TABLE "freelance"."VatDeclaration" ADD CONSTRAINT "VatDeclaration_declaredPurchaseVatCents_check" CHECK ("declaredPurchaseVatCents" IS NULL OR "declaredPurchaseVatCents" >= 0);
