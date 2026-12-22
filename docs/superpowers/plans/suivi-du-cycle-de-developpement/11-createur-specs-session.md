# Page d'une session de specs : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** donner sa page à une session de specs (échange, réponses, retouche, avancement, sources, résultat), puis poser les cartes des specs qu'elle a écrites et les rendre prêtes au merge.

**Architecture:** une session est une suite de tours, un par run (`DevSpecTurn`) ; son résultat est gardé dans l'app, sur les cartes qu'elle pose et sa pull request, par la lecture groupée des runs ; l'échange est réduit des événements de tous ses tours par une fonction pure, posée sur `reduceThread` ; rendu par `ThreadItems`.

**Tech Stack:** Next.js 16, Prisma 7, client `agent-os` généré du contrat OpenAPI, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/11-createur-specs-session-design.md`. Maquette, copie locale `.design-sync/maquette/` du checkout principal : `specSessionView`, `specLaunchView`.

## Global Constraints

- **Route** : `/admin/dev/specs/<id>`, fil d'Ariane « Specs & docs > <titre> ».
- **Sous-titre** : « <type> · <projet> · <feature> », sans la feature pour un découpage, dont elle est déjà le titre.
- **Cartes** : « Avancement » (« 3 sur 7 », puis « terminée », « une question t'attend », « en file », « arrêtée », « en échec » ou « en cours »), « Sources » (« Aucune source déposée. »), « Résultat ».
- **Saisie** : « Répondre ou préciser… » sur une question et sur une session en échec ou arrêtée, « Demander une retouche… » sur une session terminée ; bornes de `followUpMessageSchema`. Aucune sur une session abandonnée.
- **Saisie fermée** : « La session travaille. », « Relancez la session pour la reprendre. » (après un `not_retouchable` sur une session en échec ou arrêtée), « La pull request est close : lancez une nouvelle session. »
- **Échange** : « Session lancée · <date> · <heure> », « Retouche demandée sur Telegram », « En file : elle démarre dès qu'une place se libère », « <raison> · répondez ou relancez la session », « Arrêtée depuis l'admin · répondez ou relancez la session », « L'échange n'est gardé que 30 jours. » ; `<raison>` par `failedRunText` et les libellés du worker dev (05).
- **Confirmations** : arrêt « La session s'interrompt tout de suite. Elle se relance, reçoit un message ou s'abandonne ensuite. », arrêt demandé « Le run s'arrête à la fin de l'étape en cours. » ; abandon du premier tour « Le worktree de la session est libéré, elle reste en liste sans action. », d'une retouche « La session revient à son état terminé. »
- **Résultat** : « PR #191 ouverte », « mergée » ou « fermée » ; « 2 cartes en Backlog » ; « Rien à relire ».
- **Carte posée** : titre de la spec, sinon son slug ; type Feature ; priorité Moyenne ; origine « Admin » ; notes : l'objectif, une ligne vide, « Dépend de : 01, 02 » (numéros de la même feature, seuls rendus par `agent-os`).
- **Refus traduits** : `pull_request_closed` au texte de la saisie fermée ; `not_retouchable` « La session a changé : rechargez la page » sur une session terminée, « Relancez la session pour la reprendre. » sur une session en échec ou arrêtée ; `branch_busy` « Une session travaille déjà sur ces documents » ; les autres par `devRunRefusalMessage` (05), puis `classifyJobError`.
- **Hors périmètre** : édition ou relecture d'un document dans l'app, évolution d'`agent-os`.
- **Données fictives** : « Agent de veille », « Alertes », `alertes/01-schema`. Dépôt public.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `prisma/schema-migrations.md`, `prisma/locking.md`, `nextjs/server-actions.md`, `nextjs/server-actions-security.md`, `shadcn-ui/admin.md`, `shadcn-ui/admin-textes.md`, `design/claude-design.md`.

## Review Focus

- **Page ouverte et Kanban lu au même instant à la fin d'une session** : les cartes se posent une seule fois → test (Task 2).
- **Merge lu avant la fin du run** : les cartes arrivent directement en « Prêt » → test (Task 2).
- **Carte d'origine qui a reçu entre-temps un autre sub-project** : jamais écrasé, la spec crée sa propre carte → test (Task 2).
- **Double Entrée sur une retouche** : un seul run → test (Task 3).
- **Message de la session avec du HTML ou un lien `javascript:`** : affiché en texte, sans lien actif → contrôle joué (Task 4), par `StreamingMarkdown`.

---

### Task 1 : modèle et règles pures

**Files:**
- Modify: `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/agent-jobs/thread.ts`, `thread.test.ts`, `src/lib/dev/pull-requests.ts`, `pull-requests.test.ts`, `src/lib/dev/card-runs.ts`, `card-runs.test.ts`, `src/lib/dev/spec-sessions.ts`, `spec-sessions.test.ts`, `src/testing/prisma.ts`, `src/testing/test-tables.ts`
- Create: `prisma/migrations/<horodatage>_dev_spec_turns/migration.sql`, `src/lib/dev/session-thread.ts`, `session-thread.test.ts`, `src/lib/dev/produced-specs.ts`, `produced-specs.test.ts`

**Interfaces:**
- Consumes : `ThreadEntry`, `ThreadItem`, `PendingInput`, `reduceThread` avec `dev` et `statusTexts`, `RunTask` (06), `DevCardInput`, `SUBPROJECT_REF_PATTERN` (03), `githubFileUrl` (04).
- Produces :
  - `DevSpecTurn { id uuid(7), sessionId, session DevSpecSession @relation(onDelete: Cascade), runId String @unique, message String?, resumes Json @default("[]"), abandonedAt DateTime?, runCreatedAt DateTime, createdAt, @@index([sessionId, runCreatedAt]) }`, `resumes` portant les messages envoyés au run en échec ou arrêté (`{ message, at }`, relu par Zod) ; `DevSpecSession.runId` reste le run du dernier tour non abandonné ;
  - `DevCard.specSessionId String?` (`onDelete: SetNull`, `@@index`) : la dernière session qui a écrit la spec de la carte ; `DevSpecSession.pullRequestId String?` (`onDelete: SetNull`) ;
  - `src/lib/agent-jobs/thread.ts` : l'élément `questionnaire` gagne `answers: Readonly<Record<string, string>> | null` (clé : texte de la question), rempli par `reduceThread` avec `dev` ;
  - `src/lib/dev/session-thread.ts` : `interface SessionTurn { runId: string; message: string | null; resumes: readonly { message: string; at: string }[] }`, `type SessionBlock = { kind: "owner"; text: string | null } | { kind: "run"; items: readonly ThreadItem[]; pending: PendingInput }`, `reduceSessionThread(entries: readonly ThreadEntry[], turns: readonly SessionTurn[], context: { quotaResetsAt: Date | null }): { blocks: readonly SessionBlock[]; tasks: readonly RunTask[]; pending: PendingInput; status: RunStatus | null }` : un bloc `run` par `reduceThread` sur chaque tour, coupé à chaque `resumes[].at` ;
  - `src/lib/dev/produced-specs.ts` : `interface ProducedSpec { subproject: string; slug: string; title: string | null; goal: string | null; dependsOn: readonly string[]; specPath: string; planPath: string | null }` (`subproject` au format de l'app, `<feature>/<NN>-<slug>`), `producedSpecOf(raw: AgentOsProducedSpec): ProducedSpec | null` (`null` : référence hors de `SUBPROJECT_REF_PATTERN`), `cardOf(spec: ProducedSpec, projectId: DevProjectId): DevCardInput`, `specsWithoutCard(specs: readonly ProducedSpec[], taken: ReadonlySet<string>): ProducedSpec[]`, `specLinkOf(spec: { specPath: string }, repo: string, pullRequest: { url: string; state: DevPullRequestState } | null): string` (fichier par `githubFileUrl`) ;
  - `CardLaunch` gagne `{ kind: "blocked"; reason: "spec_not_merged" }`, tant que la pull request de la session de la carte (`specSessionId`) n'est pas mergée : la carte lue par `cardLaunchOf` gagne `specPending: boolean` et `CardRunError` reprend cette raison ;
  - `SESSION_STATUS_TEXTS` et `SESSION_STOP_TEXTS` (10) prennent les textes de Global Constraints ;
  - `BranchTarget` gagne `{ kind: "documents" }` pour `docs/…` ;
  - `seedDevSpecTurn`.

- [ ] **Step 1 : tests** : `session-thread` : `it("keeps every message, sub-agent and image in order across two runs")` ; `it("puts the message of a follow-up before what its run says")` ; `it("leaves the text of a follow-up unknown when it came from elsewhere")` ; `it("puts a message sent to a stopped run before what it says next")` ; `it("does not end a question answered in the previous run with the same text")` ; `it("takes the tasks of the last run")`. `thread` : `it("gives an answered question its choices, or its free text")` ; `it("leaves the questionnaire of a job without answers")`. `produced-specs` : `it("builds the reference of a card from what agent-os returns")` (`alertes`, `01`, `schema` rend `alertes/01-schema`) ; `it("writes the goal then the dependencies in the notes")` (« Dépend de : 01 ») ; `it("leaves the dependencies out when there are none")` ; `it("falls back to the slug without title")` ; `it("cuts a title over 200 characters")` ; `it("drops the specs that already have a card")` ; `it("drops a spec whose reference does not follow the card format")` (`alertes/01-e--mail`) ; `it("links to the file on develop once merged, to the pull request before, closed included")`. `card-runs` : `it("does not launch a card whose spec is not merged yet")`. `pull-requests` : `it.each(["docs/specs-alertes", "docs/architecture-alertes"])("records %s without card")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev src/lib/agent-jobs/thread.test.ts`. Expected: FAIL.
- [ ] **Step 3 : modèle** : la migration crée un tour pour chaque session existante (`runId`, `runCreatedAt`, message nul), SQL relu. Seed du 10 complété : la session terminée a posé deux cartes.
- [ ] **Step 4 : règles**, puis même commande. Expected: PASS.

### Task 2 : tours, résultat et cartes

**Files:**
- Modify: `src/server/dev/spec-sessions.ts`, `spec-sessions.integration.test.ts`, `src/server/dev/dev-runs.ts`, `src/server/dev/card-runs.ts`, `src/server/dev/pull-requests.ts`, `pull-requests.integration.test.ts`

**Interfaces:**
- Consumes : Task 1 ; `sendRunMessage`, `retryRun`, `abandonRun`, `lockRow`, `createDevCardIn` (03), `recordPullRequestIn` (07), `installFakeAgentOs` et `agent-os-fixtures` (tests).
- Produces :
  - `requestFollowUp(id: DevSpecSessionId, message: string, idempotencyKey: string): Promise<DomainResult<{ runId: string }, NotFound | { code: "input_closed" } | { code: "pull_request_closed" } | { code: "agent_os"; error: AgentOsError }>>`, pour une session terminée, en échec ou arrêtée, non abandonnée : un nouveau `runId` devient un tour ; le même `runId` (run relancé) ajoute `{ message, at: run.updated_at }` à `resumes` du tour ;
  - `abandonSpecSession(id: DevSpecSessionId): Promise<DomainResult<{ id: DevSpecSessionId }, NotFound | { code: "agent_os"; error: AgentOsError }>>` ;
  - `settleSpecSession(tx, session, run)`, appelée par `syncDevRuns` dans la transaction qui passe un tour à « Terminé », donc une seule fois : cartes posées ou rattachées, `specSessionId` écrit, pull request enregistrée ;
  - `recordPullRequest` enregistre une branche `docs/…` avec `cards: 0` ; au merge, les cartes « Backlog » de la session (`specSessionId`) passent « Prêt ».

- [ ] **Step 1 : tests** (client mocké) : `it("places one card per spec, once, under two simultaneous reads")` ; `it("adds only the new specs after a follow-up")` ; `it("gives the spec to the card that asked for it, even moved meanwhile")` ; `it("creates a card when the asking card was deleted or took another sub-project")` ; `it("links a spec to the card that already carries its sub-project")` ; `it("keeps the card of a spec removed by a follow-up")` ; `it("places no card for a document")` ; `it("ends without result when nothing was written")` ; `it("records a follow-up asked outside the admin as a turn without text")` ; `it("gives the session back its finished state when a follow-up is abandoned")` ; `it("refuses a follow-up once the pull request is closed, before calling agent-os")` ; `it("restarts the same run with the message, without a new turn")` ; `it("completes a turn the read attached before the write")` ; `it("gives the session back its finished state when a follow-up was abandoned elsewhere")` ; `it("orders the turns by their creation at agent-os")` ; dans `pull-requests` : `it("makes the cards of a merged session ready, not the ones already further")` ; `it("places the cards directly as ready when the merge was read first")` ; `it("moves no card when the pull request is closed without merge")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/dev`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : verrou `lockRow` du projet puis de la session, comme `recordPullRequest`, pour que la fin du run et le merge se rangent dans un ordre ; cartes et pull request par leurs variantes `…In`, qui n'ouvrent pas de seconde transaction (elle attendrait le verrou de la première) ; runs traités par date de création d'`agent-os`, du plus ancien au plus récent, pour qu'une retouche trouve sa session ; un run dont le `parent_run_id` est un tour connu devient un tour de sa session, écrit en `upsert` par `runId` ; un tour abandonné (ici ou lu dans `abandoned_at`) rend la session au tour précédent, le premier la laisse abandonnée ; numéro de la pull request lu dans l'adresse du run (07).
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.

### Task 3 : Server Actions et lectures

**Files:**
- Modify: `src/server/actions/dev-spec-sessions.ts`, `dev-spec-sessions.types.ts`, `dev-spec-sessions.test.ts`, `src/server/queries/dev-spec-sessions.ts`, `src/server/queries/dev-cards.ts`, `src/lib/admin/routes.ts`, `src/lib/admin/toasts.ts`

**Interfaces:**
- Produces :
  - `requestFollowUpAction(id: string, message: string, idempotencyKey: string): Promise<JobActionResult<{ runId: string }> | { ok: false; message: string; retryOnly: true }>` (`retryOnly` : `not_retouchable` sur une session en échec ou arrêtée), message lu par `followUpMessageSchema` ; `abandonSpecSessionAction(id: string)` ;
  - `findDevSpecSession(id: DevSpecSessionId): Promise<SpecSessionView | null>`, `SpecSessionView { id; type; title; feature; project: { id; name; repo }; instructions: string | null; sourceNames: readonly string[]; status; failureReason; abandoned: boolean; createdAt; turns: readonly SessionTurn[]; pullRequest: { number; url; state } | null; cards: readonly { id; number; title; status; subproject: string; specHref: string }[]; nothingWritten: boolean }` (`nothingWritten` : terminée, sans pull request) ;
  - `SpecSessionRow` gagne `pullRequest` et `cardCount: number` ; `SpecSessionIndicators` gagne `toReview: number` (pull requests ouvertes) ;
  - `DevCardRow` gagne `specHref: string | null`, par `specLinkOf` ;
  - `devSpecSessionPath(id: DevSpecSessionId): Route`.

- [ ] **Step 1 : tests** : `it.each` des refus traduits ; `it("keeps only the relaunch when a stopped session refuses the message")` ; `it("sends a follow-up once for a repeated key")` ; `it("refuses an unauthenticated call before reading its input")` ; `it("counts the open pull requests to review")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/actions/dev-spec-sessions.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : événements `dev_spec_session:follow_up_requested|abandoned` et leurs `_failed`, jamais le message. Même commande. Expected: PASS.

### Task 4 : page

**Files:**
- Create: `src/app/admin/(protected)/dev/specs/[id]/page.tsx`, `loading.tsx`, `src/components/features/admin/dev/specs/SpecSessionPage.tsx`, `SessionConversation.tsx`, `SessionResultCard.tsx`, `SessionSourcesCard.tsx`
- Modify: `src/components/features/admin/agents/ThreadQuestionnaire.tsx`, `ThreadContentItem.tsx`, `.claude/skills/verify/scripts/_agent-os.mjs`

**Interfaces:**
- Consumes : Tasks 1 à 3 ; `useRunEvents`, `ThreadScroller`, `ThreadItems`, `reportResult`, `StreamLostMarker`, `ThreadErrorMarker`, `SeparatorMarker`, `StatusMarker`, `ChatPrompt`, `StopRunDialog`, `stopJobRun`, `AbandonRunDialog`, `createIdempotencyKeys` (05), `DEV_RUN_TOASTS`, `RunThreadHeader`, `useRefreshOnRunStatus`, `RunAgents`, `RunImage`, `RunProgressList`, `useThreadActivity`, `WorkingMarker`, la prop `busy` de `ThreadScroller` (06), `retrySpecSessionAction`, `SESSION_STOP_TEXTS` (10), `getRunIfKept`, `AdminBreadcrumb`, `RecordPageHeader`, `CardTable`.
- Produces : `SessionConversation({ session, purged, quotaResetsAt }: { session: SpecSessionView; purged: boolean; quotaResetsAt: Date | null })` ; `ThreadQuestionnaire` gagne `answers?: Readonly<Record<string, string>> | null`, affichées quand la question n'attend plus, passées par `ThreadContentItem`.

- [ ] **Step 1 : page** : `syncDevRuns` puis `findDevSpecSession` ; `getRunIfKept` du dernier tour, `null` vaut `purged` ; deux colonnes 63/37 de la maquette, une seule sous 1024 px, conversation d'abord ; `loading.tsx` au même gabarit.
- [ ] **Step 2 : conversation** : `useRunEvents` sur les runs des tours, tableau mémoïsé par leurs identifiants ; blocs `run` rendus par `ThreadItems` avec `toasts={DEV_RUN_TOASTS}` et le run du dernier tour ; question unique : `ThreadQuestionnaire` pour les options, `ChatPrompt` pour la réponse libre, comme `JobThread` ; retouche ou message par `requestFollowUpAction`, clé gardée jusqu'au succès ; arrêt par `StopRunDialog` ; une seule relecture quand le run change d'état (`useRefreshOnRunStatus`) ; quand la session repasse d'un état en échec ou arrêté à un état actif (relance d'ici ou du panneau, message à un run arrêté, même `runId`), `SpecSessionPage` remonte la conversation (`key`), `useRunEvents` ne rouvrant pas un run dont il a reçu `end` ; au pied, `WorkingMarker` « Le run travaille… » sur `working`, `useThreadActivity` lisant les éléments du dernier bloc avec `status` et `pending`, `ThreadScroller` en `busy` sur `writing` ; le texte en direct vient de `ThreadItems`.
- [ ] **Step 3 : colonne de droite** : « Avancement » vide avant la première tâche : « La liste arrive avec la première étape. » ; « Résultat » en `Trace` pour la pull request, puis une ligne par carte (titre, lien vers la spec, numéro vers sa fiche).
- [ ] **Step 4 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; le faux `agent-os` gagne le message à un run (retouche, relance du même run, refus `not_retouchable`) et les specs produites par un run ; contre lui : texte en direct et indicateur, session d'un document, deux questions répondues, question déjà répondue ailleurs (409), image, sous-agent en échec, arrêt, message à une session arrêtée (accepté puis refusé), relance, fin, retouche, merge reçu page ouverte puis rechargée, retouche abandonnée, message avec HTML, run purgé, flux coupé ; comparaison à la maquette à 1280 et 390 px, thèmes clair et sombre.

### Task 5 : liste, panneau et cartes

**Files:**
- Modify: `src/components/features/admin/dev/specs/SpecSessionsTable.tsx`, `spec-session-table-widths.ts`, `SpecSessionIndicators.tsx`, `src/components/features/admin/agents/ActiveRunsPanel.tsx`, `src/components/features/admin/dev/cards/use-dev-card-run.tsx`, `dev-card-detail.tsx`

- [ ] **Step 1 : liste** : colonne « Résultat » (`StackedCell` : « PR #191 », « 2 cartes » dessous, 112 px) entre Mise à jour et État ; quatrième indicateur « PR à relire » à la place de la maquette ; la ligne mène à la page.
- [ ] **Step 2 : panneau et carte** : une session s'ouvre sur sa page, plus en fenêtre ; ligne « Spec » de la fiche par `specHref` ; « Spec pas encore mergée. » à la place de « Lancer » sur `spec_not_merged`.
- [ ] **Step 3 : vérifier** : Run: `just typecheck` puis `just vitest src/components/features/admin src/lib/agent-jobs`. Expected: aucune erreur, PASS ; liste, panneau et fiche comparés à la maquette à 1280 et 390 px.

### Task 6 : docs et recette

**Files:**
- Modify: `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `.claude/skills/verify/SKILL.md`

- [ ] **Step 1 : docs** : ARCHITECTURE (skill `architecture-doc`) : tours d'une session, cartes posées puis prêtes au merge ; DESIGN (skill `design-doc`) : page d'une session, conversation en carte à hauteur bornée.
- [ ] **Step 2 : recette** (skill `verify-creator`) : parcours des Tasks 4 et 5 contre le faux `agent-os`, merge par `_github-event.mjs` (07), dans « Flux par zone » ; une session réelle sur un dépôt de test après une montée d'`agent-os`, avec ses effets (quota, Telegram, pull request à fermer).
