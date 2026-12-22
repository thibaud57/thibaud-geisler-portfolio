# Historique et journal des engagements : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** tenir un journal privé par engagement (opportunité acceptée, tous contrats), lister tout le parcours dans une page Historique d'où se rouvre aussi le suivi d'une mission terminée, ouvrir le journal aux outils MCP du CRM et y reprendre les bilans tenus dans Notion.

**Architecture:**
- **Modèle** : `EngagementJournal` (clé = id de l'opportunité, bilan en `details` à gabarit) et `EngagementNote`, schéma `freelance` ; aucun fait de l'opportunité recopié.
- **Règles pures** dans `src/lib/crm/engagements.ts` ; écritures, suppressions et gardes dans `src/server/crm/engagement-journals.ts`, sous verrou de l'opportunité.
- **Composants partagés** extraits sans changer le rendu existant (`CompanyPageHeader`, `FactCard`, `ItemRow`, `DatedNotesBlock`), puis écrans Historique et fiche sur les gabarits de la liste des opportunités et de la page Mission.
- **Outils** : entités `engagement-journal` et `engagement-note` du serveur `crm`, sur le socle commun (`updateSchemaOf`, `detailsSection`, `deleteRecord`) ; assistant et fil d'un run.
- **Reprise** en production par les outils, une Proposition par écriture.

**Tech Stack:** Next.js 16, React 19, Prisma 7, Zod 4, shadcn/ui, SDK MCP TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/12-historique-journal-engagements-design.md`. Maquette officielle « Espace admin », copie locale `.design-sync/maquette/` : écrans `isHistorique`, `isEngagement`, modale « Modifier le journal », confirmation de suppression du journal, lignes d'éléments à actions au survol, carte Rythme.

## Global Constraints

- **Gabarit du bilan** (`ENGAGEMENT_DETAILS_TEMPLATE`, exact) : `# 👥 Rôle et équipe\n\n# 🛠️ Technique\n\n# 💬 Ressenti\n\n# 💰 Rémunération\n\n# 🚪 Départ\n\n# 🎙️ Pitch\n\n# 📝 Notes libres\n`.
- **Libellés** : ceux de `OPPORTUNITY_FIELD_LABELS` pour les données de l'opportunité (« Rôle », « Contrat », « Rythme », « Mode de travail », « ESN », « Démarrage ») ; propres au journal : « Rôle de sortie », « Mois de fin », « Bilan », « Notes », « Période », « Journal », « Engagement », « Suivi », états « Rempli » et « À écrire », menu et titre « Historique », carte « Fiches rattachées », période absente « Non renseignée ». Jamais « mission » pour un CDI, un stage ou une alternance (`.claude/rules/shadcn-ui/admin-textes.md`).
- **Suppression** (règle du chantier) : opportunité refusée `has_journal`, message de l'admin « Supprimez d'abord le journal de cet engagement. », message de l'outil `it carries an engagement journal: a written journal is deleted by the owner only, from the admin; an empty one with crm_delete (entity engagement-journal)` ; journal supprimé dans l'admin avec ses notes après `ConfirmDeleteDialog` (« Le bilan et les notes sont supprimés. L'engagement reste au CRM. ») ; journal refusé aux agents tant qu'il a un rôle de sortie, un mois de fin, un bilan écrit ou des notes (`An engagement journal that holds content is kept: only the owner deletes it, from the admin.`) ; note supprimable.
- **Ordre** : s'implémente après le sub-project 11, qui touche aussi `ActivityReportDocumentsBlock.tsx`, `src/testing/prisma.ts` et DESIGN.md § Icônes.
- **Routes** : `/admin/historique`, `/admin/historique/<id de l'opportunité>`, `/admin/historique/note/<id de la note>`.
- **Maquette** : chaque écran se code après lecture de son écran dans la copie locale et des fiches des composants (`.claude/rules/design/claude-design.md`) ; aucun rendu inventé.
- **Données fictives** dans tout fichier du dépôt (Acme, Globex, Initech, Umbrella, Jane Doe) : dépôt public. Reprise : relevés hors dépôt, chaque écriture en production après une `AskUserQuestion` d'en-tête « Proposition » acceptée.
- **Aucun commit en cours de plan** (`.claude/CLAUDE.md` § Discipline commit) ; **tests ciblés** `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `prisma/schema-migrations.md`, `prisma/data-modeling.md`, `prisma/locking.md`, `zod/schemas.md`, `zod/validation.md`, `nextjs/data-fetching.md`, `shadcn-ui/admin.md`, `shadcn-ui/admin-textes.md`, `shadcn-ui/components.md` (`useFormActionSubmit`), `modelcontextprotocol-server/*.md`, `typescript/conventions.md`, `design/claude-design.md`.

## Review Focus

- **Rendu des écrans existants après extraction** (page Mission, vue détail d'un chantier, onglet CRA) : identique avant et après les composants partagés → captures comparées (Task 4).
- **Opportunité sortie du statut acceptée** après l'écriture de son journal : fiche en 404, écritures refusées `not_engagement`, journal conservé → tests d'intégration (Tasks 2 et 3).
- **CDI à mois de fin passé en freelance** : la fin vient des phases → test de `engagementPeriod` (Task 1).
- **Note sans date** : datée du jour dans le fuseau de l'app (`zonedToday`), jamais du jour UTC → test d'intégration (Task 2).
- **Historique et fiche à 390 px** : la table défile dans son cadre, les actions de ligne restent visibles au toucher, la page ne déborde pas → contrôle visuel (Tasks 7 et 8).

---

### Task 1 : modèle, gabarit et règles pures

**Files:**
- Modify: `prisma/schema.prisma` ; Create: `prisma/migrations/<horodatage>_engagement_journal/migration.sql`
- Modify: `src/lib/crm/details-templates.ts`
- Create: `src/lib/crm/engagements.ts`, `src/lib/crm/engagements.test.ts`
- Modify: `src/lib/ids.ts`, `src/lib/record-version.ts`, `src/testing/prisma.ts`, `src/testing/test-tables.ts`

**Interfaces:**
- Produces :
  - `EngagementJournal { opportunityId String @id, opportunity Opportunity @relation(onDelete: Restrict), exitRole String?, endMonth DateTime? @db.Date, details String?, notes EngagementNote[], createdAt, updatedAt }` et `EngagementNote { id uuid(7), date DateTime @db.Date, text String, opportunityId String, journal EngagementJournal @relation(fields: [opportunityId], references: [opportunityId], onDelete: Cascade), createdAt, updatedAt, @@index([opportunityId]) }`, `@@schema("freelance")` ; `journal EngagementJournal?` sur `Opportunity` ;
  - `ENGAGEMENT_DETAILS_TEMPLATE` (`details-templates.ts`) ;
  - `engagementNoteIdSchema`, `EngagementNoteId` ;
  - dans `src/lib/record-version.ts`, à côté de `companyVersion` : `NO_JOURNAL_VERSION = "none"`, `journalVersion(journal: { updatedAt: Date } | null): string` ;
  - dans `engagements.ts` : `interface EngagementPeriod { start: Date | null; end: Date | null }` (jours, fin incluse) ; `engagementPeriod(input: { status: OpportunityStatus; contract: ContractStatus | null; startMonth: Date | null; durationMonths: number | null; endMonth: Date | null; phases: readonly { startDate: Date; endDate: Date }[] }): EngagementPeriod` ; `isEngagementOngoing(period, today): boolean` (début passé, fin absente ou à venir) ; `type JournalState = "written" | "to_write"`, `journalState(details: string | null): JournalState`, `JOURNAL_STATE_LABELS`, `JOURNAL_STATE_ICONS` (`CircleCheck`, `PenLine`) ; `compareEngagements(a, b): number` ; `ENGAGEMENT_FIELD_LABELS` (libellés propres au journal des Global Constraints) ;
  - fabriques `seedEngagementJournal(opportunityId, data?)` (`details` au gabarit par défaut) et `seedEngagementNote(opportunityId, data?): Promise<EngagementNoteId>`.

- [ ] **Step 1 : tests** (`engagements.test.ts`) : `it("spans a freelance mission from its first phase start to its last phase end")` ; `it("follows startMonth and durationMonths for a freelance mission without phase")` (sans durée : `end` nul) ; `it("spans a CDI from startMonth to the last day of endMonth")` ; `it("keeps a CDI without end ongoing")` ; `it("does not count an engagement starting next month as ongoing")` ; `it("ignores endMonth on a freelance contract")` ; `it("sorts by start, latest first, engagements without start last")` ; `it("marks a journal to write when empty, template only or with emptied sections")` ; `it("marks a journal written as soon as a section has text")`.
- [ ] **Step 2 : constater l'échec** — Run: `just vitest src/lib/crm/engagements.test.ts` — Expected: FAIL.
- [ ] **Step 3 : modèle** — `pnpm prisma migrate dev --create-only --name engagement_journal`, relire le SQL (deux tables `freelance`, `RESTRICT` vers `Opportunity`, `CASCADE` des notes), `just db-migrate engagement_journal` ; tables de test, ids, gabarit, fabriques.
- [ ] **Step 4 : règles pures** — `engagementPeriod` tranche le freelance par `isMissionOpportunity` et réutilise `missionPeriod` (repli : `startMonth` sans fin quand la durée manque) ; `journalState` réutilise le découpage par titres de `src/lib/crm/details-sections.ts` et cherche un texte non blanc sous l'un d'eux. La durée affichée vient de `formatProjectDuration` (`src/lib/projects.ts`), sans fonction nouvelle.
- [ ] **Step 5 : constater le succès** — même commande — Expected: PASS.

### Task 2 : écritures, suppressions et gardes

**Files:**
- Create: `src/lib/schemas/engagement-journal.ts` ; Modify: `src/lib/schemas/opportunity.ts` (champ de mois exporté `monthField(message: string)`, « Mois de démarrage invalide » pour `startMonth`, « Mois de fin invalide » pour `endMonth`)
- Create: `src/server/crm/engagement-journals.ts`, `src/server/crm/engagement-journals.integration.test.ts`
- Modify: `src/server/crm/opportunities.ts`, `src/server/actions/opportunities.ts`, `src/server/actions/opportunities.types.ts`, `src/server/actions/opportunities.test.ts`, `src/components/features/admin/opportunities/DeleteOpportunityDialog.tsx`, `src/server/mcp/crm/entities/opportunity.ts`

**Interfaces:**
- Consumes : Task 1 ; `noteInputSchema`, `NoteInput` ; `lockRow`, `checkRecordVersion` ; `resolveDetailsSection`, `DetailsSection`, `DetailsSectionError` (`src/server/crm/details-section.ts`).
- Produces :
  - `engagementJournalInputSchema` (`exitRole` facultatif, vide → `null`, 120 caractères au plus ; `endMonth: monthField` ; `details: optionalTextField`), `EngagementJournalInput` ;
  - `type EngagementJournalError = NotFound | { code: "not_engagement" } | { code: "end_on_freelance" } | { code: "end_before_start" } | StaleError` ;
  - `saveEngagementJournal(id: OpportunityId, input: EngagementJournalInput, expectedVersion: string | undefined): Promise<DomainResult<{ id: OpportunityId }, EngagementJournalError>>` (formulaire, upsert) ;
  - `createEngagementJournal(id, input: Partial<EngagementJournalInput>): Promise<DomainResult<{ id: OpportunityId }, EngagementJournalError | { code: "journal_exists" }>>` et `updateEngagementJournal(id, patch: Partial<EngagementJournalInput>, section?: DetailsSection): Promise<DomainResult<{ id: OpportunityId }, EngagementJournalError | DetailsSectionError>>` (outils ; journal absent → `not_found`) ; retours `{ id }` compatibles avec `byId`, comme `src/server/missions/workstream-notes.ts` ;
  - les trois partagent un chemin interne : `lockRow(tx, "Opportunity", id)` en premier, gardes dans l'ordre (introuvable, non acceptée, mois de fin sur freelance, mois de fin avant `startMonth`, version), journal créé avec `details` au gabarit quand l'entrée n'en porte pas ;
  - `deleteEngagementJournal(id: OpportunityId): Promise<DomainResult<{ noteIds: EngagementNoteId[] }, NotFound>>` (identifiants des notes lus sous verrou, notes emportées, pour la cascade rendue) ;
  - `addEngagementNote(id, input: NoteInput, today: Date): Promise<DomainResult<{ id: EngagementNoteId }, NotFound | { code: "not_engagement" }>>` (journal créé au gabarit s'il manque), `updateEngagementNote(id: EngagementNoteId, patch: Partial<NoteInput>)`, `deleteEngagementNote(id: EngagementNoteId)`, retours `{ id }` ;
  - `OpportunityDeleteError` gagne `{ code: "has_journal" }`, testé après `hasMissionData` dans `deleteOpportunity` ; l'action (`refuse`) et l'outil (`errorMessage`) choisissent leur message par un `switch` exhaustif sur le code ; messages des Global Constraints.

- [ ] **Step 1 : tests** (`engagement-journals.integration.test.ts`, Acme, `seedAcceptedOpportunity` en `CDI`, `startMonth` 2022-04-01) : `it("creates the journal of an accepted CDI with the template on first write, then updates it")` ; `it("refuses the journal of an opportunity that is not accepted")` ; `it("refuses the journal once the opportunity left the accepted status")` ; `it("refuses an end month on a freelance contract")` ; `it("refuses an end month before the start")` ; `it("refuses a save on a stale version")` ; `it("checks the absent journal version")` ; `it("refuses to create a journal that already exists")` ; `it("replaces one details section and keeps the others")` ; `it("creates the journal with the template when a note is added to an engagement without one")` ; `it("dates a note of today in the app time zone by default")` ; `it("updates then deletes a note")` ; `it("deletes a journal with its notes and keeps the opportunity")` ; `it("refuses to delete an opportunity that carries a journal")` ; `it("lets an opportunity with a journal leave the accepted status")` ; dans `src/server/actions/opportunities.test.ts`, à côté du cas `has_mission_data` : `it("answers has_journal when the opportunity carries a journal")`.
- [ ] **Step 2 : constater l'échec** — Run: `just vitest src/server/crm/engagement-journals.integration.test.ts src/server/actions/opportunities.test.ts` — Expected: FAIL.
- [ ] **Step 3 : implémenter** schéma, domaine et refus `has_journal`.
- [ ] **Step 4 : constater le succès** — Run: `just vitest src/server/crm/engagement-journals.integration.test.ts src/server/crm/opportunities.integration.test.ts src/server/actions/opportunities.test.ts` — Expected: PASS.

### Task 3 : lecture de l'historique et de la fiche

**Files:**
- Create: `src/server/queries/engagements.ts`, `src/server/queries/engagements.integration.test.ts`

**Interfaces:**
- Consumes : Task 1 ; `missionHrefOf`, `detailHref`, `rhythmLines`, `ADMIN_PROJECTS_PATH`, `ADMIN_OPPORTUNITIES_PATH`, `ADMIN_COMPANIES_PATH`.
- Produces :
  - `interface EngagementRow { id: OpportunityId; title: string; company: { id: CompanyId; name: string; logoFilename: string | null } | null; via: string | null; contract: ContractStatus | null; role: string | null; exitRole: string | null; period: EngagementPeriod; ongoing: boolean; journal: JournalState; hasJournal: boolean; missionHref: Route | null; projects: { id: string; title: string; status: ProjectStatus; href: Route }[] }` (`company` = client final, sinon ESN ; `via` = ESN quand il y a un client final) ;
  - `findEngagementsForAdmin(now: Date): Promise<EngagementRow[]>`, triés par `compareEngagements` ;
  - `interface EngagementPageData extends EngagementRow { rhythm: StackedLines | null; workMode: WorkMode | null; startMonth: Date | null; journalFields: { exitRole: string | null; endMonth: Date | null; details: string | null }; version: string; notes: { id: EngagementNoteId; date: Date; text: string }[]; missionCounts: { phases: number; activityReports: number; workstreams: number } | null; opportunityHref: Route; companyHref: Route | null }` ;
  - `findEngagementForAdmin(id: OpportunityId, now: Date): Promise<EngagementPageData | null>` (`null` si absente ou non acceptée ; notes de la plus récente à la plus ancienne) ;
  - `findEngagementNoteForAdmin(id: EngagementNoteId): Promise<{ id: EngagementNoteId; date: Date; text: string; opportunityId: OpportunityId } | null>`.

- [ ] **Step 1 : tests** : `it("lists accepted opportunities of every contract in history order")` (Initech 2020, Acme via Globex 2022, Umbrella à phases 2026, plus une `REFUSEE` : trois lignes Umbrella, Acme, Initech ; Acme `via: "Globex"`) ; `it("gives the follow-up link to a tracked freelance mission only")` (et freelance sans client ni intermédiaire : `missionHref` nul, ligne présente) ; `it("attaches client projects whose company is the client or the intermediary")` (projet `PERSONAL` ignoré) ; `it("returns no page for an opportunity that is not accepted")` ; `it("reads the journal, its version and its notes, latest first")`.
- [ ] **Step 2 : constater l'échec** — Run: `just vitest src/server/queries/engagements.integration.test.ts` — Expected: FAIL.
- [ ] **Step 3 : implémenter** — une requête par écran ; projets lus en une fois pour les entreprises de la liste.
- [ ] **Step 4 : constater le succès** — même commande — Expected: PASS.

### Task 4 : composants partagés, rendu existant inchangé

**Files:**
- Create: `src/components/features/admin/display/CompanyPageHeader.tsx`, `FactCard.tsx`, `DatedNotesBlock.tsx`, `ItemRow.tsx` ; Create: `src/components/features/admin/missions/workstreams/AddGroupedItemForm.tsx` ; Delete: `src/components/features/admin/missions/workstreams/ItemRow.tsx`
- Modify: `src/components/features/admin/missions/MissionHeader.tsx`, `MissionFacts.tsx`, `workstreams/WorkstreamNotesBlock.tsx`, `WorkstreamTasksBlock.tsx`, `WorkstreamDeliverablesBlock.tsx`, `WorkstreamOpenPointsBlock.tsx`, `cra/ActivityReportDocumentsBlock.tsx` (les cinq importeurs d'`ItemRow`, aucun test ne l'importe), `src/server/actions/workstream-items.types.ts`

**Interfaces:**
- Produces :
  - `CompanyPageHeader({ company, subtitle, ongoing, statusLabel, via, actions }: { company: { name: string; logoFilename: string | null }; subtitle: ReactNode; ongoing: boolean; statusLabel: string | null; via: string | null; actions?: ReactNode })` : rendu actuel de `MissionHeader`, dont `MissionHeader` devient la composition (sélecteur de mission ou intitulé en `subtitle`, libellé de la phase du jour en `statusLabel`) ;
  - `FactCard({ label, children }: { label: string; children: ReactNode })` : la carte `Fact` de `MissionFacts` ; `TextValue` et `RhythmValue` exportés avec elle ;
  - `NoteFormState<TParentGone extends string>` (`workstream-items.types.ts`) : le message « parent introuvable » devient un paramètre, `workstream_not_found` pour un chantier, `engagement_not_found` pour un engagement ;
  - `DatedNotesBlock<TParentGone extends string>({ notes, addAction, updateAction, deleteAction, parentGone }: { notes: readonly { id: string; date: Date; text: string }[]; addAction: (prev: NoteFormState<TParentGone>, formData: FormData) => Promise<NoteFormState<TParentGone>>; updateAction: (id: string) => (prev: NoteFormState<TParentGone>, formData: FormData) => Promise<NoteFormState<TParentGone>>; deleteAction: (id: string) => Promise<DeleteState>; parentGone: { code: TParentGone; toast: string } })` (le code `note_not_found` reste commun) : rendu actuel de `WorkstreamNotesBlock` (lignes `ItemRow` à actions au survol, ajout en bas) ;
  - `display/ItemRow.tsx` : `EditableRow`, `InlineForm`, `ITEM_ROW_CLASS`, `ROW_ACTIONS_CLASS`, `RowActions`, `useDeleteItem` ; `AddGroupedItemForm` reste aux chantiers (il dépend de `GroupField` et du code `workstream_not_found`).

- [ ] **Step 1 : captures avant** — dev lancé, client de test semé sous un préfixe de passage : page Mission, vue détail d'un chantier (une note survolée), onglet CRA, à 1280 et 390 px.
- [ ] **Step 2 : extraire et déplacer** — imports mis à jour ; aucun changement de classe ni de texte.
- [ ] **Step 3 : vérifier** — Run: `just typecheck` puis `just vitest src/components/features/admin/missions` — Expected: aucune erreur, PASS ; captures après identiques à celles d'avant (comparaison au pixel hors contenu daté).

### Task 5 : routes, menu et titre

**Files:**
- Modify: `src/lib/admin/routes.ts`, `routes.test.ts` ; `src/config/admin-nav-items.ts`, `admin-nav-items.test.ts` ; `src/components/layout/admin/AdminSidebar.tsx` ; `src/lib/admin/page-title.ts`, `page-title.test.ts`

**Interfaces:**
- Produces : `ADMIN_HISTORY_PATH = "/admin/historique"` ; `engagementPagePath(id: OpportunityId): Route` ; `engagementNotePath(id: EngagementNoteId): Route` ; variante `{ label: string; missionClients: true; footerItems: readonly AdminNavItem[] }` d'`AdminNavGroup`, `footerItems` = `[{ label: "Historique", icon: History, href: ADMIN_HISTORY_PATH }]`.

- [ ] **Step 1 : tests** : `it("builds the page path of an engagement")`, `it("builds the redirect path of an engagement note")`, `it("ends the mission group with the Historique entry")`, `it("titles the history and an engagement page Historique")`.
- [ ] **Step 2 : constater l'échec** — Run: `just vitest src/lib/admin/routes.test.ts src/config/admin-nav-items.test.ts src/lib/admin/page-title.test.ts` — Expected: FAIL.
- [ ] **Step 3 : implémenter** — `AdminSidebar` rend `footerItems` par `AdminNavLink` après les clients actifs ou « Aucun client actif » ; `adminPageTitleOf` lit les `footerItems` avant la règle `/admin/missions`.
- [ ] **Step 4 : constater le succès** — même commande — Expected: PASS.

### Task 6 : Server Actions

**Files:**
- Create: `src/server/actions/engagements.ts`, `src/server/actions/engagements.types.ts`, `src/server/actions/engagements.test.ts`

**Interfaces:**
- Consumes : Tasks 2 et 5.
- Produces : `saveEngagementJournalAction(rawId: string, _prev: EngagementJournalFormState, formData: FormData)` (version au champ `RECORD_VERSION_FIELD` ; `end_on_freelance` → erreur du champ `endMonth` « La fin d'une mission vient de ses phases » ; `end_before_start` → `endMonth` « Le mois de fin suit le démarrage » ; `stale` → `record_stale` ; `not_engagement` et `not_found` → fiche introuvable) ; `deleteEngagementJournalAction(rawId: string): Promise<DeleteState>` ; `addEngagementNoteAction`, `updateEngagementNoteAction`, `deleteEngagementNoteAction`, sur le modèle des actions des notes de chantier ; chaque succès revalide `ADMIN_HISTORY_PATH` et `engagementPagePath(id)` ; événements `engagement_journal:saved|deleted`, `engagement_note:created|updated|deleted`.

- [ ] **Step 1 : tests** (mocks de `workstream-items.test.ts`) : `it("saves the journal and revalidates the history and the engagement page")`, `it("returns the field error of a refused end month")`, `it("deletes the journal and revalidates the history")`.
- [ ] **Step 2 : constater l'échec** — Run: `just vitest src/server/actions/engagements.test.ts` — Expected: FAIL.
- [ ] **Step 3 : implémenter** les actions et leurs états de formulaire.
- [ ] **Step 4 : constater le succès** — même commande — Expected: PASS.

### Task 7 : page Historique

**Files:**
- Create: `src/app/admin/(protected)/historique/page.tsx`, `loading.tsx`
- Create: `src/components/features/admin/engagements/EngagementsViewPage.tsx`, `EngagementsTable.tsx`, `engagement-table-widths.ts`, `EngagementJournalFormDialog.tsx`, `DeleteEngagementJournalDialog.tsx`

**Interfaces:**
- Consumes : `findEngagementsForAdmin`, `EngagementRow` (Task 3) ; actions (Task 6) ; libellés et glyphes (Task 1) ; `CONTRACT_STATUS_LABELS`, `CONTRACT_STATUS_ICONS`, `formatStartMonth`, `formatProjectDuration`, `OPPORTUNITY_FIELD_LABELS`, `TitleCell`, `CompanyLogoTile`.
- Produces : `EngagementJournalFormDialog({ engagement, trigger })` (`FormDialog` « Modifier le journal » : Rôle de sortie, Mois de fin absent en freelance par `MonthField`, Bilan par `MarkdownEditorField` prérempli de `details ?? ENGAGEMENT_DETAILS_TEMPLATE`, `RecordVersionField`, `useFormActionSubmit`) ; `DeleteEngagementJournalDialog({ engagement, trigger? })` (`ConfirmDeleteDialog`, titre « Supprimer « Journal de <entreprise> » ? », texte des Global Constraints).

- [ ] **Step 1 : lire** l'écran `isHistorique` de la copie locale de la maquette et les fiches `DataTable`, `TitleCell`, `StackedCell`, `CompanyLogoTile`, `Badge`, `RowActionButton`, `ConfirmDeleteDialog`.
- [ ] **Step 2 : page et table** — `getCurrentUser()`, `AdminListPage` (titre « Historique », sous-titre « Engagements acceptés, tous contrats, du plus récent au plus ancien. »), table sous `<Suspense>` ; colonnes, recherche, facette Contrat et colonne Actions de la spec (Engagement en `TitleCell` à `CompanyLogoTile` en tête et « via » l'ESN en sous-titre ; crayon « Modifier le journal de <entreprise> » ; corbeille « Supprimer le journal de <entreprise> », désactivée quand `hasJournal` est faux) ; `onRowClick` → `engagementPagePath` ; largeurs mesurées sur les données de dev.
- [ ] **Step 3 : contrôle visuel** — dev lancé, engagements fictifs semés en SQL sous un préfixe de passage : rendu à 1280 px conforme à `isHistorique`, à 390 px sans débordement de page ; modale et confirmation ouvertes depuis une ligne ; fiches semées supprimées en fin.

### Task 8 : fiche d'un engagement et lien depuis le CRM

**Files:**
- Create: `src/app/admin/(protected)/historique/[id]/page.tsx`, `loading.tsx`
- Create: `src/components/features/admin/engagements/EngagementPage.tsx`, `EngagementFacts.tsx`, `EngagementJournalCard.tsx`, `EngagementNotesCard.tsx`, `EngagementLinksCard.tsx`
- Modify: `src/components/features/admin/opportunities/opportunity-detail.tsx`

**Interfaces:**
- Consumes : `findEngagementForAdmin`, `EngagementPageData` (Task 3) ; Task 4 ; actions (Task 6) ; dialogues (Task 7) ; `RelatedLinksCard`, `MarkdownContent variant="admin"`.

- [ ] **Step 1 : lire** l'écran `isEngagement` de la maquette et l'écran Mission.
- [ ] **Step 2 : page** — `PageProps<"/admin/historique/[id]">`, `getCurrentUser()`, id parsé par `opportunityIdSchema` sinon `notFound()`, `findEngagementForAdmin` nul → `notFound()`.
- [ ] **Step 3 : contenu** — `CompanyPageHeader` (logo, client final, intitulé, `statusLabel` « En cours » quand l'engagement est en cours, « via » l'ESN) ; `EngagementFacts` (`FactCard` Rôle, Période, Contrat, Rythme par `RhythmValue`) ; `EngagementJournalCard` (description « Bilan personnel de l'engagement, privé. », bilan, `CardAction` : « Modifier » outline `Pencil` qui ouvre `EngagementJournalFormDialog`, corbeille outline `icon-sm` « Supprimer le journal » passée en `trigger` de `DeleteEngagementJournalDialog`) ; `EngagementNotesCard` (`DatedNotesBlock` branché sur les actions des notes) ; `EngagementLinksCard` (`RelatedLinksCard` « Fiches rattachées », marqueurs à glyphe : `MISSION_LINK_LABEL` avec ses comptes, chaque projet public en « Projet public · <statut> », opportunité, fiche entreprise).
- [ ] **Step 4 : lien CRM** — `buildOpportunityDetail` ajoute à `relations`, pour une opportunité `ACCEPTEE`, la ligne « Journal » (`RecordLink` vers `engagementPagePath`, au texte du client final comme `missionRows`, l'intitulé de l'opportunité sans client), après `missionRows`.
- [ ] **Step 5 : vérifier** — Run: `just vitest src/server/queries/engagements.integration.test.ts src/server/actions/engagements.test.ts` puis `just typecheck` — Expected: PASS ; contrôle visuel des scénarios 2 à 7 de la spec à 1280 et 390 px, conformes à `isEngagement`.

### Task 9 : entités MCP du CRM

**Files:**
- Create: `src/server/mcp/crm/entities/engagement-journal.ts`, `engagement-note.ts`
- Modify: `src/server/mcp/crm/registry.ts`, `delete-refusals.ts`, `delete-refusals.test.ts`, `domain.ts`, `day-fields.ts`, `tools.integration.test.ts`, `tools-list.snapshot.json` (régénéré par `validation.test.ts`)
- Move: `src/server/mcp/missions/paging.ts` → `src/server/mcp/paging.ts` ; Modify: les entités `missions` qui l'importent

**Interfaces:**
- Consumes : Tasks 2 et 3 ; `defineEntity`, `writeRecord`, `deleteRecord`, `byId`, `writeTexts`, `pageOf`, `dateColumnDay`, `updateSchemaOf`, `deleteSchemaOf`.
- Produces : `engagementJournalRefusal(facts: { exitRole: boolean; endMonth: boolean; written: boolean; noteCount: number }): string | null` (`delete-refusals.ts`, sur le modèle de `workstreamRefusal`) ; entité `engagement-journal` (`fetch` ; `query` dans l'ordre de l'Historique, `order` qui l'inverse, filtre `contract` ; `create` ; `update` par `updateSchemaOf` avec `fields.exitRole`, `fields.endMonth` en `YYYY-MM` par `day-fields.ts`, `fields.details` ou `detailsSection` ; `delete` nommé par l'intitulé de l'opportunité, cascade des notes rendue par `CascadeItem`) ; entité `engagement-note` (`fetch`, `query` filtre `opportunityId` requis, `create`, `update`, `delete` par le texte entier) ; `docs` de chaque entité (champs, tri, clé de suppression ; un engagement sans journal se crée par `crm_create`) ; `UPDATE_DESCRIPTION` et `detailsSectionDescription` de `domain.ts` comptent le journal parmi les fiches à Détails.

- [ ] **Step 1 : tests** : `delete-refusals.test.ts` : `it("refuses to delete a journal with an exit role, an end month, a written report or notes")`, `it("lets an empty journal go")` ; `tools.integration.test.ts` : `it("creates then fetches an engagement journal with its opportunity facts and template")`, `it("replaces only the targeted details section")`, `it("creates the journal when a note is created on an engagement without one")`, `it("refuses a journal on an opportunity that is not accepted")`, `it("refuses a second crm_create of the same journal")`, `it("refuses to delete a written journal and deletes an empty one")`, `it("points an update of a missing journal to crm_create")`.
- [ ] **Step 2 : constater l'échec** — Run: `just vitest src/server/mcp/crm/delete-refusals.test.ts src/server/mcp/crm/tools.integration.test.ts` — Expected: FAIL.
- [ ] **Step 3 : implémenter** les deux entités, le refus et leur enregistrement ; messages anglais des codes d'erreur.
- [ ] **Step 4 : snapshot** — Run: `just vitest src/server/mcp/crm/validation.test.ts -u`, relire le diff de `tools-list.snapshot.json` (deux entités, rien d'autre).
- [ ] **Step 5 : constater le succès** — Run: `just vitest src/server/mcp/crm/delete-refusals.test.ts src/server/mcp/crm/tools.integration.test.ts src/server/mcp/crm/validation.test.ts` — Expected: PASS.

### Task 10 : assistant et fil d'un run

**Files:**
- Modify: `src/lib/schemas/assistant.ts`, `src/lib/assistant/page-context.test.ts`, `src/components/features/admin/agents/ThreadContentItem.tsx`
- Create: `src/components/features/admin/engagements/EngagementRecordPublisher.tsx` ; Modify: `EngagementPage.tsx`
- Create: `src/app/admin/(protected)/historique/note/[id]/page.tsx`

**Interfaces:**
- Consumes : `engagementPagePath`, `engagementNotePath` (Task 5) ; `findEngagementNoteForAdmin` (Task 3) ; `usePublishPageRecord`.

- [ ] **Step 1 : test** : `it("names the engagement journal record on its page")`.
- [ ] **Step 2 : constater l'échec** — Run: `just vitest src/lib/assistant/page-context.test.ts` — Expected: FAIL.
- [ ] **Step 3 : implémenter** — `engagement-journal` dans `ASSISTANT_ENTITIES` ; publieur monté par `EngagementPage` (modèle `MissionRecordPublisher.tsx`) ; `entityHref` : `engagement-journal` → `engagementPagePath(id)`, `engagement-note` → `engagementNotePath(id)` ; la route de note lit la note (`getCurrentUser()`, id invalide ou absente → `notFound()`) puis `redirect(engagementPagePath(opportunityId))`.
- [ ] **Step 4 : constater le succès** — même commande — Expected: PASS ; en dev, note supprimée → 404 sans erreur serveur.

### Task 11 : DESIGN.md, registre et recette `/verify`

**Files:**
- Modify: `docs/DESIGN.md`, `docs/registre-traitements.md`, `.claude/skills/verify/SKILL.md`

- [ ] **Step 1 : DESIGN.md** (skill `design-doc`) — § Icônes : glyphes de l'état du journal ; § Mapping Composants : `DatedNotesBlock` et `ItemRow` partagés (lignes d'éléments à actions au survol, visibles au toucher), `CompanyPageHeader` et `FactCard` communs à la page Mission et à la fiche d'un engagement, et, ligne « Table de liste », le clic d'une ligne qui ouvre la page d'une fiche quand celle-ci est une page (Historique), au lieu d'une vue détail.
- [ ] **Step 2 : registre** — Traitement 7 : **Personnes concernées** + collègues cités dans un bilan, **Données** « bilan personnel des engagements (rôle, ressenti, rémunération, raison du départ) », **Finalité** « bilan et recul personnel sur le parcours », **Conservation** « à définir », **Destinataires** ceux qui lisent le CRM par ses outils (mêmes que les notes des chantiers) ; rien de réel.
- [ ] **Step 3 : recette** — ligne des écrans (`app/admin/(protected)/historique/`, `components/features/admin/engagements/`, `components/features/admin/display/`, `server/crm/engagement-journals.ts`, `server/queries/engagements.ts`, `lib/crm/engagements.ts`) : Historique (ordre, « via », badges, actions), fiche d'un CDI fictif (journal prérempli, enregistré, « Rempli »), note ajoutée, modifiée et supprimée par sa ligne, journal supprimé puis « À écrire », suppression de l'opportunité refusée tant qu'un journal existe, mission terminée rouverte, ligne « Journal » de l'opportunité ; ligne des outils du CRM : `crm_create` puis `crm_update` avec `detailsSection`, note par `crm_create`, `crm_delete` d'un journal rempli refusé puis d'un journal vide, contexte de l'assistant, lien « Fiche écrite » d'une note ; données fictives sous le préfixe du passage, supprimées en fin.

### Task 12 : reprise en production (après déploiement, Propositions du propriétaire)

Aucune écriture sans `AskUserQuestion` « Proposition » acceptée ; rien de réel dans le dépôt ; relevés dans un dossier hors dépôt.

- [ ] **Step 1 : contrôle préalable** — en dev, `crm_create` d'une opportunité fictive `ACCEPTEE`, contrat `CDI`, démarrage passé, sans phase : acceptée ; sinon arrêter et signaler.
- [ ] **Step 2 : relevés** — lire par le MCP Notion les fiches de la base des projets clients et, par `crm_fetch`, les sections « Mon expérience » des fiches entreprise ; un relevé par engagement : faits (contrat, rôle d'entrée et de sortie, période), bilan aux sept sections du gabarit (stack, réalisations et impact sous « 🛠️ Technique », un sous-titre par projet ; sans les liens), notes datées, écarts entre sources.
- [ ] **Step 3 : écarts** — une `AskUserQuestion` par écart (date, rôle, effectif, stack), réponses reportées dans les relevés.
- [ ] **Step 4 : opportunités** — Propositions puis `crm_create` des opportunités acceptées des engagements d'avant le CRM, puis `crm_update` des opportunités existantes à compléter (`role`, `workMode`, `startMonth`).
- [ ] **Step 5 : journaux** — Propositions puis `crm_create` (entité `engagement-journal`) d'un journal par engagement, et des notes datées.
- [ ] **Step 6 : fiches entreprise** — Propositions puis `crm_update` du champ `details`, réécrit sans la section « Mon expérience » (titre compris), le reste à l'identique.
- [ ] **Step 7 : contrôle** — Historique de production : chaque engagement repris présent, journal « Rempli » ; aucune fiche entreprise ne garde de section « Mon expérience ».
- [ ] **Step 8 : gel** — le propriétaire verrouille la base Notion des projets clients ; `index.yaml` du toolkit l'annote « Gelée le <date>, lecture seule », par une PR du toolkit.
