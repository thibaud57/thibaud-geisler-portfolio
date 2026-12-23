-- CreateEnum
CREATE TYPE "VatReturnFrequency" AS ENUM ('MENSUELLE', 'TRIMESTRIELLE');

-- CreateEnum
CREATE TYPE "freelance"."VatDeclarationKind" AS ENUM ('CA12', 'CA3_MENSUELLE', 'CA3_TRIMESTRIELLE', 'ACOMPTE_3514');

-- AlterTable
ALTER TABLE "Publisher" ADD COLUMN     "vatRegimeSince" DATE,
ADD COLUMN     "vatReturnFrequency" "VatReturnFrequency";

-- CreateTable
CREATE TABLE "freelance"."UrssafDeclaration" (
    "id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "dueOn" DATE NOT NULL,
    "declaredOn" DATE,
    "debitedOn" DATE,
    "notes" TEXT,
    "fileKey" TEXT,
    "fileName" TEXT,
    "size" INTEGER,
    "declaredRevenueEuros" INTEGER,
    "declaredContributionsEuros" INTEGER,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "UrssafDeclaration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."VatDeclaration" (
    "id" TEXT NOT NULL,
    "kind" "freelance"."VatDeclarationKind" NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "dueOn" DATE,
    "declaredOn" DATE,
    "debitedOn" DATE,
    "deductibleCents" INTEGER,
    "depositCents" INTEGER,
    "notes" TEXT,
    "fileKey" TEXT,
    "fileName" TEXT,
    "size" INTEGER,
    "declaredBaseCents" INTEGER,
    "declaredCollectedCents" INTEGER,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "VatDeclaration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UrssafDeclaration_month_key" ON "freelance"."UrssafDeclaration"("month");

-- CreateIndex
CREATE UNIQUE INDEX "UrssafDeclaration_fileKey_key" ON "freelance"."UrssafDeclaration"("fileKey");

-- CreateIndex
CREATE UNIQUE INDEX "VatDeclaration_fileKey_key" ON "freelance"."VatDeclaration"("fileKey");

-- CreateIndex
CREATE UNIQUE INDEX "VatDeclaration_kind_periodStart_key" ON "freelance"."VatDeclaration"("kind", "periodStart");

-- `IS NOT NULL` explicite là où un NULL ferait passer la contrainte.
ALTER TABLE "freelance"."UrssafDeclaration" ADD CONSTRAINT "UrssafDeclaration_debitedOn_check" CHECK ("debitedOn" IS NULL OR ("declaredOn" IS NOT NULL AND "debitedOn" >= "declaredOn"));
ALTER TABLE "freelance"."UrssafDeclaration" ADD CONSTRAINT "UrssafDeclaration_declaredRevenueEuros_check" CHECK ("declaredRevenueEuros" IS NULL OR "declaredRevenueEuros" >= 0);
ALTER TABLE "freelance"."UrssafDeclaration" ADD CONSTRAINT "UrssafDeclaration_declaredContributionsEuros_check" CHECK ("declaredContributionsEuros" IS NULL OR "declaredContributionsEuros" >= 0);
ALTER TABLE "freelance"."UrssafDeclaration" ADD CONSTRAINT "UrssafDeclaration_size_check" CHECK ("size" IS NULL OR "size" > 0);
ALTER TABLE "freelance"."VatDeclaration" ADD CONSTRAINT "VatDeclaration_period_check" CHECK ("periodEnd" >= "periodStart");
ALTER TABLE "freelance"."VatDeclaration" ADD CONSTRAINT "VatDeclaration_debitedOn_check" CHECK ("debitedOn" IS NULL OR ("declaredOn" IS NOT NULL AND "debitedOn" >= "declaredOn"));
ALTER TABLE "freelance"."VatDeclaration" ADD CONSTRAINT "VatDeclaration_deductibleCents_check" CHECK ("deductibleCents" IS NULL OR "deductibleCents" >= 0);
ALTER TABLE "freelance"."VatDeclaration" ADD CONSTRAINT "VatDeclaration_depositCents_check" CHECK (("kind" = 'ACOMPTE_3514') = ("depositCents" IS NOT NULL) AND ("depositCents" IS NULL OR "depositCents" >= 0));
ALTER TABLE "freelance"."VatDeclaration" ADD CONSTRAINT "VatDeclaration_declaredBaseCents_check" CHECK ("declaredBaseCents" IS NULL OR "declaredBaseCents" >= 0);
ALTER TABLE "freelance"."VatDeclaration" ADD CONSTRAINT "VatDeclaration_declaredCollectedCents_check" CHECK ("declaredCollectedCents" IS NULL OR "declaredCollectedCents" >= 0);
ALTER TABLE "freelance"."VatDeclaration" ADD CONSTRAINT "VatDeclaration_size_check" CHECK ("size" IS NULL OR "size" > 0);
