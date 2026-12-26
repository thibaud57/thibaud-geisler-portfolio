/*
  Warnings:

  - Added the required column `runUpdatedAt` to the `DevCardRun` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "dev_tracking"."DevCardRun" ADD COLUMN     "runUpdatedAt" TIMESTAMPTZ NOT NULL;
