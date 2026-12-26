-- AlterTable
ALTER TABLE "freelance"."AccountingRate" ADD COLUMN     "microCeilingCents" INTEGER;

-- CHECK que le schéma Prisma ne sait pas exprimer : un plafond absent est permis, jamais nul ni négatif.
ALTER TABLE "freelance"."AccountingRate" ADD CONSTRAINT "AccountingRate_microCeilingCents_check" CHECK ("microCeilingCents" IS NULL OR "microCeilingCents" > 0);
