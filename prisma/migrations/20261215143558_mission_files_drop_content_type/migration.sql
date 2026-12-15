/*
  Warnings:

  - You are about to drop the column `contentType` on the `ActivityReportDocument` table. All the data in the column will be lost.
  - You are about to drop the column `contentType` on the `ContractDocument` table. All the data in the column will be lost.
  - You are about to drop the column `contentType` on the `WorkstreamDeliverable` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "freelance"."ActivityReportDocument" DROP COLUMN "contentType";

-- AlterTable
ALTER TABLE "freelance"."ContractDocument" DROP COLUMN "contentType";

-- AlterTable
ALTER TABLE "freelance"."WorkstreamDeliverable" DROP COLUMN "contentType";
