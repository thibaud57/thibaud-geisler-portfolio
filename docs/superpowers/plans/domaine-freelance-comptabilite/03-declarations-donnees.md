# Données des déclarations URSSAF et TVA : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** poser le modèle et la logique des déclarations URSSAF et TVA, dont les périodes et les montants se déduisent des factures payées et du régime de TVA daté de la société de l'éditeur.

**Architecture:** périodes déduites par des fonctions pures (`src/lib/comptabilite/declarations.ts`), fiches de suivi stockées par période (`UrssafDeclaration`, `VatDeclaration`) et retrouvées par leur clé de période, montants calculés depuis les factures du 01 et figés à la première déclaration, régime daté (`vatRegimeSince`, `vatReturnFrequency`) sur `Publisher` et dans le bloc « TVA de l'éditeur ».

**Tech Stack:** Prisma 7 + PostgreSQL 18, Zod 4, Next.js 16 (Server Actions), Vitest 5 (projets `node`, `dom`, `integration`), AWS SDK S3 vers R2.

**Spec:** `docs/superpowers/specs/domaine-freelance-comptabilite/03-declarations-donnees-design.md` (consomme le 01 : `docs/superpowers/plans/domaine-freelance-comptabilite/01-factures-donnees.md`)

## Global Constraints

- Enums : `VatReturnFrequency { MENSUELLE TRIMESTRIELLE }` (schema `public`, comme `VatRegime`), `VatDeclarationKind { CA12 CA3_MENSUELLE CA3_TRIMESTRIELLE ACOMPTE_3514 }` (schema `freelance`)
- Statut déduit : `A_DECLARER` (sans `declaredOn`), `DECLAREE`, `PRELEVEE` (`debitedOn`) ; libellés « À déclarer », « Déclarée », « Prélevée »
- URSSAF : un mois par période, du premier mois portant une facture payée ou une fiche jusqu'au dernier mois écoulé (jour de Paris), mois vides compris ; CA = somme des HT payés dans le mois arrondie une fois à l'euro ; cotisations = `Math.round(CA € × bp / 10000)` au taux du 1er du mois ; échéance par défaut = dernier jour du mois suivant
- TVA, depuis `max(vatLiableSince, vatRegimeSince)` : réel normal mensuel → CA3 par mois ; trimestriel → CA3 par trimestre civil ; sans périodicité → aucune CA3 et `regimeIncomplete` ; réel simplifié → CA12 par année civile, acomptes 3514 ajoutés par l'admin sur un mois d'exercice au réel simplifié ; franchise → rien ; fiches stockées hors règles conservées
- TVA au centime : base = Σ (`vatBaseCents` ?? HT) des factures payées dans la période avec `vatRateBp` non nul ; collectée = Σ `vatCents` ; à reverser = collectée − déductible − acomptes imputés, signé ; une CA12 impute toutes les fiches d'acompte de son exercice ; un acompte a pour à reverser son `depositCents`
- Première pose de `declaredOn` : copie `declaredRevenueEuros`, `declaredContributionsEuros` (nul sans taux), ou `declaredBaseCents`, `declaredCollectedCents`, `declaredPayableCents` ; `drift` si CA, base ou collectée calculés diffèrent ; effacer `declaredOn` efface la copie
- Échéance TVA saisie, nulle par défaut
- Justificatif : `MISSION_DOCUMENT_EXTENSIONS`, `checkDeposit`, clé `freelance/comptabilite/declarations/<uuid>.<ext>`
- Verrou d'une période : `pg_advisory_xact_lock(hashtext(<clé>))` en premier ordre de transaction, clé `urssaf:<AAAA-MM>` ou `vat:<kind>:<AAAA-MM-JJ>`
- Logs `urssaf_declaration:*`, `vat_declaration:*`, ids et clés seulement
- Tests : AAA, noms en anglais, données fictives ; `just vitest <fichier>` (Postgres déjà lancé par le checkout principal ; depuis un worktree, jamais `just db` ni `docker compose`, qui viseraient un autre projet Compose et un volume vide)
- Aucun `git commit` pendant l'exécution

## Review Focus

- **Facture payée déplacée hors d'un mois déclaré** : le mois garde ses montants figés et signale `drift`, le mois d'arrivée compte la facture. Test en Task 6
- **Deux enregistrements simultanés sur une période sans fiche** : une seule fiche créée, l'autre écriture passe ensuite ou rend `stale`. Test en Task 5
- **Éditeur au réel normal enregistré sans périodicité depuis la fiche entreprise** : erreur sur le champ, rien d'écrit. Test en Task 2
- **CA3 lue alors que la périodicité vient d'être saisie après coup** : les périodes apparaissent depuis `vatRegimeSince`, l'ancienne fiche reste. Test en Task 3
- **Mois sans taux de cotisations déclaré** : déclaration acceptée, cotisations figées nulles, jamais 0. Test en Task 5

---

### Task 1 : schéma, migration, ids et helpers de test

**Files:**
- Modify: `prisma/schema.prisma`, `src/lib/ids.ts`, `src/testing/prisma.ts`, `src/testing/test-tables.ts`
- Create: `prisma/migrations/<horodatage>_declarations/migration.sql`
- Test: `src/server/comptabilite/schema.integration.test.ts`

**Interfaces:**
- Produces (Prisma) : `Publisher.vatRegimeSince DateTime? @db.Date`, `Publisher.vatReturnFrequency VatReturnFrequency?` ; `UrssafDeclaration { id, month DateTime @db.Date @unique, declaredOn?, debitedOn?, dueOn DateTime @db.Date, notes?, fileKey? @unique, fileName?, size?, declaredRevenueEuros Int?, declaredContributionsEuros Int?, createdAt, updatedAt }` ; `VatDeclaration { id, kind VatDeclarationKind, periodStart @db.Date, periodEnd @db.Date, declaredOn?, debitedOn?, dueOn?, deductibleCents Int?, depositCents Int?, notes?, fileKey? @unique, fileName?, size?, declaredBaseCents Int?, declaredCollectedCents Int?, declaredPayableCents Int?, createdAt, updatedAt, @@unique([kind, periodStart]) }`
- Produces : `urssafDeclarationIdSchema`, `vatDeclarationIdSchema` et leurs types ; `seedUrssafDeclaration(data: Partial<Prisma.UrssafDeclarationUncheckedCreateInput>)` (défauts : mois 2027-02-01, échéance 2027-03-31), `seedVatDeclaration(data: Pick<…, "kind" | "periodStart" | "periodEnd"> & Partial<…>)` ; tables dans `TABLE_SCHEMAS` et `ACCOUNTING_TEST_TABLES`

- [ ] **Step 1 : écrire les tests** :
- `it("rejects unordered periods")` → `checkViolation("VatDeclaration_period_check")`
- `it("rejects negative amounts")` : `deductibleCents: -1` → `VatDeclaration_deductibleCents_check` ; `declaredRevenueEuros: -1` → `UrssafDeclaration_declaredRevenueEuros_check`
- `it("allows a deposit amount on a deposit only")` : `depositCents` sur une `CA3_MENSUELLE` → `VatDeclaration_depositCents_check` ; `ACOMPTE_3514` sans `depositCents` → même contrainte
- `it("rejects a debit before the declaration")` → `UrssafDeclaration_debitedOn_check`, `VatDeclaration_debitedOn_check`
- `it("accepts a signed payable amount")` : `declaredPayableCents: -5000` passe

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/comptabilite/schema.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** : modèles, `pnpm prisma migrate dev --create-only --name declarations`, `CHECK` ajoutés à la main (`"periodEnd" >= "periodStart"` ; colonnes de montant ≥ 0 sauf `declaredPayableCents` ; `("kind" = 'ACOMPTE_3514') = ("depositCents" IS NOT NULL)` ; `"debitedOn" IS NULL OR "declaredOn" IS NOT NULL AND "debitedOn" >= "declaredOn"` ; `size > 0`), puis `pnpm prisma migrate deploy` et `pnpm prisma generate`. Prisma qui propose de réinitialiser la base (écart d'historique) : refuser et s'arrêter, jamais `migrate reset`. Enfin puis ids et helpers.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/comptabilite/schema.integration.test.ts`
Expected : PASS. Puis `just typecheck`.

---

### Task 2 : régime de TVA daté sur la fiche de la société

**Files:**
- Modify: `src/lib/schemas/legal-entity.ts`, `src/server/crm/companies.ts`, `src/lib/crm/legal-entities.ts`
- Modify: `src/components/features/admin/companies/LegalEntityCard.tsx`, `company-detail.tsx`
- Modify: `src/server/mcp/crm/entities/company.ts`
- Test: `src/lib/schemas/legal-entity.test.ts`, `src/server/crm/companies.integration.test.ts`

**Interfaces:**
- Produces : champs `legalEntityVatRegimeSince: optionalDateField.optional()` et `legalEntityVatReturnFrequency` (`nullableEnum` sur `VatReturnFrequency`) ; libellés « Régime en vigueur depuis le », « Périodicité des CA3 », `VAT_RETURN_FREQUENCY_LABELS` (« Mensuelle », « Trimestrielle ») ; entité MCP `company` : `vatRegimeSince` (jour `AAAA-MM-JJ`, par `withDays`) et `vatReturnFrequency` au niveau de `vatRegime`

- [ ] **Step 1 : écrire les tests**
- `legal-entity.test.ts` : `it("requires the CA3 frequency under the normal regime")` → erreur sur `legalEntityVatReturnFrequency` ; `it("refuses a frequency outside the normal regime")` ; `it("refuses a regime start before the VAT liability date")` → erreur sur `legalEntityVatRegimeSince`
- `companies.integration.test.ts` : `it("writes the dated regime on the publisher only")` ; le seed existant au réel normal (l.425) reçoit sa périodicité

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/schemas/legal-entity.test.ts src/server/crm/companies.integration.test.ts`
Expected : FAIL sur les nouveaux cas.

- [ ] **Step 3 : implémenter.** Règles dans le `superRefine` existant (l.119-126) ; écriture dans `legalEntityUpsert` à côté de `vatRegime` ; dans `LegalEntityCard`, bloc « TVA de l'éditeur » : `OptionalDateField` « Régime en vigueur depuis le » puis `SelectField` « Périodicité des CA3 » rendu seulement au réel normal (valeur posée par `useFormActionSubmit`, Radix perdant sa valeur dans un `<form action>`) ; détail de l'entreprise : les deux valeurs.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/schemas/legal-entity.test.ts src/server/crm/companies.integration.test.ts`
Expected : PASS. Puis `just typecheck` (entité MCP).

---

### Task 3 : règles des déclarations

**Files:**
- Create: `src/lib/comptabilite/declarations.ts`
- Test: `src/lib/comptabilite/declarations.test.ts`

**Interfaces:**
- Consumes (01) : `AppliedRate`, `rateAt`, `monthBounds`
- Produces :
  - `type DeclarationStatus` ; `DECLARATION_STATUS_LABELS` ; `VAT_DECLARATION_KIND_LABELS` (« CA12 annuelle », « CA3 mensuelle », « CA3 trimestrielle », « Acompte 3514 ») ; `declarationStatus(record: { declaredOn: Date | null; debitedOn: Date | null } | null): DeclarationStatus`
  - `urssafMonths(paidMonths: readonly Date[], storedMonths: readonly Date[], today: Date): Date[]` (décroissant) ; `urssafDefaultDueOn(month: Date): Date`
  - `type Contributions = { kind: "computed"; euros: number } | { kind: "rate_missing" }` ; `urssafAmounts(paidHtCents: readonly number[], rate: AppliedRate | null): { revenueEuros: number; contributions: Contributions }`
  - `interface VatPeriodKey { kind: VatDeclarationKind; periodStart: Date; periodEnd: Date }` ; `interface VatRegimeTimeline { vatLiableSince: Date | null; vatRegime: VatRegime | null; vatRegimeSince: Date | null; vatReturnFrequency: VatReturnFrequency | null }`
  - `vatPeriods(regime: VatRegimeTimeline, stored: readonly VatPeriodKey[], today: Date): { periods: VatPeriodKey[]; regimeIncomplete: boolean }` (déduites ∪ stockées, `periodStart` décroissant)
  - `isDepositMonth(regime: VatRegimeTimeline, month: Date): boolean`
  - `interface VatInvoiceLine { paidOn: Date; vatRateBp: number | null; vatBaseCents: number | null; htCents: number; vatCents: number }`
  - `vatAmounts(period: VatPeriodKey, invoices: readonly VatInvoiceLine[], record: { deductibleCents: number | null; depositCents: number | null } | null, exerciseDepositsCents: readonly number[]): { baseCents: number; collectedCents: number; depositsImputedCents: number; payableCents: number }`
  - `hasDrift(frozen: { revenueEuros?: number | null; baseCents?: number | null; collectedCents?: number | null }, current: { revenueEuros?: number; baseCents?: number; collectedCents?: number }): boolean`

- [ ] **Step 1 : écrire les tests**
- `it.each` du statut : `null` → `A_DECLARER` ; déclarée → `DECLAREE` ; prélevée → `PRELEVEE`
- `it("lists URSSAF months from the first active month to the last ended one")` : paiements en février 2027, lu le 2027-04-10 → `[2027-03-01, 2027-02-01]`
- `it("sets the default URSSAF due date at the end of the next month")` : janvier 2027 → 2027-02-28 ; février 2027 → 2027-03-31
- `it("rounds revenue once and applies the rate of the first day")` : `[1170000, 1200000]`, 2 580 → `{ revenueEuros: 23700, contributions: { kind: "computed", euros: 6115 } }` ; taux `null` → `rate_missing`
- `it.each` des périodes TVA lues le 2027-03-10 : réel normal mensuel depuis 2027-01-01 → CA3 janvier et février ; trimestriel → aucune (T1 non écoulé) ; réel normal sans périodicité → aucune et `regimeIncomplete` ; réel simplifié assujetti le 2027-04-01 lu le 2028-01-10 → CA12 2027 seule ; franchise → aucune ; une fiche `ACOMPTE_3514` de juillet 2026 stockée reste listée
- `it("allows a deposit only in a simplified regime exercise")` : réel simplifié depuis 2027-04-01 → juillet 2027 vrai, mars 2027 faux ; réel normal → faux
- `it("computes the base, collected and payable VAT of a CA3")` : janvier, facture à 2 000 bp de 1 170 000 HT et facture en franchise de 500 000 → base `1170000`, collectée `234000` ; déductible 20 000 → à reverser `214000`
- `it("imputes the deposits of its exercise in a CA12")` : collectée 390 000, acompte 100 000 → `payableCents 290000` ; `it("returns a signed credit")` : déductible au-delà → négatif
- `it("detects a drift from the frozen amounts")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/declarations.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** les signatures, dates en UTC à minuit comme les colonnes `@db.Date`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/comptabilite/declarations.test.ts`
Expected : PASS.

---

### Task 4 : schémas de saisie

**Files:**
- Create: `src/lib/schemas/urssaf-declaration.ts`, `src/lib/schemas/vat-declaration.ts`
- Test: `src/lib/schemas/urssaf-declaration.test.ts`, `src/lib/schemas/vat-declaration.test.ts`

**Interfaces:**
- Produces : `urssafDeclarationInputSchema` (`declaredOn`, `debitedOn`, `dueOn` : dates optionnelles effaçables ; `notes: notesField`) ; `vatDeclarationInputSchema` (mêmes dates, `deductibleCents` et `depositCents` par `optionalEuroCentsField` du 01) ; `superRefine` : prélèvement sans déclaration ou avant elle refusé sur `debitedOn` ; types `UrssafDeclarationInput`, `VatDeclarationInput` ; le schéma ne connaît ni le type de la période ni la fiche stockée : les règles qui en dépendent vivent dans le domaine (Task 5)

- [ ] **Step 1 : écrire les tests** : `it("refuses a debit before the declaration")`, `it("converts deductible and deposit amounts to cents")` (`"200"` → `20000`)

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/schemas/urssaf-declaration.test.ts src/lib/schemas/vat-declaration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.**

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/schemas/urssaf-declaration.test.ts src/lib/schemas/vat-declaration.test.ts`
Expected : PASS.

---

### Task 5 : écritures du suivi d'une période

**Files:**
- Modify: `src/lib/asset-keys.ts`
- Create: `src/server/comptabilite/declaration-amounts.ts`, `src/server/comptabilite/declarations.ts`
- Test: `src/server/comptabilite/declarations.integration.test.ts`

**Interfaces:**
- Consumes : Tasks 1 à 4 ; `withCheckedStoredFile` (dossier `ACCOUNTING_FOLDER`, paramètre ajouté par le 01), `checkRowVersion`, `findPublisherId`
- Produces :
  - `declarationFileKey(token: string, extension: MissionDocumentExtension): string` → `freelance/comptabilite/declarations/<token>.<ext>`, son dossier déclaré dans `FOLDER_CAPTIONS` (`src/lib/asset-keys.ts`, rubrique « Comptabilité », libellé « Déclarations »), sans quoi l'écran Assets ne le classe pas
  - `urssafPeriodAmounts(client: Prisma.TransactionClient | typeof prisma, month: Date): Promise<{ revenueEuros: number; contributions: Contributions; invoices: { id: InvoiceId; number: string }[] }>` ; `vatPeriodAmounts(client, period: VatPeriodKey): Promise<ReturnType<typeof vatAmounts> & { invoices: { id: InvoiceId; number: string }[] }>` ; `readVatRegime(client): Promise<VatRegimeTimeline>`
  - `type DeclarationWriteError = { code: "period_not_found" } | { code: "stale" } | { code: "debit_without_declaration" } | { code: "deposit_required" } | { code: "deposit_not_allowed" }`
  - `saveUrssafDeclaration(month: Date, patch: Partial<UrssafDeclarationInput>, file: File | null, options: { now: Date; expectedVersion?: string }): Promise<DomainResult<{ id: UrssafDeclarationId; file: StoredFileChange | null }, DeclarationWriteError | MissionFileError>>`
  - `saveVatDeclaration(kind: VatDeclarationKind, periodStart: Date, patch: Partial<VatDeclarationInput>, file: File | null, options: { now: Date; expectedVersion?: string }): Promise<DomainResult<{ id: VatDeclarationId; file: StoredFileChange | null }, DeclarationWriteError | MissionFileError>>`
  - `clearUrssafDeclaration(month: Date)` et `clearVatDeclaration(kind, periodStart)` : `Promise<DomainResult<{ removedFile: string | null }, { code: "not_found" }>>`

- [ ] **Step 1 : écrire les tests** (factures et taux seedés par les helpers du 01, R2 mocké, `now` passé au 2027-04-10 : la garde de période dépend du jour) :
- `it("creates then updates the URSSAF record of a month")` ; `it("refuses a month outside the derived periods")` → `period_not_found` ; `it("refuses a stale version")`
- `it("freezes the amounts on the first declaration")` : février à 23 700 € → `declaredRevenueEuros 23700`, `declaredContributionsEuros 6115` ; effacer `declaredOn` vide la copie
- `it("declares a month without rate with null contributions")`
- `it("serializes two first saves of the same period")` : deux `saveUrssafDeclaration` concurrents (`holdWrite` de `src/testing/prisma.ts`) → une seule ligne
- `it("clears a record and its file")` ; `it("removes the stored file when the transaction fails")`
- `it("saves a CA3, a CA12 and a deposit in a simplified exercise")` ; `it("refuses a deposit outside a simplified exercise")` → `period_not_found` ; `it("freezes the payable VAT")`
- `it("merges a partial patch into the stored record")` : patch de `notes` seul sur une fiche déclarée → `declaredOn` et montants figés gardés
- `it.each` des refus sur les valeurs résultantes, rien d'écrit : acompte sans `depositCents` (`deposit_required`), `depositCents` sur une CA3 (`deposit_not_allowed`), `debitedOn` seul sur une fiche non déclarée (`debit_without_declaration`)
- `it("falls back to the default due date when the URSSAF due date is cleared")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/comptabilite/declarations.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Transaction : verrou consultatif de la période en premier ordre, contrôle de la période (`urssafMonths`, `vatPeriods`, `isDepositMonth`), lecture de la fiche, `checkRowVersion`, upsert ; copie des montants par `urssafPeriodAmounts` ou `vatPeriodAmounts` quand `declaredOn` passe de nul à renseigné, effacée quand il redevient nul ; `dueOn` URSSAF = valeur fusionnée, à défaut `urssafDefaultDueOn(month)` (jamais nul, la colonne étant requise). Le patch se fusionne à la fiche lue, puis les règles de `DeclarationWriteError` se contrôlent sur les valeurs résultantes, avant l'upsert et ses `CHECK`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/comptabilite/declarations.integration.test.ts`
Expected : PASS.

---

### Task 6 : lectures des déclarations

**Files:**
- Modify: `src/server/queries/comptabilite.ts`
- Test: `src/server/queries/comptabilite.integration.test.ts`

**Interfaces:**
- Consumes : Task 5 (`urssafPeriodAmounts`, `vatPeriodAmounts`, `readVatRegime`), Task 3
- Produces :
  - `interface DeclarationRecord { id: string; version: string; declaredOn: Date | null; debitedOn: Date | null; notes: string | null; file: { fileKey: string; fileName: string; size: number } | null }`
  - `interface AdminUrssafPeriod { month: Date; status: DeclarationStatus; dueOn: Date; revenueEuros: number; contributions: Contributions; invoices: { id: InvoiceId; number: string }[]; record: DeclarationRecord | null; appliedRate: { contributionRateBp: number; withAcre: boolean } | null; drift: { currentRevenueEuros: number } | null }` (montants figés quand déclarée, `drift` portant alors le CA recalculé)
  - `findUrssafDeclarationsForAdmin(now: Date): Promise<AdminUrssafPeriod[]>`
  - `interface AdminVatPeriod extends VatPeriodKey { derived: boolean; status: DeclarationStatus; dueOn: Date | null; baseCents: number; collectedCents: number; deductibleCents: number | null; depositCents: number | null; depositsImputedCents: number; payableCents: number; invoices: { id: InvoiceId; number: string }[]; record: DeclarationRecord | null; drift: { currentBaseCents: number; currentCollectedCents: number } | null }`
  - `findVatDeclarationsForAdmin(now: Date): Promise<{ periods: AdminVatPeriod[]; regimeIncomplete: boolean; vatLiable: boolean; depositMonths: Date[] }>` (`derived` faux pour une période qui n'existe que par sa fiche : acompte, fiche d'un régime antérieur ; `vatLiable` = `isVatLiable` au jour) (`depositMonths` : mois sans fiche d'acompte des exercices au réel simplifié, du début du régime au mois en cours inclus, jour de Paris)

- [ ] **Step 1 : écrire les tests** : scénarios 1, 3, 4 et 5 du spec de bout en bout (`it("derives URSSAF months with revenue and contributions")`, `it("keeps the frozen amounts and flags the drift after a payment moves")`, `it("derives monthly CA3 with base, collected and payable VAT")`, `it("imputes the deposit of the exercise in the CA12")`)

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/queries/comptabilite.integration.test.ts`
Expected : FAIL sur les nouveaux cas.

- [ ] **Step 3 : implémenter**, factures et taux lus une fois, montants calculés en mémoire, `today = zonedToday(now)`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/queries/comptabilite.integration.test.ts`
Expected : PASS.

---

### Task 7 : Server Actions

**Files:**
- Create: `src/server/actions/declarations.ts`, `src/server/actions/declarations.types.ts`
- Modify: `src/server/actions/_support/accounting-caches.ts`, `src/lib/admin/routes.ts`, `src/server/queries/assets.ts`, `src/server/actions/assets.ts`
- Test: `src/server/actions/declarations.test.ts`, `src/server/actions/assets.test.ts`

**Interfaces:**
- Produces : `ADMIN_DECLARATIONS_PATH = "/admin/declarations"` (invalidé par `invalidateAccountingCaches`) ; `saveUrssafDeclarationAction(month: string, prev: DeclarationFormState, formData: FormData)`, `saveVatDeclarationAction(kind: string, periodStart: string, prev, formData)`, `clearUrssafDeclarationAction(month: string)`, `clearVatDeclarationAction(kind: string, periodStart: string)` ; `DeclarationFormState` (`period_not_found` et `stale` en erreur de formulaire, `debit_without_declaration` sur `debitedOn`, `deposit_required` et `deposit_not_allowed` sur `depositCents`, `file_*` sur `file`) ; clé d'un justificatif « utilisée », par une entrée de `recordFiles` (`loadAssetReferences`) sur le modèle des factures : nom d'origine et fiche (« Déclaration URSSAF février 2027 », « Déclaration de TVA janvier 2027 »)

- [ ] **Step 1 : écrire les tests** : `it("refuses without a session before any read")` ; `it("refuses a deposit without calling R2")` ; `assets.test.ts` : `it("refuses deleting a key referenced by a declaration")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/actions/declarations.test.ts src/server/actions/assets.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur `saveEntity` et `deleteEntity`, période parsée (`AAAA-MM-JJ`) à la frontière, `now: new Date()` passé aux écritures.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/actions/declarations.test.ts src/server/actions/assets.test.ts`
Expected : PASS. Puis `just typecheck` et `just lint-code`.

---

### Task 8 : docs

**Files:**
- Modify: `docs/ARCHITECTURE.md`, `docs/PRODUCTION.md`

- [ ] **Step 1** (skill `architecture-doc`) : dossier `freelance/comptabilite/declarations/` dans le contenu de `portfolio-admin`.
- [ ] **Step 2** (skill `production-doc`) : formats et plafond d'un justificatif de déclaration, par renvoi aux pièces de mission.
