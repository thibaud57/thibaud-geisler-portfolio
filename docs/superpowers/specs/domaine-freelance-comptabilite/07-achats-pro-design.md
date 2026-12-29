---
feature: "Feature 6 : Domaine freelance Comptabilité"
subproject: "achats-pro"
goal: "Enregistrer les achats de l'activité avec leur facture et leur TVA, et faire de cette TVA le déductible des déclarations de TVA."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["03-declarations-donnees-design.md", "04-ecran-declarations-design.md", "05-outils-mcp-comptabilite-design.md"]
date: "2026-12-24"
---

# Achats pro et TVA récupérable

## Scope

Couvre l'entrée Achats du menu Comptabilité (liste, vue détail, formulaire, facture déposée, suppression, alerte des factures manquantes), le calcul de la TVA récupérable et de la TVA autoliquidée, leur reprise dans les déclarations de TVA avec les achats liés, l'entité `purchase` des outils MCP et le playbook du freelance-toolkit. Exclut la déduction des charges (sans objet en micro-entreprise), le champ « Ligne du budget » de la maquette et sa colonne (livrés avec le budget, `finances/02`), le crédit de départ (saisi en « Autre TVA déductible »), les avoirs et le chiffrement des fichiers (`finances/01`).

### État livré

À la fin de ce sub-project, on peut : enregistrer un achat avec sa facture depuis Comptabilité > Achats, voir sa TVA dans le déductible de la CA3 ou de la CA12 de sa période, ouvrir l'une depuis l'autre par un badge, puis déclarer la période et retrouver l'achat « Récupérée » ; dans l'assistant, joindre la facture d'un fournisseur et accepter la proposition qui l'enregistre.

## Dependencies

- `03-declarations-donnees-design.md` : périodes, montants, copie figée à la déclaration et `drift`.
- `04-ecran-declarations-design.md` : liste, vue détail et formulaire d'une déclaration de TVA.
- `05-outils-mcp-comptabilite-design.md` : domaine MCP, dépôts et playbook.

Hors de cette feature : la Feature 9 (`feat/suivi-du-cycle-de-developpement`) ajoute de son côté au menu, au schéma Prisma, au seed, aux tables de test et à la recette `/verify`. Rien n'en dépend ici ; la seconde branche à rejoindre `develop` résout ces ajouts côte à côte et régénère sa migration après celles de l'autre.

## Références de design

- **Maquette** : `isAchats`, `dlgAchatForm`, confirmation `delete-achat`, `isDeclarations` (vue TVA et sa vue détail), `dlgTvadForm`, groupe `comptabilite` du menu. Validés par le propriétaire le 2026-12-24
- **Design system** : `AdminPageShell`, `DataTable`, `TitleCell`, `BadgeList`, `Badge`, `FactCard`, `Alert`, `DetailDialog`, `Dialog`, `ConfirmDeleteDialog`, `Select`, `RadioGroup`, `DateField`, `OptionalDateField`, `FileDropZone`, `PatternsAdmin`, `PatternsAdminModals`, `PatternsAdminFields`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`
- **Écarts à la maquette** : « Ligne du budget » absente jusqu'à `finances/02`, d'où « Objet » en pleine largeur ; le fichier s'appelle « Facture » et non « PDF », une photo étant admise ; dans la vue détail d'une déclaration, les liens passent avant les montants, comme dans l'app ; « Autoliquidée » y donne sa base et « Déductible » le rattrapage ; part professionnelle à partir de 1 % ; treize catégories au lieu de dix (Véhicule, Cadeau, Carburant) ; sous « Catégorie », l'aide dit la règle de TVA de la catégorie choisie ; sous « Paiement », « TVA à déclarer : <période> » tant que la période est ouverte et « TVA déclarée : <période> » une fois déclarée ; recherche de la liste « Rechercher un achat », qui tient dans son champ ; un déductible de 0 s'affiche « 0 € » dans les déclarations, la cellule ne restant vide que sans achat ni saisie ; la colonne de la liste s'appelle « TVA récupérable » comme en vue détail, et non « Récupérable »

## Files touched

- **À modifier** : `prisma/schema.prisma` (enums `PurchaseCategory`, `PurchaseVatKind` ; modèle `Purchase` ; `VatDeclaration` : `deductibleCents` renommé `otherDeductibleCents`, `declaredSelfAssessedCents`, `declaredPurchaseVatCents`, relation `purchases`)
- **À créer** : `prisma/migrations/<horodatage>_vat_other_deductible/migration.sql` (`RENAME COLUMN`), `prisma/migrations/<horodatage>_purchases/migration.sql` (table, `CHECK`)
- **À modifier** : `src/lib/ids.ts` (`purchaseIdSchema`), `src/server/record-version.ts` (`LOCKABLE_TABLES`), `src/testing/test-tables.ts`, `src/testing/prisma.ts` (`seedPurchase`)
- **À créer** : `src/lib/comptabilite/purchases.ts` (montants, statut, jour de TVA, libellés, glyphes), `src/lib/comptabilite/purchase-periods.ts` (rattachement aux périodes, TVA d'une période), `src/lib/comptabilite/purchase-views.ts` (groupes, totaux, indicateurs, alerte), `src/lib/comptabilite/purchase-files.ts` (extensions)
- **À modifier** : `src/lib/comptabilite/declarations.ts`, `src/lib/comptabilite/declaration-views.ts` (autoliquidée, déductible composé, libellés)
- **À créer** : `src/lib/schemas/purchase.ts` ; **à modifier** : `src/lib/schemas/vat-declaration.ts`
- **À modifier** : `src/lib/asset-keys.ts` (`purchaseFileKey`, dossier `freelance/comptabilite/achats`), `src/server/comptabilite/storage.ts`, `src/server/queries/assets.ts` (la facture d'un achat compte comme utilisée)
- **À créer** : `src/server/comptabilite/purchases.ts` ; **à modifier** : `src/server/comptabilite/declarations.ts`, `src/server/comptabilite/declaration-amounts.ts`, `src/server/queries/comptabilite.ts`
- **À créer** : `src/server/actions/purchases.ts`, `src/server/actions/purchases.types.ts` ; **à modifier** : `src/server/actions/declarations.ts`, `src/server/actions/declarations.types.ts`
- **À modifier** : `src/lib/admin/routes.ts` (`ADMIN_PURCHASES_PATH`, `purchaseDetailHref`, `vatPeriodDetailHref`), `src/config/admin-nav-items.ts`, `src/lib/icons.tsx` (`PurchaseIcon`)
- **À créer** : `src/app/admin/(protected)/achats/page.tsx`, `src/app/admin/(protected)/achats/loading.tsx`
- **À créer** : `src/components/features/admin/comptabilite/achats/` (`PurchasesTable.tsx`, `purchase-columns.tsx`, `purchase-table-widths.ts`, `purchase-detail.tsx`, `PurchaseIndicators.tsx`, `PurchaseFormDialog.tsx`, `PurchaseFields.tsx`, `DeletePurchaseDialog.tsx`, `NewPurchaseHeaderButton.tsx`), `src/components/features/admin/comptabilite/LinkedPurchases.tsx`, `src/components/features/admin/comptabilite/LinkedVatPeriod.tsx`
- **À modifier** : `src/components/features/admin/comptabilite/declarations/` (`vat-columns.tsx`, `declaration-detail.tsx`, `declaration-table-widths.ts`, `VatDeclarationFormDialog.tsx`, `VatDeclarationsTable.tsx`, `ClearDeclarationDialog.tsx`)
- **À créer** : `src/server/mcp/comptabilite/entities/purchase.ts` ; **à modifier** : `registry.ts`, `views.ts`, `uploads.ts`, `delete-refusals.ts`, `entities/vat-declaration.ts`, `declaration-tools.ts`, `tools-list.snapshot.json` du même dossier, `src/server/mcp/server.ts` (phrase d'instructions)
- **À modifier** : `src/lib/comptabilite/record-links.ts` (entité `purchase`), `src/lib/assistant/page-context.ts` (`ENTITY_PATHS`)
- **À modifier** : `prisma/seed.ts` (achats fictifs)
- **À créer** : `.claude/skills/verify/scripts/achats.mjs` ; **à modifier** : `run_all.mjs`, `declarations.mjs` du même dossier, `.claude/skills/verify/SKILL.md`
- **À créer** : `docs/knowledges/fiscalite-micro-entreprise.md` (règles URSSAF et TVA, sources officielles)
- **À modifier** : `docs/ARCHITECTURE.md` (dossier du bucket), `docs/PRODUCTION.md` (formats déposés, retour arrière d'un renommage de colonne), `README.md` et `.claude/CLAUDE.md` (libellé de `knowledges/`), `messages/fr.json`, `messages/en.json` et une migration de données (politique de confidentialité : stockage des factures), `docs/registre-traitements.md` (hors dépôt, Traitement 7 : factures de fournisseurs)
- **Dépôt freelance-toolkit, PR croisée** : `.claude/skills/comptabilite-doc/SKILL.md` et `examples/EXAMPLE_ACHAT.md`
- **À créer ou à modifier** : les fichiers de test listés en § Tests à écrire

## Architecture approach

- **Modèle `Purchase`** (schema `freelance`, `.claude/rules/prisma/data-modeling.md`, `.claude/rules/prisma/schema-migrations.md`) : `label`, `supplier`, `invoiceNumber` facultatif, `category`, `vatKind`, `htCents`, `vatCents` (seulement quand la TVA est facturée), `professionalShare` (pourcentage entier, 1 à 100), `issuedOn`, `paidOn` facultatif, `notes`, fichier (`fileKey` unique, `fileName`, `size`), `vatDeclarationId` (`onDelete: SetNull`). `@@unique([supplier, invoiceNumber])` : une même facture ne se compte pas deux fois, deux achats sans numéro restent permis. Le domaine compare avant l'écriture sans la casse ni les espaces du bord : « ACME STORE » saisi par un agent est « Acme Store ».
  - `PurchaseCategory` : `MATERIEL`, `LOGICIEL`, `TELECOM`, `ASSURANCE`, `TRANSPORT`, `HOTEL`, `REPAS`, `FORMATION`, `HONORAIRES`, `VEHICULE`, `CADEAU`, `CARBURANT`, `AUTRE`
  - `PurchaseVatKind` : `FACTUREE`, `AUTOLIQUIDEE`, `SANS_TVA`
  - `CHECK` : montants positifs, `vatCents` présent seulement quand `vatKind` vaut `FACTUREE`, part entre 1 et 100, `size > 0` ; montants figés des achats positifs ou nuls sur `VatDeclaration`
- **Montants** (`src/lib/comptabilite/purchases.ts`, fonctions pures) : HT et TVA se recopient de la facture au centime. Une TVA autoliquidée se calcule à 20 % du HT. TTC = HT + TVA facturée.
- **TVA récupérable** = TVA × part professionnelle × coefficient d'admission de la catégorie, arrondie au centime. Le coefficient vaut 0 pour `TRANSPORT`, `HOTEL`, `VEHICULE` et `CADEAU`, 0,8 pour `CARBURANT`, 1 pour les autres (`docs/knowledges/fiscalite-micro-entreprise.md` § TVA récupérable sur un achat). Elle vaut 0 quand l'achat est sans TVA, sans facture déposée, d'une part professionnelle sous 10 %, ou, s'il n'est rattaché à aucune déclaration, émis avant `vatLiableSince` ou en franchise. Sources : [conditions et exclusions](https://entreprendre.service-public.gouv.fr/vosdroits/F23569), [usage privé à plus de 90 %](https://bofip.impots.gouv.fr/bofip/1182-PGP.html/identifiant=BOI-TVA-DED-30-10-20151007).
- **TVA autoliquidée** : due en entier et récupérable selon les mêmes règles. Elle s'ajoute à ce qui est collecté et au déductible, au net zéro pour un achat tout professionnel ([notice de la CA3](https://www.impots.gouv.fr/sites/default/files/formulaires/3310-ca3-sd/2026/3310-ca3-sd_5426.pdf), ligne A3). Un achat sans facture déposée ne compte d'aucun côté : son statut et l'alerte le signalent, même quand rien ne s'en récupère.
- **Jour de TVA** : `paidOn` pour une TVA facturée, `issuedOn` pour une TVA autoliquidée. Une TVA facturée et pas encore payée n'a pas de période.
- **Rattachement à une déclaration** (`src/lib/comptabilite/purchase-periods.ts`) :
  - un achat déjà rattaché reste à sa fiche, quoi qu'on change ensuite sur lui ou sur le régime de TVA
  - sinon, il va à la CA3 ou CA12 non déclarée qui contient son jour de TVA (la plus courte si deux se chevauchent après un changement de fréquence), à défaut à la première non déclarée qui commence après, en rattrapage. Un achat du mois en cours n'a pas encore de période, seules les périodes terminées existant (03)
  - à la première pose de `declaredOn`, les achats de la période reçoivent `vatDeclarationId` dans la transaction qui fige les montants, leurs lignes verrouillées avant la lecture ; retirer `declaredOn` ou effacer la fiche les détache
  - `ACOMPTE_3514` ne reçoit aucun achat
- **Déductible d'une déclaration** = TVA récupérable des achats de la période + `otherDeductibleCents` (l'ancien champ saisi, renommé : crédit de départ, régularisation). À reverser = collectée + autoliquidée − déductible − acomptes imputés, toujours signé.
- **Montants figés** : la déclaration copie aussi `declaredSelfAssessedCents` et `declaredPurchaseVatCents`. L'à reverser d'une fiche déclarée se calcule depuis les trois montants figés (collectée, autoliquidée, TVA des achats) et les montants saisis. `drift` signale un achat rattaché modifié ou supprimé après coup, comme une facture (03). Une fiche déclarée avant ce sub-project a ces deux colonnes nulles : elle se lit comme aujourd'hui.
- **Statut déduit**, dans cet ordre : `NON_RECUPERABLE` par date (achat non rattaché, émis avant l'assujettissement ou en franchise), `SANS_FACTURE` pour une TVA autoliquidée sans fichier (elle est due), `NON_RECUPERABLE` par nature (sans TVA, catégorie au coefficient nul, part sous 10 %), `RECUPEREE` (rattaché à une fiche déclarée), `SANS_FACTURE`, `A_RECUPERER`. Un achat récupéré le reste donc si le régime change. Libellés et glyphes de la maquette, par `tintedIcons`.
- **Écritures** (`src/server/comptabilite/purchases.ts`, `DomainResult`, `.claude/rules/prisma/locking.md`) : `createPurchase`, `updatePurchase` (`lockRow`, `checkRowVersion`, patch fusionné), `deletePurchase`, sur le modèle de `invoices.ts`. Le domaine efface `vatCents` quand le type quitte `FACTUREE`. Refus : facture déjà enregistrée pour ce fournisseur (casse et espaces ignorés), TVA manquante, TVA sur un type qui n'en porte pas, TVA au-delà de 20 % du HT à un euro près (HT et TTC inversés), paiement futur. Facture déposée : PDF ou image, `checkDeposit`, ordre des effets de `withCheckedStoredFile`.
- **Écran** (`.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/nextjs/auth.md`) : `/admin/achats`, une seule vue, au découpage de Facturation (`AdminListPage`, `FactGrid`, `DataTable` à `sections` par année d'émission et `footer`, `useRowDetail`, `FormDialog`). Indicateurs : total HT de l'année, TVA récupérée de l'année, TVA à récupérer (toutes années). Dans le formulaire, l'aide sous « Catégorie » dit la règle de TVA de la catégorie choisie. Alerte `warning` au-dessus de la table, sur le modèle des numéros manquants du Journal, qui nomme les achats sans facture et la TVA en jeu.
- **Liens dans les deux sens** : `BadgeList` à `href`, comme `LinkedInvoices`. « Déclaration liée » ouvre `/admin/declarations/tva?detail=<clé de période>`, « Achats liés » ouvre `/admin/achats?detail=<id>`. Comme pour une facture liée, le clic change de page et ouvre la vue détail.
- **Écran Déclarations** : vue détail TVA dans l'ordre Factures liées, Achats liés, Base HT, Collectée, Autoliquidée (avec sa base), Déductible (dont matériel, dont rattrapage), Acomptes imputés, À reverser, puis les dates. Le formulaire officiel sépare le matériel durable (ligne 19 de la CA3) et le reste (ligne 20) ; un rattrapage s'inscrit ligne 21. Colonnes « Achats liés » et « Autoliquidée » masquées par défaut. Le formulaire ne garde que « Autre TVA déductible ».
- **Outils MCP** (`.claude/rules/modelcontextprotocol-server/tools.md`, `.claude/rules/modelcontextprotocol-server/input-schema.md`, `.claude/rules/modelcontextprotocol-server/tool-results.md`) : entité `purchase` (recherche par objet, fournisseur ou numéro ; filtres par statut, catégorie, année ; création, modification, suppression, dépôt sur l'emplacement `receipt` ; la lecture rend aussi `awaited`, la TVA qu'un achat sans facture attend). Un agent ne supprime pas un achat rattaché à une déclaration et n'en vide pas le paiement : la garde lit le rattachement, pas le statut. L'entité `vat-declaration` expose les achats, l'autoliquidée et le déductible composé ; son champ d'écriture `deductible` devient `otherDeductible`.
- **Playbook** (`comptabilite-doc` du freelance-toolkit) : procédure « Enregistrer un achat depuis la facture du fournisseur » (lire le document joint, chercher le numéro chez ce fournisseur, dire une TVA étrangère, proposer, créer, déposer) et procédure « Déclarer une CA3 ou une CA12 », qui ne demande plus la TVA déductible mais les achats manquants. PR fusionnée après la mise en production de l'app.
- **Tests** : règles pures en unit, écritures et lectures en intégration, R2 simulé, données fictives (`.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`, `.claude/rules/modelcontextprotocol-server/tests.md`).

## Acceptance criteria

Éditeur assujetti au réel normal mensuel depuis le 2027-01-01, lecture au 2027-03-15 (janvier et février terminés). Chaque achat a sa facture déposée, sauf mention contraire.

### Scénario 1 : un achat remplit le déductible de sa période
**GIVEN** une facture de 11 700,00 € HT à 20 % payée en janvier 2027
**WHEN** l'admin enregistre un écran à 1 000,00 € HT et 200,00 € de TVA, payé le 2027-01-12
**THEN** la CA3 de janvier affiche 200,00 € de déductible et 2 140,00 € à reverser, l'écran dans « Achats liés »
**AND** l'achat est « À récupérer », son badge ouvre la vue détail de janvier

### Scénario 2 : TVA autoliquidée
**GIVEN** une facture de 12 000,00 € HT à 20 % payée en février 2027
**WHEN** l'admin enregistre un hébergement de 108,00 € HT, « Autoliquidée », émis le 2027-02-03
**THEN** la CA3 de février affiche 2 400,00 € de collectée, 21,60 € d'autoliquidée, 21,60 € de déductible et 2 400,00 € à reverser

### Scénario 3 : usage mixte et exclusions
**GIVEN** un téléphone à 700,00 € HT et 140,00 € de TVA, part professionnelle 60 %, et un train à 163,64 € HT et 16,36 € de TVA
**WHEN** la liste est lue
**THEN** le téléphone vaut 84,00 € récupérables, le train rien, « Non récupérable »

### Scénario 4 : facture manquante
**GIVEN** une webcam à 75,00 € HT et 15,00 € de TVA enregistrée sans fichier
**WHEN** l'admin ouvre Achats
**THEN** l'alerte annonce une facture manquante, 15,00 € de TVA et la webcam, dont le statut est « Sans facture »
**AND** aucune déclaration ne la compte ; déposer la facture la fait passer « À récupérer »

### Scénario 5 : déclaration puis rattrapage
**GIVEN** janvier 2027 déclaré avec l'écran du scénario 1, passé « Récupérée »
**WHEN** l'admin enregistre ensuite un clavier à 30,00 € de TVA payé le 2027-01-20
**THEN** janvier garde 200,00 € de déductible sans `drift`
**AND** le clavier va à février, dont le déductible indique 30 € de rattrapage

### Scénario 6 : achat modifié après la déclaration
**GIVEN** janvier 2027 déclaré avec 200,00 € de TVA d'achats
**WHEN** la TVA de l'écran passe à 180,00 €
**THEN** janvier affiche toujours 200,00 € de déductible et 2 140,00 € à reverser, avec `drift` signalé
**AND** retirer la date de déclaration ramène l'écran « À récupérer » et janvier à 180,00 € ; redéclarer le rattache de nouveau

### Scénario 7 : assistant
**GIVEN** la facture d'un fournisseur jointe à l'assistant
**WHEN** la session propose l'achat et le propriétaire accepte
**THEN** l'achat existe avec ses montants et la facture y est déposée
**AND** `comptabilite_delete` sur un achat « Récupérée » est refusé

## Tests à écrire

### Unit
- `src/lib/comptabilite/purchases.test.ts` :
  - TVA facturée, autoliquidée et absente ; TTC ; récupérable avec part professionnelle, arrondi au centime
  - récupérable nul : catégories au coefficient nul, part de 9 %, sans fichier, émis avant l'assujettissement, franchise ; carburant à 80 %
  - statut dans son ordre de priorité, achat rattaché compris quand la catégorie, le type ou le régime change ; jour de TVA par type
- `src/lib/comptabilite/purchase-periods.test.ts` :
  - période ouverte qui contient le jour préférée à une autre, rattrapage sur la première qui commence après, février déclaré avant janvier, achat du mois en cours sans période, achat rattaché gardé à sa fiche, acompte 3514 sans achat
  - TVA d'une période : autoliquidée et sa base, récupérable, matériel, rattrapage
- `src/lib/comptabilite/purchase-views.test.ts` :
  - indicateurs, méta de groupe, texte de l'alerte au singulier et au pluriel
- `src/lib/comptabilite/declarations.test.ts`, `src/lib/comptabilite/declaration-views.test.ts` (ajouts) :
  - à reverser avec autoliquidée et déductible composé, crédit signé, saisie en cours, `drift` d'un achat
- `src/lib/schemas/purchase.test.ts` :
  - montants à virgule convertis en centimes, part hors de 1 à 100 refusée, TVA manquante sur une TVA facturée
- `src/server/actions/purchases.test.ts` :
  - refus sans session avant toute lecture, dépôt refusé sans appel à R2, refus du domaine posé sur son champ
- `src/lib/comptabilite/record-links.test.ts`, `src/config/admin-nav-items.test.ts`, `src/lib/asset-keys.test.ts` (ajouts)

### Integration
- `src/server/comptabilite/schema.integration.test.ts` (ajouts) :
  - `CHECK` de `Purchase`, unicité fournisseur et numéro, deux achats sans numéro acceptés
- `src/server/comptabilite/purchases.integration.test.ts` :
  - création, modification, `stale`, suppression avec son fichier, fichier retiré si l'écriture échoue, `vatCents` effacé au changement de type, facture déjà enregistrée sous une autre casse, facture remplacée sur un achat rattaché, formulaire refusé `stale` après une déclaration
- `src/server/comptabilite/declarations.integration.test.ts` (ajouts) :
  - achats rattachés et montants figés à la première déclaration, détachés au retrait de la date et à l'effacement, rattachés de nouveau à la redéclaration, achat arrivé après laissé libre
- `src/server/queries/comptabilite.integration.test.ts` (ajouts) :
  - scénarios 1 à 6 de bout en bout, fiche déclarée avant cette version lue sans changement
- `src/server/mcp/comptabilite/tools.integration.test.ts`, `declarations.integration.test.ts`, `uploads.integration.test.ts` (ajouts) :
  - cycle d'un achat, refus de suppression, dépôt, `otherDeductible`, instantané de `tools/list`

## Edge cases

- **TVA étrangère ou TVA française facturée par le guichet européen** : elle ne se récupère pas ([droit à déduction](https://bofip.impots.gouv.fr/bofip/1111-PGP.html/identifiant=BOI-TVA-DED-40-10-10-20250108)). L'achat se saisit « Sans TVA » avec le montant payé en Total HT, en attendant une facture corrigée au numéro de TVA de l'éditeur.
- **Cadeau de faible valeur** (73 € TTC au plus par an et par bénéficiaire) : sa TVA se récupère, il se saisit en « Autre ». L'app ne suit pas le cumul par bénéficiaire.
- **Dépense d'une catégorie exclue que la loi admet** (hôtel payé pour un client, envoi de colis, stationnement, utilitaire) : elle se saisit en « Autre », ou en « Matériel » pour un utilitaire. L'aide de la catégorie le dit.
- **Facture à plusieurs taux** : un seul montant de TVA, la somme imprimée sur la facture. Aucun taux ne se saisit.
- **Éditeur en franchise** : tous les achats sont « Non récupérable », l'écran reste utilisable.
- **TVA d'achats déjà saisie dans une fiche déclarée avant cette version** : enregistrer après coup ces achats les ferait compter en rattrapage, donc deux fois. Retirer la date de déclaration, vider « Autre TVA déductible », enregistrer les achats, puis redéclarer. Le playbook porte cette procédure.
- **Retour en franchise ou date d'assujettissement déplacée** : les achats récupérés le restent, ceux à venir deviennent « Non récupérable ».
- **Achat rattaché supprimé** : la déclaration garde ses montants figés, avec `drift`.
- **Achat rattaché dont la facture est remplacée** : aucun effet sur la déclaration.
- **Remboursement d'un fournisseur** : avant la déclaration, l'achat se supprime ou se corrige ; après, la régularisation se décide sur le portail, l'app ne gère pas d'avoir.
- **Rattrapage** : permis jusqu'au 31 décembre de la deuxième année suivante ([omissions](https://bofip.impots.gouv.fr/bofip/1133-PGP.html/identifiant%3DBOI-TVA-DED-40-20-20250108)). L'app ne contrôle pas ce délai.
- **Déclaration enregistrée pendant qu'un achat est ouvert en modification** : le rattachement change la version de l'achat, son formulaire est refusé avec « La fiche a changé depuis son ouverture ».

## Architectural decisions

### Décision : où vivent les achats

**Options envisagées :**
- **A. Dans la comptabilité** : schema `freelance`, entrée du menu Comptabilité, table à part, que le budget lira.
- **B. Dans le budget** (Feature 7) : une dépense porte sa TVA et sa facture.

**Choix : A**

**Rationale :**
- Un achat alimente la déclaration de TVA ; une dépense du budget est une prévision récurrente, sans facture par ligne.
- Décidé par le propriétaire le 2026-12-24.

### Décision : règle de TVA d'une dépense

**Options envisagées :**
- **A. Un niveau de catégories**, chacune portant son coefficient d'admission.
- **B. Catégorie et sous-catégorie**, la règle sur la sous-catégorie.
- **C. Dix catégories**, les dépenses exclues restantes saisies « Sans TVA ».

**Choix : A**

**Rationale :**
- La loi fixe un coefficient par nature de dépense ([article 206 de l'annexe II au CGI](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000049904359)) et la déclaration ne sépare que le matériel durable du reste.
- Une sous-catégorie ajouterait un champ à chaque achat pour une règle qui ne change que dans trois cas.
- Une règle laissée à la saisie s'oublie : la catégorie la porte.
- Décidé par le propriétaire le 2026-12-24.

### Décision : TVA déductible d'une déclaration

**Options envisagées :**
- **A. Calculée depuis les achats**, un champ « Autre TVA déductible » gardant les cas à part.
- **B. Saisie comme aujourd'hui**, le total des achats proposé à côté.

**Choix : A**

**Rationale :**
- La collectée se calcule déjà depuis les factures : les deux côtés de la déclaration suivent la même règle et le même `drift`.
- Une saisie se tromperait en silence quand un achat change.

### Décision : lien entre un achat et sa déclaration

**Options envisagées :**
- **A. Stocké à la déclaration** (`vatDeclarationId`), calculé avant.
- **B. Toujours calculé** depuis le jour de TVA.

**Choix : A**

**Rationale :**
- Un achat saisi après la déclaration de son mois doit aller à la suivante sans modifier celle qui est déposée : seul un lien stocké dit lesquels y étaient.

### Décision : jour qui rattache la TVA à une période

**Options envisagées :**
- **A. Paiement** pour une TVA facturée, émission pour une TVA autoliquidée.
- **B. Règles fiscales complètes** : livraison d'un bien, encaissement d'un service, option sur les débits, fin de période d'un abonnement.

**Choix : A**

**Rationale :**
- Pour un service, le droit naît à l'encaissement par le fournisseur ([exigibilité](https://bofip.impots.gouv.fr/bofip/283-PGP.html/identifiant%3DBOI-TVA-BASE-20-20-20181107)) ; un bien payé après sa livraison se déduit alors un peu plus tard, jamais trop.
- Un virement de fin de mois crédité le mois suivant peut avancer la TVA d'un mois : l'admin saisit le jour de crédit s'il le connaît.
- Les règles complètes demanderaient quatre dates par achat.

### Décision : TVA saisie en montant

**Options envisagées :**
- **A. Montants recopiés** : HT et TVA de la facture, trois types de TVA.
- **B. Taux saisi**, comme une facture émise.

**Choix : A**

**Rationale :**
- La facture reçue fait foi au centime et peut porter plusieurs taux, là où une facture émise n'en a qu'un.
- Le pays du fournisseur ne change ni le calcul ni la ligne de la CA3 : il ne se saisit pas.
