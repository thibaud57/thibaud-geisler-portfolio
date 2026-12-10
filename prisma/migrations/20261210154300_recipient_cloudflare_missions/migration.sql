-- Cloudflare, Inc., sous-traitant du stockage des documents de mission (registre, Traitement 7).
-- Adresse relue le 2026-12-10 sur https://www.cloudflare.com/cloudflare-customer-dpa/ (Annexe 1, importateur de données)
-- et https://www.cloudflare.com/privacypolicy/ (contact) : 101 Townsend Street, San Francisco, CA 94107.
-- Stockage en juridiction UE, accès possible depuis les États-Unis (support), d'où le DPF (clause 6.4 du DPA) et les CCT.
-- Anthropic : la portée missions rejoint la ligne de l'assistant IA, et son transfert vers les États-Unis y figure,
-- encadré par les clauses contractuelles types (le DPF n'est pas cité, certification non confirmée).
-- Instructions rejouables : le traitement lit l'entité que l'instruction précédente a écrite.

-- Entité et adresse (l'adresse n'est écrite que si l'entité n'existe pas encore)
WITH "new_address" AS (
  INSERT INTO "public"."Address" ("id", "street", "postalCode", "city", "country", "updatedAt")
  SELECT uuidv7(), '101 Townsend Street', '94107', 'San Francisco', 'US', now()
  WHERE NOT EXISTS (
    SELECT 1 FROM "public"."LegalEntity" WHERE "slug" = 'cloudflare-inc'
  )
  RETURNING "id"
)
INSERT INTO "public"."LegalEntity" ("id", "slug", "name", "legalForm", "addressId", "updatedAt")
SELECT uuidv7(), 'cloudflare-inc', 'Cloudflare, Inc.', 'INCORPORATED_US'::"public"."LegalForm", "id", now()
FROM "new_address"
ON CONFLICT ("slug") DO NOTHING;

-- Traitement rattaché à cette entité
INSERT INTO "public"."DataProcessing" (
  "id", "slug", "processorLegalEntityId", "kind", "purposeFr", "purposeEn",
  "dataCategories", "retentionPolicyKey", "legalBasis", "outsideEuFramework", "displayOrder", "updatedAt"
)
SELECT
  uuidv7(),
  'cloudflare-mission-documents',
  "LegalEntity"."id",
  'STORAGE'::"public"."ProcessingKind",
  'Stockage des documents de mission (pièces contractuelles, justificatifs des comptes rendus d''activité), qui peuvent porter des noms de signataires',
  'Storage of mission documents (contractual documents, supporting documents for activity reports), which may carry signatories'' names',
  ARRAY['IDENTITY', 'MISSION_DOCUMENTS']::"public"."DataCategory"[],
  'missionDocuments',
  'LEGITIMATE_INTERESTS'::"public"."LegalBasis",
  'DATA_PRIVACY_FRAMEWORK'::"public"."OutsideEuFramework",
  (SELECT COALESCE(MAX("displayOrder"), 0) + 1 FROM "public"."DataProcessing"),
  now()
FROM "public"."LegalEntity"
WHERE "LegalEntity"."slug" = 'cloudflare-inc'
ON CONFLICT ("slug") DO NOTHING;

-- Anthropic : l'assistant prépare et met à jour aussi les données de suivi des missions
UPDATE "public"."DataProcessing"
SET
  "purposeFr" = 'Assistant IA (Claude) qui consulte et met à jour les fiches de prospection et les données de suivi des missions (phases, pièces, comptes rendus d''activité) à la demande du responsable',
  "purposeEn" = 'AI assistant (Claude) that reads and updates prospecting records and mission tracking data (phases, documents, activity reports) at the controller''s request',
  "outsideEuFramework" = 'STANDARD_CONTRACTUAL_CLAUSES'::"public"."OutsideEuFramework",
  "updatedAt" = now()
WHERE "slug" = 'anthropic-ai-assistant';
