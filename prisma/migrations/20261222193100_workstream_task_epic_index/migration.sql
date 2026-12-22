-- Seule instruction de la migration : CREATE INDEX CONCURRENTLY ne tourne pas dans une transaction, ce que Prisma ouvre dès qu'un script en compte plusieurs.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "WorkstreamTask_epicId_idx" ON "freelance"."WorkstreamTask"("epicId");
