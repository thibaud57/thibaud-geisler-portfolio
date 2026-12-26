-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "dev_tracking";

-- CreateEnum
CREATE TYPE "dev_tracking"."DevProjectStatus" AS ENUM ('CONCEPTION', 'ACTIF', 'EN_PAUSE', 'ARCHIVE');

-- CreateTable
CREATE TABLE "dev_tracking"."DevProject" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "dev_tracking"."DevProjectStatus" NOT NULL DEFAULT 'CONCEPTION',
    "repo" TEXT,
    "details" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "DevProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dev_tracking"."DevProjectPublicProject" (
    "projectId" TEXT NOT NULL,
    "devProjectId" TEXT NOT NULL,

    CONSTRAINT "DevProjectPublicProject_pkey" PRIMARY KEY ("projectId")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevProject_repo_key" ON "dev_tracking"."DevProject"("repo");

-- CreateIndex
CREATE INDEX "DevProject_status_idx" ON "dev_tracking"."DevProject"("status");

-- CreateIndex
CREATE INDEX "DevProjectPublicProject_devProjectId_idx" ON "dev_tracking"."DevProjectPublicProject"("devProjectId");

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevProjectPublicProject" ADD CONSTRAINT "DevProjectPublicProject_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevProjectPublicProject" ADD CONSTRAINT "DevProjectPublicProject_devProjectId_fkey" FOREIGN KEY ("devProjectId") REFERENCES "dev_tracking"."DevProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
