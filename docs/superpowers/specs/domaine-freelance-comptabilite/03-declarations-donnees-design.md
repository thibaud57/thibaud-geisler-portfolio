---
feature: "Feature 6 : Domaine freelance Comptabilité"
subproject: "declarations-donnees"
goal: "Poser le modèle et la logique des déclarations URSSAF et TVA, dont les périodes et les montants se déduisent des factures payées et du régime de TVA daté de la société de l'éditeur."
status: "implemented"
complexity: "L"
tdd_scope: "full"
execution: "inline"
model: "opus"
effort: "high"
depends_on: ["01-factures-donnees-design.md"]
date: "2026-12-22"
---

# Données des déclarations URSSAF et TVA

## Scope

Couvre le régime de TVA daté de l'éditeur (date de début du régime, périodicité des CA3, dans le bloc « TVA de l'éditeur »), les périodes URSSAF et TVA déduites, les fiches de suivi stockées par période (dates, justificatif, notes, TVA déductible, montant d'un acompte), les montants calculés et figés à la déclaration, le statut déduit, les lectures et les Server Actions. Exclut l'écran Déclarations (04), le dépôt d'une déclaration auprès de l'URSSAF ou des impôts, une table des achats (Feature 7), les outils MCP (05) et la reprise des déclarations Notion (06).

### État livré

À la fin de ce sub-project, on peut : faire passer les tests qui déduisent d'une suite de factures payées les périodes URSSAF mensuelles avec leur CA encaissé et leurs cotisations, les CA3 mensuelles d'un éditeur au réel normal avec leur base, leur TVA collectée et leur TVA à reverser et une CA12 qui impute l'acompte 3514 de son exercice, ainsi que les CA3 trimestrielles qui la remplacent dès 2027.

## Dependencies

- `01-factures-donnees-design.md` (statut: implemented) : factures, montants, taux datés de la société et stockage des pièces.

## Files touched

- **À modifier** : `prisma/schema.prisma` (enums `VatReturnFrequency`, `VatDeclarationKind` ; champs `vatRegimeSince` et `vatReturnFrequency` de `Publisher` ; modèles `UrssafDeclaration` et `VatDeclaration` dans le schema `freelance`)
- **À créer** : `prisma/migrations/<horodatage>_declarations/migration.sql` (tables, contraintes `CHECK`)
- **À modifier** : `src/lib/ids.ts` (`UrssafDeclarationId`, `VatDeclarationId`)
- **À modifier** : `src/lib/schemas/legal-entity.ts` (`legalEntityVatRegimeSince`, `legalEntityVatReturnFrequency` et leurs règles croisées) et `src/server/crm/companies.ts` (écriture sur `Publisher`)
- **À modifier** : `src/lib/crm/legal-entities.ts` (libellés des deux champs et de la périodicité)
- **À modifier** : `src/components/features/admin/companies/LegalEntityCard.tsx` (deux champs du bloc « TVA de l'éditeur »), `src/components/features/admin/companies/company-detail.tsx` (leur affichage)
- **À modifier** : `src/server/crm/companies.integration.test.ts` (éditeur au réel normal seedé avec sa périodicité)
- **À modifier** : `src/server/mcp/crm/entities/company.ts` (les deux champs exposés comme `vatRegime`)
- **À créer** : `src/lib/comptabilite/declarations.ts` (statut, périodes URSSAF et TVA, montants, échéance URSSAF par défaut, écart à la déclaration ; libellés)
- **À créer** : `src/lib/schemas/urssaf-declaration.ts`, `src/lib/schemas/vat-declaration.ts`, `src/lib/schemas/declaration-tracking.ts` (champs communs)
- **À modifier** : `src/lib/schemas/fields.ts` (montant minimal d'`optionalEuroCentsField` : une TVA déductible à 0 € se saisit)
- **À modifier** : `src/server/actions/companies.ts` (lecture des deux champs du formulaire)
- **À modifier** : `src/server/comptabilite/accounting-rates.ts` (`readPublisherRates`), `src/server/comptabilite/storage.ts` et `invoices.ts` (`withOptionalFile` partagé)
- **À modifier** : `src/server/actions/_support/record-version.ts` (`withOptionalFormVersion`), `src/server/actions/_support/shared.ts` (clé composée)
- **À modifier** : `src/lib/asset-keys.ts` (`declarationFileKey`, dossier dans `FOLDER_CAPTIONS`) et `src/lib/comptabilite/invoice-files.ts` (extensions d'un justificatif)
- **À créer** : `src/server/comptabilite/declarations.ts` (suivi d'une période URSSAF ou TVA, effacement), `src/server/comptabilite/declaration-amounts.ts` (montants d'une période lus en base)
- **À modifier** : `src/server/queries/comptabilite.ts` (`findUrssafDeclarationsForAdmin`, `findVatDeclarationsForAdmin`)
- **À créer** : `src/server/actions/declarations.ts` + `.types.ts`
- **À modifier** : `src/server/actions/_support/accounting-caches.ts` (chemin `ADMIN_DECLARATIONS_PATH`), `src/lib/admin/routes.ts`
- **À modifier** : `src/server/queries/assets.ts`, `src/server/actions/assets.ts` (clé d'un justificatif « utilisée », nommée par sa fiche dans `recordFiles`)
- **À modifier** : `src/testing/prisma.ts`, `src/testing/test-tables.ts` (`seedUrssafDeclaration`, `seedVatDeclaration`, tables)
- **À créer** : les fichiers de test listés en § Tests à écrire
- **À modifier** : `prisma/seed.ts` (taux, factures et déclarations fictifs, éditeur au réel normal trimestriel)
- **À modifier** : `docs/ARCHITECTURE.md` (dossier `freelance/comptabilite/declarations/`), `docs/PRODUCTION.md` (formats et plafond d'un justificatif)

## Architecture approach

- **Périodes déduites, suivi stocké** : une période existe par calcul ; une fiche ne se stocke que pour ce que l'admin saisit, retrouvée par sa période. Effacer une déclaration (confirmation `dlgDeleteDecl` de la maquette) supprime la fiche et son justificatif, la période reste. Aucune fiche ne se crée à date fixe : l'app n'a pas de tâche planifiée.
- **Régime daté** : `Publisher` gagne `vatRegimeSince` (`@db.Date`, nul = depuis `vatLiableSince`) et `vatReturnFrequency` (`VatReturnFrequency` : `MENSUELLE`, `TRIMESTRIELLE`, requis au réel normal, nul au réel simplifié et en franchise). Règles croisées dans `refineLegalEntity` (`src/lib/schemas/legal-entity.ts`) (`.claude/rules/zod/schemas.md`) : périodicité requise au réel normal, refusée sinon (le formulaire ne la montre qu'au réel normal, le domaine l'efface quand le régime change) ; `vatRegimeSince` postérieur ou égal à `vatLiableSince` et vide sans assujettissement. Les deux champs entrent dès ce sub-project dans le bloc « TVA de l'éditeur » de `LegalEntityCard` (`OptionalDateField` « Régime depuis le », `SelectField` « Périodicité des CA3 » affiché au réel normal) : sans eux, la règle croisée bloquerait l'enregistrement d'un éditeur au réel normal. La migration ne remplit rien : un éditeur au réel normal sans périodicité la saisit au prochain enregistrement et ses CA3 n'apparaissent qu'ensuite. Le régime en vigueur avant `vatRegimeSince` n'est pas connu : ses périodes ne viennent que de fiches stockées (reprise du 06).
- **Outils MCP du CRM** : `vatRegimeSince` (jour `AAAA-MM-JJ`, comme `vatLiableSince`) et `vatReturnFrequency` s'exposent au même niveau que `vatRegime` dans l'entité `company`.
- **Modèle** (schema `freelance`, ids `uuid(7)`, jours `@db.Date`, `.claude/rules/prisma/data-modeling.md`, `.claude/rules/prisma/schema-migrations.md`) :
  - `UrssafDeclaration` : `month` (1er du mois, unique), `declaredOn`, `debitedOn`, `dueOn` (tous `@db.Date`, `dueOn` requis), `notes`, justificatif (`fileKey` unique, `fileName`, `size`), figé à la déclaration : `declaredRevenueEuros`, `declaredContributionsEuros` (entiers).
  - `VatDeclaration` : `kind` (`VatDeclarationKind` : `CA12`, `CA3_MENSUELLE`, `CA3_TRIMESTRIELLE`, `ACOMPTE_3514`), `periodStart`, `periodEnd`, `declaredOn`, `debitedOn`, `dueOn` (optionnelle), `deductibleCents` (optionnel, saisi), `depositCents` (montant d'un acompte, saisi, requis sur `ACOMPTE_3514` et refusé ailleurs), `notes`, justificatif, figé à la déclaration : `declaredBaseCents`, `declaredCollectedCents` ; `@@unique([kind, periodStart])`.
  - `CHECK` : périodes ordonnées, montants positifs ou nuls, `depositCents` présent seulement sur un acompte, `debitedOn >= declaredOn`, `size > 0`.
- **Statut déduit** (`src/lib/comptabilite/declarations.ts`, comme le statut d'une facture) : `A_DECLARER` (aucune `declaredOn`), `DECLAREE` (`declaredOn`), `PRELEVEE` (`debitedOn`) ; libellés « À déclarer », « Déclarée », « Prélevée ». Une période à 0 € reste « Déclarée ».
- **Périodes URSSAF** : un mois par période, du premier mois qui porte une facture payée ou une fiche stockée jusqu'au dernier mois écoulé (jour de Paris), mois sans encaissement compris (on déclare même à 0 €). Échéance par défaut : dernier jour du mois suivant, remplacée par celle de la fiche quand elle existe (report de début d'activité).
- **Montants URSSAF** : CA encaissé = somme des HT des factures dont `paidOn` tombe dans le mois, arrondie une fois à l'euro ; cotisations dues = `round(CA € × contributionRateBp / 10 000)`, au taux en vigueur le 1er du mois (`rateAt`) ; sans taux, `rate_missing`. Factures liées = celles du mois, déduites, jamais stockées.
- **Périodes TVA**, à partir de `max(vatLiableSince, vatRegimeSince)` et jusqu'à la dernière période écoulée :
  - réel normal mensuel : une CA3 par mois (`periodStart` au 1er du mois) ; trimestriel : une CA3 par trimestre civil (`periodStart` au 1er du trimestre, même si le régime commence en cours de trimestre) ; sans périodicité saisie, aucune CA3 et la lecture signale `regimeIncomplete` ;
  - réel simplifié : une CA12 par exercice civil (`periodStart` au 1er janvier, `periodEnd` au 31 décembre) jusqu'à l'exercice 2026 compris, puis des CA3 trimestrielles : ce régime est supprimé au 1er janvier 2027, l'administration passant d'office l'entreprise aux CA3, trimestrielles par défaut ([service-public](https://entreprendre.service-public.gouv.fr/actualites/A19171), publié le 2026-12-03). Pour des CA3 mensuelles, l'admin choisit le réel normal et leur périodicité ;
  - acompte 3514 : ni déduit, ni ajouté dans l'app. Aucun n'est dû en 2027 pour un exercice civil ; ceux de 2026 viennent de la reprise (06), restent modifiables et rattachés à l'exercice de `periodStart` ;
  - franchise en base (aucune `vatLiableSince`) : aucune période ;
  - les fiches stockées hors de ces règles (exercice d'un régime antérieur, repris de Notion) restent listées.
- **Montants TVA**, au centime, arrondis à l'euro seulement à l'affichage de ce qui se déclare (04) :
  - base HT encaissée = somme, sur les factures payées dans la période et soumises à TVA (`vatRateBp` non nul), de `vatBaseCents`, à défaut du HT ;
  - TVA collectée = somme de leur `vatCents` (taux propre à chaque facture, jamais recalculée depuis la base) ;
  - à reverser = collectée − `deductibleCents` − acomptes imputés, signé (`vatPayableCents`) : un résultat négatif est un crédit de TVA, affiché comme tel, sans report automatique ; une CA12 impute les `depositCents` de toutes les fiches d'acompte 3514 de son exercice, déclarées ou non (un acompte sans fiche n'existe pas) ; un acompte a pour montant à reverser son `depositCents`, sans base, collectée ni facture liée.
- **Montants figés à la déclaration** : la première pose de `declaredOn` copie les montants du moment sur la fiche : CA et cotisations côté URSSAF (`declaredContributionsEuros` nul quand le taux manque, la déclaration restant permise), base et collectée côté TVA. L'à reverser ne se fige pas : il se calcule depuis la collectée figée, la déductible et les acomptes saisis, que l'admin peut corriger après coup. Ensuite, la lecture rend les montants figés et signale `drift` quand la base, la TVA collectée ou le CA calculés en diffèrent (facture payée modifiée ou supprimée après coup), sans réécrire ce qui a été déclaré. Effacer `declaredOn` efface la copie.
- **Échéance TVA** : saisie, nulle tant que l'admin ne la renseigne pas (la date d'une CA3 dépend du service des impôts) ; aucune règle par défaut, contrairement à l'URSSAF.
- **Écritures** (`src/server/comptabilite/declarations.ts`, `DomainResult`) : `saveUrssafDeclaration(month, patch, file, { now, expectedVersion? })` et `saveVatDeclaration(kind, periodStart, patch, file, { now, expectedVersion? })` (le jour, dont dépend la garde de période, est passé par l'appelant) créent ou modifient la fiche d'une période déduite ou stockée (refus `period_not_found` sinon, acompte sans fiche compris). `expectedVersion` vaut `null` quand le formulaire s'est ouvert sur une période sans fiche : une fiche créée entre-temps rend `stale` au lieu d'être écrasée. Le patch est partiel et se fusionne à la fiche : prélèvement sans déclaration ou avant elle (`debit_without_declaration`), acompte sans montant (`deposit_required`), montant d'acompte hors acompte (`deposit_not_allowed`) et TVA déductible sur un acompte (`deductible_not_allowed`) se refusent sur les valeurs résultantes, avant les `CHECK` ; une échéance URSSAF effacée reprend la règle par défaut ; `clearUrssafDeclaration(month)`, `clearVatDeclaration(kind, periodStart)`. Pas de ligne à verrouiller avant la création : `pg_advisory_xact_lock(hashtext('urssaf:<mois>'))` ou `('vat:<type>:<début>')` en premier ordre de la transaction, puis `checkRowVersion` sur une fiche existante (`.claude/rules/prisma/locking.md`). Justificatif : PDF ou image (`MISSION_DOCUMENT_EXTENSIONS`), `checkDeposit`, clé `freelance/comptabilite/declarations/<uuid>.<ext>`, ordre des effets de `withCheckedStoredFile`.
- **Lectures** (`src/server/queries/comptabilite.ts`, sans cache) : `findUrssafDeclarationsForAdmin(now)` et `findVatDeclarationsForAdmin(now)` rendent chaque période (mois décroissant) avec ses montants, son statut, son échéance, ses factures liées (id et numéro), sa fiche (`version`, dates, justificatif, notes) ou rien et `drift`.
- **Server Actions** minces sur `saveEntity` et `deleteEntity` (`.claude/rules/nextjs/server-actions.md`, `.claude/rules/nextjs/server-actions-security.md`), invalidation de `ADMIN_DECLARATIONS_PATH = "/admin/declarations"` et de Facturation.
- **Logs** : `urssaf_declaration:*`, `vat_declaration:*`, ids et clés seulement (`.claude/rules/pino/usage.md`).
- **Tests** : règles pures en unit, écritures et lectures en intégration (`.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`, `.claude/rules/nextjs/tests.md`, `.claude/rules/prisma/client-setup.md`), R2 mocké, données fictives.

## Acceptance criteria

### Scénario 1 : périodes et montants URSSAF
**GIVEN** un taux de 25,8 % depuis le 2027-01-01, une facture de 11 700,00 € HT payée le 2027-02-15 et une de 12 000,00 € HT payée le 2027-02-27, rien d'autre
**WHEN** les déclarations URSSAF sont lues le 2027-04-10
**THEN** février 2027 vaut 23 700 € de CA et 6 115 € de cotisations, échéance le 2027-03-31
**AND** mars 2027 existe à 0 € et avril 2027, mois en cours, n'existe pas

### Scénario 2 : suivi d'une période URSSAF
**GIVEN** février 2027 « À déclarer »
**WHEN** l'admin pose la déclaration le 2027-03-20 avec son justificatif PDF, puis le prélèvement le 2027-03-31
**THEN** la période passe « Déclarée » puis « Prélevée », le justificatif est sous `freelance/comptabilite/declarations/`
**AND** effacer la déclaration retire la fiche et son fichier, la période revient « À déclarer »

### Scénario 3 : montants figés
**GIVEN** février 2027 déclaré à 23 700 € de CA
**WHEN** la date de paiement de la facture de 12 000,00 € passe en mars
**THEN** février affiche toujours 23 700 € avec `drift` signalé
**AND** mars, non déclaré, compte la facture déplacée

### Scénario 4 : CA3 mensuelles
**GIVEN** un éditeur assujetti au réel normal mensuel depuis le 2027-01-01, une facture de 11 700,00 € HT à 20 % payée en janvier et une de 5 000,00 € HT en franchise payée en janvier
**WHEN** les déclarations TVA sont lues le 2027-03-10
**THEN** deux CA3 existent, janvier et février
**AND** janvier vaut 11 700,00 € de base et 2 340,00 € de TVA collectée ; avec 200,00 € de TVA déductible saisie, 2 140,00 € à reverser

### Scénario 5 : CA12 et acompte 3514
**GIVEN** un éditeur au réel simplifié, la fiche d'un acompte 3514 de juillet 2026 de 1 000,00 € et 3 900,00 € de TVA collectée sur les factures payées en 2026
**WHEN** la CA12 de 2026 est lue
**THEN** elle impute l'acompte et vaut 2 900,00 € à reverser
**AND** corriger l'acompte à 1 200,00 € ramène l'à reverser à 2 700,00 €, CA12 déclarée ou non

### Scénario 6 : fin du réel simplifié
**GIVEN** un éditeur au réel simplifié assujetti depuis le 2026-06-01
**WHEN** les périodes TVA sont calculées au 2028-01-10
**THEN** la CA12 de l'exercice 2026 est la dernière, suivie des quatre CA3 trimestrielles de 2027
**AND** enregistrer un acompte sans fiche est refusé (`period_not_found`)

### Scénario 7 : régime de TVA de l'éditeur
**GIVEN** la fiche de la société de l'éditeur
**WHEN** l'admin enregistre le réel normal sans périodicité, ou une date de début de régime antérieure à l'assujettissement
**THEN** l'enregistrement est refusé sur le champ concerné

## Tests à écrire

### Unit
- `src/lib/comptabilite/declarations.test.ts` :
  - statut : sans date, déclarée, prélevée ; période à 0 € déclarée
  - périodes URSSAF : du premier mois actif au dernier mois écoulé, mois vides compris, mois en cours exclu
  - échéance URSSAF par défaut au dernier jour du mois suivant, février compris
  - CA arrondi une fois à l'euro, cotisations au taux du 1er du mois, `rate_missing`
  - périodes TVA : mensuelles, trimestrielles (début au trimestre civil), `regimeIncomplete` sans périodicité, réel simplifié (CA12 jusqu'en 2026, CA3 trimestrielles ensuite), franchise sans période, fiches hors règles conservées
  - base, collectée, déductible, acomptes imputés d'une CA12 (déclarés ou non), montant d'un acompte, crédit de TVA signé
  - `drift` quand le calcul courant diffère de la copie figée
- `src/lib/schemas/legal-entity.test.ts` (ajouts) :
  - périodicité requise au réel normal et refusée sinon, début de régime avant l'assujettissement refusé
- `src/lib/schemas/vat-declaration.test.ts`, `src/lib/schemas/urssaf-declaration.test.ts` :
  - prélèvement avant déclaration refusé, montants convertis en centimes
- `src/server/actions/declarations.test.ts` :
  - refus sans session avant toute lecture, dépôt refusé sans appel à R2

### Integration
- `src/server/comptabilite/schema.integration.test.ts` (ajouts) :
  - `CHECK` des deux tables
- `src/server/comptabilite/declarations.integration.test.ts` :
  - création puis modification d'une fiche URSSAF, `stale`, `period_not_found`, copie des montants à la déclaration, effacement avec son fichier, fichier supprimé si la transaction échoue
  - fiche TVA d'une CA3, d'un acompte stocké, d'un régime antérieur ; acompte sans fiche refusé ; écritures concurrentes sur une même période sérialisées
  - patch partiel fusionné à la fiche ; montant d'acompte requis sur un acompte et refusé ailleurs ; prélèvement posé sur une fiche non déclarée refusé
- `src/server/queries/comptabilite.integration.test.ts` (ajouts) :
  - scénarios 1, 3, 4 et 5 de bout en bout
- `src/server/crm/companies.integration.test.ts` (ajouts) :
  - `vatRegimeSince` et `vatReturnFrequency` écrits sur l'éditeur, jamais sur une autre entreprise

## Edge cases

- **Taux changé en milieu de mois** : les cotisations du mois prennent le taux du 1er ; la facture garde le sien (date de paiement). L'écart d'arrondi entre la somme des factures et la déclaration est attendu, comme dans Notion.
- **Facture payée supprimée après une déclaration** : la période déclarée garde ses montants figés, avec `drift`.
- **Changement de régime** : les périodes d'un régime antérieur à `vatRegimeSince` ne se déduisent plus. Le régime ne se change donc sur la fiche qu'une fois sa dernière période terminée et sa fiche enregistrée (une note suffit) : stockée, elle reste listée. Avant la fin de la période, elle n'existe pas encore et ne peut pas s'enregistrer. La fin du réel simplifié ne demande aucun changement.
- **Changement de périodicité** : les périodes se recalculent depuis `vatRegimeSince` ; une fiche déjà stockée sur une ancienne périodicité reste listée.
- **Autoliquidation** (taux 0) : la base compte, la TVA collectée vaut 0.
- **Assujettissement en cours de mois** : la première CA3 couvre le mois entier ; seules les factures soumises à TVA comptent dans la base.

## Architectural decisions

### Décision : périodes TVA

**Options envisagées :**
- **A. Calculées depuis le régime daté** : date de début du régime et périodicité sur l'éditeur, périodes déduites comme l'URSSAF.
- **B. Créées à la main** : une déclaration par type et période, comme dans Notion.

**Choix : A**

**Rationale :**
- La maquette déduit les périodes ; douze CA3 par an se créent seules.
- Le régime d'avant `vatRegimeSince` n'étant pas connu, l'historique vient des fiches stockées.
- Décidé par le propriétaire le 2026-12-22.

### Décision : montants d'une période déclarée

**Options envisagées :**
- **A. Figés à la déclaration** : copie des montants quand `declaredOn` se pose, écart signalé ensuite.
- **B. Toujours recalculés** : la période suit les factures, même après déclaration.

**Choix : A**

**Rationale :**
- Ce qui a été déclaré ne doit pas changer en silence ; un écart appelle une régularisation, que l'admin décide.
- La base Notion saisissait déjà ces montants à la déclaration.

### Décision : fin du réel simplifié de TVA

**Options envisagées :**
- **A. Bascule automatique** : CA12 jusqu'à l'exercice 2026, CA3 trimestrielles ensuite, sans changer la fiche de la société.
- **B. CA12 sans fin** : les CA3 n'apparaissent que si l'admin change le régime à la main.

**Choix : A**

**Rationale :**
- L'app suit ce que l'administration fait d'office ; oublier de changer la fiche masquerait des déclarations dues.
- L'ajout d'un acompte 3514 disparaît avec le régime.
- Décidé par le propriétaire le 2026-12-23.
