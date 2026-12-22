---
feature: "Feature 6 : Domaine freelance Comptabilité"
subproject: "factures-donnees"
goal: "Poser le modèle et la logique métier des factures émises dans Indy et enregistrées dans l'app, avec leurs montants calculés, les taux datés de la société de l'éditeur et le PDF déposé dans le bucket admin."
status: "implemented"
complexity: "L"
tdd_scope: "full"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: []
date: "2026-12-22"
---

# Données des factures et des taux de la société

## Scope

Couvre le schéma, la logique de domaine, les lectures et les Server Actions des factures enregistrées depuis le CRA d'un mois (numéro Indy contrôlé, unité Jour ou Heure, TVA, dates, PDF) et des taux datés de la société de l'éditeur (cotisations, ACRE, provision d'impôt), ainsi que les règles déduites (montants, échéance, statut, continuité des numéros, totaux) et les gardes que la facture pose sur la phase et l'opportunité. Exclut tout écran, la card des taux sur la fiche de la société comprise (sub-project 02), la facture « à établir » déduite d'un CRA sans facture (02), les déclarations URSSAF et TVA (03), les outils MCP (05) et la reprise des factures Notion (06).

### État livré

À la fin de ce sub-project, on peut : faire passer les tests d'intégration qui enregistrent, sur le CRA d'un mois d'une mission acceptée, une facture qui prend le TJM de la phase, la quantité du CRA et le cocontractant de la phase, puis lisent ses montants (HT, TVA, TTC, cotisations, provision, net réel) égaux au centime aux formules de la base Notion Facturation, son échéance et son statut et voient refuser un numéro en doublon.

## Dependencies

Aucune : ce sub-project est autoporté.

## Files touched

- **À modifier** : `prisma/schema.prisma` (enum `InvoiceUnit`, modèles `Invoice` et `AccountingRate` dans le schema `freelance`, relations sur `Opportunity`, `MissionPhase`, `Company` et `Publisher`)
- **À créer** : `prisma/migrations/<horodatage>_invoices/migration.sql` (tables, contraintes `CHECK` nommées `<Modèle>_<règle>_check`)
- **À modifier** : `src/lib/ids.ts` (ids typés `InvoiceId`, `AccountingRateId`)
- **À créer** : `src/lib/comptabilite/invoice-amounts.ts` (HT, taux horaire, TVA, TTC, cotisations, net, provision, net réel, en centimes)
- **À créer** : `src/lib/comptabilite/invoices.ts` (échéance, statut, numéro et rang, trous de numérotation, totaux, valeurs par défaut depuis le CRA et la phase ; `INVOICE_STATUS_LABELS`, `INVOICE_UNIT_LABELS`, `INVOICE_FIELD_LABELS`, les glyphes des statuts relevant de l'écran du 02)
- **À créer** : `src/lib/comptabilite/accounting-rates.ts` (taux en vigueur à une date, date d'application d'une facture ; `ACCOUNTING_RATE_FIELD_LABELS`)
- **À créer** : `src/lib/comptabilite/invoice-files.ts` (extension admise : `pdf`)
- **À créer** : `src/lib/schemas/invoice.ts`, `src/lib/schemas/accounting-rate.ts`
- **À modifier** : `src/lib/schemas/fields.ts` (champs pourcentage en points de base et montant en centimes)
- **À modifier** : `src/lib/asset-keys.ts` (dossier `ACCOUNTING_FOLDER = "freelance/comptabilite"`, constructeur `invoiceFileKey`)
- **À modifier** : `src/lib/admin/routes.ts` (constante `ADMIN_BILLING_PATH = "/admin/facturation"`, invalidée par les actions)
- **À créer** : `src/server/comptabilite/storage.ts` (dépôt et suppression d'un fichier sous `freelance/comptabilite/`, sur `withCheckedStoredFile` de `src/server/missions/storage.ts`)
- **À modifier** : `src/server/missions/storage.ts` (le dossier autorisé d'un dépôt, `freelance/missions` en dur, devient un paramètre que les appelants existants passent), `src/server/missions/workstream-deliverables.ts` (appelant direct de `putMissionFile`), `src/server/missions/storage.test.ts` (appels mis à jour)
- **À créer** : `src/server/comptabilite/invoices.ts` (création depuis un CRA, modification, dépôt du PDF, suppression)
- **À créer** : `src/server/comptabilite/accounting-rates.ts` (création, modification, suppression d'un taux de la société de l'éditeur)
- **À créer** : `src/server/queries/comptabilite.ts` (factures avec montants et statut déduits, cocontractant et client final ; taux de la société ; types `AdminInvoice`, `AdminAccountingRate`)
- **À créer** : `src/server/actions/invoices.ts` + `.types.ts`, `src/server/actions/accounting-rates.ts` + `.types.ts`
- **À créer** : `src/server/actions/_support/accounting-caches.ts` (invalide `ADMIN_BILLING_PATH` et la mise en page de `ADMIN_MISSIONS_PATH`, dont la card Phases liste les factures au 02)
- **À modifier** : `src/server/record-version.ts` (`Invoice` et `AccountingRate` rejoignent `LOCKABLE_TABLES`)
- **À modifier** : `src/server/missions/locks.ts` (`Invoice` rejoint `OWNER_READS`, son opportunité se verrouille avant elle)
- **À modifier** : `src/server/missions/mission-data.ts` (`hasMissionData` compte aussi les factures)
- **À modifier** : `src/server/missions/phases.ts` (`deleteMissionPhase` refuse une phase qui porte une facture : code `has_invoices`)
- **À modifier** : `src/server/crm/companies.ts`, `src/server/queries/companies.ts`, `src/lib/crm/companies.ts`, `src/server/actions/companies.ts` et `.types.ts`, `src/server/mcp/crm/delete-refusals.ts` (cause `invoices` du refus `company_in_use` : une entreprise restée cocontractante d'une facture ne se supprime pas)
- **À modifier** : `src/server/actions/mission-phases.ts` (refus rendu par code : `has_invoices` à côté de `has_activity_reports`, là où le message est constant)
- **À modifier** : `src/components/features/admin/missions/DeletePhaseDialog.tsx` (texte du refus `has_invoices` dans `denials`)
- **À modifier** : `src/server/queries/legal.ts` (`PUBLISHER_SLUG` exporté, lecture sans cache de l'id de l'éditeur pour les services)
- **À modifier** : `src/server/mcp/missions/entities/phase.ts` (message MCP du refus `has_invoices`, écrit par code : aucun type ne l'exige)
- **À modifier** : `src/server/queries/assets.ts` et `src/server/actions/assets.ts` (une clé référencée par une facture est « utilisée » et ne se supprime pas depuis l'écran Assets)
- **À modifier** : `src/testing/test-tables.ts` (`Invoice` et `AccountingRate` dans `TABLE_SCHEMAS`, liste `ACCOUNTING_TEST_TABLES`)
- **À modifier** : `src/testing/prisma.ts` (`seedInvoice`, `seedAccountingRate`, `seedPublisher` si absent)
- **À créer** : les fichiers de test listés en § Tests à écrire
- **À modifier** : `docs/ARCHITECTURE.md` (domaine `comptabilite` dans la structure du code, dossier `freelance/comptabilite/` de `portfolio-admin`)
- **À modifier** : `docs/PRODUCTION.md` (format et plafond du PDF de facture ; Logging : jamais de montant dans un log)
- **À modifier** : `docs/registre-traitements.md` (Traitement 7 : données de facturation des cocontractants, conservation existante de 10 ans)

## Architecture approach

- **Facture enregistrée, jamais produite** : Indy émet la facture, l'app enregistre la facture émise et son PDF (BRAINSTORM § Feature 6, ADR-028, ADR-020). Une fiche est une facture émise : numéro et date d'émission obligatoires. La facture « à établir » n'est pas une fiche, c'est un CRA sans facture, que le 02 montre.
- **Schema `freelance`**, ids `uuid(7)`, dates `@db.Date`, horodatages `@db.Timestamptz`, aucun `@map` (`.claude/rules/prisma/schema-migrations.md`, `.claude/rules/prisma/data-modeling.md`, ADR-018).
- **Modèle** :
  - `Invoice` : `opportunityId` (`Restrict`), `phaseId` (`Restrict`), `contractorId` (`Company`, relation nommée `"InvoiceContractor"`, `Restrict`, figé sur la facture comme le TJM), `month` (`@db.Date`, 1er du mois de prestation, comme `ActivityReport.month`), `number` (unique, tel qu'imprimé par Indy), `issuedOn` (`@db.Date`), `paidOn` optionnelle, `unit` (`InvoiceUnit` : `JOUR`, `HEURE`), `quantity` (`Float`, jours ou heures), `dailyRate` (entier, euros, figé sur la facture), `vatRateBp` optionnel (taux de TVA en points de base : nul = franchise en base, 0 = autoliquidation), `vatBaseCents` optionnel (base HT soumise d'une facture mixte), `notes` optionnelle, `fileKey` optionnelle et unique avec `fileName` et `size` (comme `ContractDocument`) ; `@@unique([opportunityId, month])`, `@@index([phaseId])`, `@@index([contractorId])`.
  - `AccountingRate` : taux daté de la société de l'éditeur, `publisherId` (`Publisher`, `Cascade`, schema `public`), `validFrom` (`@db.Date`), `contributionRateBp` (taux de cotisations en points de base), `withAcre` (le taux est réduit par l'ACRE, affiché à côté du taux), `taxProvisionRateBp` ; `@@unique([publisherId, validFrom])`. Il se range avec ce que la société de l'éditeur porte déjà pour la comptabilité (`vatLiableSince`, `vatRegime`) : les taux décrivent la micro-entreprise du propriétaire.
- **Contraintes `CHECK`** : `quantity > 0` et au centième, comparée en `numeric` (`quantity::numeric = round(quantity::numeric, 2)`), le produit flottant `quantity * 100` étant inexact pour un centième comme 8,2, `dailyRate > 0`, `vatRateBp` entre 0 et 10 000, `vatBaseCents > 0` et seulement avec `vatRateBp > 0`, `paidOn >= issuedOn`, `issuedOn >= month`, `size > 0` ; sur `AccountingRate`, les deux taux entre 0 et 10 000.
- **Montants en centimes, taux en points de base**, calculés et jamais stockés (`src/lib/comptabilite/invoice-amounts.ts`), formules de la base Notion Facturation. La quantité passe d'abord en centièmes entiers (`q = round(quantity × 100)`), pour que les produits restent entiers ; chaque `round` porte sur un montant positif, arrondi au demi supérieur comme la fonction `round` de Notion (`Math.round`) :
  - HT au jour = `q × dailyRate` ; à l'heure, taux horaire `round(dailyRate × 100 / 7)` puis HT = `round(q × taux horaire / 100)` ;
  - TVA = 0 en franchise ou en autoliquidation, sinon `round((vatBaseCents ?? HT) × vatRateBp / 10 000)` ; TTC = nul en franchise, sinon HT + TVA ;
  - cotisations à l'euro, sur le HT : `round(HT × contributionRateBp / 1 000 000) × 100` ; net après cotisations = HT − cotisations ;
  - provision = `round(HT × taxProvisionRateBp / 10 000)` ; net réel = net après cotisations − provision ;
  - sans taux en vigueur à la date d'application, cotisations, net, provision et net réel valent `null` avec le motif `rate_missing` : jamais un 0 silencieux.
- **Taux appliqué** : celui de la ligne de plus grand `validFrom` inférieur ou égal à la date d'application, qui est `paidOn`, à défaut l'échéance. Les cotisations se doivent sur l'encaissé : la période ACRE est une ligne au taux réduit, sans case à cocher par facture. Une ligne reste en vigueur jusqu'à la suivante : seule une date d'application antérieure à la première ligne rend `rate_missing`. Un nouveau taux se saisit avant sa date d'effet, le précédent s'appliquant jusque-là. Un taux corrigé recalcule les factures qu'il couvre ; supprimer un taux est permis, les factures qu'il couvrait passent à `rate_missing` ou au taux précédent.
- **Règles déduites, pures** (`src/lib/comptabilite/invoices.ts`, la date du jour passée en `today` comme `phaseStatus`) :
  - échéance = `issuedOn` + 30 jours (délai imprimé par Indy, sans date) ;
  - statut, dans cet ordre : `PAYEE` (`paidOn` renseignée), `EN_RETARD` (`today` après l'échéance), sinon `EN_ATTENTE` ;
  - numéro : forme `F<AAAAMM>-<rang>`, `AAAAMM` égal au mois de `issuedOn`, rang entier de 1 à 9999 lu dans le numéro (au-delà, `number_invalid` : une faute de frappe remplirait la liste des trous). Le rang est un compteur global continu, jamais remis à zéro ni par an ni par mois (base Notion Facturation, PDF Indy relevés sur le Drive le 2026-12-22) ; l'unicité porte sur `number`. Trous = rangs manquants entre 1 et le plus grand rang de tout l'historique, signalés sans bloquer ;
  - totaux d'une liste : facturé, encaissé (`paidOn` renseignée) et en attente, chacun en HT et en TTC ;
  - valeurs par défaut d'une facture créée depuis un CRA : unité `JOUR`, quantité = `workedDays` du CRA, `dailyRate` = TJM de sa phase.
- **Lien au CRA** : une facture se crée depuis un CRA (`activityReportId` en entrée), dont elle recopie `opportunityId`, `month` et `phaseId` et le cocontractant de cette phase dans `contractorId`. Elle ne pointe pas le CRA : un CRA supprimé laisse sa facture, avec sa mission, son mois, sa phase et son cocontractant. Le client final est celui de l'opportunité (`missionClientIdOf`). Changer le cocontractant ou les dates d'une phase après coup ne touche pas ses factures, aucune garde de plus sur la phase.
- **Modification d'une facture** : se modifient `number`, `issuedOn`, `paidOn`, `unit`, `quantity`, `dailyRate`, `vatRateBp`, `vatBaseCents`, `notes` et le PDF, facture payée comprise (corriger une saisie) ; `opportunityId`, `month`, `phaseId` et `contractorId` sont fixés à la création. Un changement de `number` ou de `issuedOn` revérifie `number_taken`, `number_invalid` et `number_month_mismatch` sur les valeurs résultantes, un changement de quantité, d'unité, de taux ou de base revérifie `vat_base_exceeds_total` et `vat_base_without_rate`, un changement de date revérifie `issued_before_month`, `paid_before_issue` et `paid_in_future`. Changer l'unité sans donner la quantité est refusé (`quantity_required`) : des jours ne se relisent pas en heures.
- **Logique de domaine dans `src/server/comptabilite/`**, commune à l'admin et aux outils MCP du 05 (ADR-025), sur le modèle de `src/server/missions/phases.ts` : une fonction par écriture, sans `FormData`, erreur attendue en `DomainResult` (`src/server/result.ts`), mise à jour par patch `Partial<…Input>` (champ absent inchangé, `null` efface). Les Server Actions ne font qu'adapter, par `saveEntity` et `deleteEntity` (`src/server/actions/_support/shared.ts`, `.claude/rules/nextjs/server-actions.md`) : `getCurrentUser()` en première ligne hors de `createActionLogger` (`.claude/rules/nextjs/server-actions-security.md`), `safeParse` (`.claude/rules/zod/validation.md`), schémas au niveau module avec enums importés de `@/generated/prisma/browser` (`.claude/rules/zod/schemas.md`, `.claude/rules/typescript/conventions.md`).
- **Création d'une facture** : la transaction prend `lockAcceptedOpportunity` (`src/server/missions/locks.ts`) sur l'opportunité du CRA en premier ordre, relit le CRA et sa phase, applique les valeurs par défaut aux champs absents puis écrit. Refus : `report_not_found`, `opportunity_not_accepted`, `invoice_exists` (déjà une facture pour la mission et le mois), `number_taken`, `number_invalid`, `number_month_mismatch`, `quantity_required` (CRA à 0 jour ou unité `HEURE` sans quantité), `vat_base_exceeds_total`, `vat_base_without_rate` (base soumise sans taux positif), `issued_before_month`, `paid_before_issue`, `paid_in_future`.
- **Concurrence admin et agents** : modifier une facture ou un taux prend `lockRow` en premier ordre de transaction puis `checkRowVersion` (`src/server/record-version.ts`, `.claude/rules/prisma/locking.md`) ; la facture passe par `lockOwnedRow`, son opportunité verrouillée avant elle (ordre de `src/server/missions/locks.ts`).
- **Taux de la société** : un taux appartient à l'éditeur (`Publisher`), que le service résout côté serveur par la lecture existante de `src/server/queries/legal.ts` : l'entrée ne porte pas de `publisherId` (single-user). Refus : `publisher_not_found` (base sans éditeur), `rate_date_taken`, `stale`.
- **Gardes** : supprimer une phase qui porte une facture est refusé (`has_invoices`) ; quitter `ACCEPTEE` ou supprimer une opportunité qui porte une facture est refusé par le `has_mission_data` existant, `hasMissionData` comptant les factures. Supprimer une facture est permis (la facture légale vit dans Indy) et retire son PDF.
- **PDF** : dépôt par Server Action vers `adminR2` uniquement (`.claude/rules/nextjs/assets.md`), `checkDeposit` (`src/server/file-proof.ts`, plafond `MAX_FILE_BYTES`), extension `pdf` seule. Clé `freelance/comptabilite/factures/<uuid>.pdf`, le `<uuid>` tiré au dépôt (`newFileToken`), gardée par la route admin (`isGuardedAssetKey`), hors `ASSET_FOLDERS`. Ordre des effets repris de `withStoredMissionFile` : dépôt R2 puis transaction, objet supprimé si la transaction échoue ; à la suppression, transaction puis R2, un échec R2 laisse un objet orphelin loggé en `warn`. Un PDF remplacé reçoit une nouvelle clé et l'ancien objet est supprimé. Le PDF est facultatif à la création : un agent crée la fiche puis dépose le fichier (05).
- **Lectures** (`src/server/queries/comptabilite.ts`, `server-only`, sans cache comme `src/server/queries/missions.ts`) : `findInvoicesForAdmin(now)` rend chaque facture avec ses montants, son échéance, son statut au jour de Paris (`zonedToday`), son cocontractant et son client final en `CompanyRef` (logo compris), le libellé de sa phase, son taux appliqué, son mois et sa `version` (`recordVersion([updatedAt])`), plus les trous de numérotation ; `findAccountingRatesForAdmin()` rend les taux de la société par `validFrom` croissant.
- **Logs** : événements `invoice:*` et `accounting_rate:*`, avec ids, clés et tailles seulement, jamais un montant, un taux ni un nom d'entreprise (`.claude/rules/pino/usage.md`).
- **Tests** : règles pures en unit, mutations et lectures sur la base de test (`*.integration.test.ts`, `src/testing/prisma.ts`), R2 mocké par `vi.mock("@/lib/r2")` avec `src/testing/upload.ts` et `pdfBytes()` de `src/testing/files.ts` (`.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`, `.claude/rules/nextjs/tests.md`, `.claude/rules/prisma/client-setup.md`). Montants, taux et noms de test fictifs (Acme, Globex), le dépôt étant public.

## Acceptance criteria

### Scénario 1 : facture au jour depuis le CRA
**GIVEN** une mission acceptée chez Acme via l'ESN Globex, une phase « BDC T1 » de TJM 600 dont Globex est le cocontractant, son CRA de janvier 2027 à 19,5 jours et un taux de la société en vigueur depuis le 2027-01-01 à 25,8 % de cotisations et 10 % de provision
**WHEN** l'admin enregistre sur ce CRA la facture `F202701-1` émise le 2027-01-31, TVA 20 %, sans quantité ni TJM
**THEN** la facture prend 19,5 jours, un TJM de 600 et Globex pour cocontractant
**AND** elle vaut 11 700,00 HT, 2 340,00 de TVA et 14 040,00 TTC, échéance le 2027-03-02
**AND** ses cotisations valent 3 019,00, son net après cotisations 8 681,00, sa provision 1 170,00 et son net réel 7 511,00

### Scénario 2 : facture à l'heure en franchise
**GIVEN** une phase de TJM 600 et le CRA du mois
**WHEN** l'admin enregistre une facture à l'unité `HEURE` de 30,25 heures, sans taux de TVA
**THEN** le taux horaire vaut 85,71 et le HT 2 592,73
**AND** la TVA vaut 0 et le TTC est vide

### Scénario 3 : facture mixte en sortie de franchise
**GIVEN** une facture de 11 700,00 HT au taux de 20 %
**WHEN** l'admin renseigne une base HT soumise de 5 000,00
**THEN** la TVA vaut 1 000,00 et le TTC 12 700,00
**AND** une base soumise supérieure au HT est refusée (`vat_base_exceeds_total`)

### Scénario 4 : statut déduit
**GIVEN** trois factures émises le 2027-01-31 : l'une payée le 2027-02-15, deux sans paiement
**WHEN** leur statut est lu le 2027-03-02 pour les deux premières et le 2027-03-03 pour la troisième
**THEN** elles valent respectivement `PAYEE`, `EN_ATTENTE` et `EN_RETARD`

### Scénario 5 : numéro contrôlé
**GIVEN** une facture `F202701-1` déjà enregistrée
**WHEN** l'admin enregistre une autre facture numérotée `F202701-1`, une facture `F202702-2` émise en janvier, ou une facture `INV-2`
**THEN** elles sont refusées, respectivement `number_taken`, `number_month_mismatch` et `number_invalid`

### Scénario 6 : trou de numérotation
**GIVEN** des factures de rangs 1, 2 et 4
**WHEN** la liste des factures est lue
**THEN** le rang 3 est signalé manquant

### Scénario 7 : taux appliqué à l'encaissement
**GIVEN** un taux à 12,9 % avec ACRE depuis le 2027-01-01 et un taux à 25,8 % sans ACRE depuis le 2028-01-01
**WHEN** une facture émise le 2027-12-01 est payée le 2028-01-10, une autre émise le 2027-11-20 restant impayée
**THEN** la première prend 25,8 % et la seconde 12,9 %, son échéance tombant le 2027-12-20

### Scénario 8 : taux absent
**GIVEN** aucun taux de la société en vigueur à la date d'application d'une facture
**WHEN** ses montants sont lus
**THEN** HT, TVA et TTC sont calculés
**AND** cotisations, net, provision et net réel valent `null` avec le motif `rate_missing`

### Scénario 9 : une facture par CRA
**GIVEN** le CRA de janvier 2027 d'une mission, déjà facturé
**WHEN** l'admin enregistre une seconde facture sur ce CRA
**THEN** elle est refusée (`invoice_exists`)

### Scénario 10 : PDF de la facture
**GIVEN** une facture enregistrée sans PDF
**WHEN** l'admin dépose son PDF Indy
**THEN** le fichier est écrit sur `portfolio-admin` sous `freelance/comptabilite/factures/<uuid>.pdf`
**AND** une image ou un PDF annoncé sous une autre extension est refusé et rien n'est écrit sur R2 ni en base

### Scénario 11 : CRA supprimé, facture gardée
**GIVEN** une facture enregistrée sur le CRA de janvier 2027
**WHEN** l'admin supprime ce CRA
**THEN** la facture reste avec sa mission, son mois, sa phase et ses montants

### Scénario 12 : phase et opportunité protégées
**GIVEN** une phase qui porte une facture
**WHEN** l'admin supprime la phase, repasse l'opportunité « En pause » ou la supprime
**THEN** l'écriture est refusée (`has_invoices` pour la phase, `has_mission_data` pour l'opportunité)

## Tests à écrire

### Unit
- `src/lib/comptabilite/invoice-amounts.test.ts` :
  - HT au jour, demi-journées comprises
  - HT à l'heure : taux horaire arrondi au centime puis total arrondi au centime
  - TVA en franchise (taux nul), en autoliquidation (taux 0), au taux, sur base mixte
  - TTC vide en franchise, égal au HT en autoliquidation
  - cotisations arrondies à l'euro, net, provision au centime, net réel
  - taux absent : montants après cotisations à `null` avec `rate_missing`
- `src/lib/comptabilite/invoices.test.ts` :
  - échéance à 30 jours, à cheval sur un mois de 28 jours
  - statut : payée, en attente le jour de l'échéance, en retard le lendemain
  - numéro : forme, mois d'émission, rang lu ; trous de rangs, aucun trou sur une suite complète
  - totaux facturé, encaissé, en attente, en HT et en TTC
  - valeurs par défaut depuis le CRA et la phase
- `src/lib/comptabilite/accounting-rates.test.ts` :
  - taux en vigueur à une date, borne de `validFrom` incluse, avant la première ligne : aucun
  - date d'application : paiement, à défaut échéance
- `src/lib/schemas/invoice.test.ts` :
  - quantité strictement positive au centième, TJM entier, taux de TVA de 0 à 100 %
  - base soumise refusée sans taux positif, paiement avant émission refusé sur `paidOn`
- `src/lib/schemas/accounting-rate.test.ts` :
  - taux de 0 à 100 % en points de base, date requise
- `src/server/comptabilite/storage.test.ts` :
  - `pdf` admis, image refusée, plafond, fichier vide, type des octets incohérent
- `src/lib/asset-keys.test.ts` :
  - clé de facture gardée par la route admin et valide pour `validateAssetPath`
- `src/server/actions/invoices.test.ts` :
  - refus sans session avant toute lecture (garde hors de l'instrumentation)
  - chaque refus du domaine rendu sur son champ, dépôt refusé compris (`file`), sans invalider les caches

### Integration
- `src/server/comptabilite/schema.integration.test.ts` :
  - `CHECK` : quantité nulle ou au millième, TJM nul, taux hors bornes, base soumise sans taux, paiement avant émission, émission avant le mois, taille nulle
- `src/server/comptabilite/invoices.integration.test.ts` :
  - création depuis un CRA avec valeurs par défaut, cocontractant de la phase
  - refus `report_not_found`, `opportunity_not_accepted`, `invoice_exists`, `number_taken`, `number_month_mismatch`, `quantity_required`, `vat_base_exceeds_total`, `vat_base_without_rate`, `issued_before_month`, `paid_in_future`
  - modification refusée sur version périmée (`stale`), date d'émission déplacée d'un mois refusée (`number_month_mismatch`), paiement antérieur à l'émission stockée refusé (`paid_before_issue`), facture payée modifiable
  - cocontractant de la phase changé après coup : la facture garde le sien
  - PDF déposé puis remplacé (ancien objet supprimé), objet R2 supprimé si la transaction échoue, PDF retiré à la suppression de la facture
  - CRA supprimé : la facture reste
- `src/server/comptabilite/accounting-rates.integration.test.ts` :
  - création, `rate_date_taken`, `publisher_not_found`, modification refusée sur version périmée, suppression
- `src/server/queries/comptabilite.integration.test.ts` :
  - factures avec montants, échéance, statut, cocontractant et client final ; taux appliqué à l'encaissement ; trous de numérotation
- `src/server/missions/phases.integration.test.ts` :
  - suppression refusée tant qu'une facture est rattachée (`has_invoices`), y compris quand la phase porte aussi un CRA
- `src/server/actions/mission-phases.test.ts`, `src/server/mcp/missions/tools.integration.test.ts` :
  - le refus `has_invoices` rend son propre message, pas celui des CRA
- `src/server/crm/companies.integration.test.ts` :
  - suppression refusée d'une entreprise restée cocontractante d'une facture (`company_in_use`, cause `invoices`)
- `src/server/crm/opportunities.integration.test.ts` :
  - quitter `ACCEPTEE` et supprimer refusés avec une facture (`has_mission_data`)
- `src/server/actions/assets.test.ts` :
  - suppression refusée (`asset_in_use`) pour une clé référencée par une facture

## Edge cases

- **Facture rectificative ou avoir** : émis dans Indy, hors périmètre ; une mission n'a qu'une facture par mois, le rang de la facture remplacée apparaît comme trou, que la note de la facture explique.
- **CRA en brouillon à 0 jour** : la quantité par défaut serait nulle, la création demande une quantité (`quantity_required`).
- **Facture à l'heure** : le CRA est en jours, la quantité en heures se saisit (`quantity_required` sinon).
- **TJM ou cocontractant de la phase modifié après coup** : la facture garde les siens.
- **Taux corrigé** : les factures qu'il couvre sont recalculées ; un taux de l'année suivante saisi d'avance ne touche que les encaissements à partir de sa date.
- **Facture émise avant l'assujettissement à la TVA** : le taux de TVA reste une décision de la facture (fait générateur), l'app ne le déduit pas de `vatLiableSince`.
- **Mois à cheval sur deux phases** : la facture prend la phase de son CRA, choisie à la saisie du CRA.
- **Émission avant le mois de prestation, paiement avant l'émission** : refus `issued_before_month` et `paid_before_issue`, contrôlés sur les valeurs résultantes d'une modification partielle, avant les `CHECK`.
- **Paiement daté après aujourd'hui** (jour de Paris) : refus `paid_in_future`, à la création comme à la modification. Une faute d'année passerait la facture « Payée » au taux de cotisations de cette date. Décidé par le propriétaire le 2026-12-22.
- **Entreprise restée cocontractante d'une facture après un changement de phase** : sa suppression est refusée (`company_in_use`, cause `invoices`).

## Architectural decisions

### Décision : ACRE et taux de cotisations

**Options envisagées :**
- **A. Taux datés de la société** : une ligne par période (cotisations, ACRE, provision), appliquée à la date d'encaissement ; plus de case par facture.
- **B. Case ACRE par facture** : comme dans Notion, avec une table de taux par année ; la case se coche à la main tant que l'ACRE court.

**Choix : A**

**Rationale :**
- Les cotisations se doivent sur l'encaissé : la date décide du taux, une case oubliée ne peut plus fausser une facture.
- Un changement de taux en cours d'année est une ligne de plus.
- Les taux décrivent la micro-entreprise du propriétaire, ils se rangent avec son régime de TVA sur sa société.
- Décidé par le propriétaire le 2026-12-22. Le switch ACRE de `dlgFactForm` disparaît (02).

### Décision : source des montants

**Options envisagées :**
- **A. Calculés depuis les saisies** : unité, quantité, TJM, taux et base soumise saisis ; HT, TVA et TTC calculés par les formules Notion.
- **B. Recopiés du PDF** : HT, TVA et TTC saisis tels qu'imprimés.
- **C. Calculés et contrôlés** : calcul de A et HT imprimé saisi en plus, un écart bloque.

**Choix : A**

**Rationale :**
- Une seule source de vérité, aucune double saisie.
- Les formules sont celles de la base Notion Facturation ; la reprise (06) leur compare tout l'historique au centime.
- Décidé par le propriétaire le 2026-12-22.

### Décision : numéro de facture

**Options envisagées :**
- **A. Numéro imprimé conservé** : `number` tel qu'Indy l'imprime, unique, contrôlé sur sa forme et son mois, rang lu dedans.
- **B. Rang seul** : le rang se saisit, le numéro se recompose depuis le mois d'émission, comme la formule Notion.

**Choix : A**

**Rationale :**
- La fiche garde le numéro du document légal, même si Indy changeait de format (le contrôle se relâcherait, la donnée resterait).
- Le format `F<AAAAMM>-<rang>` est relevé sur les PDF Indy du Drive le 2026-12-22.

### Décision : lien entre la facture et son CRA

**Options envisagées :**
- **A. Recopie à la création** : la facture se crée depuis un CRA et en recopie la mission, le mois et la phase, sans le pointer.
- **B. Clé étrangère vers le CRA** : la facture pointe son CRA.

**Choix : A**

**Rationale :**
- Supprimer un CRA laisse sa facture, comme l'annonce la confirmation `delete-cra` de la maquette.
- TJM et cocontractant sont figés sur la facture : une phase modifiée après coup ne réécrit pas une facture émise. La phase reste protégée par `has_invoices`.
- L'unicité mission et mois de la facture reprend celle du CRA.
