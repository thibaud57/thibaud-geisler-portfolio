-- CreateEnum
CREATE TYPE "freelance"."AssistantTurnOutcome" AS ENUM ('DONE', 'FAILED', 'INTERRUPTED', 'EXPIRED');

-- CreateTable
CREATE TABLE "freelance"."AssistantConversation" (
    "id" TEXT NOT NULL,
    "agentConversationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startPage" TEXT NOT NULL,
    "lastMessageAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelance"."AssistantTurn" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "newSession" BOOLEAN NOT NULL,
    "reply" TEXT,
    "outcome" "freelance"."AssistantTurnOutcome",
    "failureReason" TEXT,
    "quotaResetsAt" TIMESTAMPTZ,
    "attachmentNames" TEXT[],
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantTurn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssistantConversation_agentConversationId_key" ON "freelance"."AssistantConversation"("agentConversationId");

-- CreateIndex
CREATE INDEX "AssistantConversation_lastMessageAt_idx" ON "freelance"."AssistantConversation"("lastMessageAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantTurn_runId_key" ON "freelance"."AssistantTurn"("runId");

-- CreateIndex
CREATE INDEX "AssistantTurn_conversationId_createdAt_idx" ON "freelance"."AssistantTurn"("conversationId", "createdAt");

-- AddForeignKey
ALTER TABLE "freelance"."AssistantTurn" ADD CONSTRAINT "AssistantTurn_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "freelance"."AssistantConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
