-- AlterTable
ALTER TABLE "freelance"."Purchase" ADD COLUMN     "expenseId" TEXT;

-- AddForeignKey
ALTER TABLE "freelance"."Purchase" ADD CONSTRAINT "Purchase_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "finances"."Expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;
