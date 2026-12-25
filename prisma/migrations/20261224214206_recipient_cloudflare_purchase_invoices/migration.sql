-- Cloudflare, Inc. : le stockage des documents couvre aussi les factures de la comptabilité (registre, Traitement 7).
-- Une facture d'achat nomme son fournisseur, parfois un entrepreneur individuel.
-- Catégorie et durée de la ligne : libellés `Legal.dataCategory.MISSION_DOCUMENTS` et `Legal.retention.missionDocuments`.

UPDATE "public"."DataProcessing"
SET
  "purposeFr" = 'Stockage des documents de mission et de comptabilité (pièces contractuelles, justificatifs des comptes rendus d''activité, factures), qui peuvent porter des noms de signataires ou de fournisseurs',
  "purposeEn" = 'Storage of mission and accounting documents (contractual documents, supporting documents for activity reports, invoices), which may carry the names of signatories or suppliers',
  "updatedAt" = now()
WHERE "slug" = 'cloudflare-mission-documents';
