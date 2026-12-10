-- Cloudflare, Inc., sous-traitant des sauvegardes quotidiennes de la base (registre, Traitements 5 à 7).
-- Bucket `portfolio-backups`, juridiction UE, 30 sauvegardes quotidiennes (docs/PRODUCTION.md § Backup & Recovery) :
-- une donnée supprimée de la base subsiste jusqu'à 30 jours dans les sauvegardes. L'entité est celle de la migration
-- `recipient_cloudflare_missions`.
-- Anthropic : la ligne couvre aussi les pièces de mission, et ne porte plus de cadre de transfert : Anthropic Ireland est
-- établie dans l'UE et transfère de son propre chef (responsable de traitement distinct), la section des transferts de la
-- politique ne doit lister que les destinataires qui transfèrent hors UE pour mon compte.
-- Instructions rejouables : le traitement lit l'entité écrite par la migration précédente.

INSERT INTO "public"."DataProcessing" (
  "id", "slug", "processorLegalEntityId", "kind", "purposeFr", "purposeEn",
  "dataCategories", "retentionPolicyKey", "legalBasis", "outsideEuFramework", "displayOrder", "updatedAt"
)
SELECT
  uuidv7(),
  'cloudflare-database-backups',
  "LegalEntity"."id",
  'STORAGE'::"public"."ProcessingKind",
  'Sauvegarde quotidienne de la base de données du site (demandes de contact, fiches de prospection, suivi des missions)',
  'Daily backup of the site''s database (contact requests, prospecting records, mission tracking)',
  ARRAY['IDENTITY', 'CONTACT', 'PROFESSIONAL_INFO']::"public"."DataCategory"[],
  'backups30Days',
  'LEGITIMATE_INTERESTS'::"public"."LegalBasis",
  'DATA_PRIVACY_FRAMEWORK'::"public"."OutsideEuFramework",
  (SELECT COALESCE(MAX("displayOrder"), 0) + 1 FROM "public"."DataProcessing"),
  now()
FROM "public"."LegalEntity"
WHERE "LegalEntity"."slug" = 'cloudflare-inc'
ON CONFLICT ("slug") DO NOTHING;

UPDATE "public"."DataProcessing"
SET
  "dataCategories" = ARRAY['IDENTITY', 'CONTACT', 'PROFESSIONAL_INFO', 'MISSION_DOCUMENTS']::"public"."DataCategory"[],
  "outsideEuFramework" = NULL,
  "updatedAt" = now()
WHERE "slug" = 'anthropic-ai-assistant';
