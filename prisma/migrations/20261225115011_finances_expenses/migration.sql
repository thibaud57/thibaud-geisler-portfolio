-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "finances";

-- CreateEnum
CREATE TYPE "finances"."ExpenseUsage" AS ENUM ('PERSO', 'PRO');

-- CreateEnum
CREATE TYPE "finances"."ExpenseCategory" AS ENUM ('LOGEMENT', 'ALIMENTATION', 'TRANSPORT', 'ASSURANCE', 'SANTE', 'LOISIRS', 'TELECOM', 'LOGICIEL', 'IMPOT', 'AUTRE');

-- CreateEnum
CREATE TYPE "finances"."ExpenseFrequency" AS ENUM ('HEBDOMADAIRE', 'MENSUEL', 'TRIMESTRIEL', 'SEMESTRIEL', 'ANNUEL');

-- CreateTable
CREATE TABLE "finances"."Expense" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "companyId" TEXT,
    "usage" "finances"."ExpenseUsage" NOT NULL,
    "category" "finances"."ExpenseCategory" NOT NULL,
    "frequency" "finances"."ExpenseFrequency" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "firstChargeOn" DATE,
    "endsOn" DATE,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Expense_companyId_idx" ON "finances"."Expense"("companyId");

-- AddForeignKey
ALTER TABLE "finances"."Expense" ADD CONSTRAINT "Expense_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "freelance"."Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "finances"."Expense" ADD CONSTRAINT "Expense_amountCents_check" CHECK ("amountCents" > 0);
ALTER TABLE "finances"."Expense" ADD CONSTRAINT "Expense_endsOn_check" CHECK ("endsOn" IS NULL OR "firstChargeOn" IS NULL OR "endsOn" >= "firstChargeOn");
