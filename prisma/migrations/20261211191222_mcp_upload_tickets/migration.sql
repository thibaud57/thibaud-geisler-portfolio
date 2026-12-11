-- CreateTable
CREATE TABLE "McpUploadTicket" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "target" JSONB NOT NULL,
    "contentType" TEXT NOT NULL,
    "maxBytes" INTEGER NOT NULL,
    "keyId" TEXT,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "usedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpUploadTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "McpUploadTicket_tokenHash_key" ON "McpUploadTicket"("tokenHash");

-- CreateIndex
CREATE INDEX "McpUploadTicket_expiresAt_idx" ON "McpUploadTicket"("expiresAt");
