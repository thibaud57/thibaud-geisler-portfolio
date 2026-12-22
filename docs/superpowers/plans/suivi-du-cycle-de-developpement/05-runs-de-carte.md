# Runs lancés depuis une carte : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** lancer depuis une carte le run d'`agent-os` qui la fait avancer (implémentation, correction, clôture de feature), l'arrêter, le relancer ou l'abandonner. La carte suit son run.

**Architecture:** règles pures dans `src/lib/dev/card-runs.ts` (quel run, quelles actions, quel statut) ; `src/server/dev/card-runs.ts` appelle `agent-os`, tient `DevCardRun` et avance la carte dans la même transaction ; une lecture groupée des runs à l'ouverture des écrans ; affichage par les composants de run existants.

**Tech Stack:** Next.js 16, Prisma 7, client `agent-os` généré du contrat OpenAPI, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/05-runs-de-carte-design.md`. Maquette, copie locale `.design-sync/maquette/` du checkout principal : `isKanban`, `kbDetail` (`kbActions`), `dlgRunStop`, `dlgRunAbandon`.

## Global Constraints

- **Libellés de run** (`DEV_RUN_TYPE_LABELS`) : « Implémentation », « Correction », « Clôture de feature ». Actions : « Lancer », « Clôturer la feature », « Arrêter le run », « Relancer », « Abandonner ».
- **Sans bouton, raison dans la fiche** : « Ce projet n'a pas de dépôt. » (`DetailDialog` n'a pas d'action désactivée). Sans sub-project ni issue Sentry, aucun bouton : `createur-specs-lancement` y mettra « Rédiger la spec ».
- **Toasts** : « Run lancé » avec la description commune des jobs (`launchedToastDescription`), « Run relancé », « Run abandonné ».
- **Confirmations** : arrêt « Le run s'interrompt tout de suite. Il se relance ou s'abandonne ensuite depuis la carte. », arrêt demandé « Le run s'arrête à la fin de l'étape en cours. » ; abandon « Le worktree de la branche est retiré avec ses commits non poussés, ceux d'une autre carte de la feature compris. La carte n'a plus de run. »
- **Refus d'`agent-os` traduits** : `card_busy` « Un run est déjà en cours sur cette carte », `branch_busy` « Un run travaille déjà sur cette feature », `repo_not_piloted` « Ce dépôt n'est pas piloté : archivé, ou retiré de la GitHub App », `pull_request_open` « Une pull request est déjà ouverte sur cette branche », `branch_exists` « La branche de correction existe déjà : renommez la carte ou supprimez la branche », `github_unavailable` « GitHub ne répond pas, réessayez plus tard », `not_retryable` et `not_abandonable` « Le run a changé : rechargez la page ». Les autres par `classifyJobError`.
- **Aucun lancement automatique ni par un agent.**
- **Carte engagée** : « Cette carte a un run en cours ou à solder : terminez-le ou abandonnez-le d'abord. »
- **Hors périmètre** : fil, avancement, questions, panneau des runs actifs, état de la pull request, passage à « Fait ».
- **Données fictives** : `acme/agent-veille`, `alertes/01-schema`, `ACME-WEB-16`. Dépôt public.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `prisma/schema-migrations.md`, `prisma/locking.md`, `nextjs/server-actions.md`, `nextjs/server-actions-security.md`, `nextjs/data-fetching.md`, `shadcn-ui/admin.md`, `pino/usage.md`, `typescript/conventions.md`.

## Review Focus

- **Run créé chez `agent-os`, écriture locale en échec** : la relance du clic, même clé, retrouve le run et l'enregistre → test (Task 2).
- **Carte déplacée à la main, pendant ou après un run** : jamais remise en arrière par une lecture → test (Tasks 1 et 2).
- **Run purgé par `agent-os` après 30 jours** : la carte peut repartir, « Abandonner » réussit → test (Task 2).
- **Deux lectures simultanées d'un run terminé** : la carte n'avance qu'une fois, sans erreur → test (Task 2).
- **`agent-os` arrêté** : board, journal et fiche s'ouvrent sur le dernier état connu, sans attendre le délai complet à chaque écran → contrôle joué (Task 4).
- **Titre sans lettre latine** (« ??? ») : slug de correction vide → repli sur `devSlugOf` de l'identifiant Sentry, test (Task 1).
- **Deux runs d'une carte vus à la même lecture** : le dernier est le plus récent chez `agent-os`, jamais le dernier inséré → test (Task 2).

---

### Task 1 : modèle et règles pures

**Files:**
- Modify: `prisma/schema.prisma`, `src/testing/prisma.ts`, `src/testing/test-tables.ts`, `src/lib/agent-jobs/run-display.ts`, `run-display.test.ts`
- Create: `prisma/migrations/<horodatage>_dev_card_runs/migration.sql`, `src/lib/dev/card-runs.ts`, `src/lib/dev/card-runs.test.ts`, `src/lib/dev/slug.ts`, `src/lib/dev/slug.test.ts`

**Interfaces:**
- Produces :
  - `enum DevRunType { IMPLEMENTATION CORRECTION FINALIZE }`, `enum DevRunStatus { QUEUED RUNNING WAITING DONE FAILED INTERRUPTED }` ; `DevCardRun { id uuid(7), runId String @unique, cardId, card DevCard @relation(onDelete: Cascade), type DevRunType, branch String, status DevRunStatus, failureReason String?, quotaResetsAt DateTime?, abandonedAt DateTime?, runCreatedAt DateTime, createdAt, updatedAt, @@index([cardId, runCreatedAt]) }`, `@@schema("dev_tracking")` ; `runCreatedAt` et `quotaResetsAt` sont recopiés de `RunOut.created_at` et `quota_resets_at` ;
  - `src/lib/dev/slug.ts` : `devSlugOf(text: string): string`, au format `[a-z0-9]+(?:-[a-z0-9]+)*` : accents retirés, tout autre caractère devient un tiret, coupe à 100 puis retrait du tiret final ; vide quand rien ne reste ;
  - `failureText` (`src/lib/agent-jobs/run-display.ts`) a un libellé pour chaque valeur de `FailureReason` du contrat : les raisons absentes de la table prennent les textes de `telegram/rendering.py` d'`agent-os` ;
  - `src/lib/dev/card-runs.ts` :
    - `type CardLaunch = { kind: "implementation"; featureSlug: string; subproject: string } | { kind: "correction"; slug: string; sentryIssue: string } | { kind: "finalize"; featureSlug: string } | { kind: "blocked"; reason: "no_repo" } | { kind: "none" }` ;
    - `cardLaunchOf(card: { status; subproject; sentryIssue; title; repo: string | null }, featureCards: readonly { status: DevCardStatus }[]): CardLaunch`, `featureCards` étant celles de la même feature dans le même projet ;
    - `type CardRunAction = "launch" | "stop" | "retry" | "abandon"`, `cardRunActions(card: { status: DevCardStatus }, run: { status: DevRunStatus; abandoned: boolean } | null, launch: CardLaunch): readonly CardRunAction[]` ;
    - `cardStatusAfter(change: { type: DevRunType; before: { status: DevRunStatus; abandoned: boolean } | null; after: { status: DevRunStatus; abandoned: boolean }; latest: boolean }, card: DevCardStatus): DevCardStatus` : inchangé quand `before` égale `after` ou que le run n'est pas le dernier de la carte ;
    - `isSettledRun(run: { status: DevRunStatus; abandoned: boolean }): boolean` (terminé ou abandonné), `DEV_RUN_TYPE_LABELS`, `runStatusOf(status: DevRunStatus): RunStatus` ;
    - `branchOfRequest(request: AgentOsRun["request"]): string | null`, lue dans la demande (`feat/<feature_slug>` pour une implémentation ou une clôture, `fix/<slug>` pour une correction, `null` pour un autre type), les branches d'`agent-os` ;
  - `seedDevCardRun(data: { cardId: string } & Partial<Prisma.DevCardRunUncheckedCreateInput>)`.

- [ ] **Step 1 : tests** : `it.each` sur le tableau « Lancer » de la spec : `it("launches $kind for $case")` ; `it("offers the closing run only when every card of the feature is in review or done")` ; `it("offers no launch on a done card, nor on a card without reference")` ; `it("does not implement again a sub-project already in review")` ; `it("builds the correction slug from the title")` (« Alerte envoyée deux fois » rend `alerte-envoyee-deux-fois`) ; `it("falls back to the Sentry id when the title gives no slug")` (`ACME_WEB-16` rend `acme-web-16`) ; `it("offers no correction on a card already in review")` ; `it("derives the branch of a run from its request")` ; `it("cuts a slug at 100 characters without a trailing dash")` ; `it("names every failure reason of the contract")` ; `it.each` des actions par état ; `it("moves a card in progress to review when its run is done")` ; `it("leaves a card moved by hand where it is")` ; `it("does not move a card brought back in progress when its old run is read again")` ; `it("ignores an old abandoned run next to a newer one")` ; `it("sends an abandoned card back to ready")` ; `it("moves no card for a closing run")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev/card-runs.test.ts src/lib/dev/slug.test.ts src/lib/agent-jobs/run-display.test.ts`. Expected: FAIL.
- [ ] **Step 3 : modèle puis règles** : `pnpm prisma migrate dev --create-only --name dev_card_runs`, SQL relu, `just db-migrate dev_card_runs`.
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.

### Task 2 : lancement, actions et lecture des runs

**Files:**
- Create: `src/server/dev/card-runs.ts`, `src/server/dev/dev-runs.ts`, `src/server/dev/card-runs.integration.test.ts`
- Modify: `src/server/agent-os/client.ts`, `src/server/agent-os/client.test.ts`, `src/server/agent-os/read-run.ts`, `src/server/dev/dev-cards.ts`, `src/server/queries/dev-cards.ts`, `src/server/mcp/dev/entities/dev-card.ts`, `src/server/mcp/dev/tools.integration.test.ts`

**Interfaces:**
- Consumes : Task 1 ; `listRuns`, `getRunIfKept`, `retryRun`, `lockRow`, `installFakeAgentOs` et `src/testing/agent-os-fixtures.ts`.
- Produces :
  - `createRun(request, idempotencyKey, cardId?: DevCardId)`, `abandonRun(runId: string): Promise<AgentOsResult<AgentOsRun>>` ;
  - `listRuns(page, signal?: AbortSignal)`, `getRun(runId: string, signal?: AbortSignal)`, `getRunIfKept(runId: string, signal?: AbortSignal)` ;
  - `type CardRunError = NotFound | { code: "blocked"; reason: "no_repo" } | { code: "nothing_to_launch" } | { code: "agent_os"; error: AgentOsError }` ;
  - `launchCardRun(id: DevCardId, idempotencyKey: string): Promise<DomainResult<{ runId: string }, CardRunError>>`, `retryCardRun(id: DevCardId)`, `abandonCardRun(id: DevCardId)` ; l'arrêt n'a pas de fonction propre aux cartes ;
  - `src/server/dev/dev-runs.ts` : `syncDevRuns(): Promise<{ stale: boolean }>`, seule lecture des runs de dev, que les audits puis les sessions compléteront ; `stale` quand `agent-os` n'a pas répondu ;
  - `DevCardRow` gagne `run: { runId: string; type: DevRunType; status: DevRunStatus; failureReason: string | null; quotaResetsAt: Date | null } | null` (dernier run non abandonné par `runCreatedAt`) et `launch: CardLaunch` ; `deleteDevCard` rend aussi `{ code: "run_active" }`, `updateDevCard` `{ code: "run_not_settled" }` ; `devCardRefusal(facts: { status: DevCardStatus; hasRun: boolean })` refuse à un agent une carte qui a un run.

- [ ] **Step 1 : tests** (client `agent-os` mocké) : `it("records the run and starts the card in one transaction")` ; `it("writes nothing when agent-os refuses")` ; `it("records the run found again by the same key after a lost write")` ; `it("moves a card to review once its run is read as done, and only once")` ; `it("keeps a card moved by hand")` ; `it("picks up a failed run restarted outside the admin")` ; `it("ignores a run without card and a run of a deleted card")` ; `it("reads alone a followed run missing from the page")` ; `it("keeps the last known state when agent-os is unreachable")` ; `it("sends the card back to ready when its run is abandoned")` ; `it("settles a run agent-os has purged and lets the card start again")` ; `it("refuses to change the project or the reference of a card whose run is not settled")` ; `it("refuses to delete a card whose run is active")` ; `it("keeps the newest run as the latest when two are first read together")` ; `it("sends the card back to ready when its run was abandoned outside the admin")` ; `it("records the branch of a run first seen by a reading")` ; dans `client.test.ts`, la carte part dans `card_id` et `it("aborts a run read on the caller's signal")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/dev/card-runs.integration.test.ts src/server/agent-os/client.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : l'appel à `agent-os` se fait hors transaction, l'écriture qui suit est un `upsert` par `runId` sous `lockRow` de la carte ; `syncDevRuns` lit une page de 100, puis par `getRunIfKept` les seuls runs suivis non soldés qui n'y sont pas, toute la lecture sous un même `AbortSignal.timeout(3_000)` ; elle recopie `abandoned_at` (la carte revient à « Prêt ») ; l'état enregistré se compare avant d'écrire, pour ne faire avancer la carte que sur un changement ; un run purgé (`getRunIfKept` rend `null`) reçoit `abandonedAt` sans déplacer sa carte, dans une lecture comme par `abandonCardRun`.
- [ ] **Step 4 : constater le succès** : Run: la commande du Step 2 et `just vitest src/server/mcp/dev`. Expected: PASS.

### Task 3 : Server Actions et confirmations

**Files:**
- Create: `src/server/actions/dev-card-runs.ts`, `src/server/actions/dev-card-runs.types.ts`, `src/server/actions/dev-card-runs.test.ts`, `src/lib/dev/run-refusals.ts`, `src/components/features/admin/dev/cards/AbandonRunDialog.tsx`
- Modify: `src/components/features/admin/agents/StopRunDialog.tsx`, `src/components/features/admin/agents/RunGlyph.tsx` et leurs appelants
- Modify: `src/server/actions/dev-cards.ts`, `dev-cards.types.ts`, `dev-cards.test.ts`, `src/components/features/admin/dev/cards/DeleteDevCardDialog.tsx` (refus `run_active` et `run_not_settled`)

**Interfaces:**
- Consumes : Task 2 ; `classifyJobError`, `JobActionResult`, `idempotencyKeySchema`.
- Produces :
  - `launchDevCardRun(cardId: string, idempotencyKey: string)`, `retryDevCardRun(cardId: string)`, `abandonDevCardRun(cardId: string)`, toutes `Promise<JobActionResult<…>>` ; l'arrêt de tout run de dev passe par `stopJobRun`, sans action propre ;
  - `src/lib/dev/run-refusals.ts` : `devRunRefusalMessage(code: ErrorCode | "unknown"): string | null`, les textes de Global Constraints, `null` pour un code que `classifyJobError` traite ;
  - `StopRunDialog({ target, description, requestedToast, onClose })` : `description: string` et `requestedToast: string` (arrêt demandé, aujourd'hui écrit pour un job) fournis par l'appelant, l'action restant `stopJobRun` ;
  - `AbandonRunDialog({ name, description, abandon, onClose })` : `name: string | null` (`null` : fermée), `description: string`, `abandon: () => Promise<JobActionResult<unknown>>`, `onClose: () => void` ;
  - `RunGlyph({ run: { label: string; status: RunStatus } | null, size, decorative })` : les jobs passent `JOB_LABELS[job]`, le rendu ne change pas.

- [ ] **Step 1 : tests** : `it.each` des refus traduits de Global Constraints ; `it("gives the reset date when the quota is reached")` ; `it("refuses an unauthenticated call before reading its input")` ; `it("launches once for a repeated key")` ; dans `dev-cards.test.ts`, `it("explains why a card with a run keeps its project")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/actions/dev-card-runs.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : événements `dev_card_run:launched|retried|abandoned` et leurs `_failed` avec la raison, sans titre de carte ; `revalidateAdminPages` après chaque écriture.
- [ ] **Step 4 : constater le succès** : Run: la commande du Step 2, `just vitest src/components/features/admin`, `just typecheck`. Expected: PASS, aucune erreur.

### Task 4 : board, journal et fiche

**Files:**
- Create: `src/components/features/admin/dev/cards/use-dev-card-run.tsx`
- Modify: `DevCardsBoard.tsx`, `dev-card-columns.tsx`, `dev-card-detail.tsx`, `use-dev-card-detail.tsx` (même dossier), `src/app/admin/(protected)/dev/kanban/page.tsx`, `board/page.tsx`, `.claude/skills/verify/scripts/_agent-os.mjs`

**Interfaces:**
- Consumes : Tasks 1 à 3 ; `RunStatusBadge`, `failedRunText`, `FocusableTooltip`, `StopRunDialog`, `AbandonRunDialog`, `createIdempotencyKeys` (clé par carte, oubliée au succès).
- Produces : `useDevCardRun(card: DevCardRow): { actions: readonly DetailAction[]; dialogs: ReactNode }`.

- [ ] **Step 1 : pages** : `syncDevRuns()` avant la lecture des cartes, sous le même `<Suspense>` ; l'écran s'affiche sur le dernier état quand la lecture dépasse son délai.
- [ ] **Step 2 : affichage** : board : badge au pied à droite pour un run actif, échoué ou arrêté ; journal : `RunGlyph` devant le titre dans la colonne titre de `dev-card-columns.tsx`, facette « Run » au même endroit ; fiche : ligne « Run » en tête des champs courts, raison d'un échec par `failedRunText(failureReason, quotaResetsAt)`, actions du pied dans l'ordre de la maquette.
- [ ] **Step 3 : vérifier** : le faux `agent-os` (01) gagne le lancement, la liste et la lecture d'un run, sa relance, son abandon et son arrêt. Run: `just typecheck`. Expected: aucune erreur ; contre ce faux : lancer, terminer, échouer, relancer, abandonner, refus de branche occupée, serveur arrêté ; comparaison à la maquette à 1280 et 390 px.

### Task 5 : docs et recette

**Files:**
- Modify: `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/adrs/018-cloisonnement-donnees.md`, `.claude/skills/verify/SKILL.md`

- [ ] **Step 1 : docs** : ARCHITECTURE (skill `architecture-doc`) : `DevCardRun` et sa lecture, à côté de `CrmJobRun` ; ADR-018 (même skill) : l'app garde dans `dev_tracking` une copie datée des runs et de leurs résultats, `agent-os` restant leur source ; DESIGN (skill `design-doc`) : badge de run au pied d'une carte de Dev, « Clôturer la feature » parmi les actions d'une fiche.
- [ ] **Step 2 : recette** (skill `verify-creator`) : ligne « Flux par zone » : le parcours de la Task 4 contre le faux `agent-os` ; run réel réservé à une montée d'`agent-os`, sur un dépôt de test, avec ses effets (quota, Telegram, branche poussée).
