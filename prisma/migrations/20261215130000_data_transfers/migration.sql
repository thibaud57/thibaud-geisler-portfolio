-- Transferts hors UE : un pays de destination et sa garantie par ligne, là où `outsideEuFramework` ne portait
-- qu'une garantie et laissait la page afficher le pays du siège (registre, colonne Transferts hors UE, 2026-12-15).

-- CreateTable
CREATE TABLE "public"."DataTransfer" (
    "id" TEXT NOT NULL,
    "processingId" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "framework" "public"."OutsideEuFramework" NOT NULL,

    CONSTRAINT "DataTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DataTransfer_processingId_country_key" ON "public"."DataTransfer"("processingId", "country");

-- AddForeignKey
ALTER TABLE "public"."DataTransfer" ADD CONSTRAINT "DataTransfer_processingId_fkey" FOREIGN KEY ("processingId") REFERENCES "public"."DataProcessing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Destinations relevées au registre. Une ligne ne s'insère que si son traitement existe : Calendly n'est posé par aucune
-- migration, les deux traitements Cloudflare par celles de la branche missions, jouées avant celle-ci en production.
-- Telegram : stockage aux Pays-Bas, partage possible avec les sociétés de son groupe (îles Vierges britanniques, Dubaï).
-- Jina : le Data Privacy Framework ne couvre que les États-Unis, Singapour relève des clauses contractuelles types.
INSERT INTO "public"."DataTransfer" ("id", "processingId", "country", "framework")
SELECT uuidv7(), p."id", t."country", t."framework"::"public"."OutsideEuFramework"
FROM (VALUES
  ('calendly-embedded', 'US', 'DATA_PRIVACY_FRAMEWORK'),
  ('sentry-error-monitoring', 'US', 'DATA_PRIVACY_FRAMEWORK'),
  ('telegram-agent-relay', 'VG', 'STANDARD_CONTRACTUAL_CLAUSES'),
  ('telegram-agent-relay', 'AE', 'STANDARD_CONTRACTUAL_CLAUSES'),
  ('openrouter-ai-screening', 'US', 'STANDARD_CONTRACTUAL_CLAUSES'),
  ('jina-web-search', 'US', 'DATA_PRIVACY_FRAMEWORK'),
  ('jina-web-search', 'SG', 'STANDARD_CONTRACTUAL_CLAUSES'),
  ('brightdata-web-search', 'IL', 'ADEQUACY_DECISION'),
  ('anthropic-api-screening', 'US', 'STANDARD_CONTRACTUAL_CLAUSES'),
  ('cloudflare-mission-documents', 'US', 'DATA_PRIVACY_FRAMEWORK'),
  ('cloudflare-database-backups', 'US', 'DATA_PRIVACY_FRAMEWORK')
) AS t("slug", "country", "framework")
JOIN "public"."DataProcessing" p ON p."slug" = t."slug"
ON CONFLICT ("processingId", "country") DO NOTHING;

-- Un traitement hors UE absent de la liste disparaîtrait de la section des transferts : la migration échoue plutôt.
DO $$
DECLARE missing TEXT;
BEGIN
  SELECT string_agg(p."slug", ', ') INTO missing
  FROM "public"."DataProcessing" p
  WHERE p."outsideEuFramework" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "public"."DataTransfer" d WHERE d."processingId" = p."id");
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'Traitements hors UE sans pays de destination : %', missing;
  END IF;
END $$;
