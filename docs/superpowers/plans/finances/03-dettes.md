# Dettes, prêts, phases et restants dus : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** suivre chaque prêt par ses phases, ses restants dus datés et ses documents, puis en tirer la mensualité du moment, la date de fin et la part des prêts dans le budget.

**Architecture:** quatre modèles dans le schema `finances` (`Loan`, `LoanPhase`, `LoanBalance`, `LoanDocument`), le prêt servant de verrou et de version à ses enfants. Règles pures dans `src/lib/finances/` : phase d'un jour, mensualité, suite du prêt depuis le dernier restant dû. Écran Dettes au découpage de Facturation, blocs de la vue détail en `ItemRow`. Le Budget de `02` reçoit une nature de ligne, un groupe et une vue.

**Tech Stack:** Prisma 7 + PostgreSQL 18, Zod 4, Next.js 16 (Server Actions), React 19, shadcn/ui, recharts par `components/ui/chart.tsx`, Vitest 5, AWS SDK S3 vers R2, module de chiffrement de `finances/01`.

**Spec:** `docs/superpowers/specs/finances/03-dettes-design.md`

## Global Constraints

- Prérequis sur la branche avant la première tâche : `finances/01` (fichiers privés chiffrés) et `finances/02` (schema `finances`, Budget) implémentés. Absents : s'arrêter et le dire
- Enums (schema `finances`) : `LoanKind { IMMOBILIER CONSOMMATION ENTRE_PROCHES }`, `LoanDirection { EMPRUNTE PRETE }`, `LoanPhaseNature { AMORTISSEMENT DIFFERE SUSPENSION }`
- Montants en centimes (`Int`), taux annuel en `rateBp` (centièmes de pour cent, 0 à 10000), jours en `@db.Date` à minuit UTC, `chargeDay` de 1 à 31 ramené au dernier jour du mois
- `phaseOn(phases, day)` : la phase qui couvre `day` (`startsOn <= day` et `endsOn` nul ou `>= day`), à défaut celle dont le `startsOn` est le plus récent avant `day`, sinon `null`. Seule lecture du statut, de la mensualité, des échéances et de la suite
- Une phase « se paie » si `paymentCents + insuranceCents > 0`. Une `SUSPENSION` a `paymentCents = 0`
- Suite : une échéance à chaque `chargeDay` strictement après le dernier relevé ; amortissement : `restant + Math.round(restant × rateBp / 120000) − paymentCents`, borné à 0 ; différé et suspension : inchangé ; restant sous 100 centimes → 0 ; 480 échéances au plus, sinon fin non calculable
- Restant dû à une date `d` : `d >=` date du dernier relevé → suite (dernier point `<= d`) ; sinon dernier relevé `<= d` ; à défaut `capitalCents` si `startedOn <= d`, sinon 0
- Statut, dans cet ordre : `SOLDE` (dernier relevé à 0), `SUSPENDU`, `DIFFERE` (nature de `phaseOn` au jour de lecture), `EN_COURS` ; libellés « Soldé », « Suspendu », « Différé », « En cours » ; glyphes `CircleCheck` success, `CirclePause` warning, `Clock` warning, `CircleDashed` info, par `tintedIcons`
- Prêt `PRETE` : hors indicateurs, courbe, pied, Budget, minimum vital
- Fichier d'un prêt : `MISSION_DOCUMENT_EXTENSIONS`, clé `freelance/finances/dettes/<jeton>.<ext>` (seul `freelance/` est privé et chiffré ; le commentaire de `isAdminAssetKey` dit que ce préfixe porte aussi les fichiers du schema `finances`)
- Chaque écriture d'une phase, d'un relevé ou d'un document verrouille le prêt (`lockRow(tx, "Loan", loanId)`) et touche `Loan.updatedAt`
- Libellés : « Prêt » (première colonne), « Nom », « Type » (Immobilier, Consommation, Entre proches), « Qui prête » (On me prête, Je prête), « Prêteur » ou « Emprunteur », « Capital », « Début », « Restant dû », « Restant dû au », « Mensualité », « Assurance par mois », « Taux annuel (%) » (colonne « Taux annuel »), « Jour du prélèvement », « Remboursé », « Fin », « Prochaine échéance », « Notes » ; phases : « Nature » (Amortissement, Différé, Suspension), « Début », « Fin » ; « Sans intérêt », « Non calculable », « Prêt accordé », « Emprunt »
- Glyphes : types `House`, `ShoppingCart`, `Users` ; natures `CircleDashed`, `Clock`, `CirclePause` ; menu `Banknote`
- Logs `loan:created`, `loan:updated`, `loan:deleted`, `loan:phase_saved`, `loan:balance_saved`, `loan:document_added`, `loan:orphan_file` et leurs `*_failed` : ids et clés seulement
- Aucun nom de prêt dans une réponse d'outil MCP ; aucune entité de finances côté outils
- Rules et recette `/verify` : modifiées en suivant `Skill[rules-doc]` et `Skill[verify-creator]`
- Tests : AAA, noms en anglais, données fictives (Globex Banque, Jane Doe) ; `just vitest <fichier>` et `just typecheck`. Depuis un worktree, jamais `just db` ni `docker compose`

## Review Focus

- **Relevé pris avant le prélèvement du mois** : un restant dû au 8 pour un prélèvement le 10 compte l'échéance du 10 de ce mois. Test en Task 3
- **Phase datée dépassée** : un prêt dont la dernière phase a une fin passée garde sa mensualité, son statut et ses échéances. Test en Task 2
- **Suspension insérée dans une phase ouverte** : trois phases après un seul geste, aucune ne se chevauche. Test en Task 4
- **Formulaire du prêt ouvert pendant qu'un relevé s'ajoute** : refusé `stale`, rien n'est écrasé. Test en Task 4
- **Document d'un prêt lisible sans session** : la route publique répond 404, l'objet est chiffré. Test en Task 5

---

### Task 1 : modèles, migration, ids et helpers de test

**Files:**
- Modify: `prisma/schema.prisma`, `src/lib/ids.ts`, `src/server/record-version.ts`, `src/testing/test-tables.ts`, `src/testing/prisma.ts`, `src/testing/finances.ts`
- Create: `prisma/migrations/<horodatage>_loans/migration.sql`
- Test: `src/server/finances/schema.integration.test.ts` (ajouts)

**Interfaces:**
- Produces (Prisma, `@@schema("finances")`) :
  - `Loan { id uuid(7), name, kind LoanKind, direction LoanDirection, companyId String?, company Company? onDelete Restrict, counterpartyName String?, capitalCents Int, startedOn @db.Date, chargeDay Int, notes String?, createdAt, updatedAt @db.Timestamptz, phases, balances, documents, @@index([companyId]) }`
  - `LoanPhase { id, loanId, loan onDelete Cascade, nature LoanPhaseNature, startsOn @db.Date, endsOn @db.Date?, rateBp Int, paymentCents Int, insuranceCents Int @default(0), @@index([loanId]) }`
  - `LoanBalance { id, loanId, loan onDelete Cascade, on @db.Date, balanceCents Int, @@unique([loanId, on]) }`
  - `LoanDocument { id, loanId, loan onDelete Cascade, fileKey String @unique, fileName String, size Int, createdAt, @@index([loanId]) }`
  - `Company.loans Loan[]`
- Produces : `loanIdSchema`, `loanPhaseIdSchema`, `loanBalanceIdSchema`, `loanDocumentIdSchema` et leurs types ; `Loan` dans `LOCKABLE_TABLES` ; les quatre tables dans `TABLE_SCHEMAS` et `FINANCE_TEST_TABLES` ; `seedLoan(data?: { loan?: Partial<Prisma.LoanUncheckedCreateInput>; phases?: …[]; balances?: …[] }): Promise<LoanId>` (défauts : « Prêt auto », `CONSOMMATION`, `EMPRUNTE`, entreprise semée, capital 900000, début 2025-03-10, `chargeDay: 10`, une phase `AMORTISSEMENT` sans fin à 25000 + 400 au taux 0, un relevé de 300000 au 2027-03-10)

- [ ] **Step 1 : écrire les tests**
- `it("wants exactly one counterparty")` : ni l'un ni l'autre, les deux, puis un nom d'espaces → `checkViolation("Loan_counterparty_check")`
- `it("rejects loan amounts and days out of range")` : `capitalCents: 0`, `chargeDay: 0` et `32`
- `it("rejects a phase that ends before it starts, a rate above 100 % and a paid suspension")` → `LoanPhase_endsOn_check`, `LoanPhase_rateBp_check`, `LoanPhase_suspension_check`
- `it("keeps one balance per day")` → `P2002`
- `it("removes phases, balances and documents with their loan")`
- `it("keeps a company a loan points to")` → `P2003`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/finances/schema.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `pnpm prisma migrate dev --create-only --name loans`, `CHECK` écrits à la main : `("companyId" IS NOT NULL) <> ("counterpartyName" IS NOT NULL AND btrim("counterpartyName") <> '')` (modèle : `Signal_owner_check`), `"capitalCents" > 0`, `"chargeDay" BETWEEN 1 AND 31`, `"rateBp" BETWEEN 0 AND 10000`, `"paymentCents" >= 0`, `"insuranceCents" >= 0`, `"endsOn" IS NULL OR "endsOn" >= "startsOn"`, `"nature" <> 'SUSPENSION' OR "paymentCents" = 0`, `"balanceCents" >= 0`, `"size" > 0`. `pnpm prisma migrate deploy`, `pnpm prisma generate`. Prisma qui propose de réinitialiser la base : refuser et s'arrêter.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 2 : règles du moment d'un prêt

**Files:**
- Create: `src/lib/finances/loans.ts`
- Test: `src/lib/finances/loans.test.ts`

**Interfaces:**
- Produces :
  - `interface LoanPhaseLine { nature; startsOn: Date; endsOn: Date | null; rateBp: number; paymentCents: number; insuranceCents: number }`, `interface LoanBalanceLine { on: Date; balanceCents: number }`, `interface LoanLine { direction; capitalCents: number; startedOn: Date; chargeDay: number; phases: readonly LoanPhaseLine[]; balances: readonly LoanBalanceLine[] }` (tout en `readonly`)
  - `LOAN_KINDS`, `LOAN_KIND_LABELS`, `LOAN_KIND_ICONS`, `LOAN_PHASE_NATURE_LABELS`, `LOAN_PHASE_NATURE_ICONS`, `LOAN_FIELD_LABELS`, `type LoanStatus = "EN_COURS" | "SUSPENDU" | "DIFFERE" | "SOLDE"`, `LOAN_STATUS_LABELS`, `LOAN_STATUS_ICONS`
  - `phaseOn(phases, day: Date): LoanPhaseLine | null`
  - `isPaidPhase(phase): boolean`
  - `latestBalance(loan): LoanBalanceLine`
  - `loanStatus(loan, today): LoanStatus`
  - `currentPaymentCents(loan, today): number`
  - `chargeDateIn(year: number, month: number, chargeDay: number): Date`
  - `nextLoanChargeOn(loan, today): Date | null`
  - `repaidShare(loan): number` (0 à 1)
  - `isOwedLoan(loan): boolean` (`EMPRUNTE` et non soldé)

- [ ] **Step 1 : écrire les tests**, lecture au 2027-03-15, prêt de départ du spec
- `phaseOn` : `it("returns the covering phase")` ; `it("extends a dated phase nothing follows")` (phase finie le 2026-12-31, lue en mars 2027) ; `it("keeps the earlier phase inside a gap")` ; `it("has no phase before the first one")`
- `it("orders the status")` : relevé à 0 → `SOLDE` même en suspension ; phase du jour `SUSPENSION` → `SUSPENDU` ; `DIFFERE` ; sinon `EN_COURS`
- `it("adds the insurance to the payment")` → 25400 ; `it("pays nothing once repaid")` → 0
- `nextLoanChargeOn` : `it("moves to next month once the day has passed")` → 2027-04-10 ; `it("returns today when the charge falls today")` (`chargeDay: 15`) ; `it("skips a suspension up to the next paid phase")` (suspension du 2027-04-01 au 2027-09-30, lu le 2027-04-15) → 2027-10-10 ; `it("has none when nothing is paid again")` (suspension sans fin) ; `it("brings day 31 back to the month end")` (lu le 2027-02-10) → 2027-02-28
- `it("bounds the repaid share at zero")` : relevé au-dessus du capital → 0 ; prêt de départ → 2/3

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/loans.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** en fonctions pures, calculs en UTC. `nextLoanChargeOn` parcourt les `chargeDay` mois par mois sur 480 mois.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS.

---

### Task 3 : suite du prêt, fin et restant dû à une date

**Files:**
- Create: `src/lib/finances/loan-projection.ts`, `src/lib/finances/loan-views.ts`
- Test: `src/lib/finances/loan-projection.test.ts`, `src/lib/finances/loan-views.test.ts`

**Interfaces:**
- Consumes : Task 2
- Produces :
  - `projectLoan(loan): readonly { on: Date; balanceCents: number }[]` (premier point : le dernier relevé)
  - `loanEnd(loan): { kind: "repaid"; on: Date } | { kind: "computed"; on: Date } | { kind: "unknown" }` (`repaid` : date du relevé à 0)
  - `balanceAt(loan, day: Date): number`
  - `repaidInYearCents(loans, year: number): number`
  - `interface AdminLoan` : champs de `Loan`, `id: LoanId`, `version`, `company: CompanyRef | null`, `phases`, `balances`, `documents` avec leurs ids
  - `loanIndicators(loans, today): { owedCents: number; owedCount: number; monthlyCents: number; nextRepaid: { on: Date; name: string } | null; repaidInYearCents: number } | null` (`null` sans emprunt en cours)
  - `loanFooter(rows, today): { owedCents: number; monthlyCents: number }`
  - `balanceChartYears(loans, today): readonly number[]`, `balanceChartPoints(loans, today): readonly { year: number; balanceCents: number }[]`

- [ ] **Step 1 : écrire les tests**
- `it("repays the starting loan in March 2028")` : 12 échéances, fin `computed` au 2028-03-10
- `it("counts this month's charge when the statement comes before it")` : relevé de 300000 au 2027-03-08 → fin au 2028-02-10
- `it("pushes the end back by a six-month suspension")` → 2028-09-10
- `it("adds monthly interest before the payment")` : `chargeDay: 5`, 1000000 au 2027-03-05, 600 bp, 50000 → 955000 puis 909775
- `it("ends in February 2028 from a lower statement")` : 270000 au 2027-03-12
- `it("changes payment at a tier")`, `it("leaves the balance still during a deferral")`, `it("keeps applying the last dated phase")`, `it("clears a remainder under one euro")`
- `it("has no end when the payment does not cover the interest")` → `unknown`
- `balanceAt` : après le dernier relevé (suite), entre deux relevés (le plus ancien des deux), avant le premier relevé (capital), avant `startedOn` (0)
- `repaidInYearCents` : relevés de 375000 au 2026-12-10 et de 300000 au 2027-03-10 → 75000 ; prêt né en 2027 → capital − relevé ; prêt soldé en 2027 compté ; relevé remonté → 0 ; prêt `PRETE` ignoré
- `loanIndicators` : sans les prêts accordés ni soldés ; `null` sans emprunt ; `nextRepaid` ignore une fin dépassée et une fin `unknown`
- `balanceChartYears` : fin en 2050 lue en 2027 → pas de 4, 2050 présent en dernier ; fin dans l'année → deux années ; un prêt `unknown` n'allonge pas l'axe et reste constant dans les points

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/loan-projection.test.ts src/lib/finances/loan-views.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Pas de la courbe = `Math.ceil((dernière année − année du jour) / 6)`, au moins 1.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS.

---

### Task 4 : schémas de saisie, écritures et actions

**Files:**
- Create: `src/lib/schemas/loan.ts`, `src/server/finances/loans.ts`, `src/server/actions/loans.ts`, `src/server/actions/loans.types.ts`
- Modify: `src/server/queries/finances.ts`
- Test: `src/lib/schemas/loan.test.ts`, `src/server/finances/loans.integration.test.ts`, `src/server/actions/loans.test.ts`

**Interfaces:**
- Consumes : Tasks 1 à 3 ; `lockRow`, `checkRowVersion` ; `saveEntity`, `deleteEntity`, `formStateHandlers`, `withFormVersion` ; `percentBasisPointsField` et les briques de `src/lib/schemas/fields.ts`
- Produces :
  - `loanFormSchema` : `name`, `kind`, `direction`, `companyId` ou `counterpartyName` selon `kind`, `capitalCents`, `startedOn`, `balanceCents`, `balanceOn`, `paymentCents`, `insuranceCents` (vide → 0), `rateBp`, `chargeDay`, `notes` ; `loanPhaseSchema` ; `loanBalanceSchema`
  - `type LoanWriteError = { code: "not_found" } | { code: "stale" } | { code: "company_not_found" } | { code: "phase_overlap" } | { code: "open_phase_not_last" } | { code: "last_balance" } | { code: "balance_date_taken" } | { code: "balance_out_of_range" } | { code: "start_after_balance" }`
  - `createLoan(input)`, `updateLoan(id, input, expectedVersion?: string)`, `deleteLoan(id)` (rend les clés des fichiers à retirer), `saveLoanPhase(loanId, phaseId | null, input, expectedVersion?: string)`, `deleteLoanPhase(loanId, phaseId)`, `saveLoanBalance(loanId, balanceId | null, input, expectedVersion?: string)`, `deleteLoanBalance(loanId, balanceId)`, toutes en `DomainResult`
  - actions du même nom suffixées `Action`
  - `findLoansForAdmin(): Promise<{ loans: readonly AdminLoan[]; companies: readonly CompanyOption[] }>`

- [ ] **Step 1 : écrire les tests**
- Schéma : `it("asks a company for a bank loan and a name between relatives")` ; `it("converts a comma rate to basis points")` (« 3,9 » → 390) ; `it("rejects a charge day out of range")` ; `it("rejects a phase that ends before it starts")` ; `it("rejects a payment on a suspension")`
- Domaine :
  - `it("creates a loan with its first balance and an open amortisation phase")` : phase commençant à `startedOn`
  - `it("writes the form's payment on the phase of the day")` ; `it("leaves a suspension phase untouched")`
  - `it("corrects the balance of a day and adds one on a new day")`
  - `it("splits the phase a new one falls into")` : suspension du 2027-04-01 au 2027-09-30 dans la phase ouverte → trois phases, la reprise au 2027-10-01 sans fin, aux conditions d'origine ; `it("ends the open phase the day before a new open one")` : amortissement sans fin du 2029-06-10 dans la phase ouverte → deux phases, la première arrêtée au 2029-06-09, sans reprise
  - `it("refuses a phase that straddles two others")` → `phase_overlap` ; `it("refuses an open phase that is not the last")` → `open_phase_not_last`
  - `it("keeps the last balance")` → `last_balance` ; `it("refuses to move a balance onto a taken day")` → `balance_date_taken` ; `it("refuses a balance in the future or before the loan starts")` → `balance_out_of_range` ; `it("refuses a start moved after a balance")` → `start_after_balance`
  - `it("clears the other counterparty when the kind changes")`
  - `it("refuses the loan form once a phase or a balance was written")` → `stale`, pour chacun
- Actions : `it("refuses without a session before any read")` pour chacune ; `it("puts a domain refusal on its field")` : `phase_overlap` sur `startsOn`, `balance_date_taken` sur `on`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/schemas/loan.test.ts src/server/finances/loans.integration.test.ts src/server/actions/loans.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Verrou du prêt comme `src/server/missions/activity-report-documents.ts` verrouille son CRA ; `tx.loan.update({ data: { updatedAt: new Date() } })` à chaque écriture d'un enfant. Messages : « Cette phase en chevauche une autre. », « Seule la dernière phase peut rester sans fin. », « Un prêt garde au moins un restant dû. », « Un restant dû existe déjà à cette date. », « La date doit se situer entre le début du prêt et aujourd'hui. », « Un restant dû précède cette date de début. »

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 5 : documents d'un prêt

**Files:**
- Create: `src/lib/finances/loan-files.ts`, `src/server/finances/storage.ts`
- Modify: `src/lib/asset-keys.ts`, `src/server/queries/assets.ts`, `src/server/finances/loans.ts`, `src/server/actions/loans.ts`, `src/server/actions/loans.types.ts`, `docs/ARCHITECTURE.md`, `docs/PRODUCTION.md`
- Test: `src/lib/asset-keys.test.ts`, `src/server/finances/loans.integration.test.ts`, `src/server/actions/loans.test.ts`, `src/server/queries/assets.integration.test.ts` (ajouts)

**Interfaces:**
- Consumes : `checkFile`, `newFileToken`, `withCheckedStoredFile`, `discarderOf` (`src/server/missions/storage.ts`) ; module de `finances/01` ; fakeBucket de `src/testing/r2.ts`
- Produces : `loanDocumentKey(token: string, extension): string` (`freelance/finances/dettes/<jeton>.<ext>`), dossier dans `FOLDER_CAPTIONS` et `RecordFolder` (libellé « Documents de prêt », rubrique des finances) ; `putFinanceFile`, `discardFinanceFiles` (`src/server/finances/storage.ts`, que `04` réemploie) ; `addLoanDocument(loanId, file): Promise<DomainResult<{ id: LoanDocumentId; fileKey: string; previousFileKey: null }, LoanWriteError>>` (forme que lit le dépôt par outil de `07`), `deleteLoanDocument(loanId, documentId)` et leurs actions ; `LoanWriteError` reçoit les codes de `MissionFileError` (`src/server/missions/storage.ts`, type de fichier refusé compris)

- [ ] **Step 1 : écrire les tests**
- `it("keeps loan documents in the private folder")` : `isAdminAssetKey` et `isGuardedAssetKey` vrais pour la clé
- `it("stores an encrypted document")` : octets de l'objet commençant par `TGPF`, lecture par l'app rendant le PDF d'origine
- `it("answers 404 on the public route")` pour la clé
- `it("removes the file when the write fails")` ; `it("removes its files with the loan")` ; `it("deletes one document and its file")` ; `it("changes the version of the loan")` : formulaire du prêt refusé `stale` après l'ajout d'un document
- `it("counts a loan document as used")` dans l'écran Assets, nommé par son prêt
- Action : `it("refuses a deposit without calling R2")` (type refusé, fichier au-dessus du plafond)

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/asset-keys.test.ts src/server/finances/loans.integration.test.ts src/server/actions/loans.test.ts src/server/queries/assets.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter**, dans l'ordre des effets de `withCheckedStoredFile`. Ligne du dossier dans `docs/ARCHITECTURE.md`, formats déposés dans `docs/PRODUCTION.md` (`Skill[architecture-doc]`, `Skill[production-doc]`).

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 6 : écran Dettes

**Files:**
- Modify: `src/lib/admin/routes.ts`, `src/config/admin-nav-items.ts`, `src/lib/icons.tsx`
- Create: `src/app/admin/(protected)/dettes/page.tsx`, `loading.tsx`, `src/components/features/admin/finances/dettes/` (`LoansPage.tsx`, `LoansTable.tsx`, `loan-columns.tsx`, `loan-table-widths.ts`, `loan-detail.tsx`, `LoanIndicators.tsx`, `LoanBalanceChart.tsx`, `LoanFormDialog.tsx`, `LoanFields.tsx`, `LoanPhasesBlock.tsx`, `LoanPhaseFormDialog.tsx`, `LoanBalancesBlock.tsx`, `LoanDocumentsBlock.tsx`, `LoanDocumentDialog.tsx`, `DeleteLoanDialog.tsx`, `NewLoanHeaderButton.tsx`)
- Test: `src/config/admin-nav-items.test.ts` (ajout)

**Interfaces:**
- Consumes : Tasks 2 à 5 ; `AdminListPage`, `FactGrid`, `FactCard`, `Card`, `Chart` (aire, modèle : `src/components/features/admin/missions/cra/WorkedDaysChart.tsx`), `DataTable`, `TitleCell`, `CompanyLogoTile`, `GlyphTile`, `useRowDetail` (`closeThen`), `DetailDialog` (`DetailBlock`), `ItemLine`, `ItemFields`, `EditableRow`, `ItemAddForm`, `useDeleteItem` (`src/components/features/admin/display/ItemRow.tsx`, modèle : `WorkstreamTasksBlock.tsx`), `FormDialog`, `CompanyCombobox`, `ConfirmDeleteDialog`
- Produces : `ADMIN_LOANS_PATH = "/admin/dettes"`, `loanDetailHref(id: LoanId)` ; entrée « Dettes » (`LoanIcon` = `Banknote`) entre Budget et Investissement ; `<LoansPage />`

- [ ] **Step 1 : écrire le test** `it("lists Dettes between Budget and Investissement")`.

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/config/admin-nav-items.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter**, maquette ouverte sur `isDettes`, `pret-form`, `phase-pret-form`, `document-pret-form`, la vue détail d'un prêt et `delete-pret` (`.claude/rules/design/claude-design.md`).
- Titre « Dettes », sous-titre « Restant dû, mensualité et date de fin de chaque prêt. », action « Nouveau prêt »
- Indicateurs : Restant dû (aide : nombre de prêts en cours), Par mois (« assurance comprise »), Prochain prêt soldé (mois, aide : nom du prêt), Remboursé en `<année>` (« en capital, depuis janvier ») ; valeurs vides quand `loanIndicators` rend `null`
- Carte « Restant dû en fin d'année », « Le capital restant à rembourser, tous prêts confondus. », aire sur `balanceChartPoints`
- Table : Prêt, Statut, Type, Restant dû, Mensualité, Taux annuel, Remboursé, Fin, puis masquées Capital, Début, Notes, et Actions. Tri initial par restant dû décroissant. Filtres Statut et Type. Pied : `loanFooter`. Première colonne : `CompanyLogoTile` `md` de l'établissement, sinon `GlyphTile` `Users` ; sous-titre : la contrepartie. Fin : mois et année, « Non calculable » pour `unknown`. Taux nul : cellule vide en table, « Sans intérêt » en vue détail. Largeurs de la maquette puis remesurées
- Vue détail : sous-titre « Emprunt » ou « Prêt accordé », badge de statut ; Type, Prêteur ou Emprunteur (`CompanyLink` ou texte), Capital, Taux annuel, Restant dû et sa date, Remboursé, Mensualité (« dont … d'assurance »), Prochaine échéance, Début, Fin ; Notes ; bloc Phases (bouton « Nouvelle phase », ligne : nature, mensualité, assurance, taux, période ; phase du jour en gras ; crayon et corbeille) ; bloc Restants dus (« donnés par le prêteur », ajout et modification en ligne, corbeille absente du dernier) ; bloc Documents (bouton « Déposer », lien vers le fichier, corbeille)
- Phase et document : la vue détail se ferme par `closeThen`, la modale s'ouvre, l'enregistrement rouvre la vue détail du prêt par `useEditableRowDetail` et `openAfterClose`, repris à l'identique de la branche `feat/suivi-du-cycle-de-developpement` (`detail/use-editable-row-detail.ts` et son test, `detail/use-row-detail.tsx`)
- Formulaire du prêt, identique à l'ajout et à la modification : Nom, Type, Qui prête, Prêteur ou Emprunteur (`CompanyCombobox` sur les seuls établissements financiers, plus l'entreprise déjà choisie, ou champ texte au même emplacement pour « Entre proches »), Capital, Début, Restant dû (aide « Le dernier chiffre donné par la banque »), Restant dû au, Mensualité (aide « Hors assurance »), Assurance par mois (aide « Vide : pas d'assurance »), Taux annuel (%), Jour du prélèvement, Notes en dernier sur toute la largeur. À la modification, Mensualité, Assurance et Taux en lecture seule avec l'aide « Phase en cours : <nature> » quand la phase du jour n'est pas un amortissement
- Formulaire d'une phase : Nature (aide « Une suspension passe à 0 € dans Budget ») et Taux annuel (%) sur la première rangée, Début et Fin, Mensualité et Assurance par mois ; Mensualité désactivée à 0 pour une suspension
- Toasts : « Prêt créé », « Prêt mis à jour », « Prêt supprimé », « Phase créée », « Phase mise à jour », « Phase supprimée », « Restant dû ajouté », « Restant dû mis à jour », « Restant dû supprimé », « Document déposé », « Document supprimé »

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, puis `just typecheck` et `just lint`. Expected : PASS.

- [ ] **Step 5 : contrôler le rendu.** `just dev`, `just dev-login`, `/admin/dettes` à 1280 et 390 px, clair et sombre : table sans défilement horizontal à 1280 px, en-têtes sur deux lignes au plus, vignette de 28 px, courbe lisible, blocs de la vue détail au gabarit des tâches d'un chantier. Un écart à la maquette hors de ceux du spec se signale.

---

### Task 7 : prêts dans le Budget

**Files:**
- Modify: `src/lib/finances/budget-views.ts`, `src/server/queries/finances.ts`, `src/lib/admin/routes.ts`, `src/config/admin-nav-items.ts`, `src/components/features/admin/finances/budget/` (`BudgetViewPage.tsx`, `BudgetTable.tsx`, `budget-columns.tsx`, `budget-table-widths.ts`, `BudgetIndicators.tsx`), `.claude/rules/shadcn-ui/admin.md`
- Create: `src/app/admin/(protected)/budget/prets/page.tsx`, `loading.tsx`
- Test: `src/lib/finances/budget-views.test.ts`, `src/server/queries/finances.integration.test.ts`, `src/config/admin-nav-items.test.ts` (ajouts)

**Interfaces:**
- Consumes : `vitalMinimumCents` (`02`), `currentPaymentCents`, `nextLoanChargeOn`, `isOwedLoan`, `loanStatus`, `loanDetailHref`
- Produces :
  - `BUDGET_VIEWS = ["all", "perso", "pro", "prets"]`, `ADMIN_BUDGET_VIEW_PATHS.prets`
  - `BudgetRow` reçoit `{ kind: "loan"; id: LoanId; loan: AdminLoan }` ; `BudgetGroup` reçoit `"loans"` (« Prêts », entre `expenses` et `purchases`)
  - `loanRowSubtitle(loan, today): string` : contrepartie, « Suspendu, reprend en <mois année> », ou « Suspendu »
  - `budgetVitalCents(expenses, loans, today): number`
  - `monthlyBreakdown(rows, today): string | null` (aide de « Par mois »)
  - `findBudgetForAdmin` rend aussi `loans`

- [ ] **Step 1 : écrire les tests**, lecture au 2027-03-15, dépenses de `02` (218,00 € par mois) et prêt de départ
- `it("adds owed loans to the all and perso views")` : groupe « Prêts » entre « Dépenses » et « Achats ponctuels », 472,00 € par mois en `all`, 364,00 € en `perso`, 108,00 € en `pro`
- `it("counts twelve current payments a year for a loan row")` → 304800
- `it("adds current loan payments to the vital minimum")` → 47200
- `it("shows a suspended loan at zero with its resume month")` puis `it("says only Suspendu when nothing resumes")`
- `it("leaves out repaid and granted loans")`
- `it("lists loans alone on the prets view, without groups or vital minimum")`
- `it("breaks the monthly cost down from two groups on")` : « 218,00 € de dépenses, 254,00 € de prêts » ; `null` avec un seul groupe
- `it("takes the next charge of a loan into the indicator")`
- menu : sous-entrées Tout, Perso, Pro, Prêts
- Intégration : scénarios 2 et 6 du spec de bout en bout

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/budget-views.test.ts src/server/queries/finances.integration.test.ts src/config/admin-nav-items.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Ligne de prêt : usage Perso, catégorie « Prêt » (glyphe `Banknote`), fréquence « Mensuel », action unique « Ouvrir <nom> dans Dettes », clic vers `loanDetailHref`. Vue `prets` : titre « Mensualités des prêts », sous-titre « La mensualité du moment de chaque prêt. », action d'en-tête « Ouvrir Dettes », colonnes Usage, Catégorie et Fréquence absentes, aucun groupe. Sous-titres de Tout et Perso du spec. Aide du minimum vital : « dépenses et prêts ». Largeur de la première colonne remesurée avec le sous-titre le plus long. Rule : exception de Budget étendue à la vue Prêts (`Skill[rules-doc]`).

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, puis `just typecheck` et `just lint`. Expected : PASS.

---

### Task 8 : entreprise liée, seed, recette `/verify`, registre

**Files:**
- Modify: `src/server/queries/companies.ts`, `src/server/crm/companies.ts`, `src/lib/crm/companies.ts`, `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/components/features/admin/companies/DeleteCompanyDialog.tsx`, `src/server/mcp/crm/delete-refusals.ts`, `src/server/mcp/crm/entities/company.ts`, `src/server/mcp/crm/tools-list.snapshot.json`, `prisma/seed.ts`, `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/scripts/budget.mjs`, `.claude/skills/verify/SKILL.md`, `docs/PRODUCTION.md`, `docs/registre-traitements.md` (hors dépôt)
- Create: `.claude/skills/verify/scripts/dettes.mjs`
- Test: `src/server/crm/companies.integration.test.ts`, `src/lib/crm/companies.test.ts`, `src/server/mcp/crm/tools.integration.test.ts` (ajouts)

**Interfaces:**
- Consumes : cause `expenses` de `02` comme modèle
- Produces : `CompanyDeletionFacts.loans: readonly { id: string; name: string }[]`, cause de refus `loans`

- [ ] **Step 1 : écrire les tests** : `it("refuses to delete a company a loan points to")` ; `it("names the loans in the admin refusal")` (« Prêts : Prêt auto. ») ; `it("counts the loans without naming them for an agent")` ; instantané `tools/list`.

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/crm/companies.integration.test.ts src/lib/crm/companies.test.ts src/server/mcp/crm`
Expected : FAIL.

- [ ] **Step 3 : implémenter** la cause, puis :
- seed : deux établissements financiers fictifs et quatre prêts fictifs (immobilier à paliers, consommation, entre proches avec une suspension, soldé), leurs relevés et phases, sans document
- scénario `dettes`, sous un préfixe `verify-<hex>`, par l'écran : créer un établissement, créer un prêt, lire sa fin, ajouter une suspension de six mois (trois phases, fin reculée de six mois), ajouter un restant dû en ligne, déposer un PDF fictif puis l'ouvrir (200), ouvrir Budget (ligne du prêt), supprimer le prêt puis l'établissement ; nettoyage même après un échec, fichier compris
- `budget.mjs` : le sous-menu attendu compte « Prêts »
- recette : une ligne de `Flux par zone` pour `app/admin/(protected)/dettes/`, `components/features/admin/finances/dettes/`, `server/finances/loans.ts`, `lib/finances/loan*.ts` ; `dettes` ajouté aux scénarios qui écrivent en base et dans le bucket R2 de dev (`Skill[verify-creator]`)
- registre : prêts et leurs documents dans le traitement des finances personnelles
- `docs/PRODUCTION.md` § Backup & Recovery (`Skill[production-doc]`) : l'avertissement des pièces sans copie de secours nomme aussi `freelance/finances/`

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, puis `just verify dettes` et `just verify budget`.
Expected : PASS, scénarios verts, aucune entité `verify-` ni fichier restant.
