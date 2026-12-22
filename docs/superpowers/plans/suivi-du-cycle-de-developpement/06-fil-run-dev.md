# Fil d'un run de dev : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** suivre un run de dev dans la fenêtre des fils de l'admin (tâches, sous-agents, dernier message, images, question en attente), y répondre, l'ouvrir depuis la carte et le panneau des runs actifs ; dans tous les fils, voir le texte se taper et savoir que l'agent travaille.

**Architecture:** trois événements de plus dans le relais existant ; `reduceDevThread` posé sur `reduceThread`, qui apprend tâches, sous-agents et images ; `DevRunThread` sur la chaîne, le flux, le rendu (`ThreadItems`) et le cadre du fil d'un job ; le panneau des runs lit jobs et runs de dev dans une même liste ; l'avancement d'une carte vient de l'état du run, sans ouvrir son flux.

**Tech Stack:** Next.js 16 (Route Handlers, SSE), React 19, Zod 4, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/06-fil-run-dev-design.md`. Maquette, copie locale `.design-sync/maquette/` du checkout principal : `devThreadPanel`, `kbDetail` (section Avancement), `kbColumnsOf` (anneau).

## Global Constraints

- **Titre de la fenêtre** : « Fil du run · <type> · C-22 », types par `DEV_RUN_TYPE_LABELS`. Origine : « Lancé depuis la carte C-22 · <projet> ».
- **Textes** : en file « En file : il démarre dès qu'une place se libère sur le worker dev » ; échec « Échec · <raison> · relancez ou abandonnez depuis la carte » ; arrêt « Arrêté depuis l'admin · relancez ou abandonnez depuis la carte » ; sous une question « Aussi envoyé sur Telegram » ; saisie « Répondre au run… ».
- **Toasts** : « Réponse envoyée », « Outil autorisé » : « Le run reprend. » ; « Outil refusé » : « Le run continue sans lui. »
- **Durée et rangement des tâches** : règles de la spec (« Liste rangée », « Durée d'une tâche »).
- **Dépôts** : chemins relatifs à la racine de chacun, `ai-kit` et `agent-os` étant les dossiers voisins `../ai-kit` et `../agent-os`. Commit, PR et release y sont des « points de reprise (propriétaire) ».
- **Fil d'un job et de l'assistant** : rendu et comportement inchangés, hors texte en direct et indicateur.
- **Indicateur** : « Le job travaille… », « L'assistant travaille… », « Le run travaille… ».
- **Hors périmètre** : suite demandée à un run terminé, appels d'outil, audits, sessions de specs.
- **Données fictives** : `acme/agent-veille`, « Agent de veille ». Dépôt public.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `nextjs/api-routes.md`, `nextjs/data-fetching.md`, `nextjs/server-actions-security.md`, `react/*.md`, `shadcn-ui/admin.md`, `shadcn-ui/components.md`, `typescript/conventions.md`.

## Review Focus

- **Flux de plusieurs heures** : le fil n'affiche qu'un message et une liste, les blocs d'un message faisant une seule entrée côté client → test (Tasks 3 et 5) et contrôle joué (Task 5).
- **Image d'un type inattendu** (SVG, HTML) : refusée par le relais, jamais servie comme page → test (Task 4).
- **Question posée deux fois avec le même texte** : la réponse à la première ne ferme pas la seconde → test (Task 3).
- **Panneau quand `agent-os` ne répond pas** : jobs et runs de dev gardent leur dernier état, sans clignoter → test (Task 6).
- **Fil d'un job après extraction de la chaîne commune** : suite, conflit et quota inchangés → tests existants et contrôle joué (Task 5).

---

### Task 1 : appel d'un sous-agent dans `ai-kit`

**Files (`ai-kit`):**
- Modify: `src/ai_kit/llm/types.py`, `src/ai_kit/llm/claude_code/events.py`, `tests/unit/test_claude_code_events.py`, `README.md`, `docs/knowledges/claude-agent-sdk.md`

**Interfaces:**
- Produces : `ToolCall.parent_tool_call_id: str | None = None`, `ToolResult.parent_tool_call_id: str | None = None`, lus dans `parent_tool_use_id` de `AssistantMessage` et `UserMessage` (Claude Agent SDK).

- [ ] **Step 1 : branche** `feat/appels-de-sous-agent` depuis `develop` à jour
- [ ] **Step 2 : tests** : `test_a_call_made_by_a_subagent_names_its_parent_call`, `test_a_result_received_by_a_subagent_names_its_parent_call`, `test_a_call_of_the_main_session_has_no_parent`
- [ ] **Step 3 : constater l'échec** : Run: `uv run pytest tests/unit/test_claude_code_events.py -x -q`. Expected: FAIL.
- [ ] **Step 4 : implémenter**, puis même commande. Expected: PASS ; `just lint`, `just typecheck`, `just test` verts
- [ ] **Step 5 : docs** : README (section du stream) et `docs/knowledges/claude-agent-sdk.md` (skill `knowledge-doc`) : l'appel parent d'un `ToolCall` et d'un `ToolResult`
- [ ] **Step 6 : `/verify`** avant le commit ; vérifier que le texte partiel d'un sous-agent (`StreamEvent` à `parent_tool_use_id`) ne sort pas dans les `TextDelta` ; s'il sort, le filtrer dans cette Task
- [ ] **Step 7 : point de reprise (propriétaire)** : PR vers `develop`, puis release `feat:` selon son `docs/PRODUCTION.md` (tag épinglé par la Task 2)

### Task 2 : tâches et sous-agents d'un run dans `agent-os`

**Files (`agent-os`):**
- Modify: `pyproject.toml`, `uv.lock`, `src/agent_os/domain/run_events.py`, `src/agent_os/domain/run_state.py`, `src/agent_os/store/models.py`, `src/agent_os/store/events.py`, `src/agent_os/store/runs.py`, `src/agent_os/worker/text_events.py`, `src/agent_os/worker/tasks.py`, `src/agent_os/worker/process.py`, `src/agent_os/wire/events.py`, `src/agent_os/wire/runs.py`
- Create: `src/agent_os/worker/dev_events.py`, une migration par `just db-migrate todo_and_agent_events`, `tests/worker/test_dev_events.py`, `tests/migrations/test_todo_and_agent_events.py`
- Modify: `tests/worker/test_text_events.py`, `tests/store/test_events.py`, `tests/store/test_runs.py`, `tests/api/test_events.py`, `tests/api/test_runs.py`, `tests/api/test_wire.py`, `tests/worker/test_process.py`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/dev_ticket.py`, `docs/ARCHITECTURE.md`, `docs/ARCHITECTURE_AUTOMATION.md`, `docs/adrs/006-contrat-avec-le-portfolio.md`, `docs/PRODUCTION.md`, `docs/VERSIONS.md`, `docs/knowledges/claude-code.md`, `docs/knowledges/ai-kit.md`, `.claude/rules/claude-code/environment.md`

**Interfaces:**
- Consumes : Task 1 ; `append_tool_event` et `JobSink` comme modèles ; `RunTextWriter`, `is_dev_request`.
- Produces :
  - `TodoStatus` (`pending`, `in_progress`, `completed`), `TodoTask(label: str, status: TodoStatus, started_at: datetime | None, finished_at: datetime | None)`, `TodoEvent(tasks: tuple[TodoTask, ...])` ; `AgentStarted(agent_id: ToolCallId, label: str)`, `AgentFinished(agent_id: ToolCallId, label: str, is_error: bool)`, `AgentEvent(step)` ; `RunEventKind.TODO`, `RunEventKind.AGENT` ;
  - `append_todo_event(sessions, run_id, tasks)`, qui apparie les tâches à celles de `dev.runs.todo` par libellé et rang d'occurrence, garde leur départ (le premier passage en `in_progress`, retour en `pending` compris), pose leur fin, puis écrit l'événement et la liste dans la même transaction ; `append_agent_event(sessions, run_id, step)` ;
  - `requeue_for_retry` garde `todo` pour `RetryKind.FINISH` et `RESUME`, le vide pour `FRESH` ;
  - `RunTextWriter(sessions, run_id, *, clock: Callable[[], float] = time.monotonic, sleep: Callable[[float], Awaitable[None]] = asyncio.sleep)` écrit aussitôt le premier texte d'un message, puis au plus un bloc par `TEXT_EVENT_MAX_DELAY = 0.5` seconde (constante à côté de `TEXT_EVENT_MAX_CHARS`). Un minuteur fait partir le texte en attente même sans nouveau fragment, sous un `asyncio.Lock` partagé avec `flush()`, qui l'annule ; son échec d'écriture remonte à l'appel suivant. Un bloc du délai se coupe au dernier blanc, le reste attendant (sans blanc, rien ne part) ; la coupe à 2000 et `flush()` ne changent pas. Il sert les runs de dev et l'assistant directement, les jobs par `JobSink` ; `last_message` et `turn_text_before` ne dépendent pas du nombre de blocs ;
  - `TextEvent.starts_message: bool`, vrai sur le seul premier bloc écrit par un `RunTextWriter` ou après un `flush()`, qu'il parte au délai, à 2000 caractères ou au `flush()` ; `append_text_event(sessions, run_id, text, *, starts_message)` ; colonne booléenne sur `run_events`, fausse par défaut, dans la même migration que `todo` et `agent` ;
  - `run_worker` pose, sous `worker is Worker.DEV`, à côté de `BASH_MAX_TIMEOUT_MS` et avant la sonde de démarrage, `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` et `CLAUDE_CODE_ENABLE_TASKS=0` ; les jobs et l'assistant gardent leurs outils actuels ;
  - `DevSink`, un par tour, rendu par `_sink_of` pour un run de dev : texte délégué au `RunTextWriter`, relève de `TodoWrite` et du sous-agent, nommé `Agent` ou `Task`, quand `parent_tool_call_id` est nul ;
  - contrat : `TodoEventOut { kind: "todo", tasks: [{ label, status, started_at, finished_at }], at }`, `AgentEventOut { kind: "agent", agent_id, label, phase, is_error, at }`, `TextEventOut.starts_message: bool = False`, `RunOut.todo: list[TodoTaskOut] | None = None` (champs à défaut, donc facultatifs).

- [ ] **Step 1 : branche** `feat/avancement-des-runs-de-dev` depuis `develop` à jour, `ai-kit` épinglé sur le tag de la Task 1
- [ ] **Step 2 : tests** : `test_the_dev_worker_asks_for_the_todo_tool`, `test_the_other_workers_keep_their_tools` (les deux variables ajoutées à `_SESSION_ENV_NAMES`) ; `test_writes_the_whole_list_at_each_change` ; `test_keeps_the_start_of_a_task_until_its_end` ; `test_a_task_done_at_once_has_no_duration` ; `test_a_reworded_task_is_a_new_one` ; `test_matches_identical_labels_by_occurrence` ; `test_keeps_the_start_of_a_task_back_to_pending` ; `test_a_retry_keeps_the_list_unless_the_session_is_new` ; `test_marks_the_first_block_of_a_message`, `test_a_block_cut_at_the_limit_starts_no_message` ; `test_writes_the_first_text_of_a_message_at_once`, `test_writes_the_pending_text_after_the_delay_without_new_fragment`, `test_a_delayed_block_ends_on_a_space`, `test_a_block_written_by_the_delay_starts_no_message`, `test_keeps_the_order_when_flush_crosses_the_timer`, `test_writes_nothing_without_pending_text`, `test_writes_at_max_chars` (horloge et attente injectées, les attentes des tests existants qui comptent les blocs suivant la cadence) ; `test_ignores_the_list_of_a_subagent` ; `test_unreadable_arguments_leave_the_run_alone` (WARNING, aucun contenu logué) ; `test_records_the_start_and_the_end_of_a_subagent` ; `test_records_a_subagent_named_task` ; `test_marks_a_subagent_in_error` ; `test_records_no_other_tool` ; `test_a_job_keeps_its_own_record` ; contrat : événements rejoués par `Last-Event-ID`, `todo` dans `GET /runs`, nul pour un job ; migration : montée puis descente
- [ ] **Step 3 : constater l'échec** : Run: `just pytest tests/worker/test_dev_events.py tests/worker/test_text_events.py tests/worker/test_process.py tests/store/test_events.py tests/store/test_runs.py tests/api tests/migrations/test_todo_and_agent_events.py`. Expected: FAIL.
- [ ] **Step 4 : implémenter** : migration depuis la tête de la chaîne (pas depuis le fichier le plus récemment daté) ; contrainte `payload_matches_kind` recréée, chaque branche existante exigeant `todo` et `agent` nuls, `kind::text` pour les nouveaux genres, reportée dans `store/models.py` ; la descente supprime les lignes `kind::text IN ('todo', 'agent')` ; les relais Telegram, qui lisent par genre, ne changent pas. Même commande. Expected: PASS ; `just db-check`, `just lint`, `just typecheck`, `just test` verts
- [ ] **Step 5 : `just verify dev_ticket`** étendu (skill `verify-creator`) : un run dont le prompt écrit une liste et lance un sous-agent au premier plan rend les événements `todo` et `agent` et `GET /runs.todo`. Sur ce run, relever le nom de l'outil de sous-agent sur les blocs `tool_use` (`ToolCall.tool_name`), jamais dans `system/init` qui dit `Task` là où les appels disent `Agent`, la présence de `TodoWrite` dans `session.init.tools` et que `TodoWrite` envoie la liste entière sur le modèle par défaut du profil. S'il manque, s'arrêter et le signaler : les outils `Task…` demanderaient un cumul par identifiant
- [ ] **Step 6 : docs** par `architecture-doc`, `production-doc`, `versions-doc`, `knowledge-doc` et `rules-doc` : événements, cadence des événements `text` (ADR-006 et ARCHITECTURE_AUTOMATION), état d'un run, libellés de tâches parmi les textes de session conservés (ARCHITECTURE § Données et « Événements de run » d'ARCHITECTURE_AUTOMATION), les deux variables posées par le code (fiche `claude-code`), `parent_tool_call_id` (fiche `ai-kit`), version d'`ai-kit`
- [ ] **Step 7 : point de reprise (propriétaire)** : commit et PR vers `develop`, fusionnée dès sa revue

### Task 3 : événements et réducteur

**Files:**
- Modify: `src/server/agent-os/openapi.json`, `src/server/agent-os/events.ts`, `events.test.ts`, `src/lib/agent-os/run-events.ts`, `run-events.test.ts`, `src/lib/agent-jobs/thread.ts`, `thread.test.ts`, `src/testing/agent-os-fixtures.ts`
- Create: `src/lib/dev/run-progress.ts`, `src/lib/dev/run-thread.ts`, `src/lib/dev/run-thread.test.ts`

**Interfaces:**
- Consumes : `reduceThread`, `failedRunText`.
- Produces :
  - `RunEvent` gagne `{ type: "todo"; tasks: { label: string; status: "pending" | "in_progress" | "completed"; startedAt: string | null; finishedAt: string | null }[]; at }`, `{ type: "agent"; agentId: string; label: string; phase: "started" | "finished"; isError: boolean | null; at }`, `{ type: "image"; attachmentId: string; caption: string; at }` ; son `text` porte `startsMessage: boolean` (`starts_message` absent : faux) ;
  - `src/lib/dev/run-progress.ts` : `type RunTask = { label: string; state: "pending" | "running" | "done" | "error" | "stopped"; durationMs: number | null }`, `type RunAgent = { id: string; label: string; state: "running" | "done" | "error" | "stopped"; durationMs: number | null }`, `nestTasks(tasks: readonly RunTask[]): readonly (RunTask & { children: readonly RunTask[] })[]`, `progressOf(tasks: readonly RunTask[]): { done: number; total: number }` ;
  - `src/lib/agent-jobs/thread.ts` : `interface ThreadStatusTexts { queued: string; failed: (failedText: string) => string; interrupted: string }`, `interface ThreadContext { quotaResetsAt: Date | null; statusTexts?: ThreadStatusTexts; dev?: boolean }` (textes d'un job par défaut) ; `ThreadItem` gagne `{ kind: "tasks"; tasks: readonly RunTask[] }`, `{ kind: "agents"; agents: readonly RunAgent[] }` et `{ kind: "image"; runId: string; attachmentId: string; caption: string }` ; `Thread` gagne `tasks: readonly RunTask[]`. Avec `dev`, `reduceThread` ouvre un nouvel élément `text` à chaque `startsMessage`, range sous-agents et images à leur place parmi les éléments, tient dans `tasks` la dernière liste non vide et clôt tâches et sous-agents à la fin du run ; sans `dev`, il ignore `todo`, `agent`, `image` et `startsMessage` ;
  - `src/lib/dev/run-thread.ts` : `reduceDevThread(entries: readonly ThreadEntry[], context: { quotaResetsAt: Date | null; statusTexts?: ThreadStatusTexts }): Thread`, qui appelle `reduceThread` avec `dev` et ne rend, dans l'ordre : les tâches, les sous-agents, le dernier texte non blanc, les images reçues depuis la dernière réponse ou décision, la question ou l'accord en attente, le marqueur Telegram, la ligne d'état ; `CARD_RUN_STATUS_TEXTS: ThreadStatusTexts` (les trois textes de Global Constraints), défaut de `statusTexts`.

- [ ] **Step 1 : tests** : `it("replaces the whole task list at each event")` ; `it("puts every other line under the first phase once the list has phases")` ; `it("keeps a list without phases flat")` ; `it("counts phases and tasks together")` ; `it("keeps the last non empty list")` ; `it("marks the running task as failed when the run fails, stopped when it is stopped")` ; `it("keeps the last message only")` ; `it("appends a text that starts no message")` ; `it("does not let a blank block replace the last message")` ; `it("keeps an image until its question is answered")` ; `it("gives a finished agent its duration and closes the agents of a finished run")` ; `it("closes a question answered here or elsewhere")` ; `it("keeps a second question with the same text open")` ; dans `run-events.test.ts`, les trois traductions, `it("reads a text without message start as a continuation")` et `it("ignores an unknown event kind")` ; dans `thread.test.ts`, `it("leaves out the tasks, sub-agents and images of a dev run")` et `it("keeps the text of a job in one piece across message starts")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev/run-thread.test.ts src/lib/agent-jobs/thread.test.ts src/lib/agent-os/run-events.test.ts src/server/agent-os/events.test.ts`. Expected: FAIL.
- [ ] **Step 3 : contrat puis réducteur** : `just agent-os-contract <chemin du clone d'agent-os>` ; `todo: null` dans les valeurs par défaut d'un run et `starts_message` dans `textEvent` des fixtures.
- [ ] **Step 4 : constater le succès** : même commande puis `just typecheck`. Expected: PASS, aucune erreur hors des `switch` de `ThreadContentItem`, complétés par la Task 5.

### Task 4 : relais d'une image

**Files:**
- Create: `src/app/admin/(protected)/api/runs/[id]/attachments/[attachmentId]/route.ts`, `route.test.ts`
- Modify: `src/server/agent-os/client.ts`, `client.test.ts`

**Interfaces:**
- Produces : `openRunAttachment(runId: string, attachmentId: string, signal: AbortSignal): Promise<AgentOsResult<Response>>` ; `runImagePath(runId: string, attachmentId: string): string` dans `src/lib/dev/run-thread.ts`.

- [ ] **Step 1 : tests** : `it("streams a png with its type and nosniff")` ; `it.each(["image/svg+xml", "text/html"])("refuses %s")` (415) ; `it("answers 404 for an unknown image")` ; `it("refuses an unauthenticated read before calling agent-os")` ; identifiants non uuid : 404.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest "src/app/admin/(protected)/api/runs"`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : types admis `image/png`, `image/jpeg`, `image/webp`, `image/gif` ; en-têtes par `servingHeadersOf` (`src/server/file-serving.ts`) ; `Cache-Control: private, max-age=3600` ; corps relayé en flux.
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.

### Task 5 : fenêtre du fil

**Files:**
- Create: `DevRunThread.tsx`, `RunProgressList.tsx`, `RunAgents.tsx`, `RunImage.tsx`, `RunThreadHeader.tsx`, `use-thread-activity.ts`, `use-smoothed-text.ts` (dans `src/components/features/admin/agents/`), `src/lib/agent-jobs/thread-activity.ts`, `thread-activity.test.ts`, `smooth-text.ts`, `smooth-text.test.ts`
- Modify: `use-job-chain.ts`, `JobThread.tsx`, `ThreadContentItem.tsx`, `ThreadMarker.tsx`, `ThreadScroller.tsx`, `use-run-events.ts`, `use-run-events.test.ts`, `AgentPanelProvider.tsx` (même dossier), `src/components/features/admin/assistant/AssistantThread.tsx`, `src/components/ui/motion-item.tsx`, `.claude/skills/verify/scripts/_agent-os.mjs`

**Interfaces:**
- Consumes : Tasks 3 et 4 ; `FloatingPanel`, `ThreadScroller`, `PageMarker`, `ThreadItems`, `reportResult`, `StreamLostMarker`, `ThreadErrorMarker`, `ChatPrompt`, `RunStatusBadge`, `StopRunDialog`, `answerJobRun`, `StreamingMarkdown`, `Marker`, `MarkerContent`, utilitaire `shimmer`, `Trace`, `Card`.
- Produces :
  - `useRunChain<T extends { status: RunStatus | null }>(runId: string, reduce: (entries: readonly ThreadEntry[], context: { quotaResetsAt: Date | null }) => T)`, `reduce` de référence stable, dont `useJobChain` devient l'appel avec `reduceThread` ; `useRefreshOnRunStatus(status: RunStatus | null, replayed: boolean)`, extrait de `JobThread`, même fichier ;
  - `RunThreadHeader({ status, onStop }: { status: RunStatus | null; onStop: () => void })` : badge et bouton d'arrêt extraits de `JobThread` ;
  - `RunProgressList({ tasks }: { tasks: readonly RunTask[] })`, `RunAgents({ agents }: { agents: readonly RunAgent[] })`, `RunImage({ runId, attachmentId, caption }: { runId: string; attachmentId: string; caption: string })` ;
  - `DEV_RUN_TOASTS: ThreadToasts` (`ThreadContentItem.tsx`, textes de Global Constraints) ;
  - `interface OpenDevRun { runId: string; name: string; icon: IconComponent; origin: { label: string; href: Route }; links: readonly { icon: IconComponent; label: string; url: string }[]; stopTexts: { description: string; requestedToast: string }; statusTexts?: ThreadStatusTexts }`, la fenêtre titrant « Fil du run · <name> » ; `useDevRunThread(): { open: (run: OpenDevRun) => void; reopen: (runId: string) => void }` : la clé de `DevRunThread` change à chaque `open` et à chaque `reopen` du run affiché (sans effet sinon), `useRunEvents` ne rouvrant pas un run dont il a reçu `end` alors qu'une relance garde son identifiant ;
  - `src/lib/agent-jobs/thread-activity.ts` : `WORKING_SILENCE_MS = 1_000`, `threadActivityOf(thread: Pick<Thread, "items" | "status" | "pending">, lastTextAt: number | null, now: number): "writing" | "working" | null` : `null` hors d'un run `running` ; `writing` quand un texte est arrivé depuis moins d'une seconde ; `working` quand rien n'attend et qu'aucun élément `steps` n'a d'étape `running` ; les tâches et les sous-agents ne comptent pas ;
  - `useThreadActivity(thread)`, qui note à l'horloge du navigateur chaque allongement du dernier texte, l'oublie à un changement de `status` et se réévalue à l'échéance ;
  - `WorkingMarker({ label }: { label: string })` (`ThreadMarker.tsx`) : `Marker` `role="status"`, `MarkerContent` en `shimmer` ; `JobThread`, `AssistantThread` et `DevRunThread` le posent au pied sur `working`, chacun avec son libellé ;
  - `ThreadScroller` gagne la prop `busy?: boolean`, passée en `aria-busy` à `MessageScrollerContent` sur `writing` ;
  - `src/lib/agent-jobs/smooth-text.ts` : `SMOOTH_DRAIN_MS = 500`, `SMOOTH_MAX_CHAR_INTERVAL_MS = 5`, `SMOOTH_COMMIT_MS = 40`, `SMOOTH_BURST_MS = 100`, `revealedLength(reveal: { shown: number; total: number }, elapsedMs: number, sinceGrowthMs: number): number` : le retard se résorbe en `SMOOTH_DRAIN_MS`, au plus `SMOOTH_MAX_CHAR_INTERVAL_MS` par caractère ; tout est rendu après `SMOOTH_DRAIN_MS` sans image (onglet caché) ou quand un bloc suit le précédent de moins de `SMOOTH_BURST_MS` (rejeu, la cadence d'écriture l'excluant en direct) ; une paire de substitution n'est jamais coupée ;
  - `useSmoothedText(markdown: string): string`, devant `StreamingMarkdown` pour tout élément `text` : au montage le texte reçu est entier (message fini, historique), seule sa suite est révélée par `requestAnimationFrame`, au plus une mise à jour par `SMOOTH_COMMIT_MS` ; la révélation se termine après la fin du run ; un texte qui ne prolonge pas l'affiché est rendu entier ; `prefers-reduced-motion` (`useReducedMotion`, exporté de `motion-item.tsx`) rend le texte reçu ;
  - `AssistantThread` rend la réponse enregistrée d'un tour par le même `ThreadItems` que son fil en direct, pour que le composant du texte ne soit pas remonté à la fin du tour ;
  - `useRunEvents`, signature inchangée : un `text` sans `startsMessage` qui suit un `text` du même run s'ajoute à son entrée ; la reprise reste celle d'`EventSource`, à l'identifiant du dernier bloc reçu.

- [ ] **Step 0 : logique du direct** : tests `it("shows the working marker during a silence of a running run")`, `it("reports writing while a message arrives")`, `it("hides the marker while a tool step runs")`, `it("keeps the marker while only tasks run")`, `it.each(["queued", "waiting", "done", "failed", "interrupted"])("shows nothing on a %s run")`, `it("hides the marker while a question or an approval waits")` ; `it("drains the backlog within one block period")`, `it("never reveals slower than one character every five milliseconds")`, `it("shows everything after a hidden tab")`, `it("shows a replayed burst whole")`, `it("never cuts a surrogate pair")` ; dans `use-run-events.test.ts`, `it("folds the blocks of one message into one entry")`, `it("keeps a new message, a step and another run apart")`. Run: `just vitest src/lib/agent-jobs/thread-activity.test.ts src/lib/agent-jobs/smooth-text.test.ts src/components/features/admin/agents/use-run-events.test.ts`. Expected: FAIL, puis PASS après implémentation.
- [ ] **Step 1 : extraire la chaîne et l'en-tête** : Run: `just vitest src/lib/agent-jobs src/components/features/admin/agents` avant et après. Expected: PASS les deux fois.
- [ ] **Step 2 : fil** : éléments de `reduceDevThread` rendus par `ThreadItems` avec `toasts={DEV_RUN_TOASTS}`, ordre de la spec ; image en vignette avec légende, lien vers `runImagePath` dans un nouvel onglet, texte alternatif tiré de la légende ; question unique : `ThreadQuestionnaire` pour les options, `ChatPrompt` pour la réponse libre, comme `JobThread` ; arrêt par `StopRunDialog` avec `stopTexts`.
- [ ] **Step 3 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; le faux `agent-os` gagne le flux d'événements d'un run (blocs de texte avec début de message, `todo`, `agent`, `image`, question, accord), la réponse et les octets d'une image ; contre lui : des blocs de texte espacés se tapent sans indicateur, qui revient entre deux ; onglet rouvert en cours de message ; onglet caché puis repris ; fin du run et fin d'un tour de l'assistant sans saut du texte ; `prefers-reduced-motion` ; même contrôle sur un fil de job et sur l'assistant ; tâches qui avancent, sous-agent, image puis question, réponse ici, réponse déjà donnée ailleurs (409), arrêt confirmé, échec, flux coupé, un run de 2 000 blocs de texte reste fluide ; étapes et propositions d'un enrichissement inchangées ; comparaison à la maquette à 1280 et 390 px.

### Task 6 : panneau des runs actifs

**Files:**
- Create: `src/server/queries/active-runs.ts`
- Modify: `src/server/dev/dev-runs.ts`, `src/server/dev/card-runs.integration.test.ts`, `src/lib/agent-jobs/active-runs.ts`, `active-runs.test.ts`, `src/lib/schemas/active-runs.ts`, `src/app/admin/(protected)/api/runs/active/route.ts`, `src/components/features/admin/agents/ActiveRunsPanel.tsx`, `ActiveRunsButton.tsx`, `ActiveRunsProvider.tsx`

**Interfaces:**
- Consumes : `findActiveJobRuns`, `syncDevRuns` et `retryDevCardRun` (05).
- Produces :
  - `signatureOf`, déplacé de `ActiveRunsProvider.tsx` vers `src/lib/agent-jobs/active-runs.ts`, avancement compris ;
  - `syncDevRuns(): Promise<{ stale: boolean; tasks: ReadonlyMap<string, readonly RunTask[]> }>` (clé : `runId`, runs non soldés seulement) ;
  - `runTasksOf(run: AgentOsRun): readonly RunTask[]` (`src/server/dev/dev-runs.ts`), la liste `todo` d'un run lue selon son état, vide sans liste ;
  - `type ActiveDevRun = { kind: "dev"; runId: string; type: DevRunType; status: RunStatus; createdAt: Date; card: { id: DevCardId; number: number; projectName: string; repo: string | null; subproject: string | null }; progress: { done: number; total: number } | null }` ; `type ActiveRun = ({ kind: "job" } & ActiveJobRun) | ActiveDevRun` ; `panelRuns`, `activeRunCount` et la signature portent sur `ActiveRun` ;
  - `findActiveRuns(now: Date): Promise<DomainResult<readonly ActiveRun[], { code: "agent_os_unavailable" }>>`.

- [ ] **Step 1 : tests** : `it("gives the tasks of a run still open, none once it is done")` ; `it("ranks a waiting dev run before a running job")` ; `it("keeps a failed dev run until it is retried or abandoned")` ; `it("changes the signature when tasks advance")` ; `it("reports agent-os unavailable for both kinds at once")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/agent-jobs/active-runs.test.ts src/server/dev/card-runs.integration.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : une lecture groupée par passage ; panneau `max-h-[min(520px,calc(100svh-(--spacing(20))))]`, défilement interne ; « Relancer » d'un run de dev par `retryDevCardRun`, suivi de `reopen(runId)`.
- [ ] **Step 4 : constater le succès** : même commande puis `just typecheck`. Expected: PASS, aucune erreur ; panneau avec douze runs, à 1280 et 390 px.

### Task 7 : carte, docs et recette

**Files:**
- Modify: `src/server/queries/dev-cards.ts`, `src/components/features/admin/dev/cards/DevCardsBoard.tsx`, `dev-card-detail.tsx`, `use-dev-card-run.tsx`, `docs/DESIGN.md`, `docs/ARCHITECTURE.md`, `docs/VERSIONS.md`, `.claude/skills/verify/SKILL.md`

**Interfaces:**
- Consumes : `syncDevRuns` (Task 6).
- Produces : `DevCardRow.run` gagne `tasks: readonly RunTask[] | null` (run non soldé seulement).

- [ ] **Step 1 : carte** : anneau `ProgressCircle` 16 px devant le badge ; section « Avancement », « x sur y » en méta, `RunProgressList` ; badge de la ligne « Run » qui ouvre le fil ; « Relancer » suivi de `reopen(runId)`. Run: `just typecheck`. Expected: aucune erreur.
- [ ] **Step 2 : docs** : DESIGN (skill `design-doc`) : § Mapping, « Lignes d'état d'un fil » (indicateur d'activité) et « Réponse en streaming » (lissage), fil d'un run de dev, panneau borné à 520 px, anneau d'une carte de Dev ; ARCHITECTURE (skill `architecture-doc`) : route de relais des images, événements relayés.
- [ ] **Step 3 : recette** (skill `verify-creator`) : le parcours de la Task 5 et du panneau contre le faux `agent-os` (blocs de texte espacés, indicateur entre deux), dans « Flux par zone ».
- [ ] **Step 4 : release d'`agent-os` (propriétaire)**, avant celle de l'app : PR `develop` vers `main` titrée `feat:`, PR release-please (tag), Deploy lancé à la main sans run en cours
- [ ] **Step 5 : contrat sur le tag** : `just agent-os-contract <chemin du clone d'agent-os>` sur ce tag, diff vide contre la copie de la Task 3, ligne agent-os de `docs/VERSIONS.md` par `versions-doc`
