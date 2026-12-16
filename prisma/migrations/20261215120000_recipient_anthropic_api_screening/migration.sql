-- Relais du classifieur visuel d'agent-os par l'API Anthropic (registre, Traitement 7) : Anthropic Ireland, Limited
-- y est sous-traitant (DPA des conditions commerciales), distinct de son rôle de responsable pour l'assistant.
-- Conditions relues le 2026-12-15 : https://www.anthropic.com/legal/data-processing-addendum (SCC modules 2 et 3),
-- https://privacy.claude.com/en/articles/7996866 (entrées et sorties supprimées sous 30 jours).
-- Entité `anthropic-ireland` posée par 20261107005550_recipient_anthropic.

INSERT INTO "public"."DataProcessing" (
  "id", "slug", "processorLegalEntityId", "kind", "purposeFr", "purposeEn",
  "dataCategories", "retentionPolicyKey", "legalBasis", "outsideEuFramework", "displayOrder", "updatedAt"
)
SELECT
  uuidv7(),
  'anthropic-api-screening',
  "LegalEntity"."id",
  'AI_SCREENING'::"public"."ProcessingKind",
  'Détection d''injection de prompt dans les images et PDF joints aux agents IA, en relais quand l''abonnement Claude ne répond pas',
  'Prompt injection detection in the images and PDFs attached for the AI agents, as a fallback when the Claude subscription does not respond',
  ARRAY['IDENTITY', 'CONTACT', 'PROFESSIONAL_INFO']::"public"."DataCategory"[],
  'apiContent30Days',
  'LEGITIMATE_INTERESTS'::"public"."LegalBasis",
  'STANDARD_CONTRACTUAL_CLAUSES'::"public"."OutsideEuFramework",
  (SELECT COALESCE(MAX("displayOrder"), 0) + 1 FROM "public"."DataProcessing"),
  now()
FROM "public"."LegalEntity"
WHERE "LegalEntity"."slug" = 'anthropic-ireland'
ON CONFLICT ("slug") DO NOTHING;

-- OpenRouter crible aussi le texte des pièces jointes lues par les agents
UPDATE "public"."DataProcessing"
SET
  "purposeFr" = 'Détection d''injection de prompt dans les pages web et le texte des pièces jointes lus par les agents IA (modèle Jev de TypeSafe AI)',
  "purposeEn" = 'Prompt injection detection in the web pages and attachment text read by the AI agents (Jev model by TypeSafe AI)',
  "updatedAt" = now()
WHERE "slug" = 'openrouter-ai-screening';
