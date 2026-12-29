-- CreateEnum
CREATE TYPE "finances"."LoanKind" AS ENUM ('IMMOBILIER', 'CONSOMMATION', 'ENTRE_PROCHES');

-- CreateEnum
CREATE TYPE "finances"."LoanDirection" AS ENUM ('EMPRUNTE', 'PRETE');

-- CreateEnum
CREATE TYPE "finances"."LoanPhaseNature" AS ENUM ('AMORTISSEMENT', 'DIFFERE', 'SUSPENSION');

-- CreateTable
CREATE TABLE "finances"."Loan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "finances"."LoanKind" NOT NULL,
    "direction" "finances"."LoanDirection" NOT NULL,
    "companyId" TEXT,
    "counterpartyName" TEXT,
    "capitalCents" INTEGER NOT NULL,
    "startedOn" DATE NOT NULL,
    "chargeDay" INTEGER NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finances"."LoanPhase" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "nature" "finances"."LoanPhaseNature" NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "rateBp" INTEGER NOT NULL,
    "paymentCents" INTEGER NOT NULL,
    "insuranceCents" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "LoanPhase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finances"."LoanBalance" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "on" DATE NOT NULL,
    "balanceCents" INTEGER NOT NULL,

    CONSTRAINT "LoanBalance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finances"."LoanDocument" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoanDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Loan_companyId_idx" ON "finances"."Loan"("companyId");

-- CreateIndex
CREATE INDEX "LoanPhase_loanId_idx" ON "finances"."LoanPhase"("loanId");

-- CreateIndex
CREATE UNIQUE INDEX "LoanBalance_loanId_on_key" ON "finances"."LoanBalance"("loanId", "on");

-- CreateIndex
CREATE UNIQUE INDEX "LoanDocument_fileKey_key" ON "finances"."LoanDocument"("fileKey");

-- CreateIndex
CREATE INDEX "LoanDocument_loanId_idx" ON "finances"."LoanDocument"("loanId");

-- AddForeignKey
ALTER TABLE "finances"."Loan" ADD CONSTRAINT "Loan_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "freelance"."Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finances"."LoanPhase" ADD CONSTRAINT "LoanPhase_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "finances"."Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finances"."LoanBalance" ADD CONSTRAINT "LoanBalance_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "finances"."Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finances"."LoanDocument" ADD CONSTRAINT "LoanDocument_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "finances"."Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "finances"."Loan" ADD CONSTRAINT "Loan_counterparty_check" CHECK (("companyId" IS NOT NULL) <> ("counterpartyName" IS NOT NULL AND btrim("counterpartyName") <> ''));
ALTER TABLE "finances"."Loan" ADD CONSTRAINT "Loan_capitalCents_check" CHECK ("capitalCents" > 0);
ALTER TABLE "finances"."Loan" ADD CONSTRAINT "Loan_chargeDay_check" CHECK ("chargeDay" BETWEEN 1 AND 31);
ALTER TABLE "finances"."LoanPhase" ADD CONSTRAINT "LoanPhase_rateBp_check" CHECK ("rateBp" BETWEEN 0 AND 10000);
ALTER TABLE "finances"."LoanPhase" ADD CONSTRAINT "LoanPhase_paymentCents_check" CHECK ("paymentCents" >= 0);
ALTER TABLE "finances"."LoanPhase" ADD CONSTRAINT "LoanPhase_insuranceCents_check" CHECK ("insuranceCents" >= 0);
ALTER TABLE "finances"."LoanPhase" ADD CONSTRAINT "LoanPhase_endsOn_check" CHECK ("endsOn" IS NULL OR "endsOn" >= "startsOn");
ALTER TABLE "finances"."LoanPhase" ADD CONSTRAINT "LoanPhase_suspension_check" CHECK ("nature" <> 'SUSPENSION' OR "paymentCents" = 0);
ALTER TABLE "finances"."LoanBalance" ADD CONSTRAINT "LoanBalance_balanceCents_check" CHECK ("balanceCents" >= 0);
ALTER TABLE "finances"."LoanDocument" ADD CONSTRAINT "LoanDocument_size_check" CHECK ("size" > 0);
