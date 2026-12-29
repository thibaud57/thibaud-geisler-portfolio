# Budget, dépenses récurrentes et minimum vital : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** suivre les dépenses récurrentes, personnelles et professionnelles, dans un écran Budget qui donne le coût mensuel, le minimum vital et le prochain prélèvement.

**Architecture:** modèle `Expense` dans un nouveau schema Postgres `finances`, règles pures dans `src/lib/finances/` (coûts, prochain prélèvement, lignes et totaux d'une vue), écritures sur le modèle de `src/server/comptabilite/accounting-rates.ts`. Écran au découpage de Facturation, en trois vues par segment de route. Une dépense peut pointer une entreprise du CRM ; un achat pro (Feature 6) peut pointer une dépense Pro, les autres achats de l'année formant le groupe « Achats ponctuels ».

**Tech Stack:** Prisma 7 + PostgreSQL 18 (multi-schema), Zod 4, Next.js 16 (Server Actions), React 19, shadcn/ui, Vitest 5, serveur MCP du projet (domaine `crm` seulement).

**Spec:** `docs/superpowers/specs/finances/02-budget-design.md`

## Global Constraints

- `Purchase` et l'écran Achats (`domaine-freelance-comptabilite/07`) sont sur la branche. `GlyphTile`, absent de `develop`, est repris de la branche `feat/suivi-du-cycle-de-developpement` à l'identique, avec ce dont il dépend (Task 5) : aucun conflit à la fusion de la Feature 9. Décidé par le propriétaire le 2026-12-25
- Enums (schema `finances`) : `ExpenseUsage { PERSO PRO }`, `ExpenseCategory { LOGEMENT ALIMENTATION TRANSPORT ASSURANCE SANTE LOISIRS TELECOM LOGICIEL IMPOT AUTRE }`, `ExpenseFrequency { HEBDOMADAIRE MENSUEL TRIMESTRIEL SEMESTRIEL ANNUEL }` ; `CompanyType` (schema `freelance`) reçoit `FOURNISSEUR` et `ETABLISSEMENT_FINANCIER`
- Montants en centimes (`Int`), jours en `@db.Date` à minuit UTC
- Occurrences par an : 52, 12, 4, 2, 1. Coût par an = `amountCents × occurrences`. Coût par mois = `Math.round(coût par an / 12)`. Total par an = somme des coûts par an ; total par mois = `Math.round(somme des coûts par an / 12)`, jamais la somme des arrondis
- Dépense active : `endsOn` nul, ou `endsOn >= jour de lecture`. Terminée : aucun coût, aucun prochain prélèvement, hors de tout total
- Prochain prélèvement : plus petite occurrence `>= jour de lecture`, comptée depuis `firstChargeOn` (n × 7 jours, ou n × 1, 3, 6, 12 mois ajoutés à la date d'origine, jour ramené au dernier du mois) ; nul sans `firstChargeOn`, pour une dépense terminée, ou si l'occurrence dépasse `endsOn`
- Jour de lecture : `zonedToday(now)` (`src/lib/date-time.ts`), toujours passé en argument aux fonctions pures
- Libellés : « Ligne » (première colonne), « Nom », « Entreprise », « Usage » (Perso, Pro), « Catégorie » (Logement, Alimentation, Transport, Assurance, Santé, Loisirs, Télécom, Logiciel, Impôt, Autre), « Fréquence » (Hebdomadaire, Mensuel, Trimestriel, Semestriel, Annuel ; « Ponctuel » pour une ligne d'achat), « Montant », « Par mois », « Par an », « Prochain prélèvement », « Premier prélèvement », « Fin », « Notes », « Achats liés », « Ligne du budget » ; types d'entreprise « Fournisseur » et « Établissement financier »
- Glyphes : catégories `House`, `Store`, `MapPin`, `ShieldCheck`, `Activity`, `Trophy`, `Smartphone`, `Blocks`, `Landmark`, aucun pour `AUTRE` ; usages `User`, `Briefcase` ; types d'entreprise `Store` (fournisseur), `Landmark` (établissement financier)
- Montants affichés au centime, sauf « Par an » à l'euro dans la liste, le pied et les indicateurs ; la vue détail d'une dépense le montre au centime (décidé par le propriétaire le 2026-12-25)
- Logs `expense:created`, `expense:updated`, `expense:deleted` et leurs `*_failed` : ids seulement, jamais un nom ni un montant
- Écritures d'une fiche, forme commune aux plans `02` à `06` : `updateX(id, input, expectedVersion?: string)` reçoit la fiche entière validée par le schéma du formulaire, jamais un patch, et la version rendue par `recordVersion` (`src/server/record-version.ts`), absente d'un appel sans formulaire
- Aucun libellé de dépense dans une réponse d'outil MCP ; aucune entité de finances dans les outils ni dans le contexte de l'assistant
- Rules et recette `/verify` : modifiées en suivant `Skill[rules-doc]` et `Skill[verify-creator]`
- Tests : AAA, noms en anglais, données fictives (Acme Cloud, Globex Mutuelle, Initech Énergie) ; `just vitest <fichier>` et `just typecheck`. Depuis un worktree, jamais `just db` ni `docker compose`

## Review Focus

- **Prélèvement un 31** : une dépense trimestrielle née un 31 janvier tombe le 30 avril puis le 31 juillet, sans glisser au 30 pour toujours. Test en Task 2
- **Dépense qui se termine aujourd'hui** : encore active et comptée le jour de sa fin, terminée le lendemain. Test en Task 2
- **Total de plusieurs lignes hebdomadaires** : 823,33 € pour deux lignes à 95,00 € par semaine, pas 823,34 €. Test en Task 4
- **Usage changé pendant qu'un achat se rattache** : la dépense est verrouillée par l'écriture de l'achat, un achat ne reste jamais lié à une dépense Perso. Test en Task 7
- **Entreprise liée supprimée par un agent** : refus sans aucun nom de dépense dans la réponse. Test en Task 6

---

### Task 1 : schema `finances`, modèle `Expense`, types d'entreprise

**Files:**
- Modify: `prisma/schema.prisma`, `src/lib/ids.ts`, `src/server/record-version.ts`, `src/testing/test-tables.ts`, `src/testing/prisma.ts`, `src/lib/crm/companies.ts` (libellés et glyphes des deux types), `src/components/features/admin/companies/company-table-widths.ts`, `src/server/mcp/crm/tools-list.snapshot.json`, `.claude/rules/prisma/schema-migrations.md`, `docs/knowledges/better-auth.md`, `docs/ARCHITECTURE.md`
- Create: `prisma/migrations/<horodatage>_company_types_finances/migration.sql`, `prisma/migrations/<horodatage>_finances_expenses/migration.sql`, `src/testing/finances.ts`
- Test: `src/server/finances/schema.integration.test.ts`

**Interfaces:**
- Produces (Prisma) : `Expense { id uuid(7), name String, companyId String?, company Company? onDelete Restrict, usage ExpenseUsage, category ExpenseCategory, frequency ExpenseFrequency, amountCents Int, firstChargeOn @db.Date?, endsOn @db.Date?, notes String?, createdAt, updatedAt @db.Timestamptz, @@index([companyId]), @@schema("finances") }` ; `Company.expenses Expense[]`
- Produces : `expenseIdSchema`, `type ExpenseId` ; `Expense` dans `LOCKABLE_TABLES` (`Prisma.raw('"finances"."Expense"')`) et `TABLE_SCHEMAS` ; `FINANCE_TEST_TABLES` ; `seedExpense(data?: Partial<Prisma.ExpenseUncheckedCreateInput>): Promise<ExpenseId>` (défauts : « Hébergement web », `PRO`, `LOGICIEL`, `MENSUEL`, `amountCents: 10800`, premier prélèvement le 2026-09-01, sans entreprise ni fin)
- Produces : `COMPANY_TYPE_LABELS` et `COMPANY_TYPE_ICONS` complétés

- [ ] **Step 1 : écrire les tests**
- `it("rejects an amount that is not positive")` : `amountCents: 0` → `checkViolation("Expense_amountCents_check")`
- `it("rejects an end before the first charge")` : fin le 2026-08-31 pour un premier prélèvement le 2026-09-01 → `Expense_endsOn_check` ; fin seule, sans premier prélèvement → acceptée
- `it("keeps a company an expense points to")` : suppression SQL de l'entreprise liée → `P2003`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/finances/schema.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `finances` ajouté à la liste `schemas` en place. Deux migrations `--create-only` : la première ne porte que `ALTER TYPE "freelance"."CompanyType" ADD VALUE 'FOURNISSEUR'` et `ADD VALUE 'ETABLISSEMENT_FINANCIER'` (une valeur d'enum ajoutée ne s'emploie pas dans la transaction qui l'ajoute) ; la seconde crée le schema, les enums, la table et ses `CHECK` écrits à la main (`"amountCents" > 0` ; `"endsOn" IS NULL OR "firstChargeOn" IS NULL OR "endsOn" >= "firstChargeOn"`). `pnpm prisma migrate deploy`, `pnpm prisma generate`. Prisma qui propose de réinitialiser la base : refuser et s'arrêter. Puis ids, table verrouillable, helpers, libellés et glyphes des deux types, largeur de la colonne des types remesurée avec « Établissement financier » (`.claude/rules/shadcn-ui/admin.md` § Largeur d'une colonne), instantané `tools/list` du CRM régénéré, `finances` ajouté aux listes de schemas de la rule et de la fiche Better Auth, ligne du schema dans `docs/ARCHITECTURE.md`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/finances/schema.integration.test.ts src/server/mcp/crm src/lib/crm`
Expected : PASS. Puis `just typecheck` : tout `Record<CompanyType, …>` incomplet casse ici.

---

### Task 2 : coûts, activité et prochain prélèvement

**Files:**
- Create: `src/lib/finances/expenses.ts`
- Test: `src/lib/finances/expenses.test.ts`

**Interfaces:**
- Produces :
  - `interface ExpenseLine { frequency: ExpenseFrequency; amountCents: number; firstChargeOn: Date | null; endsOn: Date | null }` (tout en `readonly`)
  - `EXPENSE_USAGES`, `EXPENSE_CATEGORIES`, `EXPENSE_FREQUENCIES` (tuples `as const`), `EXPENSE_USAGE_LABELS`, `EXPENSE_USAGE_ICONS`, `EXPENSE_CATEGORY_LABELS`, `EXPENSE_CATEGORY_ICONS: Record<ExpenseCategory, IconComponent | null>`, `EXPENSE_FREQUENCY_LABELS`, `EXPENSE_FIELD_LABELS`
  - `OCCURRENCES_PER_YEAR: Record<ExpenseFrequency, number>`
  - `isActiveExpense(line, today: Date): boolean`
  - `yearlyCostCents(line, today): number | null`, `monthlyCostCents(line, today): number | null` (nuls pour une dépense terminée)
  - `monthlyFromYearlyCents(yearlyCents: number): number`
  - `nextChargeOn(line, today): Date | null`
  - `vitalMinimumCents(lines: readonly ExpenseLine[], today): number`

- [ ] **Step 1 : écrire les tests**, lecture au 2027-03-15 sauf mention
- `it.each` des coûts : 95,00 € hebdomadaire → 4 940,00 € par an et 411,67 € par mois ; 30,00 € mensuel → 360,00 € et 30,00 € ; 240,00 € trimestriel → 960,00 € et 80,00 € ; 90,00 € semestriel → 180,00 € et 15,00 € ; 14,40 € annuel → 14,40 € et 1,20 €
- `it("keeps the day of a month-end charge")` : trimestriel né le 2026-01-31 → 2027-04-30 ; lu le 2027-05-01 → 2027-07-31
- `it("returns today when a charge falls today")` : mensuel né le 2026-10-15 → 2027-03-15
- `it("steps a weekly charge by seven days")` : né le 2027-01-02 → 2027-03-20
- `it("returns the first charge when it is still to come")` : né le 2027-06-01 → 2027-06-01
- `it("has no next charge without a first one, once ended, or past its end")` : trois cas, dont un annuel né le 2026-10-01 qui finit le 2027-06-30
- `it("stays active on its last day")` : fin le 2027-03-15 → active, coût présent ; lue le 2027-03-16 → terminée, coûts nuls
- `it("sums the vital minimum before rounding")` : deux lignes à 95,00 € par semaine et une terminée → 82 333

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/expenses.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** en fonctions pures. Les mois s'ajoutent à la date d'origine (`n × pas`), jamais à l'occurrence précédente ; le jour se borne au dernier du mois visé. Calculs en UTC sur des jours `@db.Date`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/finances/expenses.test.ts`
Expected : PASS.

---

### Task 3 : schéma de saisie, écritures et actions d'une dépense

**Files:**
- Create: `src/lib/schemas/expense.ts`, `src/server/finances/expenses.ts`, `src/server/actions/expenses.ts`, `src/server/actions/expenses.types.ts`
- Test: `src/lib/schemas/expense.test.ts`, `src/server/finances/expenses.integration.test.ts`, `src/server/actions/expenses.test.ts`

**Interfaces:**
- Consumes : `seedExpense`, `expenseIdSchema` (Task 1) ; `lockRow`, `checkRowVersion` (`src/server/record-version.ts`) ; `saveEntity`, `deleteEntity`, `formStateHandlers`, `withFormVersion` (`src/server/actions/_support/`) ; briques de `src/lib/schemas/fields.ts`
- Produces :
  - `expenseCreateSchema`, `expenseUpdateSchema`, `type ExpenseCreateInput`, `type ExpenseUpdateInput` : `name`, `companyId` facultatif, `usage`, `category`, `frequency`, `amountCents` (saisi en euros à virgule), `firstChargeOn` et `endsOn` facultatifs, `notes`
  - `type ExpenseWriteError = { code: "not_found" } | { code: "stale" } | { code: "company_not_found" } | { code: "usage_has_purchases" }`
  - `createExpense(input): Promise<DomainResult<{ id: ExpenseId }, ExpenseWriteError>>`, `updateExpense(id, input: ExpenseUpdateInput, expectedVersion?: string)`, `deleteExpense(id)`
  - `createExpenseAction`, `updateExpenseAction`, `deleteExpenseAction`, `type ExpenseFormState`

- [ ] **Step 1 : écrire les tests**
- Schéma : `it("converts a comma amount to cents")` (« 14,40 » → 1440) ; `it("rejects a zero amount")` ; `it("rejects an end before the first charge")`, erreur posée sur `endsOn`
- Domaine : `it("creates an expense linked to a company")` ; `it("refuses a company that does not exist")` → `company_not_found` ; `it("updates an expense")` ; `it("refuses a stale version")` → `stale`, ligne inchangée ; `it("deletes an expense")`
- Actions : `it("refuses without a session before any read")` pour les trois ; `it("puts a domain refusal on its field")` : `company_not_found` sur `companyId`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/schemas/expense.test.ts src/server/finances/expenses.integration.test.ts src/server/actions/expenses.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur le modèle de `src/server/comptabilite/accounting-rates.ts` et de ses actions, à ceci près que `updateExpense` reçoit la fiche entière et non un patch : `getCurrentUser()` en première ligne de chaque action, transaction, `lockRow(tx, "Expense", id)`, `checkRowVersion`. Messages : « Entreprise introuvable. », « Détachez d'abord les achats liés à cette dépense. ». `usage_has_purchases` reste sans appelant jusqu'à la Task 7.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 4 : lignes, groupes et totaux d'une vue

**Files:**
- Create: `src/lib/finances/budget-views.ts`, `src/server/queries/finances.ts`
- Test: `src/lib/finances/budget-views.test.ts`, `src/server/queries/finances.integration.test.ts`

**Interfaces:**
- Consumes : Task 2
- Produces :
  - `BUDGET_VIEWS = ["all", "perso", "pro"] as const`, `type BudgetView`
  - `interface AdminExpense` : champs de `Expense`, `id: ExpenseId`, `company: { id; name; logoFilename } | null`, `version`
  - `type BudgetRow = { kind: "expense"; id: ExpenseId; expense: AdminExpense }` (la Task 7 ajoute `kind: "purchase"`)
  - `type BudgetGroup = "expenses" | "purchases"`, `BUDGET_GROUP_LABELS` (« Dépenses », « Achats ponctuels »), `rowGroup(row)`
  - `viewRows(view, rows): readonly BudgetRow[]`
  - `groupMeta(rows, today): string` (« 3 lignes · 218,00 € par mois »)
  - `budgetTotals(rows, today): { monthlyCents: number; yearlyCents: number }`
  - `budgetIndicators(view, rows, today): { monthlyCents; yearlyCents; vitalCents: number | null; next: { on: Date; name: string; amountCents: number } | null }` (`vitalCents` nul en vue `pro`)
  - `findBudgetForAdmin(): Promise<{ expenses: readonly AdminExpense[]; companies: readonly CompanyOption[] }>` (la Task 7 lui ajoute `now: Date`, pour `findPurchasesForAdmin(now)`)

- [ ] **Step 1 : écrire les tests**, lecture au 2027-03-15
- `it("totals the three starting expenses")` : 30,00 € mensuel Perso, 108,00 € mensuel Pro, 240,00 € trimestriel Perso → 218,00 € en `all`, 110,00 € en `perso`, 108,00 € en `pro`, 2 616,00 € par an en `all`
- `it("sums before rounding")` : deux lignes à 95,00 € par semaine → 82 333 par mois, 988 000 par an
- `it("leaves an ended expense out of every total but keeps its row")`
- `it("shows the vital minimum on the all and perso views only")`
- `it("picks the earliest next charge of the view")` : nom et montant de sa ligne ; `null` quand aucune ligne n'en a
- `it("writes the group meta in singular and plural")`
- Intégration : `it("reads expenses with their company")` ; `it("offers every company to the form")` ; `it("reads the three expenses of scenario 1 with their totals")` (218,00 € par mois en vue Tout, 110,00 € en vue Perso) ; `it("keeps an ended expense out of every total")` (scénario 4)

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/budget-views.test.ts src/server/queries/finances.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `findBudgetForAdmin` sur le modèle de `findBillingDataForAdmin` (`src/server/queries/comptabilite.ts`).

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS.

---

### Task 5 : écran Budget et ses trois vues

**Files:**
- Modify: `src/lib/admin/routes.ts`, `src/config/admin-nav-items.ts`, `src/components/features/admin/table/sections.ts`, `src/components/features/admin/display/CompanyLogoTile.tsx`, `.claude/rules/shadcn-ui/admin.md`, `docs/DESIGN.md` (ligne « Vignette d'une fiche sans image » de § Références de fiche)
- Create: `src/components/features/admin/display/GlyphTile.tsx`, `src/components/features/admin/display/tile-sizes.ts`, `src/app/admin/(protected)/budget/` (`page.tsx`, `loading.tsx`, `perso/page.tsx`, `perso/loading.tsx`, `pro/page.tsx`, `pro/loading.tsx`), `src/components/features/admin/finances/budget/` (`BudgetViewPage.tsx`, `BudgetTable.tsx`, `budget-columns.tsx`, `budget-table-widths.ts`, `expense-detail.tsx`, `BudgetIndicators.tsx`, `ExpenseFormDialog.tsx`, `ExpenseFields.tsx`, `DeleteExpenseDialog.tsx`, `NewExpenseHeaderButton.tsx`)
- Test: `src/config/admin-nav-items.test.ts` (ajouts), `src/components/features/admin/table/sections.test.ts` (à créer)

**Interfaces:**
- Consumes : Tasks 2 à 4 ; `AdminListPage`, `FactGrid`, `FactCard`, `DataTable`, `TitleCell`, `CompanyLogoTile`, `GlyphTile`, `enumFacet`, `actionsColumn`, `useRowDetail`, `DetailDialog`, `FormDialog`, `CompanyCombobox` (`nullable`), `ConfirmDeleteDialog`
- Produces : `ADMIN_BUDGET_PATH = "/admin/budget"`, `ADMIN_BUDGET_VIEW_PATHS: Record<BudgetView, Route>` (`all` à la racine, `/perso`, `/pro`), `expenseDetailHref(id: ExpenseId)` ; entrée Budget du menu avec `href` et `subItems` Tout, Perso, Pro dans cet ordre ; `Sections.column` facultatif ; `<BudgetViewPage view />`

- [ ] **Step 1 : écrire les tests**
- `it("lands on the full view of the budget")` : `entryHref` de Budget rend `ADMIN_BUDGET_PATH`, sous-entrées Tout, Perso, Pro
- `it("keeps groups in their own order when no column carries them")` : `arrangeSections` sans `column`, tri sur une colonne quelconque → groupes dans l'ordre de `compare`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/config/admin-nav-items.test.ts src/components/features/admin/table/sections.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter**, maquette ouverte sur `isBudget`, `budget-form`, la vue détail d'une dépense et `delete-budget` (`.claude/rules/design/claude-design.md`), au découpage de `src/components/features/admin/comptabilite/facturation/`.
- D'abord, repris octet pour octet de `feat/suivi-du-cycle-de-developpement` par `git show` : `GlyphTile.tsx`, `tile-sizes.ts`, `CompanyLogoTile.tsx`, `table/sections.ts` (dont `column` facultatif) et la ligne « Vignette d'une fiche sans image » de `docs/DESIGN.md`. Aucun autre fichier de cette branche
- Pages : `getCurrentUser()` puis `<BudgetViewPage view="…" />`, `loading.tsx` réexporté de `(protected)`
- Titres et sous-titres : « Budget », « Tout ce qui sort chaque mois : dépenses et achats ponctuels. » ; « Budget perso », « Les dépenses personnelles. » ; « Budget pro », « Ce que l'activité coûte chaque mois, et les achats ponctuels de l'année. »
- Table : colonnes Ligne, Usage, Catégorie, Fréquence, Montant, Par mois, Par an, Prochain prélèvement, puis masquées par défaut Premier prélèvement, Fin, Notes, et Actions (crayon, corbeille). Usage, colonne et filtre, absent des vues `perso` et `pro`. `sections` sans `column`. Pied : Par mois et Par an des lignes filtrées. Recherche sur le nom et l'entreprise, « Rechercher une ligne », état vide de la maquette
- Première colonne : `TitleCell` au `leading` `CompanyLogoTile` taille `md` quand une entreprise est liée, sinon `GlyphTile` au glyphe de la catégorie (`Coins` pour `AUTRE`) ; sous-titre : nom de l'entreprise
- Largeurs de la maquette en départ, puis remesurées sur le rendu (`.claude/rules/shadcn-ui/admin.md` § Largeur d'une colonne)
- Indicateurs : Par mois, Par an, Minimum vital (aide « dépenses récurrentes », absent en vue `pro`), Prochain prélèvement (aide : nom et montant de sa ligne)
- Vue détail : badge d'usage en en-tête ; Catégorie, Entreprise (`CompanyLink`), Fréquence, Montant, Par mois, Par an, Prochain prélèvement, Premier prélèvement, Fin ; puis Notes en pleine largeur
- Formulaire unique, ajout et modification : Nom, Entreprise, Usage (deux boutons radio), Catégorie, Fréquence, Montant, Premier prélèvement, Fin, Notes en dernier sur toute la largeur ; titres « Nouvelle dépense » et « Modifier <nom> » ; toasts « Dépense créée », « Dépense mise à jour », « Dépense supprimée »
- Suppression : `ConfirmDeleteDialog`, description de `delete-budget`
- Rule : exception de Budget ajoutée au § Vues d'une liste (vue complète en tête et en arrivée, décision du propriétaire du 2026-12-24)

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, puis `just typecheck` et `just lint`. Expected : PASS.

- [ ] **Step 5 : contrôler le rendu.** `just dev`, session par `just dev-login`, `/admin/budget`, `/admin/budget/perso`, `/admin/budget/pro` à 1280 et 390 px, clair et sombre : table sans défilement horizontal à 1280 px, en-têtes sur deux lignes au plus, vignette de 28 px, formulaire d'ajout et de modification identiques. Un écart à la maquette hors de ceux du spec se signale, sans correction silencieuse.

---

### Task 6 : une entreprise liée à une dépense ne se supprime pas

**Files:**
- Modify: `src/server/queries/companies.ts` (`CompanyDeletionFacts.expenses`), `src/server/crm/companies.ts`, `src/lib/crm/companies.ts` (`companyLinksLabel`, `companyInUseReason`), `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/components/features/admin/companies/DeleteCompanyDialog.tsx`, `src/server/mcp/crm/delete-refusals.ts`, `src/server/mcp/crm/entities/company.ts`, `src/server/mcp/crm/tools-list.snapshot.json`
- Test: `src/server/crm/companies.integration.test.ts`, `src/lib/crm/companies.test.ts`, `src/server/mcp/crm/tools.integration.test.ts` (ajouts)

**Interfaces:**
- Consumes : `seedExpense`, `seedCompany`
- Produces : `CompanyDeletionFacts.expenses: readonly { id: string; name: string }[]` ; cause de refus `expenses`, lue avant la transaction comme `invoices`, `P2003` en filet

- [ ] **Step 1 : écrire les tests**
- `it("refuses to delete a company an expense points to")` : refus, entreprise et dépense intactes
- `it("names the expenses in the admin refusal")` : « Dépenses : Hébergement web. »
- `it("counts the expenses without naming them for an agent")` : la réponse de `crm_delete` contient « 1 budget expense » et « the owner detaches them in the admin », jamais « Hébergement web »
- instantané `tools/list` : texte de `delete` de l'entité `company`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/crm/companies.integration.test.ts src/lib/crm/companies.test.ts src/server/mcp/crm`
Expected : FAIL.

- [ ] **Step 3 : implémenter**, la dépense étant une cause tardive au même rang que les factures. Le texte agent ne nomme aucun outil de détachement.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 7 : ligne du budget d'un achat et achats ponctuels

**Files:**
- Modify: `prisma/schema.prisma` (`Purchase.expenseId`, `Expense.purchases`), `src/lib/schemas/purchase.ts`, `src/server/comptabilite/purchases.ts`, `src/server/queries/comptabilite.ts`, `src/server/actions/purchases.ts`, `src/server/actions/purchases.types.ts`, `src/server/finances/expenses.ts`, `src/server/queries/finances.ts`, `src/lib/finances/budget-views.ts`, `src/components/features/admin/comptabilite/achats/` (`PurchaseFields.tsx`, `PurchaseFormDialog.tsx`, `PurchasesTable.tsx`, `NewPurchaseHeaderButton.tsx`, `purchase-columns.tsx`, `purchase-detail.tsx`, `purchase-table-widths.ts`), `src/lib/comptabilite/purchases.ts` (`PURCHASE_FIELD_LABELS`), `src/server/mcp/comptabilite/entities/purchase.ts` et `src/server/mcp/comptabilite/uploads.ts` (deux `case` de refus, `expenseId: null` à la création), `src/components/features/admin/finances/budget/` (`budget-columns.tsx`, `BudgetTable.tsx`, `expense-detail.tsx`), `src/testing/prisma.ts`, `src/testing/comptabilite.ts` (fixture `adminPurchase`)
- Create: `prisma/migrations/<horodatage>_purchase_expense/migration.sql`, `prisma/migrations/<horodatage>_purchase_expense_index/migration.sql`
- Test: `src/server/finances/schema.integration.test.ts`, `src/server/comptabilite/purchases.integration.test.ts`, `src/server/finances/expenses.integration.test.ts`, `src/lib/finances/budget-views.test.ts`, `src/server/queries/finances.integration.test.ts` (ajouts)

**Interfaces:**
- Consumes : `purchaseYear` (`src/lib/comptabilite/purchase-views.ts`), `AdminPurchase.ttcCents`, `LinkedPurchases`, `purchaseDetailHref`
- Produces :
  - `Purchase.expenseId String?`, `expense Expense? onDelete SetNull`, `@@index([expenseId])`
  - `PurchaseWriteError` reçoit `{ code: "expense_not_found" }` et `{ code: "expense_not_professional" }` ; les deux `switch` exhaustifs du MCP (`entities/purchase.ts`, `uploads.ts`) reçoivent leurs deux `case`, schémas d'outil et instantané inchangés
  - `AdminPurchase.expense: { id: ExpenseId; name: string } | null` (`adminPurchaseSelect`, fixture `adminPurchase`) ; la vue MCP d'un achat n'en sortira que l'identifiant (`07`)
  - `BudgetRow` reçoit `{ kind: "purchase"; id: PurchaseId; purchase: AdminPurchase }`
  - `oneOffPurchases(purchases, today): readonly AdminPurchase[]` : sans dépense liée (`expense` nul), `purchaseYear` égal à l'année de `today`
  - `findBudgetForAdmin(now: Date)` rend aussi `purchases` ; `AdminExpense.purchases: readonly { id: PurchaseId; label: string }[]`
  - `PurchasingData.expenseOptions` (dépenses Pro actives, plus celle déjà choisie), lues par `prisma.expense` dans `findPurchasingDataForAdmin`, jamais par `src/server/queries/finances.ts`, qui importe déjà `findPurchasesForAdmin` (import circulaire sinon)

- [ ] **Step 1 : écrire les tests**
- `it("frees its purchases when an expense is deleted")` : `expenseId` nul, achat conservé
- `it("ties a purchase to a professional expense")` puis `it("unties it")`
- `it("refuses a personal expense as a budget line")` → `expense_not_professional`, sur le champ `expenseId`
- `it("refuses to turn an expense personal while purchases point to it")` → `usage_has_purchases`
- `it("lists as one-off the purchases of the year without a budget line")`, lecture au 2027-03-15 : achat émis le 2027-01-12 retenu, achat du 2026-12-20 écarté, achat rattaché écarté
- `it("keeps one-off purchases out of the monthly cost and the vital minimum")` : pied et indicateurs inchangés, méta du groupe « 1 achat · 1 200,00 € TTC en 2027, hors coût mensuel »
- `it("shows one-off purchases on the all and pro views only")`
- Intégration : scénario 6 du spec de bout en bout

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/finances src/server/comptabilite/purchases.integration.test.ts src/lib/finances/budget-views.test.ts src/server/queries/finances.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Migration `--create-only --name purchase_expense`, clé étrangère de `freelance."Purchase"` vers `finances."Expense"`. L'index de `expenseId` part dans une seconde migration, `purchase_expense_index`, réduite à son `CREATE INDEX CONCURRENTLY` (`.claude/rules/prisma/schema-migrations.md`) : la table des achats est peuplée. `createPurchase(input, file, now)` et `updatePurchase(id, patch, file, now, expectedVersion?)` gardent leur forme. Un `expenseId` absent du patch garde le lien, sans verrou ni contrôle ; `null` le défait ; un identifiant verrouille la dépense (`lockRow(tx, "Expense", expenseId)`) avant l'achat, puis lit son usage : même ordre que la suppression d'une dépense, qui vide `expenseId` de ses achats, pour écarter un interblocage. Champ `optionalId(expenseIdSchema)` (`src/lib/schemas/fields.ts`) ; dans `updateExpense`, le passage à `PERSO` compte les achats liés sous le verrou de la dépense. `expenseId` n'entre ni dans l'entité MCP `purchase` ni dans son instantané. Écran Achats : champ « Ligne du budget » comme la maquette (`SingleSelectCombobox` à option vide « Aucune », recherche « Chercher une ligne », « Aucune ligne ne correspond. », aide « Pour la facture d'un abonnement », libellé dans `PURCHASE_FIELD_LABELS`), à droite du N° de facture, « Objet » repassant en demi-largeur à gauche de Fournisseur (décidé par le propriétaire le 2026-12-25), colonne masquée par défaut, lien vers `expenseDetailHref` dans la vue détail. Écran Budget : lignes d'achat (Fréquence « Ponctuel », Montant = `ttcCents`, première colonne au glyphe de la catégorie de l'achat et au fournisseur, Par mois, Par an et Prochain prélèvement vides, action unique « Ouvrir <objet> dans Achats »), clic vers `purchaseDetailHref` ; filtre Catégorie en facette libre sur l'union des libellés présents, dépenses et achats n'ayant pas les mêmes catégories (modèle : `PurchasesTable.tsx`) ; vue détail d'une dépense Pro : « Achats liés » par `LinkedPurchases`. Tests : vider `Expense` vide aussi `Purchase` par sa clé étrangère, un test sème donc ses achats après la remise à zéro des tables de finances.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, plus `src/server/mcp/comptabilite` (instantané inchangé). Expected : PASS. Puis `just typecheck` et `just lint`.

---

### Task 8 : seed, recette `/verify`, registre

**Files:**
- Modify: `prisma/seed.ts`, `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/SKILL.md`, `docs/PRODUCTION.md`, `docs/registre-traitements.md` (hors dépôt)
- Create: `.claude/skills/verify/scripts/budget.mjs`

**Interfaces:**
- Consumes : tout ce qui précède

- [ ] **Step 1 : seed.** `seedFinances()` sur le modèle de `seedAccounting` : entreprises fictives de type « Fournisseur » (Acme Cloud, Globex Mutuelle, Initech Énergie) et une douzaine de dépenses fictives couvrant les cinq fréquences, les deux usages, une dépense sans premier prélèvement, une terminée, une avec notes ; l'achat « Hébergement applicatif » du seed des achats rattaché par un `update` à la dépense « Hébergement web », plus un achat sans ligne du budget daté par `monthStart(-1)`, sans quoi « Achats ponctuels » se vide au changement d'année. Sans effet sur une base déjà semée.

- [ ] **Step 2 : scénario `budget`.** Sous un préfixe `verify-<hex>`, par l'écran : créer une entreprise « Fournisseur », créer une dépense trimestrielle qui la pointe, lire son coût par mois et son prochain prélèvement, vérifier que l'indicateur Par mois a monté d'autant, ouvrir la vue Pro (dépense Perso absente), tenter de supprimer l'entreprise (refus qui nomme la dépense), modifier le montant, supprimer la dépense puis l'entreprise. Nettoyage en fin de passage, même après un échec. Ajouté à `SCENARIOS` de `run_all.mjs`.

- [ ] **Step 3 : recette.** Une ligne dans `Flux par zone` pour `app/admin/(protected)/budget/`, `components/features/admin/finances/`, `server/finances/`, `lib/finances/` ; `budget` ajouté à la liste des scénarios qui écrivent dans la base de dev (§ Effets et limites).

- [ ] **Step 4 : registre.** Traitement des finances personnelles du propriétaire dans `docs/registre-traitements.md` : données, finalité, schema `finances`, aucun accès des agents.

- [ ] **Step 4 bis : `docs/PRODUCTION.md`** (`Skill[production-doc]`), § Règles Logging : ne jamais logger un montant, un nom ni un établissement des finances ; les events `expense:*`, puis `loan:*`, `placement:*`, `bank_account:*` et `forecast:*` des plans suivants, ne portent que des ids, des mois et des clés.

- [ ] **Step 5 : vérifier**

Run : `just db-seed` sur une base neuve de test du worktree, puis `just verify budget` et `just verify achats` (formulaire d'un achat retouché).
Expected : scénario vert, aucune entité `verify-` restante.
