# Trésorerie, soldes, part à isoler et disponible : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** donner l'état courant de la trésorerie : soldes des comptes, part à isoler pour l'impôt, l'URSSAF et la TVA, disponible, durée d'avance, encours client et seuils d'alerte.

**Architecture:** un seul modèle nouveau, `BankAccount` (schema `finances`). Tout le reste se lit : épargne dans les placements, minimum vital dans le budget, part à isoler dans la comptabilité par les fonctions de ses déclarations, phases signées dans les missions. Les calculs sont des fonctions pures de `src/lib/finances/treasury.ts` ; une lecture réunie lit chaque source une fois.

**Tech Stack:** Prisma 7 + PostgreSQL 18, Zod 4, Next.js 16 (Server Actions), React 19, shadcn/ui, Vitest 5.

**Spec:** `docs/superpowers/specs/finances/05-tresorerie-design.md`

## Global Constraints

- Prérequis sur la branche avant la première tâche : `finances/02`, `03` et `04` implémentés, et les achats pro de la Feature 6 (`assignVatPurchases`, `readVatPurchases`). Absents : s'arrêter et le dire
- Le modèle s'appelle `BankAccount` : `Account` est pris par Better Auth (schema `auth`)
- Enum `BankAccountKind { PRO PERSO PROVISION }` (schema `finances`) ; `balanceCents` signé ; `balanceOn` en `@db.Date`
- Part à isoler = impôt + URSSAF + TVA :
  - impôt : somme des `amounts.deductions.taxProvisionCents` des factures dont `paidOn` est dans l'année du jour
  - URSSAF : `contributions.euros × 100` des périodes de statut autre que `PRELEVEE`, plus le mois du jour par `urssafPeriodAmounts(mois, factures, taux)` ; un mois déjà présent dans les périodes ne s'ajoute pas
  - TVA : `Math.max(0, payableCents)` de chaque période de statut autre que `PRELEVEE`, plus `Math.max(0, …)` de la période en cours par `vatPeriodAmounts` ; une période en cours déjà stockée (`isSameVatPeriod`) ne s'ajoute pas
- Disponible = soldes des comptes + épargne de sécurité − part à isoler. Provision = soldes des comptes `PROVISION`
- Durée d'avance = disponible ÷ `budgetVitalCents` ; affichée `Math.round(x × 10) / 10` avec une décimale (« 21,0 mois ») ; `null` si le minimum vital est nul ; 0 si le disponible est négatif ; seuil jugé sur la valeur brute
- Seuils : 6 mois d'avance ; provision `>=` part à isoler ; retard le plus ancien `<= 30` jours ; une phase au `document.signedAt` renseigné qui couvre `addMonths(today, 2, { in: tz("UTC") })` (`dayInPeriod`)
- Jour de lecture : `zonedToday(now)`, passé en argument aux fonctions pures
- Libellés : « Compte » (première colonne), « Nom », « Banque », « Type » (Pro, Perso, Provision ; « Épargne » pour une ligne de placement), « Solde », « Relevé le », « Notes » ; indicateurs « Solde total », « À isoler », « Disponible », « Durée d'avance » ; cartes « À isoler », « Encours client », « Seuils d'alerte »
- Glyphes : types `Briefcase`, `User`, `Lock` ; épargne `Wallet`
- Logs `bank_account:created`, `bank_account:updated`, `bank_account:deleted` et leurs `*_failed` : ids seulement, jamais un solde
- Aucun nom de compte dans une réponse d'outil MCP ; aucune entité de finances côté outils
- Recette `/verify` : modifiée en suivant `Skill[verify-creator]`
- Tests : AAA, noms en anglais, données fictives (Globex Banque, Acme) ; `just vitest <fichier>` et `just typecheck`. Depuis un worktree, jamais `just db` ni `docker compose`
- Aucun `git commit` pendant l'exécution

## Review Focus

- **Facture encaissée ce mois-ci** : ses cotisations et sa TVA comptent le jour même, puis valent le même montant une fois le mois terminé. Tests en Tasks 2 et 4
- **Période de TVA en crédit** : elle ne réduit pas la TVA due sur une autre période. Test en Task 2
- **Taux manquant** : la part à isoler est marquée partielle au lieu d'afficher un chiffre faux sans rien dire. Test en Task 2
- **Durée d'avance à 5,96 mois** : affichée « 6,0 mois » et pourtant sous le seuil, l'alerte s'affiche. Test en Task 2
- **Lecture réunie** : les factures ne sont lues qu'une fois par rendu. Test en Task 4

---

### Task 1 : modèle, migration, ids, helpers de test, écritures et actions

**Files:**
- Modify: `prisma/schema.prisma`, `src/lib/ids.ts`, `src/server/record-version.ts`, `src/testing/test-tables.ts`, `src/testing/prisma.ts`, `src/testing/finances.ts`
- Create: `prisma/migrations/<horodatage>_bank_accounts/migration.sql`, `src/lib/finances/bank-accounts.ts`, `src/lib/schemas/bank-account.ts`, `src/server/finances/bank-accounts.ts`, `src/server/actions/bank-accounts.ts`, `src/server/actions/bank-accounts.types.ts`
- Test: `src/server/finances/schema.integration.test.ts` (ajouts), `src/lib/schemas/bank-account.test.ts`, `src/server/finances/bank-accounts.integration.test.ts`, `src/server/actions/bank-accounts.test.ts`

**Interfaces:**
- Produces (Prisma, `@@schema("finances")`) : `BankAccount { id uuid(7), name, companyId String, company Company onDelete Restrict, kind BankAccountKind, balanceCents Int, balanceOn @db.Date, notes String?, createdAt, updatedAt @db.Timestamptz, @@index([companyId]) }`, `Company.bankAccounts`
- Produces : `bankAccountIdSchema`, `type BankAccountId` ; `BankAccount` dans `LOCKABLE_TABLES`, `TABLE_SCHEMAS`, `FINANCE_TEST_TABLES` ; `seedBankAccount(data?)` (défauts : « Compte courant », `PERSO`, 560000, relevé le 2027-03-10, entreprise semée)
- Produces : `BANK_ACCOUNT_KINDS`, `BANK_ACCOUNT_KIND_LABELS`, `BANK_ACCOUNT_KIND_ICONS`, `BANK_ACCOUNT_FIELD_LABELS` ; `bankAccountSchema` ; `type BankAccountWriteError = { code: "not_found" } | { code: "stale" } | { code: "company_not_found" }` ; `createBankAccount`, `updateBankAccount(id, input, expectedVersion?: string)`, `deleteBankAccount` en `DomainResult`, et leurs actions suffixées `Action`

- [ ] **Step 1 : écrire les tests**
- Schéma de base : `it("keeps a company a bank account points to")` → `P2003` ; `it("accepts an overdraft")`
- Schéma de saisie : `it("accepts a negative balance")` (« −120,50 » → −12050) ; `it("rejects a statement date in the future")`
- Domaine : `it("creates an account")` ; `it("replaces the balance and its date")` ; `it("refuses a stale version")` ; `it("refuses a company that does not exist")` ; `it("deletes an account")`
- Actions : `it("refuses without a session before any read")` pour les trois ; `it("puts a domain refusal on its field")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/finances/schema.integration.test.ts src/lib/schemas/bank-account.test.ts src/server/finances/bank-accounts.integration.test.ts src/server/actions/bank-accounts.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `pnpm prisma migrate dev --create-only --name bank_accounts`, `pnpm prisma migrate deploy`, `pnpm prisma generate`. Prisma qui propose de réinitialiser la base : refuser et s'arrêter. Écritures sur le modèle de `src/server/comptabilite/accounting-rates.ts`, `getCurrentUser()` en première ligne de chaque action.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 2 : part à isoler, disponible, durée d'avance, encours et seuils

**Files:**
- Create: `src/lib/finances/treasury.ts`
- Test: `src/lib/finances/treasury.test.ts`

**Interfaces:**
- Consumes : `AdminInvoice`, `AdminUrssafPeriod`, `AdminVatPeriod` (`src/server/queries/comptabilite.ts`), `Contributions`, `isSameVatPeriod`, `VatPeriodKey` (`src/lib/comptabilite/declarations.ts`), `dayInPeriod` (`src/lib/missions/phases.ts`)
- Produces :
  - `interface SetAsideInput { invoices: readonly AdminInvoice[]; urssafPeriods: readonly AdminUrssafPeriod[]; currentMonth: { month: Date; contributions: Contributions } | null; vatPeriods: readonly AdminVatPeriod[]; currentVat: (VatPeriodKey & { payableCents: number }) | null; vatRegimeIncomplete: boolean }`
  - `interface SetAside { taxCents: number; taxBaseCents: number; taxRateBp: number | null; urssafCents: number; urssafMonths: readonly Date[]; urssafCurrentMonth: boolean; vatCents: number; vatPeriodCount: number; totalCents: number; gaps: readonly ("tax_rate" | "urssaf_rate" | "vat_regime")[] }` (`taxRateBp` nul quand plusieurs taux ont valu dans l'année)
  - `setAside(input, today): SetAside`
  - `availableCents(balanceCents: number, setAsideCents: number): number` (`balanceCents` compte l'épargne)
  - `runwayMonths(availableCents: number, vitalCents: number): number | null`, `formatRunway(months: number): string`
  - `receivables(invoices, today): { count: number; totalCents: number; invoices: readonly { id; number }[]; oldestLateDays: number; lastPaid: { number: string; paidOn: Date } | null }`
  - `type ThresholdKey = "runway" | "provision" | "late_invoice" | "signed_mission"`
  - `thresholds(input: { runwayMonths: number | null; provisionCents: number; setAsideCents: number; oldestLateDays: number; signedPhases: readonly { startDate: Date; endDate: Date }[] }, today): readonly { key: ThresholdKey; ok: boolean; signedUntil?: Date | null; missingCents?: number }[]`

- [ ] **Step 1 : écrire les tests**, lecture au 2027-03-15
- `it("sets aside the starting situation")` : données du spec → 36000, 200000, 360000, total 596000, `taxRateBp` 200, `gaps` vide
- `it("counts only invoices paid this year for the tax")` ; `it("flags an invoice paid without a tax rate")` → `gaps` contient `tax_rate`, facture non comptée
- `it("adds the current month to the unpaid URSSAF periods")` : facture de 10 000,00 € HT encaissée le 2027-03-05 → 450000 ; `it("does not add a current month already stored")` ; `it("rounds contributions on the month")` : deux factures de 1 001,00 € à 2560 bp → 51300 ; `it("flags a month without a contribution rate")`
- `it("adds the current VAT period")` → 560000 ; `it("floors a credit period at zero")` : une période à −50000 et une à 200000 → 200000 ; `it("counts a stored current period once")` ; `it("flags a regime without frequency")`
- `it("leaves out debited periods")`
- `it("rounds the runway to the nearest tenth")` : 4010000 ÷ 200000 → « 20,1 mois » ; `it("has no runway without a vital minimum")` → `null` ; `it("is zero when nothing is available")`
- `receivables` : `it("totals unpaid invoices with or without VAT")` (`ttcCents ?? htCents`) ; `it("measures the oldest delay")` → 45 ; `it("has no delay when nothing is overdue")` → 0 ; `it("returns the last payment")`
- `thresholds` : `it("crosses the runway threshold at 5.96 months")` ; `it("holds the runway threshold without a measure")` ; `it("says how much provision is missing")` → 96000 ; `it("crosses the late invoice threshold above thirty days")` (30 tenu, 31 franchi) ; `it("needs a signed phase covering the day two months ahead")` : phase signée jusqu'au 2027-06-30 → tenu, `signedUntil` ; phase finissant le 2027-04-30 → franchi

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/treasury.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** en fonctions pures.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS.

---

### Task 3 : lignes de la table et textes des cartes

**Files:**
- Create: `src/lib/finances/treasury-views.ts`
- Test: `src/lib/finances/treasury-views.test.ts`

**Interfaces:**
- Consumes : Task 2 ; `AdminPlacement`, `latestStatement` (`04`)
- Produces :
  - `interface AdminBankAccount` : champs de `BankAccount`, `id`, `version`, `company: CompanyRef`
  - `type TreasuryRow = { kind: "account"; id: BankAccountId; account: AdminBankAccount } | { kind: "savings"; id: PlacementId; placement: AdminPlacement; valueCents: number; on: Date }`
  - `treasuryRows(accounts, placements): readonly TreasuryRow[]` (épargne : placements `EPARGNE` non clôturés, à leur dernier relevé), `type TreasuryGroup = "accounts" | "savings"`, libellés « Comptes », « Épargne de sécurité », `treasuryGroupMeta(rows): string` (total, « · suivie dans Investissement » pour l'épargne)
  - `treasuryTotals(rows): { balanceCents: number; proCents: number; provisionCents: number }`
  - `setAsideLines(setAside, year): readonly { label: string; basis: string; cents: number }[]`
  - `thresholdLines(thresholds, context): readonly { key; label: string; measure: string; ok: boolean }[]`, `thresholdAlerts(thresholds, context): readonly { key; title: string; action: string }[]`

- [ ] **Step 1 : écrire les tests**
- `it("lists accounts then savings placements")` ; `it("leaves out closed or statement-less savings")` ; `it("totals pro, provision and savings apart")`
- `setAsideLines` : « 2 % des 18 000 € encaissés en 2027 » ; plusieurs taux → « sur 18 000 € encaissés en 2027 » ; URSSAF « Mois non prélevé : février », puis « Février et le mois en cours » ; TVA « 2 périodes » ; « Aucune TVA à reverser » ; mention de chaque `gap`
- `thresholdLines` : « 21,0 mois de minimum vital », « 5 000 € sur 5 960 € à isoler », « Aucun retard » ou « Retard de 45 jours », « Phase signée jusqu'en juin 2027 » ou « Aucune phase signée au 15 mai 2027 »
- `thresholdAlerts` : un seul élément par seuil franchi, aucun quand tous sont tenus ; « 960 € à mettre de côté » et son action nommant l'impôt, l'URSSAF et la TVA

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/treasury-views.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Textes en « vous », sans abréviation (`.claude/rules/shadcn-ui/admin-textes.md`) ; libellés des seuils et actions de la maquette (`seuils` de `isTresorerie`), la TVA ajoutée à ceux de la provision.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS.

---

### Task 4 : lecture réunie

**Files:**
- Modify: `src/lib/comptabilite/declarations.ts`, `src/server/queries/comptabilite.ts`, `src/server/queries/missions.ts`, `src/server/queries/finances.ts`
- Create: `src/server/queries/treasury.ts`
- Test: `src/lib/comptabilite/declarations.test.ts`, `src/server/queries/comptabilite.integration.test.ts`, `src/server/queries/missions.integration.test.ts` (ajouts), `src/server/queries/treasury.integration.test.ts`

**Interfaces:**
- Consumes : `readVatRegime`, `readVatPurchases`, `urssafPeriodAmounts`, `vatPeriodAmounts` (`src/server/comptabilite/declaration-amounts.ts`), `readPublisherRates`, `assignVatPurchases`, `readBudgetSources` (ci-dessous), `budgetVitalCents`, `MISSION_OPPORTUNITY_WHERE`
- Produces :
  - `vatPeriodAt(regime: VatRegimeTimeline, today: Date): VatPeriodKey | null` exporté de `src/lib/comptabilite/declarations.ts` (le nom `CurrentVatPeriod` y désigne déjà une interface d'un autre sens ; `null` en franchise et au réel normal sans fréquence, le réel simplifié dérivant ses périodes sans elle)
  - dans `src/server/queries/comptabilite.ts` : `readDeclarationSources(now)` (factures en `AdminInvoice`, dont se déduisent les factures payées, taux, régime, achats, fiches stockées, chacun lu une fois ; un mapper `toPaidInvoice` rend les `PaidInvoice` triées par date de paiement que les périodes attendent, les `AdminInvoice` l'étant par émission) et deux fonctions pures `urssafPeriodsFrom(sources, today): AdminUrssafPeriod[]`, `vatPeriodsFrom(sources, today): VatDeclarationsData`, que `findUrssafDeclarationsForAdmin` et `findVatDeclarationsForAdmin` appellent désormais
  - dans `src/server/queries/finances.ts` : `readBudgetSources(): Promise<{ expenses: readonly AdminExpense[]; loans: readonly AdminLoan[]; placements: readonly AdminPlacement[] }>`, extrait de `findBudgetForAdmin` qui l'appelle désormais ; la trésorerie lit ainsi le minimum vital et l'épargne sans les achats ni leurs fiches de TVA
  - `findSignedPhasePeriodsForAdmin(): Promise<readonly { startDate: Date; endDate: Date }[]>` (`document.signedAt` non nul, missions de `MISSION_OPPORTUNITY_WHERE`)
  - `findTreasuryForAdmin(now: Date): Promise<TreasuryData>` : `accounts`, `rows`, `totals`, `setAside`, `availableCents`, `vitalCents`, `runwayMonths`, `receivables`, `thresholds`, `companies`

- [ ] **Step 1 : écrire les tests**
- `vatPeriodAt` : mensuel au 2027-03-15 → mars 2027 ; trimestriel → T1 2027 ; réel simplifié sans fréquence → sa période dérivée ; franchise et réel normal sans fréquence → `null`
- `it("returns the same periods after the extraction")` : rendus de `findUrssafDeclarationsForAdmin` et `findVatDeclarationsForAdmin` inchangés sur le jeu existant
- `it("lists signed phases of every mission")` : phase sans pièce et phase à pièce non signée écartées
- `it("reads the starting situation")` : scénario 1 du spec depuis des données semées (factures, taux, régime mensuel, dépenses pour 2 000,00 € de minimum vital, comptes, livret, phase signée)
- `it("counts an invoice paid this month")` : scénario 4, puis lu au 2027-04-10 avec mars prélevé
- `it("deducts the recoverable VAT of a purchase from the current period")` : `seedPurchase` payé dans le mois, facture jointe
- `it("reads invoices once")` : une seule requête sur la table des factures payées pendant `findTreasuryForAdmin` (compteur posé sur le client Prisma de test)

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/declarations.test.ts src/server/queries/comptabilite.integration.test.ts src/server/queries/missions.integration.test.ts src/server/queries/treasury.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** L'extraction dans `comptabilite.ts` ne change aucun résultat : seules les lectures se séparent du calcul. `findTreasuryForAdmin` lance ses lectures en parallèle (`Promise.all`), sans `cache()` (`.claude/rules/nextjs/data-fetching.md`). Pour la période en cours : `vatPeriodAmounts(period, invoices, record, stored, purchases)` reçoit en `record` la fiche stockée de cette période s'il y en a une, sinon aucune, en `stored` toutes les fiches (acomptes d'une CA12), et les achats que `assignVatPurchases` lui rattache quand la période en cours est ajoutée aux périodes connues. La trésorerie ne lit d'une période que `payableCents` : `AdminVatPeriod.deductibleCents` réunit les achats et l'autre déductible (`otherDeductibleCents`).

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, plus `just vitest src/server/comptabilite src/server/mcp/comptabilite`. Expected : PASS. Puis `just typecheck`.

---

### Task 5 : écran Trésorerie

**Files:**
- Modify: `src/lib/admin/routes.ts`, `src/config/admin-nav-items.ts`
- Create: `src/app/admin/(protected)/tresorerie/page.tsx`, `loading.tsx`, `src/components/features/admin/finances/tresorerie/` (`TreasuryPage.tsx`, `BankAccountsTable.tsx`, `bank-account-columns.tsx`, `bank-account-table-widths.ts`, `bank-account-detail.tsx`, `TreasuryIndicators.tsx`, `TreasuryAlerts.tsx`, `SetAsideCard.tsx`, `ReceivablesCard.tsx`, `ThresholdsCard.tsx`, `BankAccountFormDialog.tsx`, `BankAccountFields.tsx`, `DeleteBankAccountDialog.tsx`, `NewBankAccountHeaderButton.tsx`)
- Test: `src/config/admin-nav-items.test.ts` (ajout)

**Interfaces:**
- Consumes : Tasks 1 à 4 ; `AdminListPage`, `FactGrid`, `FactCard`, `Alert`, `Card`, `DataTable`, `TitleCell`, `CompanyLogoTile`, `BadgeList`, `LinkedInvoices`, `useRowDetail`, `DetailDialog`, `FormDialog`, `CompanyCombobox`, `ConfirmDeleteDialog`, `placementDetailHref`
- Produces : `ADMIN_TREASURY_PATH = "/admin/tresorerie"`, `bankAccountDetailHref(id)` ; l'entrée « Trésorerie » existante reçoit son `href`

- [ ] **Step 1 : écrire le test** `it("links Trésorerie first in Finances")`.

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/config/admin-nav-items.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter**, maquette ouverte sur `isTresorerie`, `compte-form`, la vue détail d'un compte et `delete-compte`.
- Titre « Trésorerie », sous-titre « Vos soldes, ce qui est dû et ce qui reste disponible. », action « Nouveau compte »
- Indicateurs : Solde total (aide « dont … sur le compte pro »), À isoler (aide « impôt, URSSAF et TVA », suivie de « partiel » quand `gaps` n'est pas vide), Disponible (aide « ce qui n'est dû à personne »), Durée d'avance (aide « pour … de minimum vital », valeur vide sans mesure)
- Alertes `warning` de `thresholdAlerts`, au-dessus de la table
- Table : Compte, Type, Solde, Relevé le, Notes, Actions. Groupes « Comptes » puis « Épargne de sécurité », sans `column`. Pied : total. Première colonne : `CompanyLogoTile` `md` et nom de la banque. Ligne d'épargne : action unique « Ouvrir <nom> dans Investissement », clic vers `placementDetailHref`. Filtre Type. Largeurs de la maquette puis remesurées
- Cartes sous la table : « À isoler » (« Encaissé, mais dû à l'État. »), « Encours client » (« Facturé, pas encore encaissé. » ; nombre, total, factures en badges liés, retard le plus ancien, dernier encaissement), « Seuils d'alerte » (« Quatre repères de sécurité. » ; glyphe `CircleCheck` success ou `TriangleAlert` warning nommé « Respecté » ou « Franchi », libellé et mesure)
- Vue détail d'un compte : badge de type ; Banque (`CompanyLink`), Solde et sa date ; Notes
- Formulaire unique : Nom, Banque, Type (aide du spec), Solde, Relevé le, Notes en dernier ; titres « Nouveau compte » et « Modifier <nom> » ; toasts « Compte créé », « Compte mis à jour », « Compte supprimé »

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, puis `just typecheck` et `just lint`. Expected : PASS.

- [ ] **Step 5 : contrôler le rendu.** `just dev`, `just dev-login`, `/admin/tresorerie` à 1280 et 390 px, clair et sombre : table sans défilement horizontal à 1280 px, alertes lisibles dans les deux thèmes, trois cartes sur une rangée à 1280 px et empilées à 390 px. Un écart à la maquette hors de ceux du spec se signale.

---

### Task 6 : entreprise liée, seed, recette `/verify`, registre

**Files:**
- Modify: `src/server/queries/companies.ts`, `src/server/crm/companies.ts`, `src/lib/crm/companies.ts`, `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/components/features/admin/companies/DeleteCompanyDialog.tsx`, `src/server/mcp/crm/delete-refusals.ts`, `src/server/mcp/crm/entities/company.ts`, `src/server/mcp/crm/tools-list.snapshot.json`, `prisma/seed.ts`, `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/SKILL.md`, `docs/registre-traitements.md` (hors dépôt)
- Create: `.claude/skills/verify/scripts/tresorerie.mjs`
- Test: `src/server/crm/companies.integration.test.ts`, `src/lib/crm/companies.test.ts`, `src/server/mcp/crm/tools.integration.test.ts` (ajouts)

**Interfaces:**
- Produces : `CompanyDeletionFacts.bankAccounts: readonly { id: string; name: string }[]`, cause de refus `bankAccounts`

- [ ] **Step 1 : écrire les tests** : `it("refuses to delete a company a bank account points to")` ; `it("names the accounts in the admin refusal")` ; `it("counts the accounts without naming them for an agent")` ; instantané `tools/list`.

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/crm/companies.integration.test.ts src/lib/crm/companies.test.ts src/server/mcp/crm`
Expected : FAIL.

- [ ] **Step 3 : implémenter** la cause, puis :
- seed : trois comptes fictifs (pro, perso, provision) dans deux établissements du seed
- scénario `tresorerie`, sous un préfixe `verify-<hex>`, par l'écran : relever le solde total affiché, créer un établissement et un compte de 1 000,00 €, vérifier que le solde total et le disponible ont monté de 1 000,00 €, modifier le solde, ouvrir une ligne d'épargne (Investissement s'ouvre sur son placement), supprimer le compte puis l'établissement ; nettoyage même après un échec. Le scénario ne lit que des écarts : la base de dev porte déjà des données
- recette : une ligne de `Flux par zone` pour `app/admin/(protected)/tresorerie/`, `components/features/admin/finances/tresorerie/`, `server/finances/bank-accounts.ts`, `server/queries/treasury.ts`, `lib/finances/treasury*.ts` ; `tresorerie` ajouté aux scénarios qui écrivent en base
- registre : comptes et soldes dans le traitement des finances personnelles

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, puis `just verify tresorerie`.
Expected : PASS, scénario vert, aucune entité `verify-` restante.
