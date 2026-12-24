-- Journaux du serveur : bornés en volume par Docker, copie centralisée 30 jours.
UPDATE "public"."DataProcessing"
SET "retentionPolicyKey" = 'logsSizeCapped', "updatedAt" = now()
WHERE "retentionPolicyKey" = 'logs1Year';