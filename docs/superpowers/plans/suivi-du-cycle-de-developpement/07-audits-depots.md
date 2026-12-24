# Audits des projets : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** lancer un audit sur un projet, suivre son run, garder ses constats dans l'app et transformer en carte ceux que le propriétaire retient.

**Architecture:** `DevAudit` et `DevFinding` à côté des cartes ; la lecture groupée des runs du 04 devient commune aux cartes et aux audits ; règles pures (état affiché d'un constat, constats à traiter) ; deux listes groupées par projet et une page d'audit, sur les cadres communs.

**Tech Stack:** Next.js 16, Prisma 7, client `agent-os` généré du contrat OpenAPI, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/07-audits-depots-design.md`. Maquette, copie locale `.design-sync/maquette/` du checkout principal : `isAudits`, `isAuditRun`, `dlgAuditForm`, `dlgFindingForm`.

## Global Constraints

- **Routes** : `/admin/dev/audits` (audits, vue complète), `/admin/dev/audits/constats`, `/admin/dev/audits/<id>`. Sous-entrées « Constats » (ce qui reste à traiter, vue d'arrivée) puis « Audits ».
- **Libellés** : gravités « Critique », « Haute », « Moyenne », « Basse » ; catégories « Sécurité », « Dépendances », « Qualité », « Tests », « Docs », « Features » ; états « Ouvert », « Carte créée », « Corrigé », « Accepté ».
- **Glyphes** : gravité `Signal` destructive, `SignalHigh` destructive, `SignalMedium` warning, `SignalLow` info ; état `CircleDot` muted, `Columns3` info, `CircleCheck` success, `CircleSlash` muted.
- **Titres** : « Audits », « Audits lancés à la demande, par projet. » ; « Constats », « Ce que les audits ont relevé, par projet. » ; page et ligne d'un audit « Audit du dépôt », sa date dessous, glyphe `FolderGit2`.
- **Textes** : « Un audit est déjà en cours sur ce projet. » ; « Les constats arrivent d'un bloc à la fin de l'audit. » ; « L'audit n'a rien relevé. » ; « L'audit s'est arrêté avant de rendre ses constats. » ; « Constats perdus : relancez l'audit. » ; projet avec audits « Ce projet a des audits : archivez-le. »
- **Un audit ne se reprend pas** : « Relancer » crée toujours un nouveau run.
- **Arrêt** (textes de `StopRunDialog`, action `stopJobRun`) : « Le run s'interrompt tout de suite, sans rendre de constats. », arrêt demandé « Le run s'arrête à la fin de l'étape en cours. »
- **Fil d'un audit** : en file « En file : il démarre dès qu'une place se libère sur le worker dev » ; échec « Échec · <raison> · relancez depuis l'audit » ; arrêt « Arrêté depuis l'admin · relancez depuis l'audit »
- **Hors périmètre** : audit d'un site, portée, mots clés, planification.
- **Données fictives** : « Agent de veille », `acme/agent-veille`, `src/feed.ts`. Dépôt public.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `prisma/schema-migrations.md`, `prisma/locking.md`, `nextjs/data-fetching.md`, `nextjs/server-actions.md`, `nextjs/server-actions-security.md`, `shadcn-ui/admin.md`, `shadcn-ui/admin-textes.md`, `design/claude-design.md`.

## Review Focus

- **Run terminé, lecture des constats en échec** : l'audit reste à relire, jamais « Aucun constat » à tort → test (Task 2).
- **Deux lectures simultanées du même audit terminé** : constats écrits une fois → test (Task 2).
- **Audit échoué après un audit réussi** : « Constats » garde ceux du dernier réussi → test (Task 1).
- **Carte supprimée** : son constat redevient « Ouvert » et peut en recréer une → test (Task 2).
- **Constat dont le détail contient du markdown ou du HTML** : rendu en texte sûr dans la fiche et dans les notes de la carte → contrôle joué (Task 5).

---

### Task 1 : modèle et règles pures

**Files:**
- Modify: `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/ids.ts`, `src/lib/dev/dev-cards.ts`, `src/testing/prisma.ts`, `src/testing/test-tables.ts`, `src/server/record-version.ts` (`DevAudit`, `DevFinding` dans `LOCKABLE_TABLES`)
- Create: `prisma/migrations/<horodatage>_dev_card_origin_audit/migration.sql`, `prisma/migrations/<horodatage>_dev_audits/migration.sql`, `src/lib/dev/audits.ts`, `src/lib/dev/audits.test.ts`, `src/lib/schemas/dev-finding.ts`

**Interfaces:**
- Produces :
  - `DevAudit { id uuid(7), projectId, project DevProject @relation(onDelete: Restrict), runId String @unique, status DevRunStatus, failureReason String?, findingsReadAt DateTime?, runCreatedAt DateTime, startedAt DateTime?, finishedAt DateTime?, findings DevFinding[], createdAt, updatedAt, @@index([projectId, runCreatedAt]) }`, `runCreatedAt` recopié de `RunOut.created_at` ;
  - `DevFinding { id uuid(7), auditId, audit DevAudit @relation(onDelete: Cascade), position Int, severity DevFindingSeverity, category DevFindingCategory, title, detail, path String?, line Int?, state DevFindingState @default(OUVERT), cardId String? @unique, card DevCard? @relation(onDelete: SetNull), createdAt, updatedAt, @@unique([auditId, position]) }` ;
  - `DevIgnoredRun { runId String @id, createdAt }` : run d'un audit supprimé, que la lecture des runs saute ;
  - `enum DevFindingSeverity { CRITIQUE HAUTE MOYENNE BASSE }`, `enum DevFindingCategory { SECURITY DEPENDENCY QUALITY TESTS DOCS FEATURE }`, `enum DevFindingState { OUVERT CORRIGE ACCEPTE }`, `DevCardOrigin.AUDIT` (libellé « Audit » dans `DEV_CARD_ORIGIN_LABELS`) ;
  - `src/lib/dev/audits.ts` : libellés, glyphes, `type ShownFindingState = "OUVERT" | "CARTE_CREEE" | "CORRIGE" | "ACCEPTE"`, `shownFindingState(finding: { state: DevFindingState; card: { status: DevCardStatus } | null }): ShownFindingState`, `openFindings<T extends { auditId: string; card: { status: DevCardStatus } | null }>(findings: readonly T[], audits: readonly { id: string; projectId: string; status: DevRunStatus; runCreatedAt: Date }[]): T[]`, `cardPriorityOf(severity: DevFindingSeverity): DevCardPriority`, `cardNotesOf(finding: { detail: string; path: string | null; line: number | null }): string`, `cardTitleOf(title: string): string` (retours à la ligne ramenés à une espace), `compareFindings` (gravité, puis position), `AUDIT_STATUS_TEXTS: ThreadStatusTexts` (05) et `AUDIT_STOP_TEXTS: { description: string; requestedToast: string }` ;
  - `seedDevAudit`, `seedDevFinding`.

- [ ] **Step 1 : tests** : `it.each` de `shownFindingState` (carte ouverte, carte faite, sans carte, accepté) ; `it("keeps the findings of the last finished audit of each project")` ; `it("adds older findings whose card is still open")` ; `it("ignores a failed audit when choosing the last one")` ; `it("picks the last audit by the creation date of its run")` ; `it("brings the title of a card back to one line")` ; `it("maps the severity to the priority of a card")` ; `it("writes the detail then the path and line in the notes")` (`src/feed.ts:42`) ; `it("leaves the path out when there is none")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev/audits.test.ts`. Expected: FAIL.
- [ ] **Step 3 : modèle** : la valeur `AUDIT` de `DevCardOrigin` part dans sa propre migration, avant celle des tables (`prisma/schema-migrations.md`, `ALTER TYPE … ADD VALUE`). Seed : un audit terminé, `findingsReadAt` posé (sinon l'app relirait ses constats chez `agent-os`), à cinq constats, dont un avec carte.
- [ ] **Step 4 : règles**, puis même commande. Expected: PASS.

### Task 2 : lancement, lecture des runs et constats

**Files:**
- Create: `src/server/dev/audits.ts`, `src/server/dev/audits.integration.test.ts`
- Modify: `src/server/agent-os/client.ts`, `client.test.ts`, `src/server/dev/dev-runs.ts`, `src/server/dev/dev-projects.ts`, `dev-projects.integration.test.ts`, `src/server/actions/dev-projects.ts`, `dev-projects.types.ts`, `src/server/mcp/dev/delete-refusals.ts`, `src/server/mcp/dev/entities/dev-project.ts`, `src/server/crm/agent-jobs.ts` (exporter `LAUNCH_TRANSACTION_TIMEOUT_MS`), `src/server/crm/job-runs.ts` (portée `audit:<id>` au commentaire de `lockLaunches`)

**Interfaces:**
- Consumes : Task 1 ; `createRun`, `listRuns(page, signal?)`, `getRunIfKept` (04), `lockLaunches` (`src/server/crm/job-runs.ts`), `lockRow`, `createDevCardIn` (02), `installFakeAgentOs` et `src/testing/agent-os-fixtures.ts`.
- Produces :
  - `listFindings(runId: string, signal?: AbortSignal): Promise<AgentOsResult<AgentOsFinding[]>>`, sous le signal unique de la lecture des runs ;
  - `syncDevRuns` (04, 05) couvre aussi les audits, dans la même page de runs, signature inchangée ;
  - `launchAudit(projectId: DevProjectId, idempotencyKey: string): Promise<DomainResult<{ id: DevAuditId; runId: string }, { code: "project_not_found" } | { code: "no_repo" } | { code: "audit_active" } | { code: "agent_os"; error: AgentOsError }>>` ;
  - `createFindingCard(id: DevFindingId): Promise<DomainResult<{ cardId: DevCardId; number: number }, NotFound | { code: "card_exists"; number: number }>>`, `updateFinding(id, patch: { state: DevFindingState; severity: DevFindingSeverity }, expectedVersion?)`, `deleteFinding(id)`, `deleteAudit(id): Promise<DomainResult<…, NotFound | { code: "run_active" }>>` ;
  - `deleteDevProject` rend aussi `{ code: "has_audits"; count: number }` ; `devProjectRefusal` (02) gagne `auditCount: number` : « This project has <n> audits, so it cannot be deleted. Set its status to ARCHIVE with dev_update instead. »

- [ ] **Step 1 : tests** (`installFakeAgentOs`) : `it("refuses a second audit while one runs on the project")` ; `it("launches when the last audit finished without being read")` ; `it("refuses a project without repository")` ; `it("stores the findings once under two simultaneous reads")` ; `it("keeps the audit to read again when its findings cannot be read")` ; `it("marks an audit purged before its findings were read as failed")` ; `it("attaches an audit launched outside the admin to its project")` ; `it("ignores an audit of a repository nobody follows")` ; `it("creates one card for a finding under two clicks")` ; `it("reopens a finding whose card was deleted")` ; `it("deletes an audit with its findings and keeps their cards")` ; `it("does not bring back a deleted audit at the next read")` ; `it("refuses to delete a running audit")` ; `it("starts a new run when an audit is launched again after a failure")` ; `it("refuses to delete a project that has an audit")` ; les tests de `card-runs` passent inchangés dans leurs attentes.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/dev src/server/agent-os/client.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : verrou consultatif par projet (`lockLaunches`, portée `audit:<id>`), `agent-os` n'en ayant pas pour un audit, `createRun` appelé sous ce verrou avec `LAUNCH_TRANSACTION_TIMEOUT_MS`, comme un job du CRM ; avant de refuser, le dernier audit du projet non soldé est relu par `getRunIfKept`, refus seulement si son run est encore actif (`isActiveRunStatus`) ; carte d'un constat et son `cardId` écrits dans la même transaction, sous `lockRow` du projet (exigé par `createDevCardIn`) puis du constat, notes par `optionalTextField` (jamais `notesField`, borné à 200 caractères) ; constats lus hors transaction, écrits avec l'état sous `lockRow` de l'audit si `findingsReadAt` est encore nul.
- [ ] **Step 4 : constater le succès** : même commande puis `just vitest src/server/mcp/dev`. Expected: PASS.

### Task 3 : Server Actions, lectures et panneau des runs

**Files:**
- Create: `src/server/actions/dev-audits.ts`, `dev-audits.types.ts`, `dev-audits.test.ts`, `src/server/queries/dev-audits.ts`
- Modify: `src/lib/admin/routes.ts`, `src/lib/admin/toasts.ts`, `src/lib/agent-jobs/active-runs.ts`, `active-runs.test.ts`, `src/lib/schemas/active-runs.ts`, `src/server/queries/active-runs.ts`, `src/components/features/admin/agents/ActiveRunsPanel.tsx`, `src/components/features/admin/dev/projects/DeleteDevProjectDialog.tsx` (`denials` : `has_audits`)

**Interfaces:**
- Consumes : Task 2 ; `findDevProjectOptions` (03), `ActiveRun` (05), `devRunRefusalMessage` (04), `classifyJobError`, `createIdempotencyKeys`. L'arrêt passe par `stopJobRun`, sans action propre.
- Produces :
  - `launchAuditAction(prev, formData)` (projet et clé d'idempotence dans le `formData`), `relaunchAuditAction(projectId, idempotencyKey)`, `createFindingCardAction(id)`, `updateFindingAction(id, prev, formData)`, `deleteFindingAction(id)`, `deleteAuditAction(id)` ;
  - `findDevAudits()`, `findDevAudit(id)`, `findOpenDevFindings()`, `AuditRow`, `FindingRow`, `AuditIndicators { open: number; critical: number; last: { at: Date; projectName: string } | null; running: number; projects: number }` ;
  - `ActiveDevRun` devient une union : cible carte (05) ou audit `{ id: DevAuditId; projectId: DevProjectId; projectName: string }`.

- [ ] **Step 1 : tests** : `it("says an audit is already running on the project")` ; `it("names the card created from a finding")` ; `it("refuses an unauthenticated call before reading its input")` ; dans `active-runs.test.ts`, `it("drops a failed audit once a newer one exists on the project")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/actions/dev-audits.test.ts src/lib/agent-jobs/active-runs.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : événements `dev_audit:launched|deleted`, `dev_finding:carded|updated|deleted` et leurs `_failed`, sans titre ni détail d'un constat ; « Relancer » du panneau par `relaunchAuditAction`, clé par projet oubliée au succès ; fil et arrêt ouverts depuis le panneau avec `AUDIT_STATUS_TEXTS` et `AUDIT_STOP_TEXTS`. Même commande. Expected: PASS.

### Task 4 : listes et indicateurs

**Files:**
- Modify: `src/config/admin-nav-items.ts`, `admin-nav-items.test.ts`, `src/lib/admin/page-title.test.ts`
- Create: `src/app/admin/(protected)/dev/audits/page.tsx`, `loading.tsx`, `constats/page.tsx`, `constats/loading.tsx`, `src/components/features/admin/dev/audits/AuditsTable.tsx`, `FindingsTable.tsx`, `audit-table-widths.ts`, `AuditIndicators.tsx`, `LaunchAuditDialog.tsx`, `FindingFormDialog.tsx`, `finding-detail.tsx`, `DeleteAuditDialog.tsx`, `DeleteFindingDialog.tsx`

**Interfaces:**
- Consumes : Task 3 ; `DataTable` (`sections`), `FactGrid`, `FactCard` (`icon`), `TitleCell`, `GlyphTile`, `StackedCell`, `EnumBadge`, `RunStatusBadge`, `SingleSelectCombobox`, `FormDialog`, `useFormActionSubmit`, `useSaveFeedback`, `createIdempotencyKeys`.

- [ ] **Step 1 : cadres communs** : `sections` et `icon` présents (`domaine-freelance-comptabilite/02`) : les réemployer. Absents : les livrer ici, tests compris, puis prévenir la session qui le porte, au contrat `sections: { key: (row) => string; label: (key) => ReactNode; compare: (a, b) => number; meta: (rows) => string; pinned?: (row) => boolean }` (exclut `groupBy` et `orderValue`) et `icon?: IconComponent` devant le libellé d'une `FactCard`.
- [ ] **Step 2 : tests** : `it("lists Constats then Audits under the Audits entry")` ; les trois routes rendent « Audits ». Run: `just vitest src/config/admin-nav-items.test.ts src/lib/admin/page-title.test.ts`. Expected: FAIL puis PASS.
- [ ] **Step 3 : listes** : colonnes, facettes et groupes de la spec ; méta de groupe « 2 audits · 5 constats ouverts » et « 7 constats · 5 ouverts » ; bouton « + » dans la colonne Carte d'un constat ouvert ; largeurs de départ de la maquette (256, 120, 112, 64 ; 336, 128, 128, 104, 128, 72, 64), ajustées aux données.
- [ ] **Step 4 : modales** : par `FormDialog`, `useFormActionSubmit` et `useSaveFeedback` ; lancement (Projet en `SingleSelectCombobox`, options de `findDevProjectOptions` qui ont un dépôt ; clé de `createIdempotencyKeys` posée dans le `formData`, oubliée au succès ; un dépôt archivé revient en `repo_not_piloted`, traduit par `devRunRefusalMessage`), constat (Gravité, État, options à glyphe par `EnumSelectItems`, « Carte créée » jamais proposée ; État en `ReadOnlyField` quand le constat a une carte ; ni titre ni cible, le titre étant dans l'en-tête de la modale), suppressions aux textes de la maquette.
- [ ] **Step 5 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; comparaison à la maquette à 1280 et 390 px, thèmes clair et sombre.

### Task 5 : page d'un audit

**Files:**
- Create: `src/app/admin/(protected)/dev/audits/[id]/page.tsx`, `loading.tsx`, `src/components/features/admin/dev/audits/AuditPage.tsx`
- Modify: `src/server/queries/dev-audits.ts`, `.claude/skills/verify/scripts/_agent-os.mjs`

**Interfaces:**
- Consumes : Tasks 3 et 4 ; `AdminBreadcrumb`, `RecordPageHeader`, `CardTable`, `RunProgressList` (05), `useDevRunThread` (05, dont le fil, commun, porte le texte en direct, les étapes en `StepGroup`, l'avancement en `RunProgressStrip` et « Le run travaille… »), `syncDevRuns` (`tasks`, 05), `runTasksOf` (05), `getRunIfKept`, `StopRunDialog`.

- [ ] **Step 1 : page** : fil d'Ariane « Audits > Audit du dépôt » ; badge du run qui ouvre le fil (`name` « Audit · <projet> », origine « Lancé depuis Audits · Audit du dépôt · <projet> », `stopTexts` et `statusTexts` de l'audit) ; constats, « Avancement » et « Résultat » ; « Avancement » : `tasks` de `syncDevRuns` pour un run ouvert, sinon `runTasksOf` du run relu par `getRunIfKept`, section absente quand le run est purgé ; actions de la spec ; états vides selon l'état du run.
- [ ] **Step 2 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; le faux `agent-os` gagne le run d'audit et la liste de ses constats, en échec réglable ; contre lui : lancement, avancement, audit sans constat, constats à la fin, constat avec balises HTML affiché en texte, carte créée, échec puis relance, constats illisibles puis relus ; comparaison à la maquette à 1280 et 390 px.

### Task 6 : docs et recette

**Files:**
- Modify: `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `.claude/skills/verify/SKILL.md`

- [ ] **Step 1 : docs** : ARCHITECTURE (skill `architecture-doc`) : `DevAudit`, `DevFinding`, lecture groupée des runs ; DESIGN (skill `design-doc`) : glyphes de gravité et d'état d'un constat, listes de Dev groupées par projet, indicateurs.
- [ ] **Step 2 : recette** (skill `verify-creator`) : parcours de la Task 5 contre le faux `agent-os`, dans « Flux par zone » ; un audit réel sur un petit dépôt de test après une montée d'`agent-os`, avec ses effets (quota, Telegram).
