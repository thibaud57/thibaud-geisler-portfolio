# Fil d'un run de dev : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** suivre un run de dev dans la fenêtre des fils de l'admin (tâches, sous-agents, dernier message, images, question en attente), y répondre, l'ouvrir depuis la carte et le panneau des runs actifs.

**Architecture:** trois événements de plus dans le relais existant ; un réducteur pur propre aux runs de dev ; `DevRunThread` sur la chaîne, le flux et le cadre du fil d'un job ; le panneau des runs lit jobs et runs de dev dans une même liste ; l'avancement d'une carte vient de l'état du run, sans ouvrir son flux.

**Tech Stack:** Next.js 16 (Route Handlers, SSE), React 19, Zod 4, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/06-fil-run-dev-design.md`. Maquette, copie locale `.design-sync/maquette/` du checkout principal : `devThreadPanel`, `kbDetail` (section Avancement), `kbColumnsOf` (anneau).

## Global Constraints

- **Titre de la fenêtre** : « Fil du run · <type> · C-22 », types par `DEV_RUN_TYPE_LABELS`. Origine : « Lancé depuis la carte C-22 · <projet> ».
- **Textes** : en file « En file : il démarre dès qu'une place se libère sur le worker dev » ; échec « Échec · <raison> · relancez ou abandonnez depuis la carte » ; arrêt « Arrêté depuis l'admin · relancez ou abandonnez depuis la carte » ; sous une question « Aussi envoyé sur Telegram » ; saisie « Répondre au run… ».
- **Toasts** : « Réponse envoyée », « Outil autorisé » : « Le run reprend. » ; « Outil refusé » : « Le run continue sans lui. »
- **Dépôts** : chemins relatifs à la racine de chacun, `ai-kit` et `agent-os` étant les dossiers voisins `../ai-kit` et `../agent-os`. Commit, PR et release y sont des « points de reprise (propriétaire) ».
- **Fil d'un job** : rendu et comportement inchangés.
- **Hors périmètre** : suite demandée à un run terminé, appels d'outil, audits, sessions de specs.
- **Données fictives** : `acme/agent-veille`, « Agent de veille ». Dépôt public.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `nextjs/api-routes.md`, `nextjs/data-fetching.md`, `nextjs/server-actions-security.md`, `react/*.md`, `shadcn-ui/admin.md`, `shadcn-ui/components.md`, `typescript/conventions.md`.

## Review Focus

- **Flux de plusieurs heures** : le rejeu d'un long run ne garde qu'un message et une liste, sans accumuler → test (Task 3) et contrôle sur 2 000 événements (Task 5).
- **Image d'un type inattendu** (SVG, HTML) : refusée par le relais, jamais servie comme page → test (Task 4).
- **Question posée deux fois avec le même texte** : la réponse à la première ne ferme pas la seconde → test (Task 3).
- **Panneau quand `agent-os` ne répond pas** : jobs et runs de dev gardent leur dernier état, sans clignoter → test (Task 6).
- **Fil d'un job après extraction de la chaîne commune** : suite, conflit et quota inchangés → tests existants et contrôle joué (Task 5).

---

### Task 1 : appel d'un sous-agent dans `ai-kit`

**Files (`ai-kit`):**
- Modify: `src/ai_kit/llm/types.py`, `src/ai_kit/llm/claude_code/events.py`, `tests/unit/test_claude_code_events.py`, `README.md`

**Interfaces:**
- Produces : `ToolCall.parent_tool_call_id: str | None = None`, `ToolResult.parent_tool_call_id: str | None = None`, lus dans `parent_tool_use_id` de `AssistantMessage` et `UserMessage` (Claude Agent SDK).

- [ ] **Step 1 : branche** `feat/appels-de-sous-agent` depuis `develop` à jour
- [ ] **Step 2 : tests** : `test_a_call_made_by_a_subagent_names_its_parent_call`, `test_a_result_received_by_a_subagent_names_its_parent_call`, `test_a_call_of_the_main_session_has_no_parent`
- [ ] **Step 3 : constater l'échec** : Run: `uv run pytest tests/unit/test_claude_code_events.py -x -q`. Expected: FAIL.
- [ ] **Step 4 : implémenter**, puis même commande. Expected: PASS ; `just lint`, `just typecheck`, `just test` verts
- [ ] **Step 5 : point de reprise (propriétaire)** : PR vers `develop`, puis release `feat:` selon son `docs/PRODUCTION.md` (tag épinglé par la Task 2)

### Task 2 : tâches et sous-agents d'un run dans `agent-os`

**Files (`agent-os`):**
- Modify: `pyproject.toml`, `uv.lock`, `src/agent_os/domain/run_events.py`, `src/agent_os/domain/run_state.py`, `src/agent_os/store/models.py`, `src/agent_os/store/events.py`, `src/agent_os/store/runs.py`, `src/agent_os/worker/tasks.py`, `src/agent_os/worker/process.py`, `src/agent_os/wire/events.py`, `src/agent_os/wire/runs.py`
- Create: `src/agent_os/worker/dev_events.py`, une migration par `just db-migrate`, `tests/worker/test_dev_events.py`, `tests/migrations/test_todo_and_agent_events.py`
- Modify: `tests/store/test_events.py`, `tests/api/test_events.py`, `tests/api/test_runs.py`, `tests/api/test_wire.py`, `tests/worker/test_process.py`, `docs/ARCHITECTURE.md`, `docs/ARCHITECTURE_AUTOMATION.md`, `docs/PRODUCTION.md`, `docs/VERSIONS.md`, `.claude/rules/claude-code/environment.md`

**Interfaces:**
- Consumes : Task 1 ; `append_tool_event` et `JobSink` comme modèles ; `RunTextWriter`, `is_dev_request`.
- Produces :
  - `TodoStatus` (`pending`, `in_progress`, `completed`), `TodoTask(label: str, status: TodoStatus, started_at: datetime | None, finished_at: datetime | None)`, `TodoEvent(tasks: tuple[TodoTask, ...])` ; `AgentStarted(agent_id: ToolCallId, label: str)`, `AgentFinished(agent_id: ToolCallId, label: str, is_error: bool)`, `AgentEvent(step)` ; `RunEventKind.TODO`, `RunEventKind.AGENT` ;
  - `append_todo_event(sessions, run_id, tasks)`, qui reprend les heures des tâches de même libellé dans `dev.runs.todo`, pose celles qui changent d'état, puis écrit l'événement et la liste dans la même transaction ; `append_agent_event(sessions, run_id, step)` ;
  - `run_worker` pose, pour le seul worker dev, `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` et `CLAUDE_CODE_ENABLE_TASKS=0` ; les jobs et l'assistant gardent leurs outils actuels ;
  - `DevSink`, un par tour, rendu par `_sink_of` pour un run de dev : relève `TodoWrite` et `Agent` quand `parent_tool_call_id` est nul ;
  - contrat : `TodoEventOut { kind: "todo", tasks: [{ label, status, started_at, finished_at }], at }`, `AgentEventOut { kind: "agent", agent_id, label, phase, is_error, at }`, `RunOut.todo: list[TodoTaskOut] | None`.

- [ ] **Step 1 : branche** `feat/avancement-des-runs-de-dev` depuis `develop` à jour, `ai-kit` épinglé sur le tag de la Task 1
- [ ] **Step 2 : relever les noms d'outils** : dans le `system/init` d'un run réel du worker dev, l'outil de tâches et celui de sous-agent ; un nom différent de `TodoWrite` ou `Agent` se reporte dans `DevSink` et la spec. Vérifier sur ce même run que `TodoWrite` envoie bien la liste entière, sur le modèle par défaut du profil. S'il manque, s'arrêter et le signaler : les outils `Task…` demanderaient un cumul par identifiant
- [ ] **Step 3 : tests** : `test_the_dev_worker_asks_for_the_todo_tool`, `test_the_other_workers_keep_their_tools` ; `test_writes_the_whole_list_at_each_change` ; `test_keeps_the_start_of_a_task_until_its_end` ; `test_a_task_done_at_once_has_no_duration` ; `test_ignores_the_list_of_a_subagent` ; `test_unreadable_arguments_leave_the_run_alone` (WARNING, aucun contenu logué) ; `test_records_the_start_and_the_end_of_a_subagent` ; `test_marks_a_subagent_in_error` ; `test_records_no_other_tool` ; `test_a_job_keeps_its_own_record` ; contrat : événements rejoués par `Last-Event-ID`, `todo` dans `GET /runs`, nul pour un job ; migration : montée puis descente
- [ ] **Step 4 : constater l'échec** : Run: `uv run pytest tests/worker/test_dev_events.py tests/store/test_events.py tests/api tests/migrations/test_todo_and_agent_events.py -x -q`. Expected: FAIL.
- [ ] **Step 5 : implémenter** : contrainte `payload_matches_kind` recréée depuis la dernière version, `kind::text` pour les nouveaux genres ; les relais Telegram, qui lisent par genre, ne changent pas. Même commande. Expected: PASS ; `just db-check`, `just lint`, `just typecheck`, `just test` verts
- [ ] **Step 6 : docs** par `architecture-doc`, `production-doc`, `versions-doc` et `rules-doc` : événements, état d'un run, les deux variables posées par le code, version d'`ai-kit`
- [ ] **Step 7 : point de reprise (propriétaire)** : commit et PR vers `develop`, fusionnée dès sa revue

### Task 3 : événements et réducteur

**Files:**
- Modify: `src/server/agent-os/openapi.json`, `src/server/agent-os/events.ts`, `events.test.ts`, `src/lib/agent-os/run-events.ts`, `run-events.test.ts`, `src/lib/agent-jobs/thread.ts`, `thread.test.ts`
- Create: `src/lib/dev/run-progress.ts`, `src/lib/dev/run-thread.ts`, `src/lib/dev/run-thread.test.ts`

**Interfaces:**
- Produces :
  - `RunEvent` gagne `{ type: "todo"; tasks: { label: string; status: "pending" | "in_progress" | "completed"; startedAt: string | null; finishedAt: string | null }[]; at }`, `{ type: "agent"; agentId: string; label: string; phase: "started" | "finished"; isError: boolean | null; at }`, `{ type: "image"; attachmentId: string; caption: string; at }` ;
  - `src/lib/dev/run-progress.ts` : `type RunTask = { label: string; state: "pending" | "running" | "done" | "error" | "stopped"; durationMs: number | null }`, `nestTasks(tasks: readonly RunTask[]): readonly (RunTask & { children: readonly RunTask[] })[]` (« Task … » sous « Phase 1 », sans niveau sinon), `progressOf(tasks: readonly RunTask[]): { done: number; total: number }` ;
  - `src/lib/dev/run-thread.ts` : `interface DevThread { tasks: readonly RunTask[]; agents: readonly { id: string; label: string; state: "running" | "done" | "error" | "stopped"; durationMs: number | null }[]; lastMessage: string | null; images: readonly { attachmentId: string; caption: string }[]; pending: PendingInput; questions: readonly RunQuestion[]; approval: { approvalId: string; toolName: string; arguments: string; reason: string | null } | null; status: RunStatus | null; failureReason: string | null }`, `reduceDevThread(entries: readonly ThreadEntry[]): DevThread`.

- [ ] **Step 1 : tests** : `it("replaces the whole task list at each event")` ; `it("puts the tasks of the plan under the first phase, wherever the session wrote them")` ; `it("keeps a list without phases flat")` ; `it("counts phases and tasks together")` ; `it("keeps the last non empty list")` ; `it("marks the running task as failed when the run fails, stopped when it is stopped")` ; `it("keeps the last message only")` ; `it("starts a new message after a question")` ; `it("keeps an image until its question is answered")` ; `it("gives a finished agent its duration and closes the agents of a finished run")` ; `it("closes a question answered here or elsewhere")` ; `it("keeps a second question with the same text open")` ; dans `run-events.test.ts`, les trois traductions et `it("ignores an unknown event kind")` ; dans `thread.test.ts`, `it("leaves out the tasks, sub-agents and images of a dev run")` : le `switch` exhaustif du fil d'un job et de l'assistant reçoit les trois genres et les ignore.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev/run-thread.test.ts src/lib/agent-os/run-events.test.ts src/server/agent-os/events.test.ts`. Expected: FAIL.
- [ ] **Step 3 : contrat puis réducteur** : `just agent-os-contract` (depuis un worktree, chemin explicite, cf. plan 01) ; les morceaux de texte se concatènent jusqu'au premier événement `question`, `approval` ou `agent`.
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.

### Task 4 : relais d'une image

**Files:**
- Create: `src/app/admin/(protected)/api/runs/[id]/attachments/[attachmentId]/route.ts`, `route.test.ts`
- Modify: `src/server/agent-os/client.ts`, `client.test.ts`

**Interfaces:**
- Produces : `openRunAttachment(runId: string, attachmentId: string, signal: AbortSignal): Promise<AgentOsResult<Response>>` ; `runImagePath(runId: string, attachmentId: string): string` dans `src/lib/dev/run-thread.ts`.

- [ ] **Step 1 : tests** : `it("streams a png with its type and nosniff")` ; `it.each(["image/svg+xml", "text/html"])("refuses %s")` (415) ; `it("answers 404 for an unknown image")` ; `it("refuses an unauthenticated read before calling agent-os")` ; identifiants non uuid : 404.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest "src/app/admin/(protected)/api/runs"`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : types admis `image/png`, `image/jpeg`, `image/webp`, `image/gif` ; `Cache-Control: private, max-age=3600` ; corps relayé en flux.
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.

### Task 5 : fenêtre du fil

**Files:**
- Create: `src/components/features/admin/agents/DevRunThread.tsx`, `src/components/features/admin/agents/RunProgressList.tsx`
- Modify: `use-job-chain.ts`, `JobThread.tsx`, `ThreadContentItem.tsx`, `AgentPanelProvider.tsx` (même dossier)

**Interfaces:**
- Consumes : Tasks 3 et 4 ; `FloatingPanel`, `ThreadScroller`, `PageMarker`, `ThreadQuestionnaire`, `ThreadProposal`, `ChatPrompt`, `RunStatusBadge`, `StopRunDialog`, `Trace`, `Card`, `StreamingMarkdown`.
- Produces :
  - `useRunChain<T extends { status: RunStatus | null }>(runId: string, reduce: (entries: readonly ThreadEntry[], context: { quotaResetsAt: Date | null }) => T)`, dont `useJobChain` devient l'appel avec `reduceThread` ;
  - `RunProgressList({ tasks }: { tasks: readonly RunTask[] })` ;
  - `interface OpenDevRun { runId: string; title: string; icon: IconComponent; origin: { label: string; href: Route }; links: readonly { icon: IconComponent; label: string; url: string }[]; stop: (runId: string) => Promise<JobActionResult<{ outcome: StopOutcomeName }>>; stopDescription: string }` ; `useDevRunThread(): { open: (run: OpenDevRun) => void }`.

- [ ] **Step 1 : extraire la chaîne** : Run: `just vitest src/lib/agent-jobs src/components/features/admin/agents` avant et après. Expected: PASS les deux fois.
- [ ] **Step 2 : fil** : ordre de la spec ; image en vignette avec légende, lien vers `runImagePath` dans un nouvel onglet, texte alternatif tiré de la légende ; question unique par `ChatPrompt` et ses options, questionnaire et accord par leurs cartes.
- [ ] **Step 3 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; contre le faux `agent-os` : tâches qui avancent, sous-agent, image puis question, réponse ici, réponse déjà donnée ailleurs (409), arrêt confirmé, échec, flux coupé, rejeu de 2 000 événements fluide ; fil d'un enrichissement inchangé ; comparaison à la maquette à 1280 et 390 px.

### Task 6 : panneau des runs actifs

**Files:**
- Create: `src/server/queries/active-runs.ts`
- Modify: `src/server/dev/dev-runs.ts`, `src/server/dev/card-runs.integration.test.ts`, `src/lib/agent-jobs/active-runs.ts`, `active-runs.test.ts`, `src/lib/schemas/active-runs.ts`, `src/app/admin/(protected)/api/runs/active/route.ts`, `src/components/features/admin/agents/ActiveRunsPanel.tsx`, `ActiveRunsButton.tsx`, `ActiveRunsProvider.tsx`

**Interfaces:**
- Consumes : `findActiveJobRuns`, `syncDevRuns` (05).
- Produces :
  - `syncDevRuns(): Promise<{ stale: boolean; tasks: ReadonlyMap<string, readonly RunTask[]> }>` (clé : `runId`, runs non soldés seulement) ;
  - `type ActiveDevRun = { kind: "dev"; runId: string; type: DevRunType; status: RunStatus; createdAt: Date; card: { id: DevCardId; number: number; projectName: string; repo: string | null; subproject: string | null }; progress: { done: number; total: number } | null }` ; `type ActiveRun = ({ kind: "job" } & ActiveJobRun) | ActiveDevRun` ; `panelRuns`, `activeRunCount` et la signature portent sur `ActiveRun` ;
  - `findActiveRuns(now: Date): Promise<DomainResult<readonly ActiveRun[], { code: "agent_os_unavailable" }>>`.

- [ ] **Step 1 : tests** : `it("gives the tasks of a run still open, none once it is done")` ; `it("ranks a waiting dev run before a running job")` ; `it("keeps a failed dev run until it is retried or abandoned")` ; `it("changes the signature when tasks advance")` ; `it("reports agent-os unavailable for both kinds at once")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/agent-jobs/active-runs.test.ts src/server/dev/card-runs.integration.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : une lecture groupée par passage ; panneau `max-h-[min(520px,calc(100svh-(--spacing(20))))]`, défilement interne ; « Relancer » d'un run de dev par `retryDevCardRun`.
- [ ] **Step 4 : constater le succès** : même commande puis `just typecheck`. Expected: PASS, aucune erreur ; panneau avec douze runs, à 1280 et 390 px.

### Task 7 : carte, docs et recette

**Files:**
- Modify: `src/server/queries/dev-cards.ts`, `src/components/features/admin/dev/cards/DevCardsBoard.tsx`, `dev-card-detail.tsx`, `use-dev-card-run.tsx`, `docs/DESIGN.md`, `docs/ARCHITECTURE.md`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`

**Interfaces:**
- Consumes : `syncDevRuns` (Task 6).
- Produces : `DevCardRow.run` gagne `tasks: readonly RunTask[] | null` (run non soldé seulement).

- [ ] **Step 1 : carte** : anneau `ProgressCircle` 16 px devant le badge ; section « Avancement », « x sur y » en méta, `RunProgressList` ; badge de la ligne « Run » qui ouvre le fil. Run: `just typecheck`. Expected: aucune erreur.
- [ ] **Step 2 : docs** : DESIGN (skill `design-doc`) : fil d'un run de dev, panneau borné à 520 px, anneau d'une carte de Dev ; ARCHITECTURE (skill `architecture-doc`) : route de relais des images, événements relayés.
- [ ] **Step 3 : recette** (skill `verify-creator`) : le parcours de la Task 5 et du panneau contre le faux `agent-os`, dans « Flux par zone ».
- [ ] **Step 4 : release d'`agent-os` (propriétaire)**, avant celle de l'app : PR `develop` vers `main` titrée `feat:`, PR release-please (tag), Deploy lancé à la main sans run en cours
- [ ] **Step 5 : contrat sur le tag** : `just agent-os-contract` sur ce tag, diff vide contre la copie de la Task 3, ligne agent-os de `docs/VERSIONS.md` par `versions-doc`
