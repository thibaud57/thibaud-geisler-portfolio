# Données des factures et des taux de la société : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** poser le modèle et la logique métier des factures émises dans Indy et enregistrées dans l'app, avec leurs montants calculés, les taux datés de la société de l'éditeur et le PDF déposé dans le bucket admin.

**Architecture:** deux modèles Prisma dans le schema `freelance` (`Invoice` rattachée à l'opportunité, à la phase et au cocontractant, `AccountingRate` rattaché à l'éditeur), règles et montants purs dans `src/lib/comptabilite/`, logique de domaine en `DomainResult` dans `src/server/comptabilite/` (commune à l'admin et aux outils MCP du 05), Server Actions minces, PDF sur `portfolio-admin` sous `freelance/comptabilite/factures/`.

**Tech Stack:** Next.js 16 (Server Actions), Prisma 7 + PostgreSQL 18, Zod 4, Vitest 5 (projets `node`, `server`, `integration`), AWS SDK S3 vers Cloudflare R2.

**Spec:** `docs/superpowers/specs/domaine-freelance-comptabilite/01-factures-donnees-design.md`

## Global Constraints

- Schema `freelance` pour `Invoice`, `AccountingRate` et l'enum `InvoiceUnit` (`JOUR`, `HEURE`), `@@schema("freelance")`, ids `@default(uuid(7))`, jours `@db.Date` (minuit UTC), horodatages `@db.Timestamptz`, aucun `@map`
- Montants en centimes entiers, TJM en euros entiers, taux en points de base entiers (2 580 = 25,8 %) ; jamais un montant stocké, toujours calculé
- Quantité convertie en centièmes entiers avant tout calcul (`Math.round(quantity * 100)`), chaque `round` = `Math.round` sur une valeur positive
- Échéance = `issuedOn` + 30 jours ; statut dans l'ordre `PAYEE`, `EN_RETARD` (`today` strictement après l'échéance), `EN_ATTENTE` ; libellés « Payée », « En retard », « En attente de paiement »
- Numéro : `^F(\d{4})(\d{2})-([1-9]\d*)$`, `AAAAMM` = mois de `issuedOn`, rang global continu, unicité sur `number`
- Taux appliqué : ligne de plus grand `validFrom` ≤ `paidOn`, à défaut ≤ échéance ; aucune ligne → `rate_missing`
- `CHECK` nommés `<Modèle>_<règle>_check`, colonnes camelCase entre guillemets doubles ; une violation se teste par `checkViolation(<nom>)` (`src/testing/matchers.ts`)
- Patch `Partial<…Input>` : champ absent inchangé, `null` efface ; champs effaçables typés `T | null` (vide du formulaire transformé en `null`), sans `.nullish()`
- Version d'une fiche : `recordVersion([updatedAt])` (`src/lib/record-version.ts`), contrôlée par `checkRowVersion` ; un `expected` absent (agent) ne contrôle rien
- Ordre des verrous : Opportunité, puis la fiche (`lockOwnedRow`), en premier ordre de la transaction
- « Aujourd'hui » d'une règle = `zonedToday(now)` (`src/lib/date-time.ts`), la règle pure reçoit `today: Date`
- PDF : extension `pdf` seule, `checkDeposit` et `MAX_FILE_BYTES` (`src/lib/file-limits.ts`), clé `freelance/comptabilite/factures/<uuid>.pdf`, `<uuid>` = `newFileToken()`
- Server Action : `await getCurrentUser()` en première ligne, hors de `createActionLogger` ; invalidation par `invalidateAccountingCaches()` après succès
- Logs : événements `invoice:*` et `accounting_rate:*`, ids, clés et tailles ; jamais un montant, un taux ni un nom d'entreprise
- Tests : AAA séparés par une ligne vide, noms en anglais au présent, données fictives (Acme, Globex, Jane Doe EI), helpers dans `src/testing/` ; dépôt public
- Vérifications : `just vitest <fichier>` sur les fichiers de la tâche ; `just db` démarré pour un `*.integration.test.ts`
- Aucun `git commit` pendant l'exécution : `/implement-subproject` commite à la fin du sub-project

## Review Focus

- **Date d'émission déplacée d'un mois sur une facture existante** : le numéro ne correspond plus, refus `number_month_mismatch`, rien d'écrit. Test en Task 7
- **PDF déposé puis transaction en échec** (numéro pris, version périmée) : aucun objet ne reste sur R2. Test en Task 7
- **Suppression d'une phase facturée qui porte aussi des CRA** : le refus nomme la facture (`has_invoices`) et non les CRA, quelle que soit la contrainte que PostgreSQL lève en premier. Test en Task 8
- **Facture dont la date d'application précède le premier taux saisi** : `rate_missing`, jamais des cotisations à 0. Test en Task 2 et Task 9
- **Base de données sans éditeur** (base de dev vierge) : créer un taux rend `publisher_not_found` au lieu d'une erreur de contrainte. Test en Task 6

---

### Task 1 : schéma, migration, ids et helpers de test

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<horodatage>_invoices/migration.sql`
- Modify: `src/lib/ids.ts`, `src/server/queries/legal.ts`
- Modify: `src/testing/prisma.ts`, `src/testing/test-tables.ts`
- Test: `src/server/comptabilite/schema.integration.test.ts`

**Interfaces:**
- Produces (Prisma) : enum `InvoiceUnit { JOUR HEURE }` ; `Invoice { id, opportunityId, phaseId, contractorId, month DateTime @db.Date, number String @unique, issuedOn DateTime @db.Date, paidOn DateTime? @db.Date, unit InvoiceUnit, quantity Float, dailyRate Int, vatRateBp Int?, vatBaseCents Int?, notes String?, fileKey String? @unique, fileName String?, size Int?, createdAt, updatedAt, @@unique([opportunityId, month]), @@index([phaseId]), @@index([contractorId]) }` ; `AccountingRate { id, publisherId, validFrom DateTime @db.Date, contributionRateBp Int, withAcre Boolean, taxProvisionRateBp Int, createdAt, updatedAt, @@unique([publisherId, validFrom]) }`. Relations : `Opportunity.invoices`, `MissionPhase.invoices`, `Company.invoicesAsContractor @relation("InvoiceContractor")`, `Publisher.accountingRates`. `onDelete` : `Restrict` sur `opportunityId`, `phaseId`, `contractorId` ; `Cascade` sur `publisherId`.
- Produces (`src/lib/ids.ts`) : `invoiceIdSchema`, `accountingRateIdSchema`, `publisherIdSchema` (brandés comme `missionPhaseIdSchema`) et `InvoiceId`, `AccountingRateId`, `PublisherId`.
- Produces (`src/server/queries/legal.ts`) : `export const PUBLISHER_SLUG` ; `findPublisherId(client?: Prisma.TransactionClient | typeof prisma): Promise<PublisherId | null>`, sans `"use cache"` (lecture dans une transaction).
- Produces (`src/testing/test-tables.ts`) : `Invoice: "freelance"` et `AccountingRate: "freelance"` dans `TABLE_SCHEMAS` ; `ACCOUNTING_TEST_TABLES = [...MISSION_TEST_TABLES, "LegalEntity"]` (la cascade vide `Publisher` puis `AccountingRate`).
- Produces (`src/testing/prisma.ts`) : `seedPublisher(data?: Partial<Prisma.PublisherUncheckedCreateInput>): Promise<PublisherId>` (entité légale de slug `PUBLISHER_SLUG`, nom « Jane Doe EI ») ; `seedAccountingRate(data?: Partial<Prisma.AccountingRateUncheckedCreateInput>): Promise<AccountingRateId>` (éditeur seedé s'il manque ; défauts : `validFrom` 2027-01-01, 2 580, `withAcre: false`, 1 000) ; `seedInvoice(data: Pick<Prisma.InvoiceUncheckedCreateInput, "opportunityId" | "phaseId" | "contractorId"> & Partial<Prisma.InvoiceUncheckedCreateInput>): Promise<InvoiceId>` (défauts : mois 2027-01-01, `F202701-1`, émise le 2027-01-31, `JOUR`, 19,5, 600, `vatRateBp` 2 000).

- [ ] **Step 1 : écrire les tests des contraintes en base**

`src/server/comptabilite/schema.integration.test.ts`, sur une mission seedée (`seedClientMission`, `seedMissionPhase`) :
- `it("rejects a non positive or thousandth quantity")` : `quantity: 0` rejette `checkViolation("Invoice_quantity_check")`, `quantity: 19.555` aussi ; `8.2`, `4.35` et `36.25` passent (centièmes que le binaire n'écrit pas exactement)
- `it("rejects a non positive daily rate")` : `dailyRate: 0` rejette `checkViolation("Invoice_dailyRate_check")`
- `it("rejects a VAT rate out of bounds")` : `vatRateBp: 10001` et `-1` rejettent `checkViolation("Invoice_vatRateBp_check")`
- `it("rejects a taxable base without a positive VAT rate")` : `vatBaseCents: 500000` avec `vatRateBp: null` puis `0` rejette `checkViolation("Invoice_vatBaseCents_check")`
- `it("rejects a payment before issue and an issue before the month")` : `paidOn < issuedOn` rejette `checkViolation("Invoice_paidOn_check")`, `issuedOn < month` rejette `checkViolation("Invoice_issuedOn_check")`
- `it("rejects an empty file size")` : `size: 0` rejette `checkViolation("Invoice_size_check")`
- `it("rejects accounting rates out of bounds")` : `contributionRateBp: 10001` rejette `checkViolation("AccountingRate_contributionRateBp_check")`, `taxProvisionRateBp: -1` rejette `checkViolation("AccountingRate_taxProvisionRateBp_check")`
- `it("accepts a half day quantity, an hour quantity in hundredths and a reverse charge rate")` : `quantity: 19.5`, `36.25`, `vatRateBp: 0` passent

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/comptabilite/schema.integration.test.ts`
Expected : FAIL, modèles absents.

- [ ] **Step 3 : écrire les modèles, puis la migration** : `pnpm prisma migrate dev --create-only --name invoices`, ajouter à la main en fin de `migration.sql`, précédées d'un commentaire en français, sur le modèle de `20261210102843_mission_phases_activity_reports` :
  - `Invoice_quantity_check` : `"quantity" > 0 AND "quantity"::numeric = round("quantity"::numeric, 2)` (jamais `"quantity" * 100 = round("quantity" * 100)`, faux en `float8` pour 8.2)
  - `Invoice_dailyRate_check` : `"dailyRate" > 0`
  - `Invoice_vatRateBp_check` : `"vatRateBp" IS NULL OR "vatRateBp" BETWEEN 0 AND 10000`
  - `Invoice_vatBaseCents_check` : `"vatBaseCents" IS NULL OR ("vatBaseCents" > 0 AND "vatRateBp" > 0)`
  - `Invoice_paidOn_check` : `"paidOn" IS NULL OR "paidOn" >= "issuedOn"`
  - `Invoice_issuedOn_check` : `"issuedOn" >= "month"`
  - `Invoice_size_check` : `"size" IS NULL OR "size" > 0`
  - `AccountingRate_contributionRateBp_check` et `AccountingRate_taxProvisionRateBp_check` : `BETWEEN 0 AND 10000`

  puis `pnpm prisma migrate dev` et `pnpm prisma generate`. Ensuite les ids, `PUBLISHER_SLUG`, `findPublisherId` et les helpers de test.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/comptabilite/schema.integration.test.ts`
Expected : PASS. Puis `just typecheck` vert.

---

### Task 2 : montants d'une facture

**Files:**
- Create: `src/lib/comptabilite/invoice-amounts.ts`
- Test: `src/lib/comptabilite/invoice-amounts.test.ts`

**Interfaces:**
- Consumes : `InvoiceUnit` (`@/generated/prisma/browser`, type)
- Produces :
  - `interface InvoiceLine { unit: InvoiceUnit; quantity: number; dailyRate: number; vatRateBp: number | null; vatBaseCents: number | null }`
  - `interface AppliedRate { contributionRateBp: number; taxProvisionRateBp: number }`
  - `type InvoiceDeductions = { kind: "computed"; contributionsCents: number; netAfterContributionsCents: number; taxProvisionCents: number; netCents: number } | { kind: "rate_missing" }`
  - `interface InvoiceAmounts { htCents: number; hourlyRateCents: number | null; vatCents: number; ttcCents: number | null; deductions: InvoiceDeductions }`
  - `hourlyRateCents(dailyRate: number): number` = `Math.round(dailyRate * 100 / 7)`
  - `htCents(line: Pick<InvoiceLine, "unit" | "quantity" | "dailyRate">): number`
  - `vatCents(htCents: number, line: Pick<InvoiceLine, "vatRateBp" | "vatBaseCents">): number`
  - `invoiceAmounts(line: InvoiceLine, rate: AppliedRate | null): InvoiceAmounts`

- [ ] **Step 1 : écrire les tests**
- `it("computes the day total from hundredths of a quantity")` : `{ JOUR, 19.5, 600 }` donne `1170000` ; `{ JOUR, 0.5, 600 }` donne `30000`
- `it("rounds the hourly rate then the hour total to the cent")` : `hourlyRateCents(600)` vaut `8571` ; `{ HEURE, 30.25, 600 }` donne `259273`
- `it.each` de la TVA : taux `null` → `0` ; taux `0` → `0` ; 2 000 sur 1 170 000 → `234000` ; 2 000 avec base 500 000 → `100000`
- `it("leaves the total with tax empty under the VAT exemption")` : `ttcCents` vaut `null` pour un taux `null`, `1170000` pour un taux `0`, `1404000` pour 2 000
- `it("rounds contributions to the euro and keeps the provision to the cent")` : 1 170 000 HT, taux 2 580 et 1 000 → `contributionsCents 301900`, `netAfterContributionsCents 868100`, `taxProvisionCents 117000`, `netCents 751100`
- `it("reports a missing rate instead of zero deductions")` : `rate: null` → `deductions` égal à `{ kind: "rate_missing" }`, `htCents` et `vatCents` calculés

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/invoice-amounts.test.ts`
Expected : FAIL, module absent.

- [ ] **Step 3 : implémenter les signatures ci-dessus.** Au jour, `Math.round(quantity * 100) * dailyRate` ; à l'heure, `Math.round(Math.round(quantity * 100) * hourlyRateCents(dailyRate) / 100)` ; TVA `Math.round((vatBaseCents ?? ht) * vatRateBp / 10000)` ; cotisations `Math.round(ht * contributionRateBp / 1000000) * 100` ; provision `Math.round(ht * taxProvisionRateBp / 10000)`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/comptabilite/invoice-amounts.test.ts`
Expected : PASS.

---

### Task 3 : règles d'une facture et des taux datés

**Files:**
- Create: `src/lib/comptabilite/invoices.ts`, `src/lib/comptabilite/accounting-rates.ts`
- Test: `src/lib/comptabilite/invoices.test.ts`, `src/lib/comptabilite/accounting-rates.test.ts`

**Interfaces:**
- Produces (`invoices.ts`) :
  - `type InvoiceStatus = "PAYEE" | "EN_ATTENTE" | "EN_RETARD"` ; `INVOICE_STATUS_LABELS: Record<InvoiceStatus, string>` ; `INVOICE_UNIT_LABELS: Record<InvoiceUnit, string>` (« Jour », « Heure ») ; `INVOICE_FIELD_LABELS`, un libellé par donnée saisie ou calculée, lu par les colonnes, le détail, le formulaire et le pied du 02 : `number` « N° de facture », `contractor` « Facturé à », `client` « Client final », `month` « Mois », `year` « Année », `status` « Statut », `unit` « Unité », `quantity` « Quantité », `dailyRate` « TJM », `ht` « Total HT », `vatRate` « Taux de TVA », `vatBase` « Base HT soumise à TVA », `vat` « TVA », `ttc` « TTC », `contributionRate` « Taux de cotisations », `contributions` « Cotisations », `netAfterContributions` « Net après cotisations », `taxProvision` « Provision », `net` « Net réel », `issuedOn` « Émission », `dueOn` « Échéance », `paidOn` « Paiement », `notes` « Notes », `file` « PDF »
  - `INVOICE_PAYMENT_TERM_DAYS = 30`
  - `invoiceDueOn(issuedOn: Date): Date` (`addDays` de `date-fns` avec `tz("UTC")`, comme `missionPeriodEnd`)
  - `invoiceStatus(invoice: { issuedOn: Date; paidOn: Date | null }, today: Date): InvoiceStatus`
  - `type InvoiceNumberCheck = { ok: true; rank: number } | { ok: false; code: "number_invalid" | "number_month_mismatch" }`
  - `checkInvoiceNumber(number: string, issuedOn: Date): InvoiceNumberCheck`
  - `invoiceNumberRank(number: string): number | null`
  - `missingInvoiceRanks(ranks: readonly number[]): number[]` (croissants, entre 1 et le plus grand)
  - `interface AmountPair { htCents: number; ttcCents: number }` ; `interface InvoiceTotals { billed: AmountPair; collected: AmountPair; pending: AmountPair }`
  - `invoiceTotals(invoices: readonly { paidOn: Date | null; htCents: number; ttcCents: number | null }[]): InvoiceTotals` (TTC vide compté au HT : ce qui est reçu)
  - `invoiceDefaultsFor(report: { workedDays: number }, phase: { dailyRate: number }): { unit: "JOUR"; quantity: number; dailyRate: number }`
- Produces (`accounting-rates.ts`) :
  - `interface DatedRate { validFrom: Date; contributionRateBp: number; withAcre: boolean; taxProvisionRateBp: number }`
  - `rateAt<T extends DatedRate>(rates: readonly T[], date: Date): T | null`
  - `rateDateOf(invoice: { issuedOn: Date; paidOn: Date | null }): Date` (`paidOn`, à défaut `invoiceDueOn(issuedOn)`)
  - `ACCOUNTING_RATE_FIELD_LABELS` (`validFrom` « À partir du », `contributionRate` « Taux de cotisations », `withAcre` « Réduction », options « Taux plein » et « Réduit par l'ACRE », `taxProvisionRate` « Taux de provision »)

- [ ] **Step 1 : écrire les tests**

`invoices.test.ts` :
- `it("sets the due date thirty days after issue")` : 2027-01-31 → 2027-03-02
- `it.each` du statut, émise le 2027-01-31 : payée le 2027-02-15 → `PAYEE` ; impayée au 2027-03-02 → `EN_ATTENTE` ; impayée au 2027-03-03 → `EN_RETARD`
- `it.each` du numéro, émise le 2027-01-31 : `F202701-1` → `{ ok: true, rank: 1 }` ; `F202702-2` → `number_month_mismatch` ; `INV-2`, `F202701-0`, `F202701-` → `number_invalid`
- `it("lists missing ranks up to the highest one")` : `[1, 2, 4]` → `[3]` ; `[2, 1, 3]` → `[]` ; `[]` → `[]`
- `it("totals billed, collected and pending amounts")` : une payée (HT 1 170 000, TTC 1 404 000), une impayée en franchise (HT 259 273, TTC `null`) → `billed { 1429273, 1663273 }`, `collected { 1170000, 1404000 }`, `pending { 259273, 259273 }`
- `it("defaults an invoice to the report days and the phase rate")` : `{ workedDays: 19.5 }`, `{ dailyRate: 600 }` → `{ unit: "JOUR", quantity: 19.5, dailyRate: 600 }`

`accounting-rates.test.ts` :
- `it("picks the latest rate in force on a date")` : lignes 2027-01-01 (1 290, ACRE) et 2028-01-01 (2 580) ; au 2027-12-31 → la première, au 2028-01-01 → la seconde (borne incluse), au 2026-12-31 → `null`
- `it("applies the rate at payment, else at the due date")` : émise le 2027-12-01 payée le 2028-01-10 → 2028-01-10 ; émise le 2027-11-20 impayée → 2027-12-20

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/invoices.test.ts src/lib/comptabilite/accounting-rates.test.ts`
Expected : FAIL, modules absents.

- [ ] **Step 3 : implémenter les signatures ci-dessus.** `checkInvoiceNumber` lit année et mois en UTC sur `issuedOn`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/comptabilite/invoices.test.ts src/lib/comptabilite/accounting-rates.test.ts`
Expected : PASS.

---

### Task 4 : schémas de saisie

**Files:**
- Modify: `src/lib/schemas/fields.ts`
- Create: `src/lib/schemas/invoice.ts`, `src/lib/schemas/accounting-rate.ts`
- Test: `src/lib/schemas/invoice.test.ts`, `src/lib/schemas/accounting-rate.test.ts`

**Interfaces:**
- Produces (`fields.ts`) : `percentBasisPointsField(message: string)` (pourcentage à deux décimales au plus, virgule ou point, de 0 à 100, rendu en points de base entiers) ; `optionalPercentBasisPointsField(message: string)` (vide → `null`) ; `optionalEuroCentsField(message: string)` (montant positif à deux décimales au plus, rendu en centimes, vide → `null`)
- Produces (`invoice.ts`) :
  - `invoiceCreateSchema` : `activityReportId: activityReportIdSchema`, `number` (trim, requis), `issuedOn: requiredDateField`, `paidOn: optionalDateField`, `unit: z.enum(InvoiceUnit)` avec défaut `JOUR`, `quantity` optionnel (positif, au centième : `Math.round(v * 100) / 100 === v`, jamais `Number.isInteger(v * 100)`, faux pour 8,2), `dailyRate` optionnel (entier de 1 à `POSTGRES_INT_MAX`), `vatRateBp: optionalPercentBasisPointsField`, `vatBaseCents: optionalEuroCentsField`, `notes: notesField` ; `superRefine` : `paidOn` avant `issuedOn` refusé sur `paidOn`, base soumise sans taux positif refusée sur `vatBaseCents`
  - `invoiceUpdateSchema` : mêmes champs sans `activityReportId`, chacun optionnel
  - `type InvoiceCreateInput = z.infer<typeof invoiceCreateSchema>` ; `type InvoiceUpdateInput = z.infer<typeof invoiceUpdateSchema>`
- Produces (`accounting-rate.ts`) : `accountingRateInputSchema` (`validFrom: requiredDateField`, `contributionRateBp: percentBasisPointsField`, `withAcre: z.stringbool()` avec défaut `false`, `taxProvisionRateBp: percentBasisPointsField`) ; `type AccountingRateInput`

- [ ] **Step 1 : écrire les tests**

`invoice.test.ts` :
- `it("parses a quantity in hundredths and refuses a thousandth or zero")` : `"36,25"` → `36.25`, `"8,2"` → `8.2` ; `"19.555"` et `"0"` refusés
- `it("keeps the daily rate an integer")` : `"600"` passe, `"600,5"` refusé
- `it("converts a VAT percentage to basis points")` : `"20"` → `2000`, `"0"` → `0`, vide → `null`, `"100,01"` refusé
- `it("refuses a taxable base without a positive VAT rate")` : `vatBaseCents` `"5000"` avec taux vide → erreur sur `vatBaseCents` ; avec `"20"` → `500000`
- `it("refuses a payment date before the issue date")` : erreur sur `paidOn`

`accounting-rate.test.ts` :
- `it("converts both rates to basis points")` : `"25,8"` → `2580`, `"13"` → `1300`
- `it("requires the start date")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/schemas/invoice.test.ts src/lib/schemas/accounting-rate.test.ts`
Expected : FAIL, modules absents.

- [ ] **Step 3 : implémenter.** Enum importé de `@/generated/prisma/browser` (`.claude/rules/typescript/conventions.md`) ; nombre requis par `z.string().trim().min(1).pipe(z.coerce.number<string>())` (`.claude/rules/zod/schemas.md`), virgule remplacée par un point avant conversion.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/schemas/invoice.test.ts src/lib/schemas/accounting-rate.test.ts`
Expected : PASS.

---

### Task 5 : clé et stockage du PDF

**Files:**
- Create: `src/lib/comptabilite/invoice-files.ts`, `src/server/comptabilite/storage.ts`
- Modify: `src/lib/asset-keys.ts`, `src/server/missions/storage.ts`, `src/server/missions/workstream-deliverables.ts` (appelant direct de `putMissionFile`)
- Test: `src/server/comptabilite/storage.test.ts`, `src/lib/asset-keys.test.ts`, `src/server/missions/storage.test.ts` (existant, appels mis à jour du paramètre `folder`)

**Interfaces:**
- Consumes : `withCheckedStoredFile`, `StoredMissionFile`, `MissionFileError`, `discarderOf` (`src/server/missions/storage.ts`), `checkDeposit` (`src/server/file-proof.ts`)
- Produces :
  - `putMissionFile` et `withCheckedStoredFile` (`src/server/missions/storage.ts`) reçoivent le dossier autorisé en paramètre (`folder: string`) au lieu de `MISSION_FOLDER` en dur, qui refuserait toute clé `freelance/comptabilite/` ; `withStoredMissionFile` et les appelants existants passent `MISSION_FOLDER`
  - `INVOICE_FILE_EXTENSIONS = ["pdf"] as const` ; `type InvoiceFileExtension`
  - `ACCOUNTING_FOLDER = "freelance/comptabilite"` ; `invoiceFileKey(token: string, extension: InvoiceFileExtension): string` → `freelance/comptabilite/factures/<token>.pdf`
  - `checkInvoiceFile(file: File)` (même forme que `checkMissionFile`) ; `withStoredInvoiceFile<T, E extends { code: string }>(file: File, write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>): Promise<DomainResult<T, E | MissionFileError>>` (événement d'orphelin `invoice:orphan_file`) ; `discardInvoiceFile(key: string): Promise<void>`

- [ ] **Step 1 : écrire les tests**

`storage.test.ts` (R2 mocké par `vi.mock("@/lib/r2")`, `src/testing/upload.ts`) :
- `it("accepts a PDF and writes it under the accounting folder")` : `new File([pdfBytes()], "f.pdf")` → `uploadedKeys()` contient une clé qui commence par `freelance/comptabilite/factures/` et finit par `.pdf`
- `it.each` des refus sans écriture : image PNG (`file_type_not_allowed`), fichier vide (`file_empty`), au-delà de `MAX_FILE_BYTES` (`file_too_large`), octets d'image nommés `.pdf` (`file_type_mismatch`) ; `uploadedKeys()` vide
- `it("removes the stored object when the write fails")` : `write` rend `fail` → `deletedKeys()` contient la clé

`asset-keys.test.ts` : `it("guards invoice keys and keeps them valid asset paths")` : `isGuardedAssetKey(invoiceFileKey(token, "pdf"))` vrai, `validateAssetPath` accepte ses segments.

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/comptabilite/storage.test.ts src/lib/asset-keys.test.ts src/server/missions/storage.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur `withCheckedStoredFile` appelé avec `ACCOUNTING_FOLDER`, sans dupliquer son ordre d'effets.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/comptabilite/storage.test.ts src/lib/asset-keys.test.ts src/server/missions/storage.test.ts`
Expected : PASS.

---

### Task 6 : taux de la société

**Files:**
- Create: `src/server/comptabilite/accounting-rates.ts`
- Modify: `src/server/record-version.ts`
- Test: `src/server/comptabilite/accounting-rates.integration.test.ts`

**Interfaces:**
- Consumes : `findPublisherId` (Task 1), `AccountingRateInput` (Task 4), `lockRow`, `checkRowVersion`
- Produces :
  - `type AccountingRateError = { code: "not_found" } | { code: "publisher_not_found" } | { code: "rate_date_taken" } | { code: "stale" }`
  - `createAccountingRate(input: AccountingRateInput): Promise<DomainResult<{ id: AccountingRateId }, Extract<AccountingRateError, { code: "publisher_not_found" | "rate_date_taken" }>>>`
  - `updateAccountingRate(id: AccountingRateId, patch: Partial<AccountingRateInput>, expectedVersion?: string): Promise<DomainResult<{ id: AccountingRateId }, AccountingRateError>>`
  - `deleteAccountingRate(id: AccountingRateId): Promise<DomainResult<true, { code: "not_found" }>>`
  - `AccountingRate` rejoint `LOCKABLE_TABLES`

- [ ] **Step 1 : écrire les tests** (`beforeEach(() => resetDatabase(ACCOUNTING_TEST_TABLES))`) :
- `it("creates a rate on the publisher")` : `seedPublisher()` puis création au 2027-01-01 → la ligne porte l'id de l'éditeur
- `it("refuses a rate without a publisher")` → `publisher_not_found`
- `it("refuses a second rate on the same start date")` → `rate_date_taken`
- `it("refuses an update on a stale version")` → `stale`
- `it("deletes a rate")` puis `not_found` au second appel

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/comptabilite/accounting-rates.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Modification : `lockRow(tx, "AccountingRate", id)` en premier ordre puis `checkRowVersion` ; `P2002` sur `(publisherId, validFrom)` → `rate_date_taken`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/comptabilite/accounting-rates.integration.test.ts`
Expected : PASS.

---

### Task 7 : écritures d'une facture

**Files:**
- Create: `src/server/comptabilite/invoices.ts`
- Modify: `src/server/missions/locks.ts`, `src/server/record-version.ts`
- Test: `src/server/comptabilite/invoices.integration.test.ts`

**Interfaces:**
- Consumes : `lockAcceptedOpportunity`, `readOwnerOpportunityId`, `lockOwnedRow` (`src/server/missions/locks.ts`), `invoiceDefaultsFor`, `checkInvoiceNumber`, `htCents` (Tasks 2-3), `withStoredInvoiceFile`, `discardInvoiceFile` (Task 5), `InvoiceCreateInput`, `InvoiceUpdateInput` (Task 4)
- Produces :
  - `type InvoiceWriteError = { code: "not_found" } | { code: "report_not_found" } | { code: "opportunity_not_accepted" } | { code: "invoice_exists" } | { code: "number_taken" } | { code: "number_invalid" } | { code: "number_month_mismatch" } | { code: "quantity_required" } | { code: "vat_base_exceeds_total" } | { code: "issued_before_month" } | { code: "paid_before_issue" } | { code: "stale" }` (les deux codes de dates se contrôlent sur les valeurs résultantes, avant les `CHECK`)
  - `createInvoice(input: InvoiceCreateInput, file: File | null): Promise<DomainResult<{ id: InvoiceId }, InvoiceWriteError | MissionFileError>>`
  - `updateInvoice(id: InvoiceId, patch: InvoiceUpdateInput, file: File | null, expectedVersion?: string): Promise<DomainResult<{ id: InvoiceId; file: StoredFileChange | null }, InvoiceWriteError | MissionFileError>>` (`file` nul sans dépôt, `StoredFileChange` exigeant une clé)
  - `deleteInvoice(id: InvoiceId): Promise<DomainResult<{ removedFile: string | null }, { code: "not_found" }>>`
  - `Invoice` rejoint `LOCKABLE_TABLES` et `OWNER_READS`

- [ ] **Step 1 : écrire les tests** (`seedClientMission`, `seedMissionPhase`, `seedActivityReport`, R2 mocké) :
- `it("creates an invoice from a report with its defaults")` : CRA de 19,5 jours, phase à 600 de Globex → `quantity 19.5`, `dailyRate 600`, `contractorId` de Globex, `month` et `phaseId` du CRA
- `it.each` des refus de création, rien en base ni sur R2 : CRA inconnu (`report_not_found`), opportunité repassée hors `ACCEPTEE` (`opportunity_not_accepted`), CRA déjà facturé (`invoice_exists`), numéro pris (`number_taken`), `F202702-2` émise en janvier (`number_month_mismatch`), CRA à 0 jour sans quantité et unité `HEURE` sans quantité (`quantity_required`), base soumise au-delà du HT (`vat_base_exceeds_total`), émise avant le mois de prestation (`issued_before_month`)
- `it("refuses moving the issue date to another month")` : `issuedOn` passée au 2027-02-01 sans changer `F202701-1` → `number_month_mismatch`
- `it("updates a paid invoice and refuses a stale version")`
- `it("refuses a payment date before the stored issue date")` : patch de `paidOn` seul, antérieur à l'`issuedOn` stocké → `paid_before_issue`
- `it("keeps its contractor when the phase contractor changes")` : `updateMissionPhase` vers Acme → la facture garde Globex
- `it("replaces the PDF and removes the previous object")`
- `it("removes the stored PDF when the transaction fails")` : PDF joint à une création qui rend `number_taken` → `deletedKeys()` contient la clé déposée
- `it("keeps the invoice when its report is deleted")` : `deleteActivityReport` puis lecture de la facture
- `it("deletes the invoice and its PDF")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/comptabilite/invoices.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Création : contrôle du numéro avant toute transaction, puis `withStoredInvoiceFile` si un fichier est joint, puis `readOwnerOpportunityId("ActivityReport", …)` hors transaction (`report_not_found`), puis transaction : `lockAcceptedOpportunity` en premier ordre, relecture du CRA, valeurs par défaut aux champs absents, `quantity_required` si la quantité résultante est nulle ou l'unité `HEURE` sans quantité saisie, `vat_base_exceeds_total` par `htCents`, `issued_before_month` face au mois du CRA, puis `create` ; `P2002` sur `number` → `number_taken`, sur `(opportunityId, month)` → `invoice_exists` (par `violatedConstraint`, `src/lib/server-utils.ts`). Modification : `readOwnerOpportunityId("Invoice", id)`, `lockOwnedRow` en premier ordre, `checkRowVersion`, contrôles revus sur les valeurs résultantes (`issued_before_month`, `paid_before_issue` compris) ; ancien PDF supprimé après le commit. Suppression : transaction puis `discardInvoiceFile`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/comptabilite/invoices.integration.test.ts`
Expected : PASS.

---

### Task 8 : gardes sur la phase, l'opportunité et les assets

**Files:**
- Modify: `src/server/missions/mission-data.ts`, `src/server/missions/phases.ts`
- Modify: `src/server/crm/companies.ts`, `src/server/queries/companies.ts`, `src/lib/crm/companies.ts`, `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/server/mcp/crm/delete-refusals.ts`
- Modify: `src/server/actions/mission-phases.ts`, `src/components/features/admin/missions/DeletePhaseDialog.tsx`
- Modify: `src/server/mcp/missions/entities/phase.ts`
- Modify: `src/server/queries/assets.ts`, `src/server/actions/assets.ts`
- Test: `src/server/missions/phases.integration.test.ts`, `src/server/crm/opportunities.integration.test.ts`, `src/server/crm/companies.integration.test.ts`, `src/server/actions/assets.test.ts`, `src/server/actions/mission-phases.test.ts`, `src/server/mcp/missions/tools.integration.test.ts`

**Interfaces:**
- Produces : `MissionPhaseError` gagne `{ code: "has_invoices" }` ; `deleteMissionPhase` rend `Extract<MissionPhaseError, { code: "not_found" | "has_activity_reports" | "has_invoices" }>` ; `DeleteState<"has_activity_reports" | "has_invoices">` ; `hasMissionData` compte `invoices` ; `loadAssetReferences()` porte `invoiceKeys: ReadonlySet<string>` et un libellé d'usage « Facture » ; `CompanyCauses` et le refus `company_in_use` gagnent `invoices` (numéros des factures dont l'entreprise est le cocontractant), lus par `findCompanyDeletionFacts` et nommés par l'admin et par le MCP comme `phases`
- Texte du refus dans `DeletePhaseDialog` : « Des factures sont rattachées à cette phase. »

- [ ] **Step 1 : écrire les tests**
- `phases.integration.test.ts` : `it("refuses deleting a phase that carries an invoice")` → `has_invoices`, même quand la phase porte aussi un CRA
- `companies.integration.test.ts` : `it("refuses deleting a company that is still the contractor of an invoice")` : cocontractant de la phase changé après la facture → `company_in_use`, `invoices` contient `F202701-1`
- `mission-phases.test.ts` : `it("maps an invoiced phase to its own refusal")` → `message` vaut `has_invoices` ; `tools.integration.test.ts` des missions : `it("names the invoices when a phase cannot be deleted")` → le message cite les factures, pas les CRA
- `opportunities.integration.test.ts` : `it("refuses leaving accepted or deleting with an invoice")` → `has_mission_data`
- `assets.test.ts` : `it("refuses deleting a key referenced by an invoice")` → `asset_in_use`, `usedBy` contient « Facture »

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/missions/phases.integration.test.ts src/server/crm/opportunities.integration.test.ts src/server/crm/companies.integration.test.ts src/server/actions/assets.test.ts src/server/actions/mission-phases.test.ts src/server/mcp/missions/tools.integration.test.ts`
Expected : FAIL sur les nouveaux cas.

- [ ] **Step 3 : implémenter.** `deleteMissionPhase`, sur un `P2003`, compte les factures de la phase : au moins une → `has_invoices`, sinon `has_activity_reports` (le nom de la contrainte levée suit l'ordre des triggers, pas la règle : il ne se lit pas) ; `deleteCompany` lit et rend la cause `invoices` avec les autres ; le commentaire existant qui dit que seuls les CRA référencent une phase est corrigé. Aucun type n'exige le nouveau code : `refuse` de l'action et `errorMessage` de l'entité MCP rendent un message constant sur les CRA et `denials` du dialogue est partiel. Les trois s'écrivent par code : l'action rend le code reçu, `DeletePhaseDialog` ajoute `has_invoices` à `denials`, l'entité MCP rend pour `has_invoices` « This phase still has invoices. Delete them first in the admin, then call the tool again. ».

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/missions/phases.integration.test.ts src/server/crm/opportunities.integration.test.ts src/server/crm/companies.integration.test.ts src/server/actions/assets.test.ts src/server/actions/mission-phases.test.ts src/server/mcp/missions/tools.integration.test.ts`
Expected : PASS. Puis `just typecheck` vert.

---

### Task 9 : lectures de la comptabilité

**Files:**
- Create: `src/server/queries/comptabilite.ts`
- Test: `src/server/queries/comptabilite.integration.test.ts`

**Interfaces:**
- Consumes : `invoiceAmounts`, `invoiceStatus`, `invoiceDueOn`, `invoiceNumberRank`, `missingInvoiceRanks`, `rateAt`, `rateDateOf`, `missionClientIdOf`, `zonedToday`, `recordVersion`
- Produces :
  - `interface AdminInvoice { id: InvoiceId; version: string; opportunityId: OpportunityId; phaseId: MissionPhaseId; phaseLabel: string; month: Date; number: string; rank: number | null; issuedOn: Date; dueOn: Date; paidOn: Date | null; status: InvoiceStatus; unit: InvoiceUnit; quantity: number; dailyRate: number; vatRateBp: number | null; vatBaseCents: number | null; amounts: InvoiceAmounts; appliedRate: { validFrom: Date; withAcre: boolean; contributionRateBp: number; taxProvisionRateBp: number } | null; contractor: CompanyRef; client: CompanyRef | null; notes: string | null; file: { fileKey: string; fileName: string; size: number } | null }`
  - `CompanyRef` : celui de `src/server/queries/company-ref.ts` (`companyRefSelect`, logo compris), que `CompanyLink` attend
  - `findInvoicesForAdmin(now: Date): Promise<{ invoices: AdminInvoice[]; missingRanks: number[] }>` (tri par rang décroissant, à défaut par `issuedOn`)
  - `interface AdminAccountingRate { id: AccountingRateId; version: string; validFrom: Date; contributionRateBp: number; withAcre: boolean; taxProvisionRateBp: number }`
  - `findAccountingRatesForAdmin(): Promise<AdminAccountingRate[]>` (`validFrom` croissant)

- [ ] **Step 1 : écrire les tests**
- `it("reads invoices with their amounts, status and parties")` : scénario 1 du spec → `amounts.htCents 1170000`, `vatCents 234000`, `ttcCents 1404000`, `deductions` calculées (`301900`, `868100`, `117000`, `751100`), `dueOn` 2027-03-02, `contractor` Globex, `client` Acme
- `it("applies the rate in force at payment")` : scénario 7 du spec → `appliedRate.validFrom` 2028-01-01 pour la facture payée en 2028, 2027-01-01 avec `withAcre` pour l'impayée
- `it("reports a missing rate for an invoice applied before the first rate")` → `deductions.kind` vaut `rate_missing`, `appliedRate` vaut `null`
- `it("lists missing ranks")` : rangs 1, 2 et 4 → `missingRanks` `[3]`
- `it("reads the publisher rates in start order")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/queries/comptabilite.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** en `server-only`, sans cache, `select` explicite, ids parsés en brandés, `today = zonedToday(now)`, taux lus une fois puis appliqués en mémoire.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/queries/comptabilite.integration.test.ts`
Expected : PASS.

---

### Task 10 : Server Actions

**Files:**
- Modify: `src/lib/admin/routes.ts`
- Create: `src/server/actions/_support/accounting-caches.ts`
- Create: `src/server/actions/invoices.ts`, `src/server/actions/invoices.types.ts`, `src/server/actions/accounting-rates.ts`, `src/server/actions/accounting-rates.types.ts`
- Test: `src/server/actions/invoices.test.ts`

**Interfaces:**
- Consumes : `saveEntity`, `deleteEntity` (`src/server/actions/_support/shared.ts`), services des Tasks 6-7, schémas de la Task 4
- Produces :
  - `ADMIN_BILLING_PATH = "/admin/facturation"`
  - `invalidateAccountingCaches(): void` (`revalidatePath(ADMIN_BILLING_PATH)` et `revalidatePath(ADMIN_MISSIONS_PATH, "layout")`)
  - `createInvoiceAction(prev: InvoiceFormState, formData: FormData): Promise<InvoiceFormState>`, `updateInvoiceAction(prev: InvoiceFormState, formData: FormData): Promise<InvoiceFormState>` (id et `version` dans le `FormData`, PDF au champ `file`), `deleteInvoiceAction(id: string): Promise<DeleteState<never>>`
  - `createAccountingRateAction`, `updateAccountingRateAction`, `deleteAccountingRateAction` (mêmes formes)
  - `InvoiceFormState`, `AccountingRateFormState` dans les `.types.ts`, chaque code d'erreur du domaine rendu sur son champ (`number_*` sur `number`, `invoice_exists` et `report_not_found` sur `activityReportId`, `quantity_required` sur `quantity`, `vat_base_exceeds_total` sur `vatBaseCents`, `issued_before_month` sur `issuedOn`, `paid_before_issue` sur `paidOn`, `rate_date_taken` sur `validFrom`, `file_*` sur `file`)

- [ ] **Step 1 : écrire les tests** (`invoices.test.ts`, Prisma mocké par `src/testing/prisma-mock.ts`, R2 mocké) :
- `it("refuses without a session before any read")` : `getCurrentUser` rejette → aucun appel à `prisma`
- `it("refuses a deposit without calling R2")` : image `.png`, fichier vide, octets incohérents → erreur sur `file`, `adminR2.send` jamais appelé
- `it("maps a taken number to the number field")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/actions/invoices.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur `saveEntity` et `deleteEntity` (forme de `src/server/actions/mission-phases.ts`), `onDomainError` exhaustif par `assertNever`, logs `invoice:created`, `invoice:updated`, `invoice:deleted`, `accounting_rate:*`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/actions/invoices.test.ts`
Expected : PASS. Puis `just typecheck` et `just lint-code` verts.

---

### Task 11 : docs

**Files:**
- Modify: `docs/ARCHITECTURE.md`, `docs/PRODUCTION.md`, `docs/registre-traitements.md`

- [ ] **Step 1 : `docs/ARCHITECTURE.md`** (skill `architecture-doc`) : domaine `comptabilite` dans la structure du code (`src/lib/comptabilite/`, `src/server/comptabilite/`) et dossier `freelance/comptabilite/` dans le contenu de `portfolio-admin`.

- [ ] **Step 2 : `docs/PRODUCTION.md`** (skill `production-doc`) : PDF de facture (extension `pdf`, plafond `MAX_FILE_BYTES`) à côté des pièces de mission ; Logging, anti-patterns : jamais un montant ni un taux dans un log.

- [ ] **Step 3 : `docs/registre-traitements.md`** : Traitement 7, données de facturation des cocontractants (numéro, dates d'émission et de paiement, montants), conservation de 10 ans existante pour les pièces qui justifient une facture.

- [ ] **Step 4 : vérifier** que chaque fait n'est écrit qu'à un endroit (renvoi plutôt que recopie) et que rien de réel n'y figure.
