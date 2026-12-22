# Écran Facturation : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** livrer l'écran Facturation de l'espace admin, où une facture Indy s'enregistre depuis le CRA du mois avec son PDF et se suit jusqu'au paiement, avec les taux de la société sur sa fiche et les factures visibles depuis la mission.

**Architecture:** quatre vues en sous-routes (Journal à la racine) sur une table `DataTable` étendue de groupes d'affichage et d'un pied de totaux, lignes en union discriminée (facture, CRA à facturer), règles d'affichage pures dans `src/lib/comptabilite/`, formulaires en `FormDialog` branchés sur les Server Actions du 01, card des taux sur la fiche de la société de l'éditeur, colonnes Factures et Facture côté mission.

**Tech Stack:** Next.js 16 (App Router, Server Components, `<Suspense>`), React 19, shadcn/ui (`radix-nova`), Tailwind 4, lucide-react 1.87.0, Vitest 5 (projets `node`, `dom`, `integration`).

**Spec:** `docs/superpowers/specs/domaine-freelance-comptabilite/02-ecran-facturation-design.md` (consomme le 01 : `docs/superpowers/plans/domaine-freelance-comptabilite/01-factures-donnees.md`)

## Global Constraints

- Routes : `/admin/facturation` (Journal, vue complète, seule à recevoir `?detail=<id>`), `/admin/facturation/clients-actifs` (vue d'arrivée), `/admin/facturation/annee`, `/admin/facturation/en-attente` ; menu dans cet ordre, Journal en dernier, icône `ReceiptEuro`
- Valeur de la vue complète dans le code : `"all"` (`.claude/rules/shadcn-ui/admin.md` « Vues d'une liste »)
- Statut d'affichage `InvoiceRowStatus = InvoiceStatus | "A_ETABLIR"`, jamais stocké ; libellés « Payée », « En attente », « En retard », « À établir »
- Glyphes : `PAYEE` `CircleCheck` `text-success`, `EN_ATTENTE` `Clock` `text-warning`, `EN_RETARD` `CircleAlert` `text-destructive`, `A_ETABLIR` `CircleDashed` `text-muted-foreground`, par `tintedIcons` (mécanisme existant, `src/lib/tinted-icon.ts`) ; jamais le texte ni le fond coloré
- CRA à facturer : au moins un jour, sans facture, `sentAt` renseigné ou mois écoulé
- Indicateurs : année civile en cours au jour de Paris ; Total HT = HT des factures émises dans l'année, Encaissé = HT des factures payées dans l'année, En attente = HT de toutes les impayées ; hors lignes « À établir »
- Pied de totaux : liste filtrée entière, hors lignes « À établir » ; première cellule « Total », puis Total HT, TVA, TTC, Cotisations, Net après cotisations, Provision, Net réel ; une facture en `rate_missing` hors des quatre derniers ; quantité jamais sommée
- Montants `formatEuroCents` (2 décimales), taux `formatBasisPoints` (« 25,8 % »), TJM et montants de phase `formatEuros` ; nombres à droite en `tabular-nums`, sans police mono ; dates `formatDateOnly`
- ACRE : aucune colonne ni switch ; taux appliqué dans l'infobulle focusable du montant des cotisations (`ContributionsAmount` sur `FocusableTooltip`), « 25,8 % » ou « 12,9 %, réduit par l'ACRE » ; dans la card des taux, « Réduit par l'ACRE » sous le taux (`StackedCell`)
- Un libellé par donnée, lu dans `INVOICE_FIELD_LABELS` et `ACCOUNTING_RATE_FIELD_LABELS` (01) par les colonnes, le détail, les formulaires et le pied
- Colonnes par défaut, dans l'ordre : Facture (numéro, mois dessous), Client (« via » le cocontractant dessous), Statut, Quantité, TJM, Total HT, TVA, TTC, Cotisations, Net réel, Échéance, Paiement ; TVA et TTC seulement si la société est assujettie au jour
- Titres des pages = noms des vues de la maquette, par exception à la règle des textes (arbitrage du propriétaire, 2026-12-22)
- Taux de TVA du formulaire pré-rempli à 20 % si la société est assujettie au jour de l'ouverture, évalué une fois
- Textes d'interface au vouvoiement (`.claude/rules/shadcn-ui/admin-textes.md`), tokens du DESIGN.md, aucune valeur visuelle en dur
- Tests : AAA, noms en anglais au présent, données fictives (Acme, Globex) ; `just vitest <fichier>`, `just db` pour l'intégration
- Aucun `git commit` pendant l'exécution

## Review Focus

- **Ligne « À établir » sous un tri actif** : elle reste en tête de son groupe. Test en Task 4
- **Pied de totaux d'une liste paginée** : il somme toutes les lignes filtrées, pas la page. Test en Task 4
- **Écrans à vue ordonnée existants** (`TagsTable`, `groupBy` + `orderValue`) : rendu inchangé, colonne `#` et groupes masqués sous filtre. Test en Task 4
- **Formulaire sans CRA disponible** : le champ l'annonce et l'enregistrement reste désactivé, au lieu d'une erreur serveur. Test en Task 3 (options vides) et vérification en Task 6
- **Fiche d'une entreprise qui n'est pas l'éditeur** : aucune card des taux, aucune lecture des taux. Vérification au `/verify` (Task 7)

---

### Task 1 : formats, statut d'affichage et indicateurs

**Files:**
- Modify: `src/lib/currency.ts`
- Modify: `src/lib/comptabilite/invoices.ts`
- Test: `src/lib/currency.test.ts`, `src/lib/comptabilite/invoices.test.ts`

**Interfaces:**
- Consumes (01) : `InvoiceStatus`, `INVOICE_STATUS_LABELS`, `monthBounds` (`src/lib/missions/phases.ts`) ; `tintedIcons` (`src/lib/tinted-icon.ts`), `Tone` (`src/lib/tone.ts`), employés comme `PHASE_STATUS_ICONS`
- Produces :
  - `formatEuroCents(cents: number): string` ; `formatBasisPoints(bp: number): string`
  - `type InvoiceRowStatus = InvoiceStatus | "A_ETABLIR"` ; `INVOICE_STATUS_LABELS` retypé `Record<InvoiceRowStatus, string>` ; `INVOICE_STATUS_ICONS: Record<InvoiceRowStatus, IconComponent>` = `tintedIcons({ PAYEE: [CircleCheck, "success"], EN_ATTENTE: [Clock, "warning"], EN_RETARD: [CircleAlert, "destructive"], A_ETABLIR: [CircleDashed, "muted"] })`, une seule table glyphe et teinte
  - `isReportToInvoice(report: { workedDays: number; sentAt: Date | null; month: Date }, invoiced: boolean, today: Date): boolean`
  - `interface InvoiceIndicators { billedCents: number; collectedCents: number; pendingCents: number }` ; `invoiceIndicators(invoices: readonly { issuedOn: Date; paidOn: Date | null; htCents: number }[], year: number): InvoiceIndicators`

- [ ] **Step 1 : écrire les tests**

`currency.test.ts` (espaces normalisés par `.replace(/\s/g, " ")`) :
- `it("formats cents to euros with two decimals")` : `1170000` → `"11 700,00 €"`, `259273` → `"2 592,73 €"`
- `it("formats basis points as a percentage")` : `2580` → `"25,8 %"`, `2000` → `"20 %"`, `0` → `"0 %"`

`invoices.test.ts` (ajouts) :
- `it.each` de `isReportToInvoice` au 2027-04-02 : mars envoyé le 2027-03-31 → vrai ; mars non envoyé → vrai (mois écoulé) ; avril non envoyé → faux ; avril envoyé → vrai ; 0 jour → faux ; déjà facturé → faux
- `it("computes the yearly indicators")` : émise et payée en 2027 (1 170 000), émise en 2027 impayée (1 200 000), émise en 2026 impayée (300 000), émise en 2026 payée en 2027 (500 000) → pour 2027 `{ billedCents: 2370000, collectedCents: 1670000, pendingCents: 1500000 }`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/currency.test.ts src/lib/comptabilite/invoices.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `formatEuroCents` : `Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 })` sur `cents / 100` ; `formatBasisPoints` : `style: "percent"`, `maximumFractionDigits: 2`, sur `bp / 10000`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/currency.test.ts src/lib/comptabilite/invoices.test.ts`
Expected : PASS.

---

### Task 2 : vues de la facturation

**Files:**
- Create: `src/lib/comptabilite/invoice-views.ts`
- Test: `src/lib/comptabilite/invoice-views.test.ts`

**Interfaces:**
- Consumes : `AdminInvoice` (01), `AdminReportToInvoice` et `BillingData` (Task 3, types seulement)
- Produces :
  - `INVOICE_VIEWS = ["clients-actifs", "annee", "en-attente", "all"] as const` ; `type InvoiceView`
  - `type InvoiceTableRow = { kind: "invoice"; id: InvoiceId; invoice: AdminInvoice } | { kind: "to_issue"; id: ActivityReportId; report: AdminReportToInvoice }`
  - `invoiceRowsForView(data: BillingData, view: InvoiceView): InvoiceTableRow[]` (filtre et tri de la spec)
  - `rowStatus(row: InvoiceTableRow): InvoiceRowStatus` ; `rowClient(row)` (client de la mission, clé de groupe), `rowContractor(row)` (facette Facturé à), `rowYear(row)`
  - `type InvoiceSectionKind = "client" | "year" | null` ; `INVOICE_VIEW_SECTIONS: Record<InvoiceView, InvoiceSectionKind>` (clients-actifs et all : `client`, annee : `year`, en-attente : `null`)
  - `INVOICE_VIEW_PAGES: Record<InvoiceView, { title: string; subtitle: string }>` (titre = nom de la vue, « Clients actifs », « Bilan par année », « En attente de paiement », « Journal de facturation » ; sous-titres de l'écran `isFacturation` de la maquette)

- [ ] **Step 1 : écrire les tests**
- `it("keeps ongoing missions and their reports to invoice in the active clients view")` : facture d'une mission en cours, facture d'une mission terminée, CRA à facturer d'une mission en cours et d'une mission terminée → la facture de la mission terminée sort, les deux CRA restent
- `it("keeps only unpaid invoices, oldest month first, in the pending view")` : `EN_ATTENTE` et `EN_RETARD` gardées, `PAYEE` et lignes « À établir » exclues, tri mois croissant puis rang
- `it("lists every invoice, without reports to invoice, in the journal")`
- `it("sorts invoices by descending rank in grouped views")`
- `it("reports a to-issue status for a report row")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/invoice-views.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur le modèle de `src/lib/crm/opportunity-views.ts` (filtres et tris en `Record<InvoiceView, fn>` privés).

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/comptabilite/invoice-views.test.ts`
Expected : PASS.

---

### Task 3 : lectures de l'écran et de la mission

**Files:**
- Modify: `src/server/queries/comptabilite.ts`, `src/server/queries/missions.ts`, `src/server/queries/legal.ts`
- Test: `src/server/queries/comptabilite.integration.test.ts`, `src/server/queries/missions.integration.test.ts`

**Interfaces:**
- Consumes (01) : `findInvoicesForAdmin`, `findPublisherId`, `isReportToInvoice` (Task 1), `isVatLiable` (`src/lib/legal/vat-status.ts`), `isMissionOngoing`
- Produces :
  - `interface AdminReportToInvoice { id: ActivityReportId; opportunityId: OpportunityId; month: Date; workedDays: number; dailyRate: number; estimatedHtCents: number; phaseLabel: string; contractor: CompanyRef; client: CompanyRef | null }`
  - `interface BillingData { invoices: AdminInvoice[]; missingRanks: number[]; reportsToInvoice: AdminReportToInvoice[]; ongoingOpportunityIds: ReadonlySet<OpportunityId>; today: Date; vatLiable: boolean; publisherCompanyId: CompanyId | null }`
  - `findBillingDataForAdmin(now: Date): Promise<BillingData>`
  - `interface InvoiceFormContext { reports: AdminReportToInvoice[]; defaultVatRateBp: number | null }` ; `findInvoiceFormContextForAdmin(now: Date): Promise<InvoiceFormContext>` (tous les CRA sans facture, mois décroissant ; `2000` si l'éditeur est assujetti au jour, sinon `null`)
  - `findPublisherCompanyId(): Promise<CompanyId | null>` (`src/server/queries/legal.ts`, sans cache), rendu dans `BillingData.publisherCompanyId` pour le lien de « Taux manquant » ; `vatLiable` = `isVatLiable` au jour
  - `ClientMissionPhase.invoices: readonly { id: InvoiceId; number: string }[]` (rang croissant) ; `ClientMissionReport.invoice: { id: InvoiceId; number: string } | null` ; `ClientMissionReport.toInvoice: boolean` ; la lecture de la page Mission rend `billedHtCents: number | null`, somme des `htCents` (01) des factures de la mission, `null` sans facture

- [ ] **Step 1 : écrire les tests**
- `comptabilite.integration.test.ts` :
  - `it("lists reports to invoice with their estimated total")` : CRA de mars 2027 à 19 jours, TJM 600, envoyé → `estimatedHtCents 1140000`, cocontractant Globex, client Acme ; un CRA facturé n'y figure pas
  - `it("offers every report without invoice to the form")` et `it("offers no report when all are invoiced")` → `reports` vide
  - `it("prefills a 20 percent VAT rate only for a liable publisher")` : `vatLiableSince` passé → `2000` ; vide → `null`
- `missions.integration.test.ts` :
  - `it("reads invoice numbers per phase and the invoice of each report")`
  - `it("sums the invoiced total of a mission")` : factures de 1 170 000 et 259 273 centimes → `billedHtCents 1429273` ; sans facture → `null`, même avec un CRA envoyé

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/queries/comptabilite.integration.test.ts src/server/queries/missions.integration.test.ts`
Expected : FAIL sur les nouveaux cas.

- [ ] **Step 3 : implémenter**, `select` explicites, `today = zonedToday(now)`, ids brandés.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/queries/comptabilite.integration.test.ts src/server/queries/missions.integration.test.ts`
Expected : PASS.

---

### Task 4 : composants partagés (`DataTable`, `FactCard`, `DateField`)

**Files:**
- Modify: `src/components/features/admin/table/DataTable.tsx`, `src/components/features/admin/table/clickable-row.ts`
- Modify: `src/components/features/admin/display/FactCard.tsx`, `src/components/features/admin/form/DateField.tsx`
- Test: `src/components/features/admin/table/DataTable.test.tsx`, `src/components/features/admin/display/FactCard.test.tsx`

**Interfaces:**
- Consumes : `GroupRow({ colSpan, label, meta }: { colSpan: number; label: ReactNode; meta: ReactNode })` de `src/components/features/admin/table/GroupRow.tsx` (« TITRE - contenu 1 · contenu 2 · … » en `LABEL_CLASS`, l'appelant fournissant la méta déjà assemblée), déjà employé par `groupBy`
- Produces :
  - `export interface Sections<T> { key: (row: T) => string; label: (key: string) => ReactNode; compare: (a: string, b: string) => number; meta: (rows: readonly T[]) => string; pinned?: (row: T) => boolean }`
  - props `sections?: Sections<T>` et `footer?: (filteredRows: readonly T[]) => Partial<Record<string, ReactNode>>` (clé = `Column.key`) ; `sections` exclut `groupBy` et `orderValue` (union de props)
  - `DataTable` : prop `rowAriaLabel?: (row: T) => string`, libellé entier de l'arrêt clavier d'une ligne, que `clickableRowProps` emploie à la place de « Voir le détail : <rowLabel> »
  - `FactCard` : prop `icon?: IconComponent`, glyphe de 16px devant le libellé, teinté par l'appelant (`tintedIcon`)
  - `DateField` et `OptionalDateField` : prop `help?: string`, relayée à `FormField` (`aria-describedby`)

- [ ] **Step 1 : écrire les tests** (projet `dom`, `.claude/rules/vitest/components.md`) :
- `it("keeps sections visible while searching and filtering")`
- `it("pins rows at the top of their section under any sort")`
- `it("renders the section meta from the filtered rows of the section")`
- `it("sums the footer over every filtered row, not the current page")` : 30 lignes, `pageSize` 25, le pied reçoit les 30
- `it("renders no footer without the prop")`
- `it("keeps ordered grouping unchanged")` : `groupBy` + `orderValue` → colonne `#`, groupes masqués dès une recherche
- `it("announces the row with its own label when one is given")` : `rowAriaLabel` → nom accessible de la ligne, « Voir le détail : … » sans lui
- `FactCard.test.tsx` : `it("renders the glyph before the label")` ; `it("renders the label alone without icon")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/components/features/admin/table/DataTable.test.tsx src/components/features/admin/display/FactCard.test.tsx`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `sections` : groupes calculés sur `sortedRows` (tri dans le groupe, lignes épinglées d'abord, groupes par `compare`), aplatis en `renderItems` avant `paginateRows`, en-tête répété sur chaque page où le groupe a des lignes, `meta` calculée sur toutes les lignes filtrées du groupe ; ligne de groupe rendue par `GroupRow`, qui reçoit `sections.label(key)` et `sections.meta(rows)`. `footer` : appelé sur `filteredRows`, rendu dans `TableFooter` de `@/components/ui/table` après `TableBody`, une cellule par colonne visible, la première portant « Total », une colonne sans somme restant vide, fond opaque sur les cellules collées à gauche.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/components/features/admin/table/DataTable.test.tsx src/components/features/admin/display/FactCard.test.tsx`
Expected : PASS.

---

### Task 5 : menu, pages et tableau des factures

**Files:**
- Modify: `src/config/admin-nav-items.ts`, `src/config/admin-nav-items.test.ts`, `src/lib/admin/routes.ts`
- Create: `src/app/admin/(protected)/facturation/page.tsx`, `clients-actifs/page.tsx`, `annee/page.tsx`, `en-attente/page.tsx`
- Modify: `src/components/layout/admin/AdminListPage.tsx`
- Create: `src/components/features/admin/comptabilite/facturation/InvoicesViewPage.tsx`, `InvoicesTable.tsx`, `invoice-columns.tsx`, `invoice-table-widths.ts`, `InvoiceIndicators.tsx`
- Create: `src/components/features/admin/comptabilite/ContributionsAmount.tsx`
- Test: `src/components/features/admin/comptabilite/ContributionsAmount.test.tsx`

**Interfaces:**
- Consumes : Tasks 1 à 4 ; `AdminListPage`, `FactGrid`, `FactCard`, `enumBadge`, `TitleCell`, `StackedCell`, `CompanyLink`, `inlineCompanyLink`, `FocusableTooltip`, `RowActionButton`, `EmptyValue`, `actionsColumn`, `hideableColumn`, `enumFacet`, `useRowDetail`
- Produces :
  - `ADMIN_BILLING_VIEW_PATHS: Record<InvoiceView, Route>` (`all` → `ADMIN_BILLING_PATH`)
  - `InvoicesViewPage({ view }: { view: InvoiceView })` ; `InvoicesTable({ data, formContext, view }: { data: BillingData; formContext: InvoiceFormContext; view: InvoiceView })`
  - `INVOICE_COLUMN_WIDTHS`, `invoiceDefaultVisibleColumns(view: InvoiceView, vatLiable: boolean): readonly InvoiceColumnKey[]` (ordre et défauts des Global Constraints ; `en-attente` sans `paidOn` ; `vat` et `ttc` seulement si `vatLiable`), `invoiceSkeletonWidths(view)`
  - `ContributionsAmount({ amount, rate, publisherCompanyId }: { amount: string | null; rate: { contributionRateBp: number; withAcre: boolean } | null; publisherCompanyId: CompanyId | null })` : montant et taux en `FocusableTooltip` ; `amount` nul → « Taux manquant » précédé de `TriangleAlert` en `text-warning`, lié à la fiche de l'entreprise de l'éditeur
  - `InvoiceIndicators({ indicators, year }: { indicators: InvoiceIndicators; year: number })`

- [ ] **Step 1 : écrire les tests** : `ContributionsAmount.test.tsx` (projet `dom`) : `it("shows the applied rate in a focusable tooltip")` (« 12,9 %, réduit par l'ACRE »), `it("links a missing rate to the publisher company")` ; menu : `it("opens billing on active clients and lists the journal last")` : `subItems` de Facturation = Clients actifs, Année, En attente, Journal ; `entryHref` → `/admin/facturation/clients-actifs` ; icône `ReceiptEuro`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/config/admin-nav-items.test.ts src/components/features/admin/comptabilite/ContributionsAmount.test.tsx`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Pages : `await getCurrentUser()` puis `<InvoicesViewPage view=… />` ; la section lit `findBillingDataForAdmin(new Date())` et `findInvoiceFormContextForAdmin(new Date())` sous le `<Suspense>` d'`AdminListPage`, qui gagne une prop `fallback?: ReactNode` (`DataTableSkeleton` par défaut) : la page y passe le squelette des trois indicateurs au-dessus de celui de la table. L'en-tête reste sans action jusqu'à la Task 6. Colonnes de `FACT_COLS` sauf ACRE et TVA oui ou non, libellés de `INVOICE_FIELD_LABELS` ; N° de facture en `TitleCell` ; Facturé à en `StackedCell` (`CompanyLink` du cocontractant, `inlineCompanyLink` du client final dessous) ; statut par `enumBadge(status, INVOICE_STATUS_LABELS, INVOICE_STATUS_ICONS)` ; Cotisations par `ContributionsAmount` ; PDF en lien « PDF » à glyphe `FileDown` (celui des CRA). Ligne `to_issue` : Facturé à, Mois, statut, puis quantité, TJM et HT estimé en `text-muted-foreground`, autres cellules en `EmptyValue` ; clic, Entrée et `RowActionButton` (`FilePlus`, `aria-label` « Enregistrer la facture de <mois> ») ouvrent le formulaire, `rowAriaLabel` « Enregistrer la facture : <mois>, <client> » ; une ligne facture ouvre son détail. Indicateurs, glyphes teintés par `tintedIcon(icon, tone)` : Total HT (`ReceiptEuro`, `muted`), Encaissé (`CircleCheck`, `success`), En attente (`Clock`, `warning`). Sections par `INVOICE_VIEW_SECTIONS`, libellé = nom du client (`meta` : « N facture(s) · X HT » ou « À établir »), `pinned` sur `kind === "to_issue"`, `footer` des montants, `noun` « ligne » dans Clients actifs, « facture » ailleurs (maquette). Facettes Année, Statut (option `A_ETABLIR` dans la seule vue Clients actifs), Facturé à ; recherche sur numéro, cocontractant, client final. Vue `all` : `Alert` `warning` des `missingRanks` (« Facture n° 3 manquante »).

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/config/admin-nav-items.test.ts src/components/features/admin/comptabilite/ContributionsAmount.test.tsx`
Expected : PASS. Puis `just typecheck` vert.

---

### Task 6 : formulaire, détail et suppression d'une facture

**Files:**
- Create: `src/components/features/admin/comptabilite/facturation/InvoiceFormDialog.tsx`, `InvoiceFields.tsx`, `invoice-detail.tsx`, `DeleteInvoiceDialog.tsx`, `NewInvoiceHeaderButton.tsx`
- Modify: `src/components/features/admin/comptabilite/facturation/InvoicesTable.tsx`, `InvoicesViewPage.tsx`

**Interfaces:**
- Consumes (01) : `createInvoiceAction`, `updateInvoiceAction`, `deleteInvoiceAction`, `InvoiceFormState`, `invoiceDueOn`, `INVOICE_FIELD_LABELS` ; `FormDialog`, `FormDialogForm`, `useSaveFeedback`, `useFormActionSubmit`, `RecordVersionField`, `FileDropZone`, `SelectField`, `NumberField`, `DateField`, `OptionalDateField`, `NotesField`, `ReadOnlyField`, `RadioGroup`, `ConfirmDeleteDialog`, `headerBadge`
- Produces :
  - `InvoiceFormDialog(props: { invoice: AdminInvoice | null; context: InvoiceFormContext; lockedReportId?: ActivityReportId; open?: boolean; onOpenChange?: (open: boolean) => void; trigger?: ReactNode })`
  - `buildInvoiceDetail(invoice: AdminInvoice, onEdit: () => void, publisherCompanyId: CompanyId | null): DetailContent`
  - `NewInvoiceHeaderButton({ context }: { context: Promise<InvoiceFormContext> })`, sur le motif de `NewActionHeaderButton` (bouton désactivé en repli) : `InvoicesViewPage` lance `findInvoiceFormContextForAdmin(new Date())` sans `await` et passe la promesse au bouton (`actions` d'`AdminListPage`, rendu hors du `<Suspense>` de la section) et à la section
  - `DeleteInvoiceDialog({ invoice }: { invoice: AdminInvoice })`

- [ ] **Step 1 : implémenter le formulaire** : champs et aides dans l'ordre de la spec ; CRA en `SelectField` (libellé « client via ESN · mois · n j », aide « Facturé à …, phase … ») ou `ReadOnlyField` quand `lockedReportId` ou `invoice` ; `RadioGroup` contrôlé avec `input` caché `unit` ; quantité vidée au passage à Heure ; taux de TVA par défaut `context.defaultVatRateBp` ; PDF posé par `formData.set("file", file)` ; `context.reports` vide et aucun CRA figé → message « Aucun CRA sans facture » et bouton Enregistrer désactivé. Titres « Nouvelle facture » ou « Modifier la facture <numéro> », description « Enregistrer la facture Indy d'un CRA ».

- [ ] **Step 2 : implémenter le détail et la suppression** : `DetailContent` du détail d'`isFacturation` (maquette) : titre « <Mois Année> - <client> (<ESN>) », sous-titre « <numéro> · <phase> », une section aux libellés de `INVOICE_FIELD_LABELS`, dans l'ordre Facturé à, Client final, Quantité, TJM, Total HT, TTC, Cotisations (`ContributionsAmount`), Provision, Net réel, Émission, Paiement, Échéance, Net après cotisations ; Notes dans sa propre section (`textSection`) ; badge par `headerBadge(status, INVOICE_STATUS_LABELS, INVOICE_STATUS_ICONS)` ; PDF en `linkActions` vers la route gardée ; `ConfirmDeleteDialog` nom = numéro, texte de `delete-facture` et rappel que la facture reste dans Indy, `successMessage` « Facture supprimée ». Brancher dans `InvoicesTable` : colonne Actions d'une facture = crayon (modifier) puis corbeille (`DeleteInvoiceDialog`), clic de ligne facture → détail, clic ou action d'une ligne `to_issue` → formulaire figé sur son CRA ; brancher `NewInvoiceHeaderButton` dans `InvoicesViewPage`.

- [ ] **Step 3 : vérifier**

Run : `just typecheck` puis `just lint-code`
Expected : verts. Le parcours (enregistrer, voir, passer payée, supprimer) se joue au `/verify`.

---

### Task 7 : card des taux sur la fiche de la société

**Files:**
- Create: `src/components/features/admin/companies/AccountingRatesCard.tsx`, `AccountingRateFormDialog.tsx`, `DeleteAccountingRateDialog.tsx`
- Modify: `src/components/features/admin/companies/CompanyForm.tsx`, `src/app/admin/(protected)/entreprises/[id]/page.tsx`
- Test: `src/components/features/admin/companies/AccountingRatesCard.test.tsx`

**Interfaces:**
- Consumes (01) : `findAccountingRatesForAdmin`, `AdminAccountingRate`, `createAccountingRateAction`, `updateAccountingRateAction`, `deleteAccountingRateAction`, `ACCOUNTING_RATE_FIELD_LABELS` ; `TableCard`, `rowActionsColumn`, `StackedCell`, `RadioGroup`
- Produces : `CompanyForm` gagne `accountingRates?: readonly AdminAccountingRate[]` ; `AccountingRatesCard({ rates }: { rates: readonly AdminAccountingRate[] })`

- [ ] **Step 1 : écrire les tests** (projet `dom`) :
- `it("lists rates and marks the reduced ones")` : deux taux → une ligne par taux (« 01/01/2028 », « 25,8 % », « 10 % »), le 12,9 % porte « Réduit par l'ACRE » dessous
- `it("explains that nothing is computed without a rate")` : liste vide → état vide « Aucun taux »

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/components/features/admin/companies/AccountingRatesCard.test.tsx`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** La page lit `findAccountingRatesForAdmin()` seulement si `company.legalEntity?.publisher` ; `CompanyForm` rend la card après `LegalEntityCard` dans `aside` quand `accountingRates` est fourni. `TableCard` titre « Taux de cotisations et de provision », description « Le taux en vigueur à l'encaissement s'applique à chaque facture. », bouton d'ajout dans l'en-tête, colonnes À partir du, Taux de cotisations (`StackedCell`), Taux de provision, Actions, `empty` « Aucun taux » et « Les cotisations et la provision ne se calculent pas sans taux. » ; formulaire À partir du, Taux de cotisations, `RadioGroup` « Taux plein » ou « Réduit par l'ACRE » (`input` caché `withAcre`), Taux de provision.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/components/features/admin/companies/AccountingRatesCard.test.tsx`
Expected : PASS. Puis `just typecheck`.

---

### Task 8 : factures côté mission

**Files:**
- Modify: `src/components/features/admin/missions/PhasesCard.tsx`
- Modify: `src/components/features/admin/missions/cra/activity-report-columns.tsx`, `ActivityReportsCard.tsx`, `DeleteActivityReportDialog.tsx`
- Modify: `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx` (passe `InvoiceFormContext` à `ActivityReportsCard`)
- Modify: `src/app/admin/(protected)/missions/[companyId]/page.tsx`, `src/lib/missions/phases.ts`, `src/lib/missions/phases.test.ts`

**Interfaces:**
- Consumes : `ClientMissionPhase.invoices`, `ClientMissionReport.invoice`, `ClientMissionReport.toInvoice` (Task 3), `InvoiceFormDialog` (Task 6), `BadgeList`
- Produces : `activityReportColumns({ onEdit, onInvoice })` avec `onInvoice: (report: ClientMissionReport) => void`

- [ ] **Step 1 : implémenter.** `PhasesCard` ajoute sa colonne « Factures » à la liste qu'elle compose depuis `phaseColumns()`, avant `read.status`, comme sa colonne de pièce contractuelle (la fabrique et `PhaseRow` restent inchangés, la fiche d'une expérience compose sa liste sans elle), `BadgeList` des numéros liés à `/admin/facturation?detail=<id>` sur une rangée (`max={1}`, `noun` « factures »), alignée à gauche, largeur posée sur la colonne (multiple de 8) et mesurée au `/verify` à la taille minimale de la fenêtre (la card ne déborde pas). Onglet CRA : colonne « Facture » = lien `/admin/facturation?detail=<id>` sur le numéro, ou bouton « Facturer » (`outline`, `sm`) si `toInvoice`, qui ouvre `InvoiceFormDialog` contrôlé et figé sur ce CRA (modèle `PhaseFormDialog` de la card Phases) ; `useMemo` des colonnes mis à jour. `DeleteActivityReportDialog` : « La facture de ce mois reste enregistrée. » ajouté quand `report.invoice` existe. Page Mission : `MissionFacts` reçoit `billed` = `billedHtCents` arrondi à l'euro (`null` sans facture), carte inchangée ; `billedAmount` et ses tests, l'estimé d'avant les factures, sont retirés de `phases.ts`.

- [ ] **Step 2 : vérifier**

Run : `just typecheck` puis `just lint-code`
Expected : verts.

---

### Task 9 : DESIGN.md

**Files:**
- Modify: `docs/DESIGN.md`

- [ ] **Step 1** (skill `design-doc`) : Mapping Composants, ligne Table de liste : `sections` (groupes d'affichage gardés sous filtre, méta et lignes épinglées) et `footer` (pied de totaux sur la liste filtrée, `TableFooter` `bg-muted/50`) ; ligne Fait de page : `FactGrid` sert aussi la rangée d'indicateurs d'un écran de liste ; § Icônes : statuts d'une facture (glyphe, token) sous la règle des énumérations d'état ; `FactCard` : glyphe facultatif devant le libellé ; Conventions : montants au centime (`formatEuroCents`). Les lignes de la sous-rubrique Arbitrages restent tant que la maquette n'est pas réalignée ; le Mapping détaille leur application sans les redéfinir.
- [ ] **Step 2** : relire les sections voisines, aucune contradiction.
