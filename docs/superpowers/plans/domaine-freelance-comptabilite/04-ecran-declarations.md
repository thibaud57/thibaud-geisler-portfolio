# Écran Déclarations : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** livrer l'écran Déclarations de l'espace admin, en vues URSSAF et TVA, où chaque période déduite des factures donne ses montants à reporter, se déclare, se règle et reçoit son justificatif.

**Architecture:** deux sous-routes d'entités distinctes (`/admin/declarations/urssaf`, `/admin/declarations/tva`), chacune une `DataTable` à `sections` par année et pied de totaux (02), alimentée par les lectures du 03 ; vue détail `DetailDialog` au clic, qui porte les montants à reporter ; formulaires `FormDialog` ; effacement par le motif standard corbeille et `ConfirmDeleteDialog`.

**Tech Stack:** Next.js 16 (App Router, Server Components), React 19, shadcn/ui, Tailwind 4, lucide-react 1.87.0, Vitest 5 (projets `node`, `dom`).

**Spec:** `docs/superpowers/specs/domaine-freelance-comptabilite/04-ecran-declarations-design.md` (consomme les plans 02 et 03 du même dossier)

## Global Constraints

- Routes : `/admin/declarations` redirige vers `/admin/declarations/urssaf` (vue d'arrivée) ; `/admin/declarations/tva` ; menu Déclarations : URSSAF puis TVA
- Statut d'affichage : `A_DECLARER` `CircleDashed` `text-muted-foreground`, `DECLAREE` `CircleMinus` `text-info`, `PRELEVEE` `CircleCheck` `text-success`, `EN_RETARD` (« À déclarer » échue) `CircleAlert` `text-destructive`, libellé « En retard » ; `DECLARATION_STATUS_ICONS`, table de glyphes et de teintes (`muted`, `info`, `success`, `destructive`) passée à `tintedIcons`, rendue par `enumBadge`
- URSSAF, colonnes par défaut, dans cet ordre : Période, Statut, Factures liées, CA déclaré, Cotisations, Échéance, Prélèvement, Actions ; dans « Colonnes » : Année, Taux de cotisations, Déclaration, Justificatif, Notes
- TVA, colonnes par défaut, dans cet ordre : Période (le type dessous, `StackedCell`), Statut, Factures liées, Base HT, Collectée, Déductible, À reverser, Échéance, Actions ; dans « Colonnes » : Année, Acomptes imputés, Déclaration, Prélèvement, Justificatif, Notes
- Facettes : URSSAF Année et Statut ; TVA Année, Type et Statut. Recherche sur la période et les numéros de facture, portée par la colonne Période
- Largeurs mesurées sur le rendu, multiples de 8 au plus juste, jamais reprises de la maquette ; à 1280px, menu ouvert, les colonnes par défaut tiennent sans défiler
- Factures liées : `BadgeList` `max={1}`, alignée à gauche, numéros liés par `invoiceDetailHref`, « +N » en infobulle ; la vue détail les liste toutes, liées (`max={Infinity}`)
- Un libellé par donnée, lu dans `DECLARATION_FIELD_LABELS` par la colonne, la vue détail et le formulaire (« Collectée », « Déductible », « CA déclaré », « Cotisations », « Factures liées »)
- Taux de cotisations (ACRE compris), lu sur `appliedRate` de la période (03), dans l'infobulle focusable de `ContributionsAmount` (02), jamais en colonne par défaut ; sans taux, son « Taux manquant »
- Nombres à droite en `tabular-nums` sans police mono, texte, badges et dates à gauche, dates en `formatDateOnly` ; toute valeur absente en `EmptyValue`
- Montants : URSSAF à l'euro (`formatEuros`), TVA au centime (`formatEuroCents`) ; vue détail arrondie à l'euro ; montant négatif signé, « Crédit » en `text-xs text-muted-foreground` dessous
- Méta des groupes : URSSAF « N périodes · X € déclarés · Y € de cotisations », TVA « N déclarations · X à reverser »
- Clic d'une ligne → vue détail (`DetailDialog`, `useRowDetail`), « Modifier » et crayon → formulaire ; aucun bloc récapitulatif dans le formulaire
- Formulaires (`FormDialog`), sans champ Statut ni montant recopié ; ordre : Déclaration et Prélèvement côte à côte, Échéance en pleine largeur, montants selon le type, Notes (`NotesField`), puis justificatif par `FileDropZone` avec « Fichier actuel : <nom> », PDF ou image
- Justificatif en colonne : lien « Ouvrir » à glyphe `ExternalLink`, dans un onglet (PDF ou image) ; jamais `PdfDownloadLink`
- Titre « Modifier <période> » ; description « Modifier la déclaration URSSAF de février 2027. », « Modifier la déclaration de TVA (<type>). » ou « Modifier l'acompte de TVA de <mois>. », le mois par `ofMonthYear`
- Effacement, trois cas : période déduite (`derived`) → « Effacer la déclaration « <période> » ? », « Dates, notes et justificatif sont effacés. La période reste : elle vient des factures encaissées et repasse simplement « à déclarer ». », bouton « Effacer », attente « Effacement... » ; acompte → « Supprimer « Acompte <mois> » ? », « L'acompte n'est plus imputé à la CA12 de son exercice. » ; fiche hors régime → confirmation standard, « Cette période ne vient pas de votre régime actuel : elle disparaît de la liste. »
- Avis par `Alert` `variant="warning"`, qui porte son icône et sa couleur ; aucun composant de l'app enveloppé ni doublé
- Chaque segment de route a son `loading.tsx` (`.claude/rules/nextjs/auth.md`)
- Textes au vouvoiement, tokens du DESIGN.md
- Tests : AAA, noms en anglais, données fictives ; `just vitest <fichier>`
- Aucun `git commit` pendant l'exécution

## Review Focus

- **Période « À déclarer » au jour même de l'échéance** : pas encore en retard, libellé et glyphe neutres. Test en Task 1
- **Saisie d'une TVA déductible supérieure à la collectée** : « À reverser » négatif affiché signé avec « Crédit », pas tronqué à 0. Test en Task 1
- **Corbeille sur une période sans fiche** : absente, rien à effacer. Vérification en Task 4
- **Mois déjà doté d'un acompte** : absent du choix de `VatDepositFormDialog`. Vérification en Task 5
- **Assistant ouvert sur une déclaration** : l'envoi passe avec une clé de période dans `?detail=`. Test en Task 1
- **`ConfirmDeleteDialog` sans les nouvelles props** : titre « Supprimer « … » ? » inchangé sur tous les écrans existants. Test en Task 2

---

### Task 1 : statut d'affichage, libellés, à reverser et clé de période

**Files:**
- Modify: `src/lib/comptabilite/declarations.ts`, `src/lib/schemas/assistant.ts`
- Create: `src/lib/comptabilite/period-ids.ts`
- Test: `src/lib/comptabilite/declarations.test.ts`, `src/lib/comptabilite/period-ids.test.ts`, `src/lib/schemas/assistant.test.ts`

**Interfaces:**
- Consumes (03) : `DeclarationStatus`, `DECLARATION_STATUS_LABELS`, `VatPeriodKey`
- Produces :
  - `type DeclarationRowStatus = DeclarationStatus | "EN_RETARD"` ; `declarationRowStatus(period: { status: DeclarationStatus; dueOn: Date | null }, today: Date): DeclarationRowStatus` ; `DECLARATION_ROW_STATUS_LABELS` (`EN_RETARD` → « En retard ») ; `DECLARATION_STATUS_ICONS: Record<DeclarationRowStatus, IconComponent>` = `tintedIcons({ A_DECLARER: [CircleDashed, "muted"], DECLAREE: [CircleMinus, "info"], PRELEVEE: [CircleCheck, "success"], EN_RETARD: [CircleAlert, "destructive"] })` (`src/lib/tinted-icon.ts`)
  - `vatPeriodLabel(period: VatPeriodKey): string`
  - `vatPayableCents(collectedCents: number, deductibleCents: number, depositsImputedCents: number): number`
  - `DECLARATION_FIELD_LABELS`, libellés communs aux colonnes, à la vue détail et au formulaire
  - `type PeriodId = { kind: "urssaf"; month: Date } | { kind: "vat"; declarationKind: VatDeclarationKind; periodStart: Date }` ; `formatPeriodId(id: PeriodId): string` ; `parsePeriodId(raw: string): PeriodId | null` ; `PERIOD_ID_PATTERN: RegExp` ; `detailId` du schéma de l'assistant : `z.uuid()` ou `PERIOD_ID_PATTERN`

- [ ] **Step 1 : écrire les tests**
- `it.each` de `declarationRowStatus` au 2027-05-02 : « À déclarer » échue le 2027-04-30 → `EN_RETARD` ; échue le 2027-05-02 → `A_DECLARER` ; sans échéance → `A_DECLARER` ; déclarée échue → `DECLAREE`
- `it.each` de `vatPeriodLabel` : CA12 2027 → « Exercice 2027 » ; CA3 mensuelle de janvier 2027 → « Janvier 2027 » ; CA3 trimestrielle d'avril 2027 → « T2 2027 » ; acompte de juillet 2027 → « Acompte juillet 2027 »
- `it("returns a signed payable amount")` : `vatPayableCents(234000, 20000, 0)` → `214000` ; `vatPayableCents(10000, 16000, 0)` → `-6000`
- `period-ids.test.ts` : `it("formats and parses URSSAF and VAT period ids")` (`urssaf:2027-02` ; `vat:CA3_MENSUELLE:2027-01-01` ; aller-retour) ; `it.each` des refus : `urssaf:2027-13`, `vat:FOO:2027-01-01`, `urssaf:2027-02 ; drop`, chaîne vide → `null`
- `assistant.test.ts` : `it("accepts a period id as the open detail")`, `it("still refuses free text as the open detail")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/declarations.test.ts`
Expected : FAIL sur les nouveaux cas (de même pour `period-ids.test.ts` et `assistant.test.ts`).

- [ ] **Step 3 : implémenter.**

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/comptabilite/declarations.test.ts`
Expected : PASS.

---

### Task 2 : composants partagés

**Files:**
- Modify: `src/components/features/admin/form/ConfirmDeleteDialog.tsx`
- Create: `src/components/features/admin/comptabilite/declarations/DriftAmount.tsx`
- Test: `src/components/features/admin/form/ConfirmDeleteDialog.test.tsx`, `src/components/features/admin/comptabilite/declarations/DriftAmount.test.tsx`

**Interfaces:**
- Produces :
  - `ConfirmDeleteDialog` : props optionnelles `title?: string`, `confirmLabel?: string` et `pendingLabel?: string` (attente du bouton, « Suppression... » par défaut) ; la corbeille nommée autrement passe par `trigger`, déjà là
  - `DriftAmount({ children, drift }: { children: ReactNode; drift: { declared: string; current: string } | null })` : glyphe `TriangleAlert` `text-warning` dans un `FocusableTooltip` « Déclaré : <declared>. Factures actuelles : <current>. » quand `drift` ; l'appelant formate le montant figé de la ligne et le montant courant de `period.drift` (03 : `currentRevenueEuros`, `currentBaseCents`, `currentCollectedCents`)

- [ ] **Step 1 : écrire les tests** (projet `dom`) :
- `it("keeps the default delete title without the new props")` → « Supprimer « Acme » ? »
- `it("uses the given title, confirm and pending labels")` → titre et bouton « Effacer »
- `it("shows the declared and current amounts on drift")` ; `it("renders the amount alone without drift")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/components/features/admin/form/ConfirmDeleteDialog.test.tsx src/components/features/admin/comptabilite/declarations/DriftAmount.test.tsx`
Expected : FAIL.

- [ ] **Step 3 : implémenter**, aucune valeur visuelle hors tokens.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS.

---

### Task 3 : menu, routes et pages

**Files:**
- Modify: `src/config/admin-nav-items.ts`, `src/config/admin-nav-items.test.ts`, `src/lib/admin/routes.ts`
- Create: `src/app/admin/(protected)/declarations/page.tsx` (redirection) et son `loading.tsx`

**Interfaces:**
- Produces : `ADMIN_DECLARATIONS_URSSAF_PATH`, `ADMIN_DECLARATIONS_VAT_PATH` ; racine qui redirige vers URSSAF ; sous-entrées du menu. Les pages des deux vues se créent avec leur table (Tasks 4 et 5), sur ce gabarit : `await getCurrentUser()`, puis `AdminListPage` (titres « Déclarations URSSAF », « Déclarations de TVA » ; sous-titres « Une période par mois, déduite des factures encaissées. », « Les périodes de votre régime de TVA, déduites des factures encaissées. ») dont la section lit `findUrssafDeclarationsForAdmin(now)` ou `findVatDeclarationsForAdmin(now)` et `findPublisherCompanyId()` (02), puis passe à sa table `today = zonedToday(now)` (`src/lib/date-time.ts`), du même `now` et `publisherCompanyId`

- [ ] **Step 1 : écrire le test du menu** : `it("opens declarations on URSSAF then lists VAT")` (sous-entrées URSSAF, TVA ; `entryHref` vers URSSAF)

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/config/admin-nav-items.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** ; racine par `redirect(ADMIN_DECLARATIONS_URSSAF_PATH)`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/config/admin-nav-items.test.ts`
Expected : PASS. Le typage des routes des deux vues se vérifie en fin de Task 5, leurs pages n'existant qu'alors.

---

### Task 4 : vue URSSAF, formulaire et effacement

**Files:**
- Create: `src/app/admin/(protected)/declarations/urssaf/page.tsx` (gabarit de la Task 3) et son `loading.tsx`
- Create: `src/components/features/admin/comptabilite/declarations/UrssafDeclarationsTable.tsx`, `declaration-columns.tsx`, `declaration-table-widths.ts`, `declaration-detail.tsx`, `UrssafDeclarationFormDialog.tsx`, `ClearDeclarationDialog.tsx`

**Interfaces:**
- Consumes : `AdminUrssafPeriod`, `saveUrssafDeclarationAction`, `clearUrssafDeclarationAction` (03) ; `DataTable` `sections`/`footer`, `ContributionsAmount` (02) ; `enumBadge` ; Tasks 1 et 2
- Produces : `UrssafDeclarationsTable({ periods, today, publisherCompanyId }: { periods: readonly AdminUrssafPeriod[]; today: Date; publisherCompanyId: CompanyId | null })` ; `ClearDeclarationDialog(props: { periodLabel: string; kind: "derived" | "deposit" | "stored"; onDelete: () => Promise<DeleteResult<never>> })`

- [ ] **Step 1 : implémenter la table et la vue détail** : colonnes et défauts des Global Constraints (largeurs dans `declaration-table-widths.ts`, mesurées sur le rendu) ; `sections` par année, méta de la maquette ; pied CA et cotisations ; facettes et recherche des Global Constraints ; `DriftAmount` sur le CA ; état vide « Aucune déclaration URSSAF » ; colonne Actions : crayon toujours, corbeille seulement si `record` ; clic de ligne → vue détail, `id` de ligne = `formatPeriodId`. Vue détail sur le modèle d'`invoice-detail.tsx` (champs et ordre du spec, montants figés si déclarée, justificatif en `linkActions`).
- [ ] **Step 2 : implémenter le formulaire** : titre et description des Global Constraints, `OptionalDateField` Déclaration et Prélèvement, Échéance pré-remplie, `NotesField`, puis `FileDropZone` (« Fichier actuel : … »), erreurs par `useSaveFeedback`.
- [ ] **Step 3 : implémenter l'effacement** par `ClearDeclarationDialog` (`ConfirmDeleteDialog` aux trois cas des Global Constraints, `successMessage` « Déclaration effacée » ; une période URSSAF est toujours `derived`).
- [ ] **Step 4 : vérifier**

Run : `just typecheck` puis `just lint-code`
Expected : verts. Scénarios 1, 2, 3 et 6 du spec au `/verify`.

---

### Task 5 : vue TVA, formulaire et acompte

**Files:**
- Create: `src/app/admin/(protected)/declarations/tva/page.tsx` (gabarit de la Task 3 ; elle lance sa lecture sans `await` et passe la promesse à la section et à `NewVatDepositHeaderButton`, en `actions`) et son `loading.tsx`
- Create: `src/components/features/admin/comptabilite/declarations/VatDeclarationsTable.tsx`, `VatDeclarationFormDialog.tsx`, `VatDepositFormDialog.tsx`, `NewVatDepositHeaderButton.tsx`
- Modify: `src/components/features/admin/comptabilite/declarations/declaration-detail.tsx` (détail d'une période de TVA)

**Interfaces:**
- Consumes : `AdminVatPeriod`, `findVatDeclarationsForAdmin` (rend `regimeIncomplete`, `depositMonths`), `saveVatDeclarationAction`, `clearVatDeclarationAction` (03) ; Tasks 1, 2 et 4
- Produces : `VatDeclarationsTable({ data, today, publisherCompanyId }: { data: { periods: readonly AdminVatPeriod[]; regimeIncomplete: boolean; vatLiable: boolean; depositMonths: readonly Date[] }; today: Date; publisherCompanyId: CompanyId | null })` ; `NewVatDepositHeaderButton({ data }: { data: Promise<{ depositMonths: readonly Date[] }> })`, bouton d'en-tête

- [ ] **Step 1 : implémenter la table et la vue détail** : colonnes et défauts des Global Constraints ; `sections` par année, méta « N déclarations · X à reverser » ; pied base, collectée, déductible, à reverser ; à reverser négatif signé, « Crédit » dessous ; `DriftAmount` sur base et collectée ; vue détail aux champs du spec ; sans période, `EmptyState` « Aucune déclaration de TVA », description « Votre entreprise est en franchise en base de TVA. » si `vatLiable` est faux, sinon « La première période apparaîtra une fois écoulée. » ; `regimeIncomplete` → `Alert` `warning`, titre « Périodicité des CA3 manquante », phrase « Renseignez-la sur la fiche de votre entreprise pour voir vos déclarations. » avec lien vers la fiche de `publisherCompanyId`.
- [ ] **Step 2 : implémenter le formulaire** : titre et description des Global Constraints ; dates comme la Task 4 ; Déductible (aide « À reverser : <montant> », recalculée par `vatPayableCents` à la saisie, figée si déclarée) ou montant de l'acompte selon le type ; notes et justificatif comme la Task 4 ; le mois d'un acompte n'est pas modifiable.
- [ ] **Step 3 : implémenter `VatDepositFormDialog`** (bouton et titre « Nouvel acompte », sur le motif de `NewInvoiceHeaderButton`) : `SelectField` des `depositMonths` (`vatPeriodLabel`), montant, enregistrement par `saveVatDeclarationAction` sur `ACOMPTE_3514` ; effacement par `ClearDeclarationDialog` : `kind` `deposit` pour un acompte, `stored` pour une autre période sans `derived`, `derived` sinon.
- [ ] **Step 4 : vérifier**

Run : `just typecheck` puis `just lint-code`
Expected : verts, routes des deux vues comprises. Scénarios 4, 5 et 7 du spec au `/verify`.

---

### Task 6 : DESIGN.md

**Files:**
- Modify: `docs/DESIGN.md`

- [ ] **Step 1** (skill `design-doc`) : Mapping Composants, famille Overlays : `ConfirmDeleteDialog`, libellés facultatifs pour un effacement qui ne supprime pas la ligne ; § Icônes : table des statuts d'une déclaration. Relire les sections voisines.
