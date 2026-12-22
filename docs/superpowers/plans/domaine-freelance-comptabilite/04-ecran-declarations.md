# Écran Déclarations : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** livrer l'écran Déclarations de l'espace admin, en vues URSSAF et TVA, où chaque période déduite des factures donne ses montants à reporter, se déclare, se règle et reçoit son justificatif.

**Architecture:** deux sous-routes d'entités distinctes (`/admin/declarations/urssaf`, `/admin/declarations/tva`), chacune une `DataTable` à `sections` par année et pied de totaux (02), alimentée par les lectures du 03 ; formulaires `FormDialog` à récapitulatif `RecapPanel` ; effacement par le motif standard corbeille et `ConfirmDeleteDialog`.

**Tech Stack:** Next.js 16 (App Router, Server Components), React 19, shadcn/ui, Tailwind 4, lucide-react 1.87.0, Vitest 5 (projets `node`, `dom`).

**Spec:** `docs/superpowers/specs/domaine-freelance-comptabilite/04-ecran-declarations-design.md` (consomme les plans 02 et 03 du même dossier)

## Global Constraints

- Routes : `/admin/declarations` redirige vers `/admin/declarations/urssaf` (vue d'arrivée) ; `/admin/declarations/tva` ; menu Déclarations : URSSAF puis TVA
- Statut d'affichage : `A_DECLARER` `CircleDashed` `text-muted-foreground`, `DECLAREE` `CircleMinus` `text-info`, `PRELEVEE` `CircleCheck` `text-success`, `EN_RETARD` (« À déclarer » échue) `CircleAlert` `text-destructive`, libellé « En retard » ; `DECLARATION_STATUS_ICONS`, table de glyphes et de teintes (`muted`, `info`, `success`, `destructive`) passée à `tintedIcons`, rendue par `enumBadge`
- URSSAF, colonnes par défaut : Période, Factures liées, CA déclaré, Cotisations, Statut, Échéance, Prélèvement, Actions ; dans « Colonnes » : Année, Taux de cotisations, Déclaration, Justificatif, Notes
- TVA, colonnes par défaut : Période, Type, Factures liées, Base HT, Collectée, Déductible, À reverser, Statut, Échéance ; dans « Colonnes » : Année, Acomptes imputés, Déclaration, Prélèvement, Justificatif, Notes
- Factures liées : `BadgeList` `max={1}`, alignée à gauche, premier numéro lié à `/admin/facturation?detail=<id>`, « +N » en infobulle ; le récapitulatif du formulaire les liste toutes, liées
- Un libellé par donnée, le même en colonne, dans le récapitulatif et dans le formulaire (« Collectée », « Déductible », « CA déclaré », « Cotisations », « Factures liées »)
- Taux de cotisations (ACRE compris), lu sur `appliedRate` de la période (03), dans l'infobulle focusable de `ContributionsAmount` (02), jamais en colonne par défaut ; sans taux, son « Taux manquant »
- Nombres à droite en `tabular-nums` sans police mono, texte, badges et dates à gauche, dates en `formatDateOnly` ; toute valeur absente en `EmptyValue`
- Montants : URSSAF à l'euro (`formatEuros`), TVA au centime (`formatEuroCents`) ; récapitulatif arrondi à l'euro ; montant négatif signé, badge « Crédit » placé avant lui
- Méta des groupes : URSSAF « N périodes · X € déclarés · Y € de cotisations », TVA « N déclarations · X à reverser »
- Formulaires 640px (`FormDialog`), sans champ Statut ; ordre : récapitulatif, Déclaration et Prélèvement côte à côte, Échéance en pleine largeur, montants selon le type, Notes (`NotesField`), puis justificatif par `FileDropZone` avec « Fichier actuel : <nom> », PDF ou image
- Titres « Modifier la déclaration URSSAF : <mois> », « Modifier la déclaration de TVA : <période> » ; description « Dates, justificatif et notes de la période. Les montants viennent des factures encaissées. »
- Effacement, trois cas : période déduite (`derived`) → « Effacer la déclaration « <période> » ? », « Dates, notes et justificatif sont effacés. La période reste : elle vient des factures encaissées et repasse simplement « à déclarer ». », bouton « Effacer », attente « Effacement... » ; acompte → « Supprimer « Acompte <mois> » ? », « L'acompte n'est plus imputé à la CA12 de son exercice. » ; fiche hors régime → confirmation standard, « Cette période ne vient pas de votre régime actuel : elle disparaît de la liste. »
- Textes au vouvoiement, tokens du DESIGN.md
- Tests : AAA, noms en anglais, données fictives ; `just vitest <fichier>`
- Aucun `git commit` pendant l'exécution

## Review Focus

- **Période « À déclarer » au jour même de l'échéance** : pas encore en retard, libellé et glyphe neutres. Test en Task 1
- **Saisie d'une TVA déductible supérieure à la collectée** : « À reverser » négatif affiché signé avec « Crédit », pas tronqué à 0. Test en Task 1
- **Corbeille sur une période sans fiche** : absente, rien à effacer. Vérification en Task 4
- **Mois déjà doté d'un acompte** : absent du choix d'`AddVatDepositDialog`. Vérification en Task 5
- **`ConfirmDeleteDialog` sans les nouvelles props** : titre « Supprimer « … » ? » inchangé sur tous les écrans existants. Test en Task 2

---

### Task 1 : statut d'affichage, libellés et à reverser

**Files:**
- Modify: `src/lib/comptabilite/declarations.ts`
- Test: `src/lib/comptabilite/declarations.test.ts`

**Interfaces:**
- Consumes (03) : `DeclarationStatus`, `DECLARATION_STATUS_LABELS`, `VatPeriodKey`
- Produces :
  - `type DeclarationRowStatus = DeclarationStatus | "EN_RETARD"` ; `declarationRowStatus(period: { status: DeclarationStatus; dueOn: Date | null }, today: Date): DeclarationRowStatus` ; `DECLARATION_ROW_STATUS_LABELS` (`EN_RETARD` → « En retard ») ; `DECLARATION_STATUS_ICONS: Record<DeclarationRowStatus, IconComponent>` = `tintedIcons({ A_DECLARER: [CircleDashed, "muted"], DECLAREE: [CircleMinus, "info"], PRELEVEE: [CircleCheck, "success"], EN_RETARD: [CircleAlert, "destructive"] })` (`src/lib/tinted-icon.ts`)
  - `vatPeriodLabel(period: VatPeriodKey): string`
  - `vatPayableCents(collectedCents: number, deductibleCents: number, depositsImputedCents: number): number`

- [ ] **Step 1 : écrire les tests**
- `it.each` de `declarationRowStatus` au 2027-05-02 : « À déclarer » échue le 2027-04-30 → `EN_RETARD` ; échue le 2027-05-02 → `A_DECLARER` ; sans échéance → `A_DECLARER` ; déclarée échue → `DECLAREE`
- `it.each` de `vatPeriodLabel` : CA12 2027 → « Exercice 2027 » ; CA3 mensuelle de janvier 2027 → « Janvier 2027 » ; CA3 trimestrielle d'avril 2027 → « T2 2027 » ; acompte de juillet 2027 → « Acompte juillet 2027 »
- `it("returns a signed payable amount")` : `vatPayableCents(234000, 20000, 0)` → `214000` ; `vatPayableCents(10000, 16000, 0)` → `-6000`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/declarations.test.ts`
Expected : FAIL sur les nouveaux cas.

- [ ] **Step 3 : implémenter.**

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/comptabilite/declarations.test.ts`
Expected : PASS.

---

### Task 2 : composants partagés

**Files:**
- Create: `src/components/features/admin/display/RecapPanel.tsx`
- Modify: `src/components/features/admin/form/ConfirmDeleteDialog.tsx`
- Create: `src/components/features/admin/comptabilite/declarations/DriftAmount.tsx`
- Test: `src/components/features/admin/form/ConfirmDeleteDialog.test.tsx`, `src/components/features/admin/comptabilite/declarations/DriftAmount.test.tsx`

**Interfaces:**
- Produces :
  - `RecapPanel({ items }: { items: readonly { label: string; value: ReactNode }[] })` : bloc pleine largeur (`sm:col-span-2`), `bg-muted`, bordure, `rounded-lg`, `p-3`, grille de `TitledBlock` (`count` = nombre de paires), libellé `text-xs text-muted-foreground`, valeur `text-sm tabular-nums` (maquette `ursRecap`)
  - `ConfirmDeleteDialog` : props optionnelles `title?: string`, `confirmLabel?: string`, `pendingLabel?: string` (attente du bouton, « Suppression... » par défaut) et `triggerLabel?: string` (nom accessible de la corbeille, « Supprimer <nom> » par défaut)
  - `DriftAmount({ children, drift }: { children: ReactNode; drift: { declared: string; current: string } | null })` : glyphe `TriangleAlert` `text-warning` dans un `FocusableTooltip` « Déclaré : <declared>. Factures actuelles : <current>. » quand `drift` ; l'appelant formate le montant figé de la ligne et le montant courant de `period.drift` (03 : `currentRevenueEuros`, `currentBaseCents`, `currentCollectedCents`)

- [ ] **Step 1 : écrire les tests** (projet `dom`) :
- `it("keeps the default delete title without the new props")` → « Supprimer « Acme » ? »
- `it("uses the given title, confirm, pending and trigger labels")` → titre et bouton « Effacer », corbeille nommée « Effacer la déclaration février 2027 »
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
- Create: `src/app/admin/(protected)/declarations/page.tsx` (redirection)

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
- Create: `src/app/admin/(protected)/declarations/urssaf/page.tsx` (gabarit de la Task 3)
- Create: `src/components/features/admin/comptabilite/declarations/UrssafDeclarationsTable.tsx`, `declaration-columns.tsx`, `declaration-table-widths.ts`, `UrssafDeclarationFormDialog.tsx`, `ClearDeclarationDialog.tsx`

**Interfaces:**
- Consumes : `AdminUrssafPeriod`, `saveUrssafDeclarationAction`, `clearUrssafDeclarationAction` (03) ; `DataTable` `sections`/`footer`, `ContributionsAmount` (02) ; `enumBadge` ; Tasks 1 et 2
- Produces : `UrssafDeclarationsTable({ periods, today, publisherCompanyId }: { periods: readonly AdminUrssafPeriod[]; today: Date; publisherCompanyId: CompanyId | null })` ; `ClearDeclarationDialog(props: { periodLabel: string; kind: "derived" | "deposit" | "stored"; onDelete: () => Promise<DeleteResult<never>> })`

- [ ] **Step 1 : implémenter la table** : colonnes et défauts des Global Constraints (largeurs en multiples de 8 dans `declaration-table-widths.ts`, règle `.claude/rules/shadcn-ui/admin.md`) ; `sections` par année, méta de la maquette ; pied CA et cotisations ; facettes Année et Statut ; recherche sur le mois et les numéros ; `DriftAmount` sur le CA ; colonne Actions : crayon toujours, corbeille seulement si `record` ; clic de ligne → formulaire.
- [ ] **Step 2 : implémenter le formulaire** : titre et description des Global Constraints, `RecapPanel` (Période, Factures liées, CA déclaré, Cotisations ; montants figés si déclarée), `OptionalDateField` Déclaration et Prélèvement, Échéance pré-remplie, `NotesField`, puis `FileDropZone` (« Fichier actuel : … »), erreurs par `useSaveFeedback`.
- [ ] **Step 3 : implémenter l'effacement** par `ClearDeclarationDialog` (`ConfirmDeleteDialog` aux trois cas des Global Constraints, `successMessage` « Déclaration effacée » ; une période URSSAF est toujours `derived`).
- [ ] **Step 4 : vérifier**

Run : `just typecheck` puis `just lint-code`
Expected : verts. Scénarios 1, 2, 3 et 6 du spec au `/verify`.

---

### Task 5 : vue TVA, formulaire et acompte

**Files:**
- Create: `src/app/admin/(protected)/declarations/tva/page.tsx` (gabarit de la Task 3 ; elle lance sa lecture sans `await` et passe la promesse à la section et à `AddVatDepositButton`, en `actions`)
- Create: `src/components/features/admin/comptabilite/declarations/VatDeclarationsTable.tsx`, `VatDeclarationFormDialog.tsx`, `AddVatDepositDialog.tsx`, `AddVatDepositButton.tsx`

**Interfaces:**
- Consumes : `AdminVatPeriod`, `findVatDeclarationsForAdmin` (rend `regimeIncomplete`, `depositMonths`), `saveVatDeclarationAction`, `clearVatDeclarationAction` (03) ; Tasks 1, 2 et 4
- Produces : `VatDeclarationsTable({ data, today, publisherCompanyId }: { data: { periods: readonly AdminVatPeriod[]; regimeIncomplete: boolean; vatLiable: boolean; depositMonths: readonly Date[] }; today: Date; publisherCompanyId: CompanyId | null })` ; `AddVatDepositButton({ data }: { data: Promise<{ depositMonths: readonly Date[] }> })`, bouton d'en-tête

- [ ] **Step 1 : implémenter la table** : colonnes et défauts des Global Constraints ; `sections` par année, méta « N déclarations · X à reverser » ; pied base, collectée, déductible, à reverser ; à reverser négatif signé, badge « Crédit » avant le montant ; `DriftAmount` sur base et collectée ; sans période, `EmptyState` « Aucune déclaration de TVA », description « Votre entreprise est en franchise en base de TVA. » si `vatLiable` est faux, sinon « La première période apparaîtra une fois écoulée. » ; `regimeIncomplete` → `Alert` « Renseignez la périodicité des CA3 sur la fiche de votre entreprise » avec lien vers la fiche de `publisherCompanyId`.
- [ ] **Step 2 : implémenter le formulaire** : titre et description des Global Constraints ; `RecapPanel` (Période, Factures liées, Base HT, Collectée, Acomptes imputés, À reverser, ce dernier recalculé par `vatPayableCents` à la saisie, égal au montant saisi pour un acompte, figé si déclarée) ; dates comme la Task 4 ; Déductible (aide « TVA de vos achats pro de la période ») ou montant de l'acompte selon le type ; notes et justificatif comme la Task 4 ; le mois d'un acompte n'est pas modifiable.
- [ ] **Step 3 : implémenter `AddVatDepositDialog`** : `SelectField` des `depositMonths` (`vatPeriodLabel`), montant, enregistrement par `saveVatDeclarationAction` sur `ACOMPTE_3514` ; effacement par `ClearDeclarationDialog` : `kind` `deposit` pour un acompte, `stored` pour une autre période sans `derived`, `derived` sinon.
- [ ] **Step 4 : vérifier**

Run : `just typecheck` puis `just lint-code`
Expected : verts, routes des deux vues comprises. Scénarios 4, 5 et 7 du spec au `/verify`.

---

### Task 6 : DESIGN.md

**Files:**
- Modify: `docs/DESIGN.md`

- [ ] **Step 1** (skill `design-doc`) : Mapping Composants, famille Overlays : `RecapPanel`, récapitulatif en tête d'une modale de saisie (montants à reporter) ; `ConfirmDeleteDialog` : libellés facultatifs pour un effacement qui ne supprime pas la ligne ; § Icônes : table des statuts d'une déclaration. Relire les sections voisines.
