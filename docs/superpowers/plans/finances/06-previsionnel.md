# Prévisionnel, produit, encaissé, projection et scénarios : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** comparer mois par mois le chiffre d'affaires produit et encaissé, projeter les mois à venir depuis les phases de mission, mesurer l'encaissé contre le plafond de la micro-entreprise et chiffrer des scénarios pour l'année suivante.

**Architecture:** deux modèles nouveaux dans le schema `finances` (`ForecastAdjustment`, `ForecastScenario`) et un champ ajouté aux taux datés de la comptabilité (`AccountingRate.microCeilingCents`). Tout le reste se lit : factures, CRA à facturer, taux, phases de mission. Les lignes d'une année, la projection, l'attendu et les scénarios sont des fonctions pures de `src/lib/finances/` ; le serveur calcule chaque année offerte au sélecteur, l'écran client choisit laquelle montrer.

**Tech Stack:** Prisma 7 + PostgreSQL 18, Zod 4, Next.js 16 (Server Actions), React 19, shadcn/ui, recharts par `components/ui/chart.tsx`, Vitest 5, serveur MCP du projet (domaine `comptabilite`).

**Spec:** `docs/superpowers/specs/finances/06-previsionnel-design.md`

## Global Constraints

- Prérequis sur la branche avant la première tâche : `finances/02` implémenté (schema `finances`). Absent : s'arrêter et le dire
- Montants en centimes ; `dailyRate` en euros entiers ; `days` et `daysPerWeek` par demi-journées ; mois en `@db.Date` au premier jour, minuit UTC
- CRA à facturer : ceux de `isReportToInvoice` (`src/lib/comptabilite/invoices.ts`), rien d'autre
- Missions projetées : celles de `MISSION_OPPORTUNITY_WHERE`, phases signées ou non
- Jours d'une phase dans un mois = `soldDays × jours du lundi au vendredi du mois couverts ÷ jours du lundi au vendredi de la phase`, arrondis par `Math.round(x × 2) / 2` ; produit = jours × `dailyRate × 100` ; aucun jour du lundi au vendredi ou `soldDays` nul : rien
- Mois ajustable : année du jour, mois `>=` mois du jour, sans facture ni CRA à facturer
- État, dans cet ordre : `EN_ATTENTE`, `A_FACTURER`, `PROJETE`, `ENCAISSE`, aucun ; libellés « En attente », « À facturer », « Projeté », « Encaissé » ; glyphes `Clock` warning, `CircleDot` muted, `CircleDashed` info, `CircleCheck` success, par `tintedIcons`
- Attendu, année du jour seulement : facture émise non payée au mois de `dueOn`, au mois du jour si `dueOn` est passé ; CRA à facturer et part projetée au mois suivant le travail, au mois du jour si ce mois est passé ; hors de l'année : non compté
- Plafond d'une année = dernier `microCeilingCents` non nul parmi les taux de `validFrom <= 31 décembre` de l'année, sinon `null` ; ton : `> 0,9` warning, `> 1` destructive, sinon success
- Scénario : jours = `Math.round((workingDays − leaveDays) × daysPerWeek / 5 × 2) / 2` ; CA = jours × TJM ; cotisations = `Math.round(CA en euros × contributionRateBp / 10000)` ; impôt = `Math.round(CA en euros × taxProvisionRateBp / 10000)` ; taux = `rateAt(taux, 1er janvier de l'année suivante)`
- Une facture à l'heure compte `Math.round(heures / 7 × 2) / 2` jours
- `AccountingRate.microCeilingCents` : `Int?`, sans défaut (des scripts de la recette insèrent des taux en SQL sans cette colonne)
- Libellés : « Mois », « État », « Clients », « Factures liées », « Jours », « CA produit », « CA encaissé », « Cotisations et impôt », « Net » ; ajustement : « Jours facturés », « TJM », « Notes » ; scénario : « Nom », « Jours par semaine », « TJM », « Jours ouvrés », « Jours de congés », « Notes » ; taux : « Plafond micro »
- Logs `forecast:adjustment_saved`, `forecast:adjustment_deleted`, `forecast:scenario_created`, `forecast:scenario_updated`, `forecast:scenario_deleted` et leurs `*_failed` : ids et mois seulement
- Rules, fiche de connaissance et recette `/verify` : modifiées en suivant `Skill[rules-doc]`, `Skill[knowledge-doc]`, `Skill[verify-creator]`
- Tests : AAA, noms en anglais, données fictives (Acme, Globex) ; `just vitest <fichier>` et `just typecheck`. Depuis un worktree, jamais `just db` ni `docker compose`
- Aucun `git commit` pendant l'exécution

## Review Focus

- **Deux missions le même mois** : la facture de l'une ne supprime pas la projection de l'autre. Test en Task 3
- **Facture en retard pendant le mois du jour** : l'encaissé réel reste affiché, l'attendu s'ajoute dessous, le pied et la courbe comptent les deux. Tests en Tasks 3 et 6
- **Facture encaissée sans taux** : ses retenues manquent, le net n'est pas gonflé en silence. Test en Task 3
- **Taux inséré sans plafond** : la colonne nullable n'empêche aucune écriture existante, l'indicateur reste vide. Tests en Tasks 1 et 2
- **Premier janvier** : l'écran s'ouvre sur la nouvelle année même sans facture, les scénarios se lisent pour l'année d'après. Tests en Tasks 3 et 4

---

### Task 1 : plafond micro saisi avec les taux

**Files:**
- Modify: `prisma/schema.prisma`, `src/lib/comptabilite/accounting-rates.ts`, `src/lib/schemas/accounting-rate.ts`, `src/server/comptabilite/accounting-rates.ts`, `src/server/queries/comptabilite.ts`, `src/server/actions/accounting-rates.ts`, `src/server/actions/accounting-rates.types.ts`, `src/components/features/admin/companies/AccountingRatesCard.tsx`, `src/components/features/admin/companies/AccountingRateFormDialog.tsx`, `src/server/mcp/comptabilite/entities/accounting-rate.ts`, `src/server/mcp/comptabilite/views.ts`, `src/server/mcp/comptabilite/tools-list.snapshot.json`, `src/testing/prisma.ts`, `prisma/seed.ts`, `.claude/skills/verify/scripts/facturation.mjs`
- Create: `prisma/migrations/<horodatage>_accounting_rate_micro_ceiling/migration.sql`
- Modify: `docs/knowledges/fiscalite-micro-entreprise.md` (ligne des plafonds complétée : 77 700 € de 2023 à 2025, prorata l'année de début d'activité, source du spec)
- Test: `src/lib/schemas/accounting-rate.test.ts`, `src/lib/comptabilite/accounting-rates.test.ts`, `src/components/features/admin/companies/AccountingRatesCard.test.tsx`, `src/server/comptabilite/accounting-rates.integration.test.ts`, `src/server/queries/comptabilite.integration.test.ts`, `src/server/mcp/comptabilite/tools.integration.test.ts` (ajouts)

**Interfaces:**
- Produces : `AccountingRate.microCeilingCents Int?` ; `interface RateWithCeiling extends DatedRate { microCeilingCents: number | null }` (`src/lib/comptabilite/accounting-rates.ts`), que rendent `readPublisherRates` et `AdminAccountingRate` ; `DatedRate` garde ses quatre champs, `toAppliedRate` et `AdminInvoice.appliedRate` ne portant pas le plafond ; `ACCOUNTING_RATE_FIELD_LABELS.microCeiling = "Plafond micro"` ; champ de formulaire et champ MCP `microCeiling` en euros entiers, vidé par un champ vide ou par `null` ; `microCeiling` sort de `accountingRateView` seul, jamais de `rateValuesView`, que la vue d'une facture emploie aussi

- [ ] **Step 1 : écrire les tests**
- `it("stores and reads back a micro ceiling with a rate")` : 83 600 € → 8360000
- `it("accepts a rate without a ceiling")` ; `it("clears a ceiling")` : formulaire vide, puis `null` par `comptabilite_update`
- `it("rejects a ceiling that is not positive")` → `checkViolation("AccountingRate_microCeilingCents_check")`
- `it("accepts a rate inserted without the column")` : `INSERT` SQL sans `microCeilingCents`
- plafond sous la date d'effet dans la carte des taux, rien sans valeur
- instantané `tools/list` du domaine `comptabilite`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/schemas/accounting-rate.test.ts src/lib/comptabilite/accounting-rates.test.ts src/components/features/admin/companies/AccountingRatesCard.test.tsx src/server/comptabilite/accounting-rates.integration.test.ts src/server/mcp/comptabilite`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `pnpm prisma migrate dev --create-only --name accounting_rate_micro_ceiling`, colonne nullable sans défaut, `CHECK ("microCeilingCents" IS NULL OR "microCeilingCents" > 0)` écrit à la main, `pnpm prisma migrate deploy`, `pnpm prisma generate`. Prisma qui propose de réinitialiser la base : refuser et s'arrêter. Seed : 83 600 € sur le taux de 2026. Fiche de connaissance : plafond du régime, années, source et date de relevé du spec. Scénario `facturation.mjs` : le champ du formulaire des taux.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, plus `src/server/queries/comptabilite.integration.test.ts`. Expected : PASS. Puis `just typecheck`.

- [ ] **Step 5 : toolkit.** Reporté au plan `07`, qui crée la branche du toolkit et y écrit les deux playbooks.

---

### Task 2 : modèles du prévisionnel, plafond d'une année et scénarios

**Files:**
- Modify: `prisma/schema.prisma`, `src/lib/ids.ts`, `src/server/record-version.ts`, `src/testing/test-tables.ts`, `src/testing/prisma.ts`, `src/testing/finances.ts`
- Create: `prisma/migrations/<horodatage>_forecast/migration.sql`, `src/lib/finances/micro-ceiling.ts`, `src/lib/finances/scenarios.ts`
- Test: `src/server/finances/schema.integration.test.ts` (ajouts), `src/lib/finances/micro-ceiling.test.ts`, `src/lib/finances/scenarios.test.ts`

**Interfaces:**
- Produces (Prisma, `@@schema("finances")`) : `ForecastAdjustment { id uuid(7), month @db.Date @unique, days Float, dailyRate Int, notes String?, createdAt, updatedAt }`, `ForecastScenario { id, name, daysPerWeek Float, dailyRate Int, workingDays Int @default(218), leaveDays Int @default(25), notes String?, createdAt, updatedAt }`
- Produces : `forecastScenarioIdSchema`, `type ForecastScenarioId` ; `ForecastScenario` dans `LOCKABLE_TABLES` ; les deux tables dans `TABLE_SCHEMAS` et `FINANCE_TEST_TABLES` ; `seedForecastScenario`, `seedForecastAdjustment`
- Produces : `microCeilingCents(rates: readonly RateWithCeiling[], year: number): number | null` ; `ceilingShare(cents: number, ceilingCents: number | null): { share: number; tone: "success" | "warning" | "destructive" } | null`
- Produces : `interface ScenarioLine { daysPerWeek: number; dailyRate: number; workingDays: number; leaveDays: number }` ; `scenarioFigures(scenario, rates, today): { year: number; days: number; revenueCents: number; contributionsCents: number | null; taxCents: number | null; netCents: number | null; monthlyNetCents: number | null; ceiling: ReturnType<typeof ceilingShare> }`

- [ ] **Step 1 : écrire les tests**
- Schéma : `it("keeps one adjustment per month")` → `P2002` ; `it("rejects quarter days and non-positive rates")` ; `it("bounds days per week and leave days")`
- `microCeilingCents` : taux du 2026-01-01 à 8360000 → 2027 : 8360000 ; taux plus récent au plafond vide ignoré ; 2025, antérieure au premier plafond → `null` ; aucun taux → `null`
- `ceilingShare` : 60 300 € sur 83 600 € → 0,72, `success` ; 0,91 → `warning` ; 1,01 → `destructive` ; plafond `null` → `null`
- `scenarioFigures`, lecture au 2027-03-15, taux 2500 et 200 bp : 3 jours par semaine à 600 € → année 2028, 116 jours, 6960000, 1740000, 139200, 5080800, 423400 par mois, part 0,83 ; 2,5 jours par semaine → 96,5 jours ; 5 jours à 600 € → part au-dessus de 1 ; taux daté du 2028-07-01 ignoré ; aucun taux en vigueur → cotisations, impôt et net `null`
- `it("reads scenarios for the year after next once the year turns")` : lecture au 2028-01-01 → année 2029

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/finances/schema.integration.test.ts src/lib/finances/micro-ceiling.test.ts src/lib/finances/scenarios.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `CHECK` écrits à la main : `"days" >= 0 AND "days" * 2 = floor("days" * 2)`, `"dailyRate" > 0`, `"daysPerWeek" BETWEEN 0.5 AND 5 AND "daysPerWeek" * 2 = floor("daysPerWeek" * 2)`, `"workingDays" > 0`, `"leaveDays" BETWEEN 0 AND "workingDays"`. Prisma qui propose de réinitialiser la base : refuser et s'arrêter.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 3 : lignes d'une année, projection et attendu

**Files:**
- Create: `src/lib/finances/forecast.ts`, `src/lib/finances/forecast-views.ts`
- Test: `src/lib/finances/forecast.test.ts`, `src/lib/finances/forecast-views.test.ts`

**Interfaces:**
- Consumes : `AdminInvoice`, `AdminReportToInvoice` (`src/server/queries/comptabilite.ts`), `RateWithCeiling`, Task 2
- Produces :
  - `interface ForecastPhase { missionId: OpportunityId; client: CompanyRef | null; startDate: Date; endDate: Date; dailyRate: number; soldDays: number }`
  - `interface ForecastInput { invoices: readonly AdminInvoice[]; reports: readonly AdminReportToInvoice[]; phases: readonly ForecastPhase[]; adjustments: readonly { month: Date; days: number; dailyRate: number; notes: string | null }[]; rates: readonly RateWithCeiling[] }`
  - `type ForecastState = "EN_ATTENTE" | "A_FACTURER" | "PROJETE" | "ENCAISSE"`
  - `interface ForecastMonth { month: Date; state: ForecastState | null; clients: readonly CompanyRef[]; invoices: readonly { id; number }[]; paidInvoices: readonly { id; number }[]; days: number; realCents: number; projectedCents: number; producedCents: number; collectedCents: number; expectedCents: number; deductionsCents: number; netCents: number; partial: boolean; adjustable: boolean; adjusted: boolean; suggestion: { days: number; dailyRate: number } | null }`
  - `weekdaysBetween(from: Date, to: Date): number`
  - `projectedDays(phase: ForecastPhase, month: Date): number`
  - `forecastYear(input, year: number, today: Date): readonly ForecastMonth[]` (toujours douze éléments)
  - `forecastYears(input, today): readonly number[]` (année du jour, plus chaque année de `month` ou de `paidOn` d'une facture, décroissantes)
  - `forecastIndicators(months, ceilingCents): { collectedCents; paidCount; producedCents; projectedCents; netCents; partial: boolean; ceiling: ReturnType<typeof ceilingShare>; expectedTotalCents: number }`
  - `cumulative(months): readonly { month: Date; producedCents: number; collectedCents: number }[]` (encaissé et attendu additionnés)
  - dans `forecast-views.ts` : `FORECAST_STATE_LABELS`, `FORECAST_STATE_ICONS`, `forecastFooter(months)`, `yearLabel(year, today)` (« 2027, année en cours »)

- [ ] **Step 1 : écrire les tests**, lecture au 2027-03-15, situation de départ du spec
- `it("counts weekdays of the first half of 2027")` → 129 ; janvier à juin : 21, 20, 23, 22, 21, 22
- `it("projects March to June from the phase")` → 18, 17, 16,5, 17 jours ; 1080000, 1020000, 990000, 1020000
- `it("rounds an exact half up")` : 16,25 → 16,5 ; `it("projects nothing from a weekend-only phase or without sold days")`
- `it("projects a partly covered month")` : phase finissant le 15 du mois
- `it("projects an unsigned phase")`
- `it("keeps projecting a mission when another one is invoiced that month")`
- `it("ignores a draft report of the current month")` : mois projeté en entier
- `it("never projects a past month or another year")`
- `it("reads the starting year")` : janvier `ENCAISSE`, 1020000 de produit, 0 d'encaissé ; février `EN_ATTENTE`, 900000 de produit, 1020000 d'encaissé, 275400 de retenues, 744600 de net ; avril 1980000 d'attendu ; juillet à décembre sans état, `adjustable` vrai
- `it("orders the states")` : facture en attente avant CRA à facturer avant part projetée avant tout payé
- `it("leaves out the deductions of an invoice without a rate")` : `partial` vrai, net sans cette facture
- `it("turns an hourly invoice into days")` : 21 heures → 3 jours
- Ajustement : `it("replaces the projected part")` (avril à 12 jours et 650 € → 780000, attendu en mai) ; `it("applies to a month no phase covers")` ; `it("cancels a projection with zero days")` (aucun état) ; `it("is ignored once the month is invoiced")` ; `suggestion` = jours projetés et TJM de la phase qui en porte le plus
- Attendu : `it("expects an overdue invoice this month")` ; `it("expects an old report to invoice this month")` ; `it("drops what falls next year")` (décembre projeté) ; `it("keeps collected and expected apart on the current month")` ; `it("expects nothing on a past year")`
- `forecastYears` : année du jour sans aucune facture ; facture travaillée en 2026 et payée en 2027 → les deux années
- `forecastIndicators` : 6030000 de produit dont 4110000 projetés, 1020000 d'encaissé, part 0,72 ; `it("opens on the new year on January 1st")` : lecture au 2028-01-01, douze lignes pour 2028

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/forecast.test.ts src/lib/finances/forecast-views.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** en fonctions pures, calculs en UTC.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS.

---

### Task 4 : schémas de saisie, écritures, actions et lecture réunie

**Files:**
- Create: `src/lib/schemas/forecast.ts`, `src/server/finances/forecast.ts`, `src/server/actions/forecast.ts`, `src/server/actions/forecast.types.ts`, `src/server/queries/forecast.ts`
- Modify: `src/server/queries/comptabilite.ts`, `src/server/queries/missions.ts`
- Test: `src/lib/schemas/forecast.test.ts`, `src/server/finances/forecast.integration.test.ts`, `src/server/actions/forecast.test.ts`, `src/server/queries/forecast.integration.test.ts`, `src/server/queries/missions.integration.test.ts` (ajout)

**Interfaces:**
- Consumes : Tasks 2 et 3 ; `findInvoicesForAdmin`, `findAccountingRatesForAdmin`, `isReportToInvoice` ; `MISSION_OPPORTUNITY_WHERE`
- Produces :
  - `forecastAdjustmentSchema` (`days`, `dailyRate`, `notes`), `forecastScenarioSchema`
  - `reportsToInvoiceOf(rows, today): readonly AdminReportToInvoice[]`, fonction pure extraite de `findBillingDataForAdmin`, qui garde sa lecture unique `readUninvoicedReports()` ; `findReportsToInvoiceForAdmin(now: Date): Promise<readonly AdminReportToInvoice[]>` lit puis l'applique, pour le prévisionnel
  - `findForecastPhasesForAdmin(): Promise<readonly ForecastPhase[]>` (`src/server/queries/missions.ts`)
  - `type ForecastWriteError = { code: "not_found" } | { code: "stale" } | { code: "month_not_adjustable" }`
  - `saveForecastAdjustment(month: Date, input, today: Date)`, `deleteForecastAdjustment(month: Date)`, `createForecastScenario`, `updateForecastScenario(id, input, expectedVersion?: string)`, `deleteForecastScenario`, en `DomainResult`, et leurs actions suffixées `Action`
  - `findForecastForAdmin(now: Date): Promise<{ years: readonly { year: number; months: readonly ForecastMonth[]; indicators; cumulative }[]; scenarios: readonly (AdminForecastScenario & { figures })[] }>`

- [ ] **Step 1 : écrire les tests**
- Schéma : `it("accepts half days")` ; `it("rejects a quarter day")` ; `it("rejects more leave days than working days")`
- Domaine : `it("writes, replaces then deletes an adjustment")` ; `it("refuses a past month, another year or an invoiced month")` → `month_not_adjustable` ; `it("creates, updates and deletes a scenario")` ; `it("refuses a stale scenario")`
- Actions : `it("refuses without a session before any read")` pour chacune ; `it("puts a domain refusal on its field")`
- Lectures : `it("lists the phases of every accepted freelance mission with their client")`, phase non signée comprise ; `it("returns the reports to invoice unchanged")` pour `findBillingDataForAdmin`
- `findForecastForAdmin` : scénarios 1 à 4 du spec depuis une mission, ses factures et ses taux semés ; `it("shows a past year without projection")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/schemas/forecast.test.ts src/server/finances/forecast.integration.test.ts src/server/actions/forecast.test.ts src/server/queries/forecast.integration.test.ts src/server/queries/missions.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `saveForecastAdjustment` par `upsert` sur `month` après avoir relu, dans la transaction, que le mois est ajustable. Lectures en parallèle (`Promise.all`), sans `cache()`. Message : « Ce mois ne s'ajuste plus. »

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, plus `just vitest src/server/queries/comptabilite.integration.test.ts`. Expected : PASS. Puis `just typecheck`.

---

### Task 5 : écran Prévisionnel

**Files:**
- Modify: `src/lib/admin/routes.ts`, `src/config/admin-nav-items.ts`
- Create: `src/app/admin/(protected)/previsionnel/page.tsx`, `loading.tsx`, `src/components/features/admin/finances/previsionnel/` (`ForecastPage.tsx`, `ForecastTable.tsx`, `forecast-columns.tsx`, `forecast-table-widths.ts`, `month-detail.tsx`, `ForecastIndicators.tsx`, `CumulativeChart.tsx`, `AdjustmentFormDialog.tsx`, `ScenarioCards.tsx`, `ScenarioFormDialog.tsx`, `DeleteScenarioDialog.tsx`)
- Test: `src/config/admin-nav-items.test.ts` (ajout)

**Interfaces:**
- Consumes : Tasks 2 à 4 ; `AdminPageShell`, `PeriodSelect`, `FactGrid`, `FactCard`, `Card`, `Chart`, `DataTable`, `TitleCell`, `StackedCell`, `BadgeList`, `LinkedInvoices`, `CompanyLink`, `Tooltip`, `DetailDialog`, `FormDialog`, `ConfirmDeleteDialog`, `Separator`
- Produces : `ADMIN_FORECAST_PATH = "/admin/previsionnel"` ; l'entrée « Prévisionnel » existante reçoit son `href` ; la courbe et sa légende viennent d'`AreaTrendChart`

- [ ] **Step 1 : écrire le test** `it("links Prévisionnel in Finances")`.

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/config/admin-nav-items.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter**, maquette ouverte sur `isPrevisionnel`, `projection-form`, `scenario-form`, la vue détail d'un mois et `delete-scenario`.
- `page.tsx` : `getCurrentUser()`, `findForecastForAdmin(new Date())`, puis `<ForecastPage />`, composant client qui tient l'année choisie et rend `AdminPageShell` : titre « Prévisionnel `<année>` », sous-titre « Le produit compte le travail du mois, l'encaissé l'argent arrivé sur le compte. », `PeriodSelect` en action (valeurs en chaînes, libellés de `yearLabel`)
- Indicateurs : CA encaissé (aide : nombre de factures payées), CA produit (aide « dont … projetés », ou le nombre de factures pour une année passée), Net encaissé (aide « cotisations et impôt déduits », « partiel » quand une facture est sans taux), Plafond micro (pourcentage au ton de `ceilingShare`, aide « … attendus sur … » ; vide sans plafond, avec un lien vers la fiche de la société)
- Carte « Produit et encaissé, en cumulé », « L'écart entre les deux courbes est le travail fait et pas encore payé. » : deux aires non empilées, « Produit » en `--primary`, « Encaissé » en `--info`, légende
- Table des douze mois : Mois, État, Clients, Factures liées, Jours, CA produit, CA encaissé, Cotisations et impôt, Net, Actions. Clients et factures : un badge lié puis « +N ». Part projetée atténuée. « CA encaissé » : l'encaissé, ou l'attendu atténué avec l'infobulle « Attendu, pas encore encaissé », ou les deux en `StackedCell` sur le mois du jour. Recherche par mois et par client, filtre État, pied `forecastFooter`. Crayon « Ajuster <mois> » sur les seuls mois `adjustable`. Largeurs de la maquette puis remesurées
- Vue détail d'un mois, par état local : badge d'état, sous-titre « Projeté depuis les phases de mission » ou « Ajusté à la main » ; Clients, Jours, CA produit, Factures liées, CA encaissé ou Encaissement attendu, Factures encaissées, Cotisations et impôt, Net ; « Modifier » sur un mois ajustable
- Formulaire d'ajustement : Jours facturés, TJM, Notes, ouvert sur `suggestion` ou sur l'ajustement en place ; action secondaire « Revenir à la projection » quand un ajustement existe ; titre « Ajuster <mois> <année> » ; toasts « Projection ajustée », « Projection rétablie »
- Scénarios, sur l'année du jour seulement : titre « Scénarios `<année suivante>` », « Des hypothèses, sans effet sur les autres écrans. », bouton « Nouveau scénario » ; une carte par scénario : nom, sous-titre (« 3 jours par semaine à 600 €, 25 jours de congés »), Jours facturés, CA encaissé (part du plafond ou « au-dessus du plafond micro »), Cotisations et impôt, séparateur, Net par mois ; crayon et corbeille ; toasts « Scénario créé », « Scénario mis à jour », « Scénario supprimé »

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, puis `just typecheck` et `just lint`. Expected : PASS.

- [ ] **Step 5 : contrôler le rendu.** `just dev`, `just dev-login`, `/admin/previsionnel` à 1280 et 390 px, clair et sombre : table sans défilement horizontal à 1280 px, en-têtes sur deux lignes au plus, deux courbes et leur légende lisibles dans les deux thèmes, changement d'année sans rechargement, année passée sans crayon ni scénarios. Un écart à la maquette hors de ceux du spec se signale.

---

### Task 6 : seed, recette `/verify`, registre

**Files:**
- Modify: `prisma/seed.ts`, `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/SKILL.md`, `docs/registre-traitements.md` (hors dépôt)
- Create: `.claude/skills/verify/scripts/previsionnel.mjs`

- [ ] **Step 1 : seed.** Deux scénarios fictifs (« Même mission, plein temps », « Trois jours par semaine »). Aucun ajustement.

- [ ] **Step 2 : scénario `previsionnel`**, par l'écran : ouvrir Prévisionnel (douze lignes, année du jour au sélecteur), créer un scénario sous un préfixe `verify-<hex>` et lire sa carte, le modifier, le supprimer ; ajuster le dernier mois ajustable de l'année (jours et TJM), lire son produit, puis « Revenir à la projection » ; changer d'année quand le sélecteur en offre une autre. Nettoyage même après un échec : scénario supprimé, ajustement retiré. En décembre, sans mois ajustable après le mois du jour, l'ajustement se joue sur le mois du jour s'il l'est, sinon l'étape se saute et le rapport le dit.

- [ ] **Step 3 : recette.** Une ligne de `Flux par zone` pour `app/admin/(protected)/previsionnel/`, `components/features/admin/finances/previsionnel/`, `server/finances/forecast.ts`, `server/queries/forecast.ts`, `lib/finances/forecast*.ts`, `lib/finances/scenarios.ts`, `lib/finances/micro-ceiling.ts` ; `previsionnel` ajouté aux scénarios qui écrivent en base.

- [ ] **Step 4 : registre.** Ajustements et scénarios dans le traitement des finances personnelles.

- [ ] **Step 5 : vérifier**

Run : `just verify previsionnel` puis `just verify facturation`.
Expected : scénarios verts, aucune entité `verify-` ni ajustement restant.
