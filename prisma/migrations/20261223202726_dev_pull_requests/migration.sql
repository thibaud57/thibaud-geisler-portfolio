-- CreateEnum
CREATE TYPE "dev_tracking"."DevPullRequestState" AS ENUM ('OPEN', 'MERGED', 'CLOSED');

-- AlterTable
ALTER TABLE "dev_tracking"."DevCard" ADD COLUMN     "pullRequestId" TEXT;

-- CreateTable
CREATE TABLE "dev_tracking"."DevPullRequest" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "repo" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "state" "dev_tracking"."DevPullRequestState" NOT NULL,
    "eventAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "DevPullRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevPullRequest_projectId_repo_number_key" ON "dev_tracking"."DevPullRequest"("projectId", "repo", "number");

-- CreateIndex
CREATE INDEX "DevCard_pullRequestId_idx" ON "dev_tracking"."DevCard"("pullRequestId");

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevCard" ADD CONSTRAINT "DevCard_pullRequestId_fkey" FOREIGN KEY ("pullRequestId") REFERENCES "dev_tracking"."DevPullRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dev_tracking"."DevPullRequest" ADD CONSTRAINT "DevPullRequest_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "dev_tracking"."DevProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
