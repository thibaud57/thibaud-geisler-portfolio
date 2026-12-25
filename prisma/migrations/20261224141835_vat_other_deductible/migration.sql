-- AlterTable
ALTER TABLE "freelance"."VatDeclaration" RENAME COLUMN "deductibleCents" TO "otherDeductibleCents";

-- RenameConstraint
ALTER TABLE "freelance"."VatDeclaration" RENAME CONSTRAINT "VatDeclaration_deductibleCents_check" TO "VatDeclaration_otherDeductibleCents_check";
