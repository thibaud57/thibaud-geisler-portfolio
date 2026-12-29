-- CreateEnum
CREATE TYPE "finances"."BankAccountKind" AS ENUM ('PRO', 'PERSO', 'PROVISION');

-- CreateTable
CREATE TABLE "finances"."BankAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" "finances"."BankAccountKind" NOT NULL,
    "balanceCents" INTEGER NOT NULL,
    "balanceOn" DATE NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "BankAccount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BankAccount_companyId_idx" ON "finances"."BankAccount"("companyId");

-- AddForeignKey
ALTER TABLE "finances"."BankAccount" ADD CONSTRAINT "BankAccount_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "freelance"."Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
