-- Seule instruction de la migration : CREATE INDEX CONCURRENTLY ne tourne pas dans une transaction, ce que Prisma ouvre dès qu'un script en compte plusieurs.
CREATE INDEX CONCURRENTLY "CrmJobRun_candidateId_createdAt_idx" ON "freelance"."CrmJobRun"("candidateId", "createdAt");
