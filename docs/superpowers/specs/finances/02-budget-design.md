---
feature: "Feature 7 : Finances"
subproject: "budget"
goal: "Suivre les dépenses récurrentes, personnelles et professionnelles, dans un écran Budget qui donne le coût mensuel, le minimum vital et le prochain prélèvement."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: []
date: "2026-12-24"
---

# Budget : dépenses récurrentes et minimum vital

## Scope

Couvre le schema Postgres `finances` et sa première table (les dépenses récurrentes), l'écran Budget en vues Tout, Perso et Pro (liste groupée, indicateurs, vue détail, formulaire, suppression), le rattachement facultatif d'une dépense à une entreprise avec les types d'entreprise « Fournisseur » et « Établissement financier », le rattachement d'un achat pro à une ligne du budget et le groupe « Achats ponctuels ». Exclut les groupes et les vues Prêts et Versements (`03-dettes`, `04-placements`), les outils MCP (`07-outils-mcp-finances`) et la reprise des données Notion (`08-reprise-gel-notion-finances`).

### État livré

À la fin de ce sub-project, on peut : ouvrir Finances > Budget, y enregistrer une dépense trimestrielle liée à une entreprise, lire son coût par mois, son prochain prélèvement et le minimum vital qui retombe sur la somme ligne à ligne, passer en vue Pro, puis rattacher un achat pro à une ligne du budget depuis Comptabilité > Achats et le voir quitter « Achats ponctuels ».

## Dependencies

Aucune : ce sub-project est autoporté.

Hors de cette feature, deux prérequis de code : `domaine-freelance-comptabilite/07-achats-pro` livre le modèle `Purchase` et l'écran Achats que ce sub-project complète ; la Feature 9 (`feat/suivi-du-cycle-de-developpement`) livre `GlyphTile` et touche aussi le menu, le schéma Prisma (schema `dev_tracking`), le seed, les tables de test et la recette `/verify`. Le code s'écrit après leur arrivée sur `develop`, le plan relu contre leur code.

## Références de design

- **Maquette** : `isBudget` (vues `tout`, `perso`, `pro`), `dlgFinForm` (`budget-form`), `dlgFinDetail` (dépense), confirmation `delete-budget`, groupe Finances du menu et son sous-menu de Budget ; `isAchats` et `dlgAchatForm` pour « Ligne du budget ». Validés par le propriétaire le 2026-12-24
- **Design system** : `AdminPageShell`, `FactCard`, `DataTable`, `TitleCell`, `CompanyLogoTile`, `GlyphTile`, `Badge`, `BadgeList`, `DetailDialog`, `Dialog`, `ConfirmDeleteDialog`, `Select`, `RadioGroup`, `Combobox`, `OptionalDateField`, `PatternsAdmin`, `PatternsAdminModals`, `PatternsAdminFields`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`
- **Écarts à la maquette** : les groupes Prêts et Versements, leurs vues et leur part de l'aide de « Par mois » arrivent avec `03` et `04` ; « Minimum vital » s'aide de « dépenses récurrentes » tant qu'aucun prêt n'existe ; une dépense terminée garde sa ligne sans coût (cf. § Edge cases), cas que la maquette ne montre pas

## Files touched

- **À modifier** : `prisma/schema.prisma` (`schemas` reçoit `finances` ; enums `ExpenseUsage`, `ExpenseCategory`, `ExpenseFrequency` ; modèle `Expense` ; `CompanyType` : `FOURNISSEUR`, `ETABLISSEMENT_FINANCIER` ; `Company.expenses` ; `Purchase.expenseId`)
- **À créer** : `prisma/migrations/<horodatage>_finances_expenses/migration.sql` (schema, enums, table, `CHECK`), `prisma/migrations/<horodatage>_purchase_expense/migration.sql` (colonne et clé étrangère), `prisma/migrations/<horodatage>_purchase_expense_index/migration.sql` (index de la colonne, seul, en `CONCURRENTLY`), la migration des deux valeurs de `CompanyType`
- **À modifier** : `src/lib/ids.ts` (`expenseIdSchema`), `src/server/record-version.ts` (`LOCKABLE_TABLES`), `src/testing/test-tables.ts` (`TABLE_SCHEMAS`, tables de finances), `src/testing/prisma.ts` (`seedExpense`)
- **À créer** : `src/testing/finances.ts` (fixtures fictives)
- **À créer** : `src/lib/finances/expenses.ts` (libellés, glyphes, coût par an et par mois, prochain prélèvement, dépense active, `vitalMinimumCents`), `src/lib/finances/budget-views.ts` (`BUDGET_VIEWS`, lignes, groupes, totaux, indicateurs)
- **À créer** : `src/lib/schemas/expense.ts`
- **À modifier** : `src/lib/crm/companies.ts` (libellés et glyphes des deux types, `companyLinksLabel`, `companyInUseReason`), `src/lib/schemas/purchase.ts` (`expenseId`)
- **À créer** : `src/server/finances/expenses.ts` (écritures), `src/server/queries/finances.ts` (lectures du budget)
- **À modifier**, pour le refus de suppression d'une entreprise liée à une dépense : `src/server/crm/companies.ts`, `src/server/queries/companies.ts` (`CompanyDeletionFacts`), `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/components/features/admin/companies/DeleteCompanyDialog.tsx`, `src/server/mcp/crm/delete-refusals.ts`, `src/server/mcp/crm/entities/company.ts` (texte de `delete`)
- **À modifier** : `src/server/mcp/crm/tools-list.snapshot.json` (deux types d'entreprise, texte de `delete`), `src/components/features/admin/companies/company-table-widths.ts` (colonne des types remesurée avec « Établissement financier »)
- **À modifier** : `src/server/comptabilite/purchases.ts`, `src/server/queries/comptabilite.ts` et `src/lib/comptabilite/purchases.ts` (ligne du budget d'un achat et son libellé), `src/server/mcp/comptabilite/entities/purchase.ts` et `src/server/mcp/comptabilite/uploads.ts` (les deux refus traduits, sans champ d'outil avant `07`)
- **À modifier** : `docs/PRODUCTION.md` (§ Règles Logging : aucun montant, nom ni établissement des finances dans un log)
- **À créer** : `src/server/actions/expenses.ts`, `src/server/actions/expenses.types.ts`
- **À modifier** : `src/server/actions/purchases.ts`, `src/server/actions/purchases.types.ts`
- **À modifier** : `src/lib/admin/routes.ts` (`ADMIN_BUDGET_PATH`, `ADMIN_BUDGET_VIEW_PATHS`, `expenseDetailHref`), `src/config/admin-nav-items.ts` (Budget et ses vues), `src/components/features/admin/table/sections.ts` (`column` facultatif)
- **À créer** : `src/app/admin/(protected)/budget/page.tsx`, `loading.tsx`, `perso/page.tsx`, `perso/loading.tsx`, `pro/page.tsx`, `pro/loading.tsx`
- **À créer** : `src/components/features/admin/finances/budget/` (`BudgetViewPage.tsx`, `BudgetTable.tsx`, `budget-columns.tsx`, `budget-table-widths.ts`, `expense-detail.tsx`, `BudgetIndicators.tsx`, `ExpenseFormDialog.tsx`, `ExpenseFields.tsx`, `DeleteExpenseDialog.tsx`, `NewExpenseHeaderButton.tsx`)
- **À modifier** : `src/components/features/admin/comptabilite/achats/` (`PurchaseFields.tsx`, `PurchaseFormDialog.tsx`, `PurchasesTable.tsx`, `NewPurchaseHeaderButton.tsx`, `purchase-columns.tsx`, `purchase-detail.tsx`, `purchase-table-widths.ts`), `src/testing/comptabilite.ts` (fixture d'un achat)
- **À modifier** : `prisma/seed.ts` (`seedFinances` : dépenses fictives, entreprises « Fournisseur »)
- **À créer** : `.claude/skills/verify/scripts/budget.mjs` ; **à modifier** : `run_all.mjs` du même dossier, `.claude/skills/verify/SKILL.md`
- **À modifier** : `.claude/rules/prisma/schema-migrations.md` et `docs/knowledges/better-auth.md` (`finances` ajouté à la liste des schemas en place), `.claude/rules/shadcn-ui/admin.md` (§ Vues d'une liste : exception de Budget), `docs/ARCHITECTURE.md` (schema livré), `docs/registre-traitements.md` (hors dépôt : finances personnelles du propriétaire)
- **À créer ou à modifier** : les fichiers de test listés en § Tests à écrire

## Architecture approach

- **Schema `finances`** (ADR-018, `.claude/rules/prisma/schema-migrations.md`, `.claude/rules/prisma/data-modeling.md`) : première table du schema, jointures vers `freelance` permises.
- **Modèle `Expense`** : `name`, `companyId` facultatif (`Company`, `onDelete: Restrict`), `usage`, `category`, `frequency`, `amountCents`, `firstChargeOn` facultatif (`@db.Date`), `endsOn` facultatif (`@db.Date`), `notes`.
  - `ExpenseUsage` : `PERSO`, `PRO`
  - `ExpenseCategory` : `LOGEMENT`, `ALIMENTATION`, `TRANSPORT`, `ASSURANCE`, `SANTE`, `LOISIRS`, `TELECOM`, `LOGICIEL`, `IMPOT`, `AUTRE`
  - `ExpenseFrequency` : `HEBDOMADAIRE`, `MENSUEL`, `TRIMESTRIEL`, `SEMESTRIEL`, `ANNUEL`
  - `CHECK` : `amountCents > 0`, `endsOn >= firstChargeOn` quand les deux existent
- **Une seule saisie par montant** : une dépense ne porte ni mensualité de prêt ni versement de placement, lus dans leur table par `03` et `04`. Aucun usage « Mixte » : la dépense prend son usage dominant, la part professionnelle vit sur l'achat.
- **Coûts** (`src/lib/finances/expenses.ts`, fonctions pures) : coût par an = montant × occurrences par an (52, 12, 4, 2, 1), en centimes entiers ; coût par mois = coût par an ÷ 12, arrondi au centime. Un total par an est la somme des coûts par an ; un total par mois se calcule depuis cette somme, jamais depuis les arrondis des lignes.
- **Dépense active** : sans `endsOn`, ou `endsOn` au jour de lecture ou après. Une dépense terminée garde sa ligne, sans coût ni prochain prélèvement : elle sort de tous les totaux.
- **Prochain prélèvement** : première occurrence au jour de lecture ou après, comptée depuis `firstChargeOn` par pas de la fréquence (7 jours, ou 1, 3, 6, 12 mois calculés depuis la date d'origine, le jour ramené au dernier du mois quand il n'existe pas). Absent sans `firstChargeOn`, pour une dépense terminée, ou quand l'occurrence tombe après `endsOn`. Le jour de lecture est celui de `Europe/Paris` (`zonedToday`, `src/lib/date-time.ts`), passé en argument.
- **Minimum vital** : total par mois des dépenses actives de la vue. `03` y ajoute les mensualités des prêts ; versements et achats ponctuels n'y entrent jamais. `vitalMinimumCents`, fonction pure, donne celui de toutes les dépenses : c'est la valeur que lira la trésorerie (`05`).
- **Vues** (`.claude/rules/shadcn-ui/admin.md` § Vues d'une liste) : segments de route, comme Facturation. `/admin/budget` porte la vue complète « Tout », `/admin/budget/perso` et `/admin/budget/pro` la même table filtrée par usage, colonne et filtre Usage masqués. Le sous-menu liste Tout, Perso, Pro : la vue complète en tête et en vue d'arrivée, exception du propriétaire inscrite dans la rule.
- **Écran** (`.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/nextjs/auth.md`) : au découpage de Facturation (`AdminListPage`, `FactGrid`, `DataTable` à `sections` et `footer`, `useRowDetail`, `FormDialog`). Indicateurs : Par mois, Par an, Minimum vital (vues Tout et Perso), Prochain prélèvement avec sa ligne. Un seul formulaire pour l'ajout et la modification, Notes en dernier sur toute la largeur. La confirmation de suppression reprend le texte de `delete-budget`.
- **Table** : lignes de deux natures, dépense ou achat, en union discriminée. Colonnes, largeurs et colonnes masquées de la maquette, largeurs remesurées sur le rendu.
  - Groupes « Dépenses » puis « Achats ponctuels », toujours dans cet ordre : aucune colonne n'étant constante dans un groupe, `Sections.column` devient facultatif et l'ordre des groupes ne suit alors aucun tri. Méta d'un groupe : son compte et son total par mois, ou pour les achats leur compte et leur total TTC de l'année, « hors coût mensuel ».
  - Première colonne en `TitleCell` : logo de l'entreprise liée (`CompanyLogoTile`), sinon `GlyphTile` au glyphe de la catégorie (`Coins` pour « Autre », dont le badge reste sans glyphe), nom de l'entreprise ou du fournisseur dessous.
  - Un achat affiche « Ponctuel » en Fréquence (libellé de ligne, hors de `ExpenseFrequency`), son TTC en Montant, rien en Par mois, Par an et Prochain prélèvement.
  - Filtres Usage, Catégorie et Fréquence. Catégorie filtre par libellé : les catégories d'une dépense et d'un achat partagent des libellés, pas leurs enums.
  - Pied : Par mois et Par an des lignes filtrées, achats exclus.
- **Types d'entreprise** : `FOURNISSEUR` et `ETABLISSEMENT_FINANCIER` s'ajoutent à `CompanyType`, avec libellé et glyphe (`src/lib/crm/companies.ts`). Le champ Entreprise d'une dépense propose toutes les entreprises (`CompanyCombobox`, `nullable`). Une entreprise liée à une dépense ne se supprime pas : la dépense est une cause de refus lue avant la transaction, comme une facture (`src/server/crm/companies.ts`), `P2003` en filet. L'écran nomme les dépenses ; `crm_delete` n'en donne que le nombre et renvoie au propriétaire, le domaine CRM ne livrant aucun libellé des finances personnelles.
- **Achats pro** : `Purchase.expenseId` facultatif (`Expense`, `onDelete: SetNull`), limité par le domaine à une dépense d'usage Pro ; l'écriture d'un achat verrouille la dépense visée (`lockRow`) avant l'achat lui-même, puis lit son usage ; un `expenseId` absent d'une modification garde le lien, `null` le défait. Le formulaire d'un achat reçoit « Ligne du budget » (dépenses Pro actives, plus celle déjà choisie), sa liste une colonne masquable, sa vue détail un lien ; la vue détail d'une dépense Pro liste ses « Achats liés » (`LinkedPurchases`). Le groupe « Achats ponctuels » des vues Tout et Pro lit les achats sans ligne du budget émis dans l'année du jour de lecture (`purchaseYear`), à leur `ttcCents` entier, hors coût mensuel ; leur ligne ouvre l'achat dans son écran. `expenseId` reste hors des outils du domaine `comptabilite` jusqu'à `07`, comme le lien d'une dépense dans l'assistant.
- **Écritures** (`src/server/finances/expenses.ts`, `DomainResult`, `.claude/rules/prisma/locking.md`) : `createExpense`, `updateExpense` (`lockRow`, `checkRowVersion`), `deleteExpense`, sur le modèle de `src/server/comptabilite/accounting-rates.ts`. Refus du domaine : entreprise introuvable, usage passé de Pro à Perso avec des achats liés. Un montant nul ou négatif et une fin avant le premier prélèvement sont refusés par le schéma du formulaire. Actions gardées par `getCurrentUser()` (`.claude/rules/nextjs/server-actions-security.md`).
- **Tests** : règles pures en unit, écritures et lectures en intégration, données fictives (`.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`).

## Acceptance criteria

Lecture au 2027-03-15. Dépenses de départ : « Assurance habitation » 30,00 € par mois (Perso, premier prélèvement le 2026-10-20), « Hébergement web » 108,00 € par mois (Pro, premier prélèvement le 2026-09-01).

### Scénario 1 : coût d'une dépense trimestrielle
**GIVEN** les deux dépenses de départ
**WHEN** l'admin enregistre « Charges de copropriété », Perso, Logement, trimestrielle, 240,00 €, premier prélèvement le 2026-01-31
**THEN** sa ligne affiche 80,00 € par mois, 960 € par an et un prochain prélèvement le 2027-04-30
**AND** la vue Tout affiche 218,00 € par mois, la vue Perso 110,00 €

### Scénario 2 : minimum vital
**GIVEN** les trois dépenses du scénario 1
**WHEN** l'admin lit les indicateurs
**THEN** « Minimum vital » vaut 218,00 € dans Tout et 110,00 € dans Perso, somme des lignes actives
**AND** la vue Pro ne montre pas cet indicateur

### Scénario 3 : arrondi d'une dépense hebdomadaire
**GIVEN** pour seules dépenses « Courses » et « Marché », 95,00 € par semaine chacune
**WHEN** la liste est lue
**THEN** chaque ligne affiche 411,67 € par mois et 4 940 € par an
**AND** le pied affiche 823,33 € par mois et 9 880 € par an

### Scénario 4 : dépense terminée
**GIVEN** « Salle de sport », 30,00 € par mois, terminée le 2027-02-28
**WHEN** la liste est lue
**THEN** sa ligne reste, sans coût par mois ni prochain prélèvement
**AND** aucun total ne la compte

### Scénario 5 : entreprise liée
**GIVEN** l'entreprise « Acme Cloud », de type « Fournisseur », liée à « Hébergement web »
**WHEN** l'admin tente de supprimer l'entreprise
**THEN** la suppression est refusée et nomme la dépense
**AND** la première colonne de la dépense montre le logo et le nom de l'entreprise

### Scénario 6 : achat rattaché à une ligne du budget
**GIVEN** deux achats pro de l'année en cours sans ligne du budget, dont une facture d'« Acme Cloud »
**WHEN** l'admin choisit « Hébergement web » comme ligne du budget de cette facture
**THEN** « Achats ponctuels » ne liste plus que l'autre achat, au TTC, hors du coût mensuel
**AND** la vue détail de « Hébergement web » liste la facture dans « Achats liés », le badge ouvrant l'achat

### Scénario 7 : formulaire ouvert dans deux onglets
**GIVEN** une dépense ouverte en modification dans deux onglets
**WHEN** le second enregistre après le premier
**THEN** il est refusé avec « La fiche a changé depuis son ouverture : rechargez la page », sans écriture

## Tests à écrire

### Unit
- `src/lib/finances/expenses.test.ts` :
  - coût par an et par mois pour chaque fréquence, arrondi au centime
  - prochain prélèvement : jour de lecture inclus, fin de mois ramenée au dernier jour, pas hebdomadaire, absent sans date, absent après `endsOn`
  - dépense active au jour de sa fin, terminée le lendemain
- `src/lib/finances/budget-views.test.ts` :
  - lignes d'une vue, groupes et leur méta, total calculé avant l'arrondi, minimum vital sans dépense terminée ni achat ponctuel, prochain prélèvement de la vue
  - achats ponctuels : année en cours seulement, achat rattaché exclu
- `src/lib/schemas/expense.test.ts` :
  - montant à virgule converti en centimes, montant nul refusé, fin avant le premier prélèvement refusée
- `src/server/actions/expenses.test.ts` :
  - refus sans session avant toute lecture, refus du domaine posé sur son champ
- `src/config/admin-nav-items.test.ts` (ajout) : vues de Budget et vue d'arrivée

### Integration
- `src/server/finances/schema.integration.test.ts` :
  - `CHECK` de `Expense`, entreprise liée non supprimable, `Purchase.expenseId` remis à nul à la suppression de la dépense
- `src/server/finances/expenses.integration.test.ts` :
  - création, modification, `stale`, suppression, entreprise introuvable, usage passé à Perso refusé avec un achat lié
- `src/server/queries/finances.integration.test.ts` :
  - scénarios 1, 4 et 6 de bout en bout
- `src/server/comptabilite/purchases.integration.test.ts` (ajouts) :
  - ligne du budget posée et retirée, dépense d'usage Perso refusée
- `src/server/crm/companies.integration.test.ts`, `src/server/mcp/crm/tools.integration.test.ts` (ajouts) :
  - suppression d'une entreprise liée à une dépense refusée, sans libellé de dépense dans la réponse de l'outil ; instantané de `tools/list`

## Edge cases

- **Dépense sans prélèvement fixe** (courses, sorties) : une dépense comme les autres, à son montant estimé par période. Elle compte dans le coût mensuel et dans le minimum vital, sa date de premier prélèvement restant facultative.
- **Premier prélèvement à venir** : la dépense compte dès sa saisie dans les coûts, son prochain prélèvement est cette date.
- **Dernier prélèvement passé, fin à venir** : la dépense n'a plus de prochain prélèvement mais compte dans les coûts jusqu'à sa date de fin.
- **Dépense terminée** : elle se supprime ou se garde pour mémoire ; aucun historique des montants passés n'est tenu.
- **Changement de tarif** : le montant se remplace, l'ancien se note dans Notes.
- **Usage changé de Pro à Perso** avec des achats liés : refusé, les achats se détachent d'abord.
- **Dépense supprimée avec des achats liés** : ils reviennent dans « Achats ponctuels ».
- **Achat d'une autre année** sans ligne du budget : absent du budget, visible dans Achats.
- **Abonnement payé à vie** : hors budget, il se saisit en achat s'il est professionnel.

## Architectural decisions

### Décision : dépenses sans prélèvement fixe

**Options envisagées :**
- **A. Dépenses ordinaires** : elles comptent dans le coût mensuel et le minimum vital.
- **B. Case « Hors minimum vital »** par dépense.
- **C. Non reprises** dans le budget.

**Choix : A**

**Rationale :**
- Elles reviennent chaque mois ou chaque trimestre : seule leur date manque, elle reste facultative.
- Décidé par le propriétaire le 2026-12-24.

### Décision : usage d'une dépense à la fois personnelle et professionnelle

**Options envisagées :**
- **A. Perso ou Pro**, selon l'usage dominant.
- **B. Troisième usage « Mixte »**, la ligne présente dans les deux vues.

**Choix : A**

**Rationale :**
- Une ligne dans deux vues serait comptée en entier dans chacune.
- La part professionnelle sert à la TVA : elle vit sur l'achat (Feature 6), pas sur la prévision.
- Décidé par le propriétaire le 2026-12-24.

### Décision : vue d'arrivée de Budget

**Options envisagées :**
- **A. Tout en tête du sous-menu et en vue d'arrivée.**
- **B. Perso en tête, Tout en dernier**, comme le veut la règle des vues d'une liste.

**Choix : A**

**Rationale :**
- Le budget se lit d'abord en entier : coût mensuel et minimum vital portent sur toutes les lignes.
- Décidé par le propriétaire le 2026-12-24. La maquette place déjà Tout en tête : l'exception s'inscrit dans `.claude/rules/shadcn-ui/admin.md`, pas dans les arbitrages de `docs/DESIGN.md`.

### Décision : total par mois

**Options envisagées :**
- **A. Somme des coûts par an, divisée par 12**, arrondie une fois.
- **B. Somme des coûts par mois arrondis** de chaque ligne.

**Choix : A**

**Rationale :**
- Plusieurs lignes hebdomadaires ou annuelles feraient dériver le total de quelques centimes.
- Par an reste la somme exacte des coûts par an.
