# Placements, relevés, gain et répartition : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** suivre chaque placement par ses relevés datés et leur rapport joint, séparer ce qui a été versé du gain, comparer la répartition à sa cible et porter les versements programmés dans le budget.

**Architecture:** deux modèles dans le schema `finances` (`Placement`, `PlacementStatement`), le placement servant de verrou et de version à ses relevés. Le versé d'un relevé est une donnée saisie, que le formulaire pré-remplit par une fonction pure ; gain, rendement, année, répartition et valeur en fin d'année sont des fonctions pures de `src/lib/finances/`. Écran Investissement en deux vues par segment de route. Le Budget reçoit une nature de ligne, un groupe et une vue.

**Tech Stack:** Prisma 7 + PostgreSQL 18, Zod 4, Next.js 16 (Server Actions), React 19, shadcn/ui, recharts par `components/ui/chart.tsx` (aire et anneau), Vitest 5, AWS SDK S3 vers R2, module de chiffrement de `finances/01`.

**Spec:** `docs/superpowers/specs/finances/04-placements-design.md`

## Global Constraints

- Prérequis sur la branche avant la première tâche : `finances/01`, `02` et `03` implémentés (`src/server/finances/storage.ts`, vue `prets` du Budget, `budgetVitalCents`). Absents : s'arrêter et le dire
- Enums (schema `finances`) : `PlacementCategory { ACTIONS OR CRYPTO EPARGNE RETRAITE }`, `PlacementStatus { EN_COURS EN_PAUSE CLOTURE }`
- Montants en centimes (`Int`) ; `paidInCents` signé et facultatif ; `targetShare` entier de 1 à 100 ; `paymentDay` de 1 à 31, ramené au dernier jour du mois ; jours en `@db.Date` à minuit UTC
- Versé d'un relevé : saisi, jamais recalculé par le serveur ; absent sur le premier relevé d'un placement, refusé s'il y est saisi
- Versé proposé = nombre de `paymentDay` dans `]relevé précédent, date du relevé]` × `monthlyPaymentCents` ; 0 si le placement n'est pas `EN_COURS` ; `null` sans relevé précédent
- Gain d'un relevé = `valueCents − valeur précédente − paidInCents` ; rendement = gain ÷ (valeur précédente + `paidInCents`) ; inconnus sans relevé précédent ou sans `paidInCents` ; base `<= 0` : gain connu, rendement `null`
- Année `Y` d'un placement : début = dernier relevé d'avant le 1er janvier `Y` ; versé = somme des `paidInCents` des relevés de `Y` ; gain = dernière valeur de `Y` − début − versé. Aucun relevé en `Y` : `empty`. Relevé en `Y` sans début, ou un `paidInCents` manquant : `unknown`
- Placement investi : catégorie `ACTIONS`, `OR` ou `CRYPTO`, `targetShare` alors exigé ; nul pour `EPARGNE` et `RETRAITE`. Répartition : investis non clôturés ayant un relevé
- Valeur en fin d'année : dernier relevé au 31 décembre ou avant, reporté ; un placement clôturé ne compte plus après l'année de son dernier relevé ; axe du premier relevé à l'année du jour, sept années au plus (les dernières)
- Affichage du gain : pourcentage signé à une décimale (« +3,7 % »), montant signé à l'euro dessous (« +700 € ») ; écart en points : « +5 pts », « −10 pts », « 0 pt » ; « Inconnu » avec l'infobulle de sa raison : « Premier relevé : le gain se calcule à partir du suivant » ou « Versements non saisis : le gain ne se calcule pas »
- Fichier d'un relevé : `MISSION_DOCUMENT_EXTENSIONS`, clé `freelance/finances/placements/<jeton>.<ext>`
- Chaque écriture d'un relevé verrouille le placement (`lockRow(tx, "Placement", id)`) et touche `Placement.updatedAt`
- Libellés : « Placement » (première colonne), « Nom », « Établissement », « Catégorie » (Actions, Or, Crypto, Épargne, Retraite), « Support », « Versement mensuel », « Jour du versement », « Cible (%) » (colonne « Cible »), « Statut » (En cours, En pause, Clôturé), « Valeur », « Versé en `<année>` », « Gain de `<année>` », « Relevé le », « Notes » ; relevé : « Valeur », « Relevé le », « Versé depuis le dernier relevé », « Rapport » ; colonnes de la vue Par année : « Versé », « Gain »
- Glyphes : catégories `TrendingUp`, `Coins`, `Network`, `Wallet`, `CalendarRange` ; statuts `CircleDashed` info, `CirclePause` warning, `CircleCheck` muted, par `tintedIcons`
- Logs `placement:created`, `placement:updated`, `placement:deleted`, `placement:statement_saved`, `placement:statement_deleted`, `placement:orphan_file` et leurs `*_failed` : ids et clés seulement
- Aucun nom de placement dans une réponse d'outil MCP ; aucune entité de finances côté outils
- Rules et recette `/verify` : modifiées en suivant `Skill[rules-doc]` et `Skill[verify-creator]`
- Tests : AAA, noms en anglais, données fictives (Globex Bourse, Initech Assurances) ; `just vitest <fichier>` et `just typecheck`. Depuis un worktree, jamais `just db` ni `docker compose`

## Review Focus

- **Versement sauté** : un versé corrigé de 3 600,00 € à 2 700,00 € fait passer le gain de 700,00 € à 1 600,00 €, sans que rien ne le recalcule ensuite. Tests en Tasks 2 et 4
- **Premier relevé de l'année pas encore pris** : « Versé en » et « Gain de » vides, le placement n'étant pas compté parmi les inconnus. Test en Task 3
- **Versement le jour du relevé** : un relevé daté du jour de versement le compte, le relevé précédent daté de ce jour ne le compte pas deux fois. Test en Task 2
- **Rapport lisible sans session** : la route publique répond 404, l'objet est chiffré. Test en Task 4
- **Formulaire du placement ouvert pendant qu'un relevé s'enregistre** : refusé `stale`. Test en Task 4

---

### Task 1 : modèles, migration, ids et helpers de test

**Files:**
- Modify: `prisma/schema.prisma`, `src/lib/ids.ts`, `src/server/record-version.ts`, `src/testing/test-tables.ts`, `src/testing/prisma.ts`, `src/testing/finances.ts`
- Create: `prisma/migrations/<horodatage>_placements/migration.sql`
- Test: `src/server/finances/schema.integration.test.ts` (ajouts)

**Interfaces:**
- Produces (Prisma, `@@schema("finances")`) :
  - `Placement { id uuid(7), name, companyId String, company Company onDelete Restrict, category PlacementCategory, vehicle String, targetShare Int?, monthlyPaymentCents Int @default(0), paymentDay Int?, status PlacementStatus @default(EN_COURS), notes String?, createdAt, updatedAt @db.Timestamptz, statements, @@index([companyId]) }`
  - `PlacementStatement { id, placementId, placement onDelete Cascade, on @db.Date, valueCents Int, paidInCents Int?, fileKey String? @unique, fileName String?, size Int?, createdAt, updatedAt, @@unique([placementId, on]) }`
  - `Company.placements Placement[]`
- Produces : `placementIdSchema`, `placementStatementIdSchema` et leurs types ; `Placement` dans `LOCKABLE_TABLES` ; les deux tables dans `TABLE_SCHEMAS` et `FINANCE_TEST_TABLES` ; `seedPlacement(data?: { placement?: Partial<Prisma.PlacementUncheckedCreateInput>; statements?: readonly { on: Date; valueCents: number; paidInCents?: number | null }[] }): Promise<PlacementId>` (défauts : « ETF Monde », `ACTIONS`, support « PEA », cible 65, 30000 par mois le 15, `EN_COURS`, entreprise semée, relevés de 1420000 au 2025-12-31 sans versé et de 1850000 au 2026-12-31 avec 360000 de versé)

- [ ] **Step 1 : écrire les tests**
- `it("rejects amounts, targets and days out of range")` : `valueCents: -1`, `monthlyPaymentCents: -1`, `targetShare: 0` et `101`, `paymentDay: 32`
- `it("wants a payment day with a monthly payment")` → `Placement_paymentDay_check`
- `it("accepts a negative paid-in amount")`
- `it("refuses a half-filled report")` : `fileKey` sans `fileName` → `PlacementStatement_file_check`
- `it("keeps one statement per day")` → `P2002`
- `it("removes its statements with a placement")` ; `it("keeps a company a placement points to")` → `P2003`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/finances/schema.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `pnpm prisma migrate dev --create-only --name placements`, `CHECK` écrits à la main : `"valueCents" >= 0`, `"monthlyPaymentCents" >= 0`, `"targetShare" BETWEEN 1 AND 100`, `"paymentDay" BETWEEN 1 AND 31`, `"monthlyPaymentCents" = 0 OR "paymentDay" IS NOT NULL`, `("fileKey" IS NULL) = ("fileName" IS NULL) AND ("fileKey" IS NULL) = ("size" IS NULL)`, `"size" > 0`. `pnpm prisma migrate deploy`, `pnpm prisma generate`. Prisma qui propose de réinitialiser la base : refuser et s'arrêter.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 2 : versé proposé, gain, rendement et année d'un placement

**Files:**
- Create: `src/lib/finances/placements.ts`
- Test: `src/lib/finances/placements.test.ts`

**Interfaces:**
- Produces :
  - `interface StatementLine { on: Date; valueCents: number; paidInCents: number | null }`, `interface PlacementLine { category; status; targetShare: number | null; monthlyPaymentCents: number; paymentDay: number | null; statements: readonly StatementLine[] }` (relevés du plus récent au plus ancien, tout en `readonly`)
  - `PLACEMENT_CATEGORIES`, `PLACEMENT_CATEGORY_LABELS`, `PLACEMENT_CATEGORY_ICONS`, `PLACEMENT_STATUS_LABELS`, `PLACEMENT_STATUS_ICONS`, `PLACEMENT_FIELD_LABELS`, `STATEMENT_FIELD_LABELS`
  - `suggestedPaidInCents(placement: Pick<PlacementLine, "status" | "monthlyPaymentCents" | "paymentDay">, previousOn: Date | null, on: Date): { cents: number; payments: number } | null`
  - `type Gain = { kind: "known"; cents: number; rate: number | null } | { kind: "unknown"; reason: GainUnknownReason }`, `type GainUnknownReason = "first" | "paid_in_missing"`
  - `statementGain(statement, previous: StatementLine | null): Gain`
  - `type YearFigures = { kind: "empty" } | { kind: "unknown"; reason: GainUnknownReason; paidInCents: number | null } | { kind: "known"; paidInCents: number; gainCents: number; rate: number | null }`
  - `yearFigures(placement, year: number): YearFigures`
  - `latestStatement(placement): StatementLine | null`, `isInvested(placement): boolean`
  - `nextPaymentOn(placement, today): Date | null`
  - `formatGainRate(rate: number): string`, `formatGap(points: number): string`

- [ ] **Step 1 : écrire les tests**
- `suggestedPaidInCents`, 300,00 € le 15 : `]2025-12-31, 2026-12-31]` → 12 versements, 360000 ; `]2026-12-31, 2027-03-10]` → 2, 60000 ; `]2027-03-10, 2027-03-15]` → 1 (jour du relevé compris) ; `]2027-03-15, 2027-04-14]` → 0 (relevé précédent exclu) ; jour 31 sur `]2027-01-31, 2027-02-28]` → 1 ; versement nul → 0 ; `EN_PAUSE` et `CLOTURE` → 0 ; sans relevé précédent → `null`
- `statementGain` : 1980000 après 1850000 avec 60000 → 70000, taux 0,0366 ; `unknown` sans précédent ou sans versé ; `rate: null` sur une base nulle ou négative ; `it("moves the gain when the paid-in amount is corrected")` : 1850000 après 1420000, 360000 → 70000, puis 270000 → 160000, taux 0,0947
- `it("accepts a withdrawal")` : versé de −100000
- `yearFigures` : plusieurs relevés dans l'année (versés additionnés, dernière valeur) ; aucun relevé dans l'année → `empty` ; relevé dans l'année sans relevé antérieur → `unknown` ; un versé manquant → `unknown`
- `nextPaymentOn` : jour de lecture compris ; jour 31 en février → 2027-02-28 ; placement en pause ou sans versement → `null`
- formats : « +3,7 % », « −0,5 % », « +5 pts », « −10 pts », « 0 pt »

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/placements.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** en fonctions pures, calculs en UTC.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS.

---

### Task 3 : lignes, indicateurs, répartition et valeur en fin d'année

**Files:**
- Create: `src/lib/finances/placement-views.ts`
- Test: `src/lib/finances/placement-views.test.ts`

**Interfaces:**
- Consumes : Task 2
- Produces :
  - `PLACEMENT_VIEWS = ["placements", "annees"] as const`, `type PlacementView`
  - `interface AdminPlacement` (dans `src/server/queries/finances.ts`, à côté d'`AdminLoan`) : champs de `Placement`, `id: PlacementId`, `version`, `company: CompanyRef`, `statements` avec `id`, `file: StoredFile | null`
  - `type PlacementGroup = "invested" | "savings"`, libellés « Investis », « Épargne et retraite », `placementGroupMeta(rows): string`
  - `placementFooter(rows, year): { monthlyPaymentCents; valueCents; paidInCents; gainCents }`
  - `placementIndicators(placements, today): { valueCents; investedCents; gain: { rate: number | null; cents: number; unknown: readonly string[] }; monthlyPaymentCents; fedCount: number; widestGap: { name; points: number } | null }`
  - `allocation(placements): readonly { id; name; category; valueCents; share: number; target: number; gap: number }[]`
  - `interface StatementRow { id: PlacementStatementId; placement: AdminPlacement; statement; year: number; previousValueCents: number | null; gain: Gain }`, `statementRows(placements): readonly StatementRow[]`
  - `yearGroupMeta(rows): string` (« 5 relevés · 37 620 € · gain +5,1 % (+1 600 €) »), `statementFooter(rows): { paidInCents; gainCents }`
  - `yearEndValues(placements, today): readonly { year: number; investedCents: number; savingsCents: number }[]`

- [ ] **Step 1 : écrire les tests**, lecture au 2027-03-15
- `it("totals non-closed placements and names those whose gain is unknown")` : un placement au seul relevé du 2027-02-01 nommé ; le placement de départ, sans relevé en 2027, absent de la liste ; taux `null` sans base
- `it("counts monthly payments of running placements only")`
- `it("splits invested placements against their target")` : 14 000,00 €, 2 000,00 €, 4 000,00 € aux cibles 65, 20, 15 → parts 70, 10, 20, écarts +5, −10, +5 ; livret sans cible absent ; `widestGap` à −10
- `it("leaves closed and statement-less placements out of the allocation")`
- `it("carries the last statement forward at year end")` ; `it("stops a closed placement after its last year")` ; `it("keeps the last seven years")` ; deux séries
- `it("values a year group with one statement per placement")` ; gain du groupe = somme des gains connus ÷ (valeur de début de chaque placement + ses versés) ; `it("totals paid-in and gain in the yearly footer")`
- `it("writes the group meta in singular and plural")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/placement-views.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `previousValueCents` voyage sur la ligne : `meta` ne reçoit que les lignes filtrées de son groupe.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS.

---

### Task 4 : schémas de saisie, écritures, rapport et actions

**Files:**
- Create: `src/lib/schemas/placement.ts`, `src/lib/finances/placement-files.ts`, `src/server/finances/placements.ts`, `src/server/actions/placements.ts`, `src/server/actions/placements.types.ts`
- Modify: `src/lib/asset-keys.ts`, `src/server/queries/assets.ts`, `src/server/finances/storage.ts`, `src/server/queries/finances.ts`, `docs/ARCHITECTURE.md`, `docs/PRODUCTION.md`
- Test: `src/lib/schemas/placement.test.ts`, `src/server/finances/placements.integration.test.ts`, `src/server/actions/placements.test.ts`, `src/lib/asset-keys.test.ts`, `src/server/queries/assets.integration.test.ts` (ajouts)

**Interfaces:**
- Consumes : Tasks 1 et 2 ; `putFinanceFile`, `discardFinanceFiles` (`03`) ; `checkFile`, `withCheckedStoredFile` ; `lockRow`, `checkRowVersion` ; `saveEntity`, `deleteEntity`, `formStateHandlers`, `withFormVersion`
- Produces :
  - `placementSchema` : `name`, `companyId`, `category`, `vehicle`, `monthlyPaymentCents` (vide → 0), `paymentDay`, `targetShare`, `status`, `notes` ; `statementSchema` : `placementId`, `valueCents`, `on`, `paidInCents` facultatif et signé
  - `placementReportKey(token, extension)`, dossier `freelance/finances/placements` dans `FOLDER_CAPTIONS` et `RecordFolder` (« Rapports de placement »)
  - `type PlacementWriteError = { code: "not_found" } | { code: "stale" } | { code: "company_not_found" } | { code: "payment_day_missing" } | { code: "statement_in_future" } | { code: "statement_date_taken" } | { code: "last_statement" } | { code: "paid_in_on_first" } | MissionFileError`
  - `createPlacement(input)`, `updatePlacement(id, input, expectedVersion?: string)`, `deletePlacement(id)`, `saveStatement(statementId | null, input, file: File | null, expectedVersion?: string)` (rend `{ id, fileKey: string | null, previousFileKey: string | null }`, forme que lit le dépôt par outil de `07`), `deleteStatement(placementId, statementId)`, en `DomainResult`, et leurs actions suffixées `Action`
  - `findPlacementsForAdmin(): Promise<{ placements: readonly AdminPlacement[]; companies: readonly CompanyOption[] }>`

- [ ] **Step 1 : écrire les tests**
- Schéma : `it("rejects a target out of range")` ; `it("asks a payment day with a monthly payment")` ; `it("rejects a statement in the future")` ; `it("accepts a negative paid-in amount")`
- Domaine :
  - `it("stores the paid-in amount as entered")` puis `it("never recomputes it")` : versement mensuel changé, relevé inséré avant, date du relevé changée → `paidInCents` inchangé
  - `it("refuses a paid-in amount on the first statement")` → `paid_in_on_first`, sur le champ ; `it("keeps the paid-in amount of a statement that became the first")` : premier relevé supprimé, le suivant renvoyé à l'identique avec un rapport → accepté, versé inchangé
  - `it("refuses a second statement on a day")` → `statement_date_taken` ; `it("keeps the last statement")` → `last_statement`
  - `it("keeps the placement of a statement")` : `placementId` ignoré à la modification
  - `it("refuses the placement form once a statement was saved")` → `stale`
  - `it("stores an encrypted report")` (objet commençant par `TGPF`) ; `it("answers 404 on the public route")` ; `it("replaces a report and removes the old file")` ; `it("removes the file when the write fails")` ; `it("removes its reports with a placement")` ; `it("removes its report with a statement")`
  - `it("counts a report as used")` dans l'écran Assets
- Actions : `it("refuses without a session before any read")` pour chacune ; `it("refuses a deposit without calling R2")` ; `it("puts a domain refusal on its field")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/schemas/placement.test.ts src/server/finances/placements.integration.test.ts src/server/actions/placements.test.ts src/lib/asset-keys.test.ts src/server/queries/assets.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Messages : « Indiquez le jour du versement. », « Un relevé ne peut pas être daté dans le futur. », « Un relevé existe déjà à cette date : modifiez-le. », « Un placement garde au moins un relevé. », « Le premier relevé d'un placement n'a pas de versé. » Ligne du dossier dans `docs/ARCHITECTURE.md`, formats déposés dans `docs/PRODUCTION.md`.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 5 : écran Investissement, vue Placements

**Files:**
- Modify: `src/lib/admin/routes.ts`, `src/config/admin-nav-items.ts`, `.claude/rules/shadcn-ui/admin.md`
- Create: `src/app/admin/(protected)/investissement/page.tsx`, `loading.tsx`, `src/components/features/admin/finances/investissement/` (`PlacementsViewPage.tsx`, `PlacementsTable.tsx`, `placement-columns.tsx`, `placement-table-widths.ts`, `placement-detail.tsx`, `PlacementIndicators.tsx`, `AllocationCard.tsx`, `YearEndValueCard.tsx`, `GainCell.tsx`, `PlacementFormDialog.tsx`, `PlacementFields.tsx`, `StatementFormDialog.tsx`, `StatementsBlock.tsx`, `DeletePlacementDialog.tsx`, `DeleteStatementDialog.tsx`, `PlacementHeaderButtons.tsx`)
- Test: `src/config/admin-nav-items.test.ts` (ajout)

**Interfaces:**
- Consumes : Tasks 2 à 4 ; `AdminListPage`, `FactGrid`, `FactCard`, `Card`, `Chart`, `Table`, `DataTable`, `TitleCell`, `StackedCell`, `CompanyLogoTile`, `Tooltip`, `useRowDetail`, `DetailDialog`, `ItemLine`, `useDeleteItem`, `FormDialog`, `CompanyCombobox`, `FileDropZone`, `ConfirmDeleteDialog`
- Produces : `ADMIN_PLACEMENTS_PATH = "/admin/investissement"`, `ADMIN_PLACEMENT_VIEW_PATHS: Record<PlacementView, Route>` (`placements` à la racine, `/annees`), `placementDetailHref(id)` ; entrée Investissement avec `href` et `subItems` Placements, Par année ; `<PlacementsViewPage view />` ; `<GainCell gain />` ; `<StatementFormDialog />` réemployé par la Task 6

- [ ] **Step 1 : écrire le test** `it("lands on Placements, then lists Par année")`.

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/config/admin-nav-items.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter**, maquette ouverte sur `isInvestissement` (vue `placements`), `placement-form`, `releve-form`, la vue détail d'un placement, `delete-placement` et `delete-releve`.
- Titre « Investissement », sous-titre « Valeur, versements et gain de chaque placement. », actions « Nouveau relevé » (contour) et « Nouveau placement »
- Indicateurs : Valeur totale (aide « dont … investis »), Gain de `<année>` (aide : montant, « versements déduits », « sans <noms> » pour les inconnus), Versements (« … par mois », aide : nombre de placements alimentés), Plus gros écart (aide : nom du placement, « sous la cible » ou « au-dessus de la cible »)
- Carte « Répartition des placements investis », « L'épargne et la retraite n'y entrent pas. » : anneau (premier de l'app : `PieChart` de recharts par `components/ui/chart.tsx`, couleurs `--chart-1` à `--chart-5`, queue regroupée en « Autres » au-delà de cinq placements investis, total investi au centre) et table Catégorie, Valeur, Part, Cible, Écart, une ligne par placement, son nom sous la catégorie
- Carte « Valeur en fin d'année », « Pour `<année>`, la dernière valeur relevée. » : aire à deux séries
- Table : Placement, Statut, Catégorie, Versement mensuel, Valeur, Versé en `<année>`, Gain de `<année>`, Relevé le, puis masquées Support, Cible, Notes, et Actions. Groupes « Investis » puis « Épargne et retraite ». Pied : `placementFooter`. Première colonne : `CompanyLogoTile` `md`, sous-titre à l'établissement. Gain par `GainCell` : `StackedCell` aligné à droite, « Inconnu » en `muted` avec son infobulle, vide pour `empty`. Largeurs de la maquette puis remesurées
- Vue détail : sous-titre au support, badge de statut ; Catégorie, Établissement (`CompanyLink`), Valeur et sa date, Gain de `<année>`, Versement mensuel et son jour, Part et cible (« Hors répartition » sans cible) ; Notes ; bloc Relevés (bouton « Nouveau relevé », ligne : valeur, versé, gain, lien du rapport, date ; crayon ; corbeille absente du dernier relevé)
- Formulaire d'un placement : Nom, Établissement, Catégorie, Support, Versement mensuel (aide « Apparaît dans Budget »), Jour du versement, Cible (%) (exigée d'un placement investi, désactivée pour Épargne et Retraite), Statut, Notes en dernier
- Formulaire d'un relevé, identique à l'ajout et à la modification : Placement (figé à la modification), Valeur, Relevé le, Versé depuis le dernier relevé, zone de dépôt du rapport. Le champ du versé se pré-remplit par `suggestedPaidInCents` et suit le placement et la date tant qu'il n'a pas été modifié à la main ; son aide donne la proposition (« Proposé : 12 versements de 300 € ») ; il est absent quand le relevé est le premier du placement
- Un relevé ouvert depuis la vue détail : la vue se ferme par `closeThen`, la modale s'ouvre, l'enregistrement rouvre la vue détail
- Toasts : « Placement créé », « Placement mis à jour », « Placement supprimé », « Relevé créé », « Relevé mis à jour », « Relevé supprimé »
- Rule : exception d'Investissement au § Vues d'une liste (Placements en tête et en arrivée, décision du propriétaire du 2026-12-24)

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, puis `just typecheck` et `just lint`. Expected : PASS.

- [ ] **Step 5 : contrôler le rendu.** `just dev`, `just dev-login`, `/admin/investissement` à 1280 et 390 px, clair et sombre : table sans défilement horizontal à 1280 px, en-têtes sur deux lignes au plus, cellules de gain alignées à droite sur leurs deux lignes, anneau et aire lisibles dans les deux thèmes, formulaire d'un relevé identique à l'ajout et à la modification. Un écart à la maquette hors de ceux du spec se signale.

---

### Task 6 : vue Par année

**Files:**
- Create: `src/app/admin/(protected)/investissement/annees/page.tsx`, `loading.tsx`, `src/components/features/admin/finances/investissement/StatementsTable.tsx`, `statement-columns.tsx`
- Modify: `src/components/features/admin/finances/investissement/PlacementsViewPage.tsx`, `placement-table-widths.ts`

**Interfaces:**
- Consumes : `statementRows`, `yearGroupMeta`, `statementFooter`, `yearEndValues`, `StatementFormDialog`, `GainCell`, `YearEndValueCard`

- [ ] **Step 1 : implémenter**, maquette ouverte sur `isInvestissement` (vue `annees`).
- Titre « Relevés par année », sous-titre « La valeur de chaque placement à chaque relevé, ce qui a été versé et le gain. », action « Nouveau relevé »
- Carte « Valeur en fin d'année », puis la table : Placement, Catégorie, Valeur (au centime), Versé, Gain, Relevé le, Rapport (lien vers le fichier), Actions (crayon ; corbeille absente du dernier relevé du placement). Groupes par année décroissante, méta `yearGroupMeta`. Filtres Année et Catégorie. Pied : `statementFooter`
- Clic d'une ligne : vue détail de son placement, en place (`useRowDetail` reçoit les placements, l'id de la ligne se ramène à celui de son placement)

- [ ] **Step 2 : vérifier**

Run : `just typecheck` et `just lint`. Expected : PASS. Puis contrôle du rendu à 1280 et 390 px, clair et sombre, comme en Task 5.

---

### Task 7 : versements dans le Budget

**Files:**
- Modify: `src/lib/finances/budget-views.ts`, `src/server/queries/finances.ts`, `src/lib/admin/routes.ts`, `src/config/admin-nav-items.ts`, `src/components/features/admin/finances/budget/` (`BudgetViewPage.tsx`, `BudgetTable.tsx`, `budget-columns.tsx`, `budget-table-widths.ts`, `BudgetIndicators.tsx`), `.claude/rules/shadcn-ui/admin.md`
- Create: `src/app/admin/(protected)/budget/versements/page.tsx`, `loading.tsx`
- Test: `src/lib/finances/budget-views.test.ts`, `src/server/queries/finances.integration.test.ts`, `src/config/admin-nav-items.test.ts` (ajouts)

**Interfaces:**
- Consumes : `nextPaymentOn`, `placementDetailHref`, `monthlyBreakdown` et `budgetVitalCents` (`03`)
- Produces : `BUDGET_VIEWS` reçoit `versements`, `ADMIN_BUDGET_VIEW_PATHS.versements` ; `BudgetRow` reçoit `{ kind: "payment"; id: PlacementId; placement: AdminPlacement }` ; `BudgetGroup` reçoit `"payments"` (« Versements », après `loans`) ; `findBudgetForAdmin` rend aussi `placements`

- [ ] **Step 1 : écrire les tests**, lecture au 2027-03-15, à la suite des données de `03` (472,00 € par mois en `all`)
- `it("adds running payments after loans")` : placement de départ → 772,00 € par mois en `all`, groupe « Versements » entre « Prêts » et « Achats ponctuels », prochain prélèvement le 2027-03-15
- `it("keeps payments out of the vital minimum")` → 47200
- `it("leaves out paused, closed and unfed placements")`
- `it("lists payments alone on the versements view, without groups or vital minimum")`
- `it("breaks the monthly cost down over three groups")` : « 218,00 € de dépenses, 254,00 € de prêts, 300,00 € de versements »
- `it("brings a payment on day 31 back to the month end")`
- menu : sous-entrées Tout, Perso, Pro, Prêts, Versements
- Intégration : scénario 6 du spec de bout en bout

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/budget-views.test.ts src/server/queries/finances.integration.test.ts src/config/admin-nav-items.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Ligne de versement : usage Perso, catégorie « Placement » (glyphe `ChartPie`), fréquence « Mensuel », sous-titre à l'établissement, action unique « Ouvrir <nom> dans Investissement », clic vers `placementDetailHref`. Vue `versements` : titre « Versements programmés », sous-titre « Le versement mensuel de chaque placement. », action « Ouvrir Investissement », colonnes Usage, Catégorie et Fréquence absentes, aucun groupe. Sous-titres de Tout et Perso du spec. Aide du minimum vital : « dépenses et prêts, sans les versements ». Rule : exception de Budget étendue à la vue Versements.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, puis `just typecheck` et `just lint`. Expected : PASS.

---

### Task 8 : entreprise liée, seed, recette `/verify`, registre

**Files:**
- Modify: `src/server/queries/companies.ts`, `src/server/crm/companies.ts`, `src/lib/crm/companies.ts`, `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/components/features/admin/companies/DeleteCompanyDialog.tsx`, `src/server/mcp/crm/delete-refusals.ts`, `src/server/mcp/crm/entities/company.ts`, `src/server/mcp/crm/tools-list.snapshot.json`, `prisma/seed.ts`, `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/scripts/budget.mjs`, `.claude/skills/verify/SKILL.md`, `docs/registre-traitements.md` (hors dépôt)
- Create: `.claude/skills/verify/scripts/investissement.mjs`
- Test: `src/server/crm/companies.integration.test.ts`, `src/lib/crm/companies.test.ts`, `src/server/mcp/crm/tools.integration.test.ts` (ajouts)

**Interfaces:**
- Produces : `CompanyDeletionFacts.placements: readonly { id: string; name: string }[]`, cause de refus `placements`

- [ ] **Step 1 : écrire les tests** : `it("refuses to delete a company a placement points to")` ; `it("names the placements in the admin refusal")` ; `it("counts the placements without naming them for an agent")` ; instantané `tools/list`.

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/crm/companies.integration.test.ts src/lib/crm/companies.test.ts src/server/mcp/crm`
Expected : FAIL.

- [ ] **Step 3 : implémenter** la cause, puis :
- seed : cinq placements fictifs (trois investis aux cibles 65, 20, 15, un livret, un plan retraite), dont un en pause, avec deux à cinq relevés annuels chacun et leur versé, sans rapport
- scénario `investissement`, sous un préfixe `verify-<hex>`, par l'écran : créer un établissement et un placement à 300 € le 15, enregistrer un premier relevé (champ du versé absent), un second (versé proposé lu puis corrigé), lire le gain en pourcentage et en euros, glisser un PDF fictif sur le relevé puis l'ouvrir depuis Par année (200), ouvrir Budget (ligne du versement, minimum vital inchangé), supprimer le placement puis l'établissement ; nettoyage même après un échec, fichier compris
- `budget.mjs` : le sous-menu attendu compte « Versements »
- recette : une ligne de `Flux par zone` pour `app/admin/(protected)/investissement/`, `components/features/admin/finances/investissement/`, `server/finances/placements.ts`, `lib/finances/placement*.ts` ; `investissement` ajouté aux scénarios qui écrivent en base et dans le bucket R2 de dev
- registre : placements et leurs rapports dans le traitement des finances personnelles

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, puis `just verify investissement` et `just verify budget`.
Expected : PASS, scénarios verts, aucune entité `verify-` ni fichier restant.
