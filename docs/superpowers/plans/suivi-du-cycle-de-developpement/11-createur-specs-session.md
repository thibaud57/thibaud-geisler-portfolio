# Page d'une session de specs : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** donner sa page à une session de specs (échange, réponses, retouche, avancement, sources, résultat), puis poser les cartes des specs qu'elle a écrites et les rendre prêtes au merge.

**Architecture:** une session est une suite de tours, un par run (`DevSpecTurn`) ; son résultat est gardé dans l'app, sur les cartes qu'elle pose et sa pull request, par la lecture groupée des runs ; l'échange est réduit des événements de tous ses tours par une fonction pure.

**Tech Stack:** Next.js 16, Prisma 7, client `agent-os` généré du contrat OpenAPI, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/11-createur-specs-session-design.md`. Maquette, copie locale `.design-sync/maquette/` du checkout principal : `specSessionView`, `specLaunchView`.

## Global Constraints

- **Route** : `/admin/dev/specs/<id>`, fil d'Ariane « Specs & docs > <titre> ».
- **Sous-titre** : « <type> · <projet> · <feature> », sans la feature pour un découpage, dont elle est déjà le titre.
- **Cartes** : « Avancement » (« 3 sur 7 », puis « terminée », « une question t'attend », « en file », « arrêtée », « en échec » ou « en cours »), « Sources » (« Aucune source déposée. »), « Résultat ».
- **Saisie** : « Répondre ou préciser… » sur une question, « Demander une retouche… » sur une session terminée, 1500 caractères au plus.
- **Saisie fermée** : « La session travaille. », « Relancez la session pour la reprendre. », « La pull request est close : lancez une nouvelle session. »
- **Échange** : « Session lancée · <date> · <heure> », « Retouche demandée sur Telegram », « En file : elle démarre dès qu'une place se libère », « L'échange n'est gardé que 30 jours. »
- **Résultat** : « PR #191 ouverte », « mergée » ou « fermée » ; « 2 cartes en Backlog » ; « Rien à relire ».
- **Carte posée** : titre de la spec, sinon son slug ; type Feature ; priorité Moyenne ; origine « Admin » ; notes : l'objectif, une ligne vide, « Dépend de : 01, 02 » (numéros de la même feature, seuls rendus par `agent-os`).
- **Refus traduits** : `pull_request_closed` au texte de la saisie fermée, `not_retouchable` « La session a changé : rechargez la page », les autres par `classifyJobError`.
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
- Modify: `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/dev/pull-requests.ts`, `pull-requests.test.ts`, `src/lib/dev/card-runs.ts`, `card-runs.test.ts`, `src/testing/prisma.ts`, `src/testing/test-tables.ts`
- Create: `prisma/migrations/<horodatage>_dev_spec_turns/migration.sql`, `src/lib/dev/session-thread.ts`, `session-thread.test.ts`, `src/lib/dev/produced-specs.ts`, `produced-specs.test.ts`

**Interfaces:**
- Consumes : `ThreadEntry`, `RunQuestion`, `RunTask` (06), `DevCardInput` (03).
- Produces :
  - `DevSpecTurn { id uuid(7), sessionId, session DevSpecSession @relation(onDelete: Cascade), runId String @unique, message String?, abandonedAt DateTime?, createdAt, @@index([sessionId, createdAt]) }` ; `DevSpecSession.runId` reste le run du dernier tour non abandonné ;
  - `DevCard.specSessionId String?` (`onDelete: SetNull`, `@@index`) : la dernière session qui a écrit la spec de la carte ; `DevSpecSession.pullRequestId String?` (`onDelete: SetNull`) ;
  - `src/lib/dev/session-thread.ts` : `type SessionItem = { kind: "owner"; text: string | null } | { kind: "text"; markdown: string } | { kind: "agents"; agents: readonly { id: string; label: string; state: "running" | "done" | "error" | "stopped"; durationMs: number | null }[] } | { kind: "image"; runId: string; attachmentId: string; caption: string } | { kind: "questions"; questions: readonly RunQuestion[]; answers: readonly (readonly string[])[] | null } | { kind: "approval"; approvalId: string; toolName: string; arguments: string; reason: string | null; outcome: "Autorisé" | "Refusé" | null } | { kind: "status"; status: "queued" | "failed" | "interrupted"; failureReason: string | null }`, `reduceSessionThread(entries: readonly ThreadEntry[], turns: readonly { runId: string; message: string | null }[]): { items: readonly SessionItem[]; tasks: readonly RunTask[]; pending: PendingInput; status: RunStatus | null }` ;
  - `src/lib/dev/produced-specs.ts` : `interface ProducedSpec { subproject: string; slug: string; title: string | null; goal: string | null; dependsOn: readonly string[]; specPath: string; planPath: string | null }` (`subproject` au format de l'app, `<feature>/<NN>-<slug>`), `producedSpecOf(raw: AgentOsProducedSpec): ProducedSpec`, `cardOf(spec: ProducedSpec, projectId: DevProjectId): DevCardInput`, `specsWithoutCard(specs: readonly ProducedSpec[], taken: ReadonlySet<string>): ProducedSpec[]`, `specLinkOf(spec: { specPath: string }, repo: string, pullRequest: { url: string; state: DevPullRequestState } | null): string` ;
  - `CardLaunch` gagne `{ kind: "blocked"; reason: "spec_not_merged" }`, tant que la pull request de la session de la carte (`specSessionId`) n'est pas mergée ;
  - `BranchTarget` gagne `{ kind: "documents" }` pour `docs/…` ;
  - `seedDevSpecTurn`.

- [ ] **Step 1 : tests** : `session-thread` : `it("keeps every message, sub-agent and image in order across two runs")` ; `it("puts the message of a follow-up before what its run says")` ; `it("leaves the text of a follow-up unknown when it came from elsewhere")` ; `it("gives an answered question its choices, or its free text")` ; `it("does not end a question answered in the previous run with the same text")` ; `it("takes the tasks of the last run")`. `produced-specs` : `it("builds the reference of a card from what agent-os returns")` (`alertes`, `01`, `schema` rend `alertes/01-schema`) ; `it("writes the goal then the dependencies in the notes")` (« Dépend de : 01 ») ; `it("leaves the dependencies out when there are none")` ; `it("falls back to the slug without title")` ; `it("cuts a title over 200 characters")` ; `it("drops the specs that already have a card")` ; `it("links to the file on develop once merged, to the pull request before, closed included")`. `card-runs` : `it("does not launch a card whose spec is not merged yet")`. `pull-requests` : `it.each(["docs/specs-alertes", "docs/architecture-alertes"])("records %s without card")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev`. Expected: FAIL.
- [ ] **Step 3 : modèle** : la migration crée un tour pour chaque session existante (`runId`, `createdAt`, message nul), SQL relu. Seed du 10 complété : la session terminée a posé deux cartes.
- [ ] **Step 4 : règles**, puis même commande. Expected: PASS.

### Task 2 : tours, résultat et cartes

**Files:**
- Modify: `src/server/dev/spec-sessions.ts`, `spec-sessions.integration.test.ts`, `src/server/dev/dev-runs.ts`, `src/server/dev/pull-requests.ts`, `pull-requests.integration.test.ts`

**Interfaces:**
- Consumes : Task 1 ; `sendRunMessage`, `retryRun`, `abandonRun`, `lockRow`, `createDevCardIn` (03), `recordPullRequestIn` (07).
- Produces :
  - `requestFollowUp(id: DevSpecSessionId, message: string, idempotencyKey: string): Promise<DomainResult<{ runId: string }, NotFound | { code: "not_done" } | { code: "pull_request_closed" } | { code: "agent_os"; error: AgentOsError }>>` ;
  - `abandonSpecSession(id: DevSpecSessionId): Promise<DomainResult<{ id: DevSpecSessionId }, NotFound | { code: "agent_os"; error: AgentOsError }>>` ;
  - `settleSpecSession(tx, session, run)`, appelée par `syncDevRuns` dans la transaction qui passe un tour à « Terminé », donc une seule fois : cartes posées ou rattachées, `specSessionId` écrit, pull request enregistrée ;
  - `recordPullRequest` enregistre une branche `docs/…` avec `cards: 0` ; au merge, les cartes « Backlog » de la session (`specSessionId`) passent « Prêt ».

- [ ] **Step 1 : tests** (client mocké) : `it("places one card per spec, once, under two simultaneous reads")` ; `it("adds only the new specs after a follow-up")` ; `it("gives the spec to the card that asked for it, even moved meanwhile")` ; `it("creates a card when the asking card was deleted or took another sub-project")` ; `it("links a spec to the card that already carries its sub-project")` ; `it("keeps the card of a spec removed by a follow-up")` ; `it("places no card for a document")` ; `it("ends without result when nothing was written")` ; `it("records a follow-up asked outside the admin as a turn without text")` ; `it("gives the session back its finished state when a follow-up is abandoned")` ; `it("refuses a follow-up once the pull request is closed, before calling agent-os")` ; dans `pull-requests` : `it("makes the cards of a merged session ready, not the ones already further")` ; `it("places the cards directly as ready when the merge was read first")` ; `it("moves no card when the pull request is closed without merge")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/dev`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : verrou `lockRow` du projet puis de la session, comme `recordPullRequest`, pour que la fin du run et le merge se rangent dans un ordre ; cartes et pull request par leurs variantes `…In`, qui n'ouvrent pas de seconde transaction (elle attendrait le verrou de la première) ; runs traités du plus ancien au plus récent, pour qu'une retouche trouve sa session ; un run dont le `parent_run_id` est un tour connu devient un tour de sa session ; numéro de la pull request lu dans l'adresse du run (07).
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.

### Task 3 : Server Actions et lectures

**Files:**
- Modify: `src/server/actions/dev-spec-sessions.ts`, `dev-spec-sessions.types.ts`, `dev-spec-sessions.test.ts`, `src/server/queries/dev-spec-sessions.ts`, `src/server/queries/dev-cards.ts`, `src/lib/admin/routes.ts`, `src/lib/admin/toasts.ts`

**Interfaces:**
- Produces :
  - `requestFollowUpAction(id: string, message: string, idempotencyKey: string): Promise<JobActionResult<{ runId: string }>>`, `abandonSpecSessionAction(id: string)` ;
  - `findDevSpecSession(id: DevSpecSessionId): Promise<SpecSessionView | null>`, `SpecSessionView { id; type; title; feature; project: { id; name; repo }; instructions: string | null; sourceNames: readonly string[]; status; failureReason; abandoned: boolean; createdAt; turns: readonly { runId: string; message: string | null }[]; pullRequest: { number; url; state } | null; cards: readonly { id; number; title; status; subproject: string; specHref: string }[]; nothingWritten: boolean }` (`nothingWritten` : terminée, sans pull request) ;
  - `SpecSessionRow` gagne `pullRequest` et `cardCount: number` ; `SpecSessionIndicators` gagne `toReview: number` (pull requests ouvertes) ;
  - `DevCardRow` gagne `specHref: string | null`, par `specLinkOf` ;
  - `devSpecSessionPath(id: DevSpecSessionId): Route`.

- [ ] **Step 1 : tests** : `it.each` des refus traduits ; `it("refuses an empty message or one over 1500 characters")` ; `it("sends a follow-up once for a repeated key")` ; `it("refuses an unauthenticated call before reading its input")` ; `it("counts the open pull requests to review")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/actions/dev-spec-sessions.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : événements `dev_spec_session:follow_up_requested|abandoned` et leurs `_failed`, jamais le message. Même commande. Expected: PASS.

### Task 4 : page

**Files:**
- Create: `src/app/admin/(protected)/dev/specs/[id]/page.tsx`, `loading.tsx`, `src/components/features/admin/dev/specs/SpecSessionPage.tsx`, `SessionConversation.tsx`, `SessionResultCard.tsx`, `SessionSourcesCard.tsx`

**Interfaces:**
- Consumes : Tasks 1 à 3 ; `useRunEvents`, `ThreadScroller`, `StreamingMarkdown`, `ThreadQuestionnaire`, `ThreadProposal`, `ChatPrompt`, `RunStatusBadge`, `StopRunDialog`, `AbandonRunDialog` (05), `RunProgressList`, `runImagePath` (06), `AdminBreadcrumb`, `RecordPageHeader`, `CardTable`.
- Produces : `SessionConversation({ session, purged, onStatusChange }: { session: SpecSessionView; purged: boolean; onStatusChange: () => void })`.

- [ ] **Step 1 : page** : `syncDevRuns` puis `findDevSpecSession` ; `getRun` du dernier tour, introuvable vaut `purged` ; deux colonnes 63/37 de la maquette, une seule sous 1024 px, conversation d'abord ; `loading.tsx` au même gabarit.
- [ ] **Step 2 : conversation** : `useRunEvents` sur les runs des tours, tableau mémoïsé par leurs identifiants ; question unique par `ChatPrompt` et ses options, questionnaire par sa carte, réponses par `answerJobRun` ; retouche par `requestFollowUpAction`, clé gardée par `createIdempotencyKeys` ; une seule relecture (`router.refresh()`) quand le run change d'état.
- [ ] **Step 3 : colonne de droite** : « Avancement » vide avant la première tâche : « La liste arrive avec la première étape. » ; « Résultat » en `Trace` pour la pull request, puis une ligne par carte (titre, lien vers la spec, numéro vers sa fiche).
- [ ] **Step 4 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; contre le faux `agent-os` : deux questions répondues, question déjà répondue ailleurs (409), image, sous-agent en échec, arrêt, relance, fin, retouche, merge reçu page ouverte puis rechargée, retouche abandonnée, message avec HTML, run purgé, flux coupé ; comparaison à la maquette à 1280 et 390 px, thèmes clair et sombre.

### Task 5 : liste, panneau et cartes

**Files:**
- Modify: `src/components/features/admin/dev/specs/SpecSessionsTable.tsx`, `spec-session-table-widths.ts`, `SpecSessionIndicators.tsx`, `src/components/features/admin/agents/ActiveRunsPanel.tsx`, `src/components/features/admin/dev/cards/use-dev-card-run.tsx`, `dev-card-detail.tsx`

- [ ] **Step 1 : liste** : colonne « Résultat » (`StackedCell` : « PR #191 », « 2 cartes » dessous, 112 px) entre Mise à jour et État ; quatrième indicateur « PR à relire » à la place de la maquette ; la ligne mène à la page.
- [ ] **Step 2 : panneau et carte** : une session s'ouvre sur sa page, plus en fenêtre ; ligne « Spec » de la fiche par `specHref`.
- [ ] **Step 3 : vérifier** : Run: `just typecheck` puis `just vitest src/components/features/admin src/lib/agent-jobs`. Expected: aucune erreur, PASS ; liste, panneau et fiche comparés à la maquette à 1280 et 390 px.

### Task 6 : docs et recette

**Files:**
- Modify: `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`

- [ ] **Step 1 : docs** : ARCHITECTURE (skill `architecture-doc`) : tours d'une session, cartes posées puis prêtes au merge ; DESIGN (skill `design-doc`) : page d'une session, conversation en carte à hauteur bornée.
- [ ] **Step 2 : recette** (skill `verify-creator`) : parcours des Tasks 4 et 5 contre le faux `agent-os`, merge par `_github-event.mjs` (07), dans « Flux par zone » ; une session réelle sur un dépôt de test après une montée d'`agent-os`, avec ses effets (quota, Telegram, pull request à fermer).
