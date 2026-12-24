-- Cookie du choix de consentement : 365 jours.
UPDATE "public"."DataProcessing"
SET "retentionPolicyKey" = 'session12Months', "updatedAt" = now()
WHERE "retentionPolicyKey" = 'session13Months';

-- Journaux SMTP : durée fixée par les conditions du fournisseur.
UPDATE "public"."DataProcessing"
SET "retentionPolicyKey" = 'recipientTerms', "updatedAt" = now()
WHERE "retentionPolicyKey" = 'logs30Days';
