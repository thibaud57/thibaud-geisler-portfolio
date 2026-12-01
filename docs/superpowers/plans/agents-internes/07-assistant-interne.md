# Assistant interne Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ouvrir depuis l'admin une fenêtre flottante d'assistant qui garde sa conversation, connaît la page en cours et propose ses écritures, avec une page qui liste les conversations.

**Architecture:** Une conversation vit dans la base du portfolio (`AssistantConversation`, `AssistantTurn`, schema `freelance`) : chaque tour garde le message tapé et, une fois son run terminé, la réponse assemblée des événements `text` relus chez `agent-os`. Des Server Actions envoient, arrêtent, règlent, lisent et suppriment ; la fenêtre du `05` devient celle de l'assistant ou d'un fil de job, et le tour actif se suit par le relais SSE et `reduceThread` du `05`. Le trombone et le repli de la dictée sont deux tâches finales, conditionnées à leur amont.

**Tech Stack:** Next.js 16 App Router (Server Actions, Server Components, Route Handler), React 19, TypeScript strict, Prisma 7, Zod 4, shadcn/ui (`radix-nova`, primitives de chat du `05`), lucide-react, Vitest (projets `unit`, `server`, `integration`).

**Spec:** `docs/superpowers/specs/agents-internes/07-assistant-interne-design.md`

## Global Constraints

- Ordre : après le `05` et le `06` (ordre topologique de l'epic) ; noms du `04`, du `05` et du `06` repris tels quels : `startConversation`, `sendConversationMessage`, `getRun`, `stopRun`, `openRunEvents`, `AGENT_OS_TIMEOUT_MS` (`src/server/agent-os/`), `AgentOsError`, `AgentOsResult`, `toRunEvent`, `RunEvent`, `isActiveRunStatus` (`src/lib/agent-os/run-events.ts`), `reduceThread`, `ThreadItem`, `Thread` (`src/lib/agent-jobs/thread.ts`), `failureText`, `RUN_STATUS_*` (`src/lib/agent-jobs/run-display.ts`), `JobActionResult`, `jobErrorMessage`, `answerJobRun`, `decideJobRun` (`src/server/actions/agent-jobs*.ts`), `FloatingPanel`, `useJobThread`, `ChatPrompt`, `useDictation`, `useRunEvents`, `StreamingMarkdown`, `ThreadProposal`, `JobThread` (`src/components/features/admin/agents/`), `runOut` (`src/testing/agent-os.ts`), `ADMIN_SOURCING_PATH` (`06`)
- Contrat d'`agent-os` : `MessageIn` = `{ message, model?, thinking?, idempotency_key }`, `ConversationRunOut` = `{ conversation_id, run, new_session }` ; `RunOut.failure_reason`, `RunOut.quota_resets_at` ; un rejeu de la même clé rend 200 et le même run
- Clé d'idempotence : `^[A-Za-z0-9_-]{1,64}$`, tirée par la fenêtre (`crypto.randomUUID()`) pour un message, gardée tant que son envoi n'a pas réussi et que le texte ne change pas
- Texte envoyé à `agent-os` : `<ligne de contexte>\n\n<texte tapé>` ; ligne de contexte « Page ouverte dans l'admin : <titre> (<chemin>) », suivie de « , fiche <entité> <id> » sur une vue détail d'une liste du CRM
- Entités par chemin, préfixe le plus long d'abord : `ADMIN_SOURCING_PATH` `sourcing-candidate`, `/admin/leads` `lead`, `/admin/entreprises` `company`, `/admin/contacts` `contact`, `/admin/opportunites` `opportunity`, `/admin/entretiens` `interview`, `/admin/actions-prospection` `prospecting-action`, `/admin/revues-hebdo` `weekly-review`
- Conservation : `CONVERSATION_RETENTION_DAYS = 30` ; une conversation est échue quand son dernier message a 30 jours ou plus
- Messages (`.claude/rules/shadcn-ui/admin-textes.md`, apostrophe droite) : « Un tour est déjà en cours dans cette conversation » (`conversation_busy`), « Cette conversation n'existe plus côté agent-os : commencez-en une nouvelle » (`conversation_not_found`), « Cette conversation a expiré », « Cette conversation n'existe plus » ; quota et service injoignable : `jobErrorMessage` ; toast « Conversation supprimée »
- Marqueurs du fil : « Page : <titre> », « Reprise · commencée depuis <page> », « Tour arrêté », « Réponse expirée », « L'assistant repart sans le contexte de la conversation », « Aussi envoyé sur Telegram »
- Chaque Server Action : `await getCurrentUser()` en première ligne, hors de `createActionLogger` ; aucun tour sans run créé par `agent-os`
- Journal : `assistant:message_sent` (conversation, run, `newSession`), `assistant:turn_settled` (run, issue), `assistant:turn_stopped` (run, issue), `assistant:conversation_deleted` (conversation), `assistant:conversations_expired` (compte) ; jamais le texte d'un message, d'une réponse ni le nom d'une pièce
- Maquette version 16, lue par identifiant (grep puis plage, jamais le fichier entier) : `toggleAssistant`, `assistantPanel`, `chatYou`, `chatAgent`, `chatMd`, `traceLine`, `chatPrompt`, `chatScroller`, `chatAsk`, `chatProposal`, `PROPOSAL_OUTCOMES`, menu de l'avatar, `isConversations`, `conversationsShell`, `CONFIRMS['delete-conversation']`, `conversationDeleteName`, données `conversations` ; aucune valeur visuelle en dur (`.claude/rules/design/claude-design.md`)
- Tests : règle métier seulement, aucun test de composant, AAA séparé par une ligne vide, noms en anglais au présent, helpers dans `src/testing/`
- Docs en français sans tiret cadratin, données fictives uniquement

## Review Focus

- **Double envoi** (Entrée pressée deux fois, nouvel essai après un échec d'écriture) : même clé, `agent-os` rejoue le même run, une seule conversation et un seul tour enregistrés (Tasks 2 et 5)
- **Règlement concurrent** (la fenêtre au statut final et la lecture de la conversation au même moment) : une seule écriture, la seconde sans effet (Task 2)
- **« Arrêter » sur un tour qui vient de finir** : `already_finished`, aucune erreur, le fil se relit (Task 5)
- **Conversation supprimée ou échue pendant qu'elle est ouverte** : l'envoi est refusé avec son message et la fenêtre repart vide (Tasks 5 et 8)
- **Réponse coupée par `agent-os` en blocs au milieu d'un mot** : blocs joints sans séparateur (Task 1)

---

### Task 1: Règles d'une conversation

**Files:**
- Create: `src/lib/assistant/conversations.ts`
- Test: `src/lib/assistant/conversations.test.ts`

**Interfaces:**
- Consumes: `RunEvent`, `RunStatus` et `RunOut` (`04`)
- Produces:

```ts
export const CONVERSATION_RETENTION_DAYS = 30
export function conversationExpiryCutoff(now: Date): Date // now moins 30 jours
export function isConversationExpired(lastMessageAt: Date, now: Date): boolean
export function replyExcerpt(markdown: string): string
export function conversationMessageCount(turns: readonly { reply: string | null }[]): number
export function assembleReply(events: readonly RunEvent[]): string
export function turnSettlementOf(run: Pick<RunOut, "status" | "failure_reason" | "quota_resets_at">): { outcome: "DONE" | "FAILED" | "INTERRUPTED"; failureReason: string | null; quotaResetsAt: Date | null } | null
```

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
describe("assembleReply", () => {
  it("joins split text blocks as they come and separates text around a tool call", () => {
    const events = [text("Je cherche Ac"), text("me."), tool("started"), tool("finished"), text("Lead créé.")]

    const reply = assembleReply(events)

    expect(reply).toBe("Je cherche Acme.\n\nLead créé.")
  })
})

describe("isConversationExpired", () => {
  it.each([
    ["2026-10-28T10:00:00Z", true],
    ["2026-10-28T10:00:01Z", false],
  ])("tells whether a conversation last written on %s has expired", (lastMessageAt, expired) => {
    const result = isConversationExpired(new Date(lastMessageAt), new Date("2026-11-27T10:00:00Z"))

    expect(result).toBe(expired)
  })
})
```

`text`, `tool` : fabriques locales de `RunEvent`. Autres `it` :
- `assembleReply` : aucun `text` : `""` ; un `status` ou une `question` entre deux textes : ligne vide ; événements avant le premier texte sans effet
- `turnSettlementOf` : `running`, `queued`, `waiting` : `null` ; `done` : `DONE` ; `interrupted` : `INTERRUPTED` ; `failed` avec `quota_exhausted` et `2026-11-27T13:00:00Z` : `FAILED`, raison et date gardées
- `conversationMessageCount([{ reply: "a" }, { reply: "" }, { reply: null }])` : `4`
- `replyExcerpt("Quatre candidats. Je les garde en **leads outbound** et [la liste](https://example.com).\n\n## Suite")` : `"Quatre candidats. Je les garde en leads outbound et la liste. Suite"`

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project unit src/lib/assistant/conversations.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire le module** (sans `server-only`) : `assembleReply` par un `reduce` qui ouvre un nouveau segment après tout événement qui n'est pas un `text`, segments non vides joints par `"\n\n"` ; `replyExcerpt` retire emphase, code en ligne, marques de titre et de liste, garde le texte des liens, replie les blancs en un espace

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project unit src/lib/assistant/conversations.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/assistant
git commit -m "feat(assistant): add conversation retention, excerpt and reply assembly rules"
```

### Task 2: Conversations en base

**Files:**
- Modify: `prisma/schema.prisma` (enum `AssistantTurnOutcome`, modèles `AssistantConversation` et `AssistantTurn`)
- Create: `prisma/migrations/<horodatage>_assistant_conversations/migration.sql`
- Modify: `src/lib/ids.ts` (`assistantConversationIdSchema`)
- Create: `src/server/assistant/conversations.ts`, `src/testing/assistant.ts`
- Test: `src/server/assistant/conversations.integration.test.ts`

**Interfaces:**
- Consumes: `conversationExpiryCutoff` (Task 1), `ConversationRunOut`, `runOut` (`04`, `src/testing/agent-os.ts`)
- Produces:
  - `enum AssistantTurnOutcome { DONE FAILED INTERRUPTED EXPIRED }` (`@@schema("freelance")`)
  - `model AssistantConversation { id String @id @default(uuid(7)); agentConversationId String @unique; title String; startPage String; lastMessageAt DateTime @db.Timestamptz; createdAt DateTime @default(now()) @db.Timestamptz }`, index `@@index([lastMessageAt])`
  - `model AssistantTurn { id String @id @default(uuid(7)); conversationId String; runId String @unique; message String; page String; newSession Boolean; reply String?; outcome AssistantTurnOutcome?; failureReason String?; quotaResetsAt DateTime? @db.Timestamptz; attachmentNames String[]; createdAt DateTime @default(now()) @db.Timestamptz }`, relation `onDelete: Cascade`, index `@@index([conversationId, createdAt])`
  - `assistantConversationIdSchema`, `type AssistantConversationId` (`src/lib/ids.ts`, même forme que les autres identifiants)

```ts
// src/server/assistant/conversations.ts
export type NewTurn = { runId: string; message: string; page: string; newSession: boolean; attachmentNames: readonly string[]; at: Date }
export type TurnSettlement = { reply: string | null; outcome: AssistantTurnOutcome; failureReason: string | null; quotaResetsAt: Date | null }
export type ConversationRef = { id: AssistantConversationId; agentConversationId: string; lastMessageAt: Date; unsettledRunIds: readonly string[] }
export function recordFirstTurn(input: { agentConversationId: string; title: string; turn: NewTurn }): Promise<AssistantConversationId>
export function recordNextTurn(conversationId: AssistantConversationId, turn: NewTurn): Promise<void>
export function settleTurn(runId: string, settlement: TurnSettlement): Promise<boolean>
export function conversationOf(id: AssistantConversationId): Promise<ConversationRef | null>
export function purgeExpiredConversations(now: Date): Promise<number>
export function deleteConversation(id: AssistantConversationId): Promise<void>
```

```ts
// src/testing/assistant.ts
export const AGENT_CONVERSATION_ID: string // UUID fictif
export function newTurn(overrides?: Partial<NewTurn>): NewTurn
export function seedConversation(input?: { lastMessageAt?: Date; turns?: readonly (Partial<NewTurn> & Partial<TurnSettlement>)[] }): Promise<AssistantConversationId>
export function turnOf(runId: string): Promise<AssistantTurn | null>
export function conversationRunOut(overrides?: Partial<ConversationRunOut>): ConversationRunOut // run par runOut
```

- [ ] **Step 1: Écrire les tests qui échouent** (`resetDatabase` de `src/testing/prisma.ts`)

```ts
describe("recordFirstTurn", () => {
  it("records one conversation when the same run is recorded twice", async () => {
    const input = { agentConversationId: AGENT_CONVERSATION_ID, title: "Qualifie ce lead", turn: newTurn({ runId: "run-1", page: "Leads" }) }
    const first = await recordFirstTurn(input)

    const second = await recordFirstTurn(input)

    expect(second).toBe(first)
    expect(await prisma.assistantConversation.count()).toBe(1)
    expect(await prisma.assistantConversation.findUnique({ where: { id: first } })).toMatchObject({ title: "Qualifie ce lead", startPage: "Leads" })
  })
})

describe("settleTurn", () => {
  it("writes a settlement only once", async () => {
    await seedConversation({ turns: [{ runId: "run-1" }] })
    await settleTurn("run-1", { reply: "Lead créé.", outcome: "DONE", failureReason: null, quotaResetsAt: null })

    const written = await settleTurn("run-1", { reply: "Autre", outcome: "FAILED", failureReason: "worker_lost", quotaResetsAt: null })

    expect(written).toBe(false)
    expect(await turnOf("run-1")).toMatchObject({ reply: "Lead créé.", outcome: "DONE" })
  })
})
```

Autres `it` :
- `recordNextTurn` : tour écrit, `lastMessageAt` porté à `turn.at` ; même `runId` deux fois : un seul tour
- `conversationOf` : `unsettledRunIds` dans l'ordre des tours, vide quand tout est réglé ; identifiant inconnu : `null`
- `purgeExpiredConversations` au `2026-11-27T10:00:00Z` : une conversation au dernier message du `2026-10-28T10:00:00Z` supprimée avec ses tours, une du `2026-10-28T10:00:01Z` gardée ; rend `1`
- `deleteConversation` : tours supprimés en cascade

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project integration src/server/assistant/conversations.integration.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire les modèles et migrer**

Run: `just db-migrate assistant_conversations`
Expected: migration créée et appliquée, client Prisma régénéré

- [ ] **Step 4: Écrire `src/server/assistant/conversations.ts`** (`import "server-only"`) : `recordFirstTurn` et `recordNextTurn` dans une transaction, sans écriture quand un tour porte déjà ce `runId` (le premier rend alors la conversation de ce tour) ; `settleTurn` par `updateMany` sur `runId` et `outcome: null`, rend `count === 1` ; `purgeExpiredConversations` supprime les conversations dont `lastMessageAt` est au plus tard `conversationExpiryCutoff(now)` (Task 1)

- [ ] **Step 5: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project integration src/server/assistant/conversations.integration.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/lib/ids.ts src/server/assistant src/testing/assistant.ts
git commit -m "feat(assistant): store assistant conversations and their turns"
```

### Task 3: Page en cours

**Files:**
- Create: `src/lib/admin/page-title.ts`
- Modify: `src/components/layout/admin/AdminPageTitle.tsx`
- Create: `src/lib/assistant/page-context.ts`
- Test: `src/lib/assistant/page-context.test.ts`

**Interfaces:**
- Consumes: `ADMIN_NAV_GROUPS`, `isAdminNavItemActive` (`src/config/admin-nav-items.ts`), `ADMIN_ACCOUNT_ITEMS`, routes de `src/lib/admin/routes.ts`, `ADMIN_SOURCING_PATH` (`06`)
- Produces:
  - `adminPageTitleOf(pathname: string): string` (logique actuelle d'`AdminPageTitle` : item du menu, puis item du compte, sinon « Espace admin »)
  - `pageContextLine(page: { pathname: string; detailId: string | null }): string`
  - `messageForAgent(contextLine: string, text: string): string` (`text` vide : la ligne seule)

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
describe("pageContextLine", () => {
  it("names the open lead record", () => {
    const line = pageContextLine({ pathname: "/admin/leads", detailId: "p-1" })

    expect(line).toBe("Page ouverte dans l'admin : Leads (/admin/leads), fiche lead p-1")
  })
})
```

Autres `it` : `/admin/leads/chauds` sans détail : `"Page ouverte dans l'admin : Leads (/admin/leads/chauds)"` ; `ADMIN_SOURCING_PATH` avec détail : fiche `sourcing-candidate` (préfixe le plus long) ; `/admin/projets` avec détail : sans fiche ; `messageForAgent(line, "Qualifie ce lead")` : `line + "\n\nQualifie ce lead"`

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project unit src/lib/assistant/page-context.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire `adminPageTitleOf`**, l'employer dans `AdminPageTitle`, puis `page-context.ts` : table `as const` des entités de Global Constraints, triée par longueur de chemin décroissante

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project unit src/lib/assistant/page-context.test.ts && pnpm typecheck`
Expected: PASS, typecheck vert

- [ ] **Step 5: Commit**

```bash
git add src/lib/admin/page-title.ts src/components/layout/admin/AdminPageTitle.tsx src/lib/assistant/page-context.ts src/lib/assistant/page-context.test.ts
git commit -m "feat(assistant): describe the current admin page for the assistant"
```

### Task 4: Règlement d'un tour et lecture des conversations

**Files:**
- Create: `src/server/assistant/settle.ts`, `src/server/queries/conversations.ts`
- Test: `src/server/assistant/settle.integration.test.ts`

**Interfaces:**
- Consumes: `getRun`, `openRunEvents`, `AGENT_OS_TIMEOUT_MS` (`04`), `toRunEvent` (`04`), `assembleReply`, `turnSettlementOf`, `replyExcerpt`, `conversationMessageCount`, `isConversationExpired` (Task 1), `settleTurn`, `purgeExpiredConversations`, `AssistantConversationId`, `seedConversation`, `turnOf` (Task 2), `startFakeAgentOs`, `runOut` (`src/testing/agent-os.ts`), `logger`
- Produces:

```ts
// src/server/assistant/settle.ts
export type SettleOutcome = "settled" | "active" | "unchanged"
export function settleRunTurn(runId: string): Promise<AgentOsResult<SettleOutcome>>

// src/server/queries/conversations.ts
export type ConversationRow = { id: AssistantConversationId; title: string; startPage: string; messageCount: number; lastMessageAt: Date; excerpt: string }
export type StoredTurn = { runId: string; message: string; page: string; newSession: boolean; reply: string | null; outcome: AssistantTurnOutcome | null; failureReason: string | null; quotaResetsAt: Date | null; attachmentNames: readonly string[] }
export type ConversationThread = { id: AssistantConversationId; startPage: string; turns: readonly StoredTurn[] }
export function findConversations(now: Date): Promise<readonly ConversationRow[]>
export function findConversationThread(id: AssistantConversationId, now: Date): Promise<ConversationThread | null>
```

- [ ] **Step 1: Écrire les tests qui échouent** (faux `agent-os` du `04`, `env` remplacé comme dans `client.integration.test.ts`, base réelle)

```ts
describe("settleRunTurn", () => {
  it("records the reply assembled from the events of a finished run", async () => {
    await seedConversation({ turns: [{ runId: RUN_ID }] })
    fake.reply("GET", `/runs/${RUN_ID}`, { status: 200, body: runOut({ id: RUN_ID, status: "done" }) })
    fake.script(RUN_ID, [textEvent("1", "Lead "), textEvent("2", "créé."), statusEvent("3", "done")], "close")

    const result = await settleRunTurn(RUN_ID)

    expect(result).toEqual({ ok: true, value: "settled" })
    expect(await turnOf(RUN_ID)).toMatchObject({ reply: "Lead créé.", outcome: "DONE" })
  })
})
```

`textEvent`, `statusEvent` : fabriques locales de `FakeEvent`. Autres `it` :
- run `running` : `active`, rien d'écrit
- run inconnu (404 `run_not_found`) : `settled`, `outcome` `EXPIRED`, `reply` nul
- `failed` avec `quota_exhausted` : `failureReason` et `quotaResetsAt` écrits
- tour déjà réglé : `unchanged`
- `findConversations` : conversation échue absente et supprimée ; ligne avec titre, page de départ, `messageCount` et extrait de la dernière réponse non vide ; ordre par `lastMessageAt` décroissant
- `findConversationThread` : tours dans l'ordre ; conversation échue : `null` et supprimée

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project integration src/server/assistant/settle.integration.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire `settleRunTurn`** (`import "server-only"`) : `getRun` ; 404 : `EXPIRED` ; statut actif (`isActiveRunStatus`) : `active` ; sinon `openRunEvents(runId, { signal: AbortSignal.timeout(AGENT_OS_TIMEOUT_MS) })` lu jusqu'à la fin du flux, chaque événement passé à `toRunEvent`, puis `assembleReply`, `turnSettlementOf` et `settleTurn` ; journal `assistant:turn_settled`

- [ ] **Step 4: Écrire les deux requêtes** (`import "server-only"`) : chacune commence par `purgeExpiredConversations(now)`, journal `assistant:conversations_expired` quand le compte est positif

- [ ] **Step 5: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project integration src/server/assistant/settle.integration.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/server/assistant/settle.ts src/server/assistant/settle.integration.test.ts src/server/queries/conversations.ts
git commit -m "feat(assistant): settle a finished turn and read conversations"
```

### Task 5: Server Actions de l'assistant

**Files:**
- Create: `src/lib/schemas/assistant.ts`
- Modify: `src/lib/admin/routes.ts` (`ADMIN_CONVERSATIONS_PATH = "/admin/conversations"`)
- Create: `src/server/actions/assistant.ts`, `src/server/actions/assistant.types.ts`
- Test: `src/server/actions/assistant.test.ts`

**Interfaces:**
- Consumes: `startConversation`, `sendConversationMessage`, `stopRun` (`04`), `JobActionResult`, `jobErrorMessage` (`05`), Tasks 1 à 4, `DeleteResult` (`src/lib/admin/delete-outcome.ts`), `createActionLogger`
- Produces:

```ts
// src/lib/schemas/assistant.ts
export const assistantMessageSchema // { conversationId: AssistantConversationId | null; text: string (trim, non vide); pathname: string (commence par "/admin"); detailId: string | null; idempotencyKey: string (regex de Global Constraints) }
export type AssistantMessageInput = z.input<typeof assistantMessageSchema>

// src/server/actions/assistant.types.ts
export type AssistantConversationView = ConversationThread & { activeRunId: string | null }
export function assistantErrorMessage(error: AgentOsError): string // conversation_busy et conversation_not_found, sinon jobErrorMessage

// src/server/actions/assistant.ts ("use server")
export function sendAssistantMessage(input: AssistantMessageInput): Promise<JobActionResult<{ conversationId: AssistantConversationId; runId: string }>>
export function stopAssistantTurn(conversationId: string): Promise<JobActionResult<{ outcome: StopOut["outcome"] }>>
export function settleAssistantTurn(runId: string): Promise<JobActionResult<null>>
export function readAssistantConversation(conversationId: string): Promise<JobActionResult<AssistantConversationView>>
export function deleteAssistantConversation(conversationId: string): Promise<DeleteResult<never>>
```

- [ ] **Step 1: Écrire les tests qui échouent** : `getCurrentUser`, `next/cache`, `@/lib/logger`, `@/server/agent-os/client`, `@/server/assistant/conversations`, `@/server/assistant/settle` et `@/server/queries/conversations` mockés, comme dans `src/server/actions/agent-jobs.test.ts`

```ts
describe("sendAssistantMessage", () => {
  it("opens a conversation with the page context line before the typed text", async () => {
    vi.mocked(startConversation).mockResolvedValueOnce(ok(conversationRunOut({ conversation_id: AGENT_CONVERSATION_ID, run: runOut({ id: "run-1" }), new_session: true })))
    vi.mocked(recordFirstTurn).mockResolvedValueOnce(CONVERSATION_ID)

    const result = await sendAssistantMessage({ conversationId: null, text: "Qualifie ce lead", pathname: "/admin/leads", detailId: "p-1", idempotencyKey: "key-1" })

    expect(startConversation).toHaveBeenCalledWith({ message: "Page ouverte dans l'admin : Leads (/admin/leads), fiche lead p-1\n\nQualifie ce lead", idempotency_key: "key-1" })
    expect(recordFirstTurn).toHaveBeenCalledWith({ agentConversationId: AGENT_CONVERSATION_ID, title: "Qualifie ce lead", turn: expect.objectContaining({ runId: "run-1", message: "Qualifie ce lead", page: "Leads", newSession: true }) })
    expect(result).toEqual({ ok: true, value: { conversationId: CONVERSATION_ID, runId: "run-1" } })
  })
})
```

`CONVERSATION_ID` : constante locale. Autres `it` :
- message suivant : `sendConversationMessage(AGENT_CONVERSATION_ID, …)`, `recordNextTurn` ; conversation au dernier message de 30 jours : « Cette conversation a expiré », aucun appel au client ; conversation absente : « Cette conversation n'existe plus »
- `conversation_busy` (409) et `conversation_not_found` (404) : messages de Global Constraints ; quota : `jobErrorMessage` ; aucun enregistrement
- texte vide : refusé sans appel au client
- `stopAssistantTurn` : `stopRun` sur le dernier `unsettledRunIds` ; aucun tour actif : `already_finished` sans appel ; journal `assistant:turn_stopped`
- `settleAssistantTurn` : relaie `settleRunTurn`, `unreachable` rendu par `jobErrorMessage`
- `readAssistantConversation` : règle chaque tour non réglé, `activeRunId` égal au tour resté `active` ; conversation échue ou absente : message
- `deleteAssistantConversation` avec un tour actif : `stopRun` puis `deleteConversation` ; `stopRun` injoignable : `{ ok: false, message: null }`, rien de supprimé
- `getCurrentUser` qui lève : aucune fonction n'appelle le client

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project server src/server/actions/assistant.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire le schéma, les messages et les actions** : `await getCurrentUser()` en tête, puis `createActionLogger("<nom>", async ({ log }) => …)` ; `page` du tour = `adminPageTitleOf(pathname)`, `at` = `new Date()` ; `revalidatePath(ADMIN_CONVERSATIONS_PATH)` après un envoi et une suppression ; journal de Global Constraints

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project server src/server/actions/assistant.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/schemas/assistant.ts src/lib/admin/routes.ts src/server/actions/assistant.ts src/server/actions/assistant.types.ts src/server/actions/assistant.test.ts
git commit -m "feat(assistant): send, stop, settle, read and delete assistant conversations"
```

### Task 6: Fenêtre partagée et bouton d'en-tête

**Files:**
- Rename: `src/components/features/admin/agents/JobThreadProvider.tsx` en `AgentPanelProvider.tsx`
- Modify: `src/app/admin/(protected)/layout.tsx`, chaque fichier qui importe `useJobThread` (chemin d'import seul, relevés par `grep -rln "JobThreadProvider" src`)
- Create: `src/components/features/admin/assistant/AssistantButton.tsx`
- Modify: `src/components/layout/admin/AdminHeader.tsx`

**Interfaces:**
- Consumes: `FloatingPanel`, `JobThread` (`05`), `AssistantConversationId` (Task 2), `AssistantPanel` (Task 8 : jusqu'à elle, le cas assistant rend un `FloatingPanel` vide titré « Assistant »)
- Produces:
  - `AgentPanelProvider({ children })`
  - `useJobThread()` : contrat inchangé
  - `useAssistant(): { isOpen: boolean; conversationId: AssistantConversationId | null; toggle(): void; resume(id: AssistantConversationId): void; startNew(): void; attach(id: AssistantConversationId): void }`
  - `AssistantButton()`

- [ ] **Step 1: Écrire `AgentPanelProvider`** (`"use client"`) : état `{ kind: "closed" } | { kind: "job"; input } | { kind: "assistant" }` et, à part, la conversation de l'assistant, gardée quand un fil de job prend la fenêtre ; `toggle` ouvre l'assistant (à la place d'un fil ouvert) ou le ferme ; `resume` ouvre l'assistant sur une conversation ; `startNew` repart sur une conversation vide ; `attach` retient la conversation née au premier envoi ; un `open` de job remplace l'assistant

- [ ] **Step 2: Écrire `AssistantButton`** (maquette, en-tête) : `Button` `ghost` `icon-sm`, `Sparkles`, `aria-label` « Assistant », `aria-pressed` égal à l'ouverture, infobulle « Assistant » ; posé dans `AdminHeader` avant `ThemeToggle`, dans le `div` `gap-1`

- [ ] **Step 3: Vérifier**

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 4: Vérifier au rendu** (`/run`, admin connecté) : le bouton ouvre et ferme la fenêtre ; un badge Run d'entreprise la reprend pour le fil, le bouton la rend à l'assistant ; styles calculés du bouton égaux à ceux de `ThemeToggle`, clair et sombre

- [ ] **Step 5: Commit**

```bash
git add src/components/features/admin src/components/layout/admin/AdminHeader.tsx "src/app/admin/(protected)/layout.tsx"
git commit -m "feat(assistant): share the floating window between the assistant and job threads"
```

### Task 7: Éléments du fil et saisie pendant un tour

**Files:**
- Create: `src/components/features/admin/agents/ThreadItems.tsx`
- Modify: `src/components/features/admin/agents/JobThread.tsx`, `ChatPrompt.tsx`

**Interfaces:**
- Consumes: `ThreadItem` (`05`), `ThreadProposal`, `StreamingMarkdown`, primitives de chat, `answerJobRun`, `decideJobRun`, `detailHref`, `RUN_STATUS_*`
- Produces:
  - `ThreadItems({ items, runId, proposalIcon }: { items: readonly ThreadItem[]; runId: string; proposalIcon: IconComponent })` : rendu par `kind` sorti tel quel de `JobThread` (étapes, texte, entité, proposition, questionnaire, accord, statut, Telegram, suite)
  - `ChatPrompt` gagne `onStop?: () => void` : défini, l'envoi devient « Arrêter » (`octagon-x`, `default`, rond, maquette `chatPrompt` pendant un tour) et Entrée n'envoie plus

- [ ] **Step 1: Sortir `ThreadItems` de `JobThread`**, qui le rend avec l'icône de son job ; aucun changement de rendu du fil d'un job

- [ ] **Step 2: Ajouter `onStop` à `ChatPrompt`**

- [ ] **Step 3: Vérifier**

Run: `pnpm typecheck && just lint && just test-unit`
Expected: vert

- [ ] **Step 4: Vérifier au rendu** : le fil d'un job s'affiche comme avant (étapes, proposition, accord), clair et sombre

- [ ] **Step 5: Commit**

```bash
git add src/components/features/admin/agents
git commit -m "refactor(agent-jobs): share thread items and add a stop action to the chat prompt"
```

### Task 8: Fil de l'assistant

**Files:**
- Create: `src/components/features/admin/assistant/AssistantThread.tsx`
- Modify: `src/components/features/admin/agents/AgentPanelProvider.tsx` (rend `AssistantPanel`)

**Interfaces:**
- Consumes: `useAssistant` (Task 6), `ThreadItems`, `ChatPrompt` (Task 7), `useRunEvents`, `reduceThread`, `useDictation`, `failureText`, `FloatingPanel` (`05`), actions (Task 5), `answerJobRun`, `StoredTurn` (Task 4), `usePathname`, `useSearchParams`, `adminPageTitleOf` (Task 3)
- Produces: `AssistantPanel()` (fenêtre de l'assistant : `FloatingPanel` titré « Assistant », icône `Sparkles`, action « Nouvelle », fil et saisie)

- [ ] **Step 1: Écrire `AssistantPanel`** (maquette `assistantPanel`) :
  - conversation retenue : `readAssistantConversation` au montage et à chaque changement ; message d'échec : toast destructif puis `startNew` ; sans conversation : fil vide
  - en tête, `Marker` `MapPin` « Page : <titre de la page en cours> » pour une conversation vide, `Marker` séparateur « Reprise · commencée depuis <startPage> » pour une conversation lue
  - par tour réglé : `Marker` « Page : <page> » quand sa page diffère de celle du tour précédent ; bulle `muted` du message (`Message align="end"`, `Bubble`), noms des pièces ; `newSession` hors du premier tour : `Marker` « L'assistant repart sans le contexte de la conversation » ; réponse par `StreamingMarkdown` dans `MessageContent` ; issue : `INTERRUPTED` « Tour arrêté » (séparateur), `FAILED` `Marker` au glyphe d'échec et `failureText(failureReason, quotaResetsAt)`, `EXPIRED` « Réponse expirée »
  - tour actif (`activeRunId`) : bulle de son message, puis `useRunEvents([activeRunId])`, `reduceThread` et `ThreadItems` (icône `Sparkles`) ; au statut final, `settleAssistantTurn`, nouvelle lecture de la conversation et `router.refresh()`
  - « Nouvelle » (`Button` `ghost` `xs`, `Plus`) : `startNew`, sans confirmation
- [ ] **Step 2: Brancher la saisie** (`ChatPrompt`, placeholder « Écrire à l'assistant… », sans trombone ici) :
  - entre deux tours : `sendAssistantMessage` avec `usePathname()`, `useSearchParams().get("detail")` et la clé du message (gardée tant que le texte ne change pas et que l'envoi n'a pas réussi) ; succès : `attach(conversationId)`, puis la conversation se relit ; échec : toast destructif, texte gardé ; « Cette conversation a expiré » ou « n'existe plus » : `startNew`
  - tour `queued` ou `running` : `onStop` appelle `stopAssistantTurn`
  - question en attente : le texte tapé répond par `answerJobRun` en texte ; accord en attente : saisie désactivée

- [ ] **Step 3: Vérifier**

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 4: Vérifier au rendu** (agent-os local) : scénarios 1, 2, 4 et 9 du spec ; fenêtre à 320 × 360 et à la largeur minimale de l'admin, clair et sombre ; navigation entre deux pages pendant un tour sans perte de la conversation

- [ ] **Step 5: Commit**

```bash
git add src/components/features/admin
git commit -m "feat(assistant): drive a conversation in the assistant window"
```

### Task 9: Page Conversations

**Files:**
- Modify: `src/config/admin-account-items.ts`
- Create: `src/app/admin/(protected)/conversations/page.tsx`
- Create: `src/components/features/admin/assistant/ConversationsTable.tsx`, `conversation-table-widths.ts`

**Interfaces:**
- Consumes: `findConversations`, `ConversationRow` (Task 4), `deleteAssistantConversation`, `ADMIN_CONVERSATIONS_PATH` (Task 5), `useAssistant` (Task 6), `AdminListPage`, `DataTable`, `TitleCell`, `RowActionButton`, `ConfirmDeleteDialog`, `deleteOutcomeOf`, helpers de date de `src/lib/date-time.ts`
- Produces: `ConversationsTable({ conversations }: { conversations: readonly ConversationRow[] })`, `CONVERSATION_SKELETON_WIDTHS`

- [ ] **Step 1: Entrée du menu** : `{ href: ADMIN_CONVERSATIONS_PATH, label: "Conversations", icon: MessagesSquare }` avant « Clés d'API » dans `ADMIN_ACCOUNT_ITEMS`

- [ ] **Step 2: Écrire la page** sur le modèle de `src/app/admin/(protected)/cles-api/page.tsx` : `await getCurrentUser()`, `AdminListPage` au titre et au sous-titre de la maquette (`conversationsShell`), `findConversations(new Date())`

- [ ] **Step 3: Écrire `ConversationsTable`** (maquette `conversationsShell`, `.claude/rules/shadcn-ui/admin.md`) : colonnes Conversation (`TitleCell`, titre et `excerpt`, triable, cherchable avec l'extrait), Page de départ, Messages (à droite, chiffres tabulaires, triable), Dernier message (date et heure, triable), Actions ; aucune facette ; largeurs mesurées sur des données réelles selon la règle des colonnes ; clic sur la ligne et « Reprendre <titre> » : `resume(id)` ; « Supprimer <titre> » : `ConfirmDeleteDialog`, nom tronqué comme `conversationDeleteName`, description de `CONFIRMS['delete-conversation']`, `successMessage` « Conversation supprimée », puis `startNew` si la conversation supprimée est celle de la fenêtre ; vide : état de la maquette

- [ ] **Step 4: Vérifier**

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 5: Vérifier au rendu** : scénarios 5, 7 et 8 du spec ; titre de la page « Conversations » dans l'en-tête ; colonnes à 95 % de leur contenu, clair et sombre, à la largeur minimale

- [ ] **Step 6: Commit**

```bash
git add src/config/admin-account-items.ts "src/app/admin/(protected)/conversations" src/components/features/admin/assistant
git commit -m "feat(assistant): list, resume and delete assistant conversations"
```

### Task 10: Exploitation et recette

**Files:**
- Modify: `docs/PRODUCTION.md`, `.claude/skills/verify/SKILL.md`

- [ ] **Step 1: `docs/PRODUCTION.md`** par `Skill[production-doc]` : événements `assistant:*` dans la liste des événements filtrables, sans donnée personnelle

- [ ] **Step 2: Recette** par `Skill[verify-creator]` : flux « Assistant » (zones `server/actions/assistant.ts`, `server/assistant/`, `components/features/admin/assistant/`, écran `conversations`) : ouvrir l'assistant sur la liste des leads, envoyer un message, accepter la proposition, arrêter un second tour, retrouver la conversation dans Conversations puis la reprendre, la supprimer ; prérequis : agent-os local lancé

- [ ] **Step 3: Vérifier**

Run: `grep -n "assistant:" docs/PRODUCTION.md && grep -c "—" docs/PRODUCTION.md`
Expected: les événements présents, aucun tiret cadratin ajouté

- [ ] **Step 4: Commit**

```bash
git add docs/PRODUCTION.md .claude/skills/verify/SKILL.md
git commit -m "docs(assistant): document assistant events and the assistant verification flow"
```

### Task 11: Quality gate et run réel

**Files:** aucun

- [ ] **Step 1: Quality gate**

Run: `just lint && just typecheck && just test-unit && just test-integration`
Expected: vert, couverture au seuil du projet

- [ ] **Step 2: Run réel en local** (agent-os local, toolkit du `03`) : depuis la vue détail d'un lead fictif, « Qualifie ce lead » (ligne de contexte reçue par la session, relue dans le run) ; « ajoute Jane Doe de chez Acme » : questions, correction tapée, proposition acceptée, lead créé ; tour arrêté puis message suivant sur la même session ; onglet fermé en plein tour puis conversation rouverte (réponse réglée) ; page Conversations, reprise, suppression
Expected: scénarios 1 à 10 du spec observés (scénario 3 sans l'issue rejouée tant que la dernière tâche du `05` n'est pas livrée)

### Task 12: Trombone (après la PR des pièces jointes d'agent-os)

**Files:**
- Modify: `src/server/agent-os/openapi.json`, `src/server/agent-os/client.ts`, `src/server/agent-os/client.integration.test.ts`
- Create: `src/app/admin/(protected)/api/attachments/route.ts`, `route.test.ts`
- Create: `src/lib/assistant/attachments.ts`, `attachments.test.ts`
- Modify: `src/lib/schemas/assistant.ts`, `src/server/actions/assistant.ts`, `assistant.test.ts`, `src/components/features/admin/agents/ChatPrompt.tsx`, `src/components/features/admin/assistant/AssistantThread.tsx`
- Create: `src/components/ui/` (primitive `Attachment` installée par la CLI shadcn, comme les primitives du `05`)
- Modify: `docs/DESIGN.md`

**Interfaces:**
- Consumes: route `POST /attachments` d'`agent-os` (corps brut, nom en `Content-Disposition: attachment; filename*=UTF-8''…`, 201 `AttachmentOut { id, kind, size_bytes }`, 413 `attachment_too_large`, 415 `attachment_type_refused`), `MessageIn.attachments` (1 à 5 UUID distincts), forme fixée par la PR
- Produces:
  - `uploadAttachment(body: ReadableStream<Uint8Array>, file: { name: string; size: number }): Promise<AgentOsResult<AttachmentOut>>`
  - `ATTACHMENT_LIMITS = { maxBytes: 32 * 1024 * 1024, maxCount: 5 }`, `ATTACHMENT_EXTENSIONS` (`pdf`, `png`, `jpg`, `jpeg`, `gif`, `webp`, `md`, `txt`, `csv`)
  - `checkAttachment(file: { name: string; size: number }, alreadyAttached: number): { ok: true } | { ok: false; reason: string }`
  - `assistantMessageSchema` gagne `attachments: { id: string (uuid); name: string }[]` (5 au plus), texte vide admis avec au moins une pièce ; titre d'une conversation sans texte : noms des pièces joints par une virgule

- [ ] **Step 1: Vérifier le prérequis** : la PR d'`agent-os` qui livre `POST /attachments` et `MessageIn.attachments` est fusionnée et déployée en local. Sinon, la tâche s'arrête et le dit au propriétaire

- [ ] **Step 2: Rafraîchir le contrat**

Run: `just agent-os-contract`
Expected: copie mise à jour, génération verte, `AttachmentOut` et `MessageIn.attachments` présents

- [ ] **Step 3: Écrire les tests qui échouent**

```ts
describe("checkAttachment", () => {
  it.each([
    [{ name: "fiche-acme.pdf", size: 32 * 1024 * 1024 }, 0, { ok: true }],
    [{ name: "fiche-acme.pdf", size: 32 * 1024 * 1024 + 1 }, 0, { ok: false, reason: "Fichier de plus de 32 Mio" }],
    [{ name: "notes-acme.docx", size: 1024 }, 0, { ok: false, reason: "Format non pris en charge" }],
    [{ name: "capture-acme.png", size: 1024 }, 5, { ok: false, reason: "5 pièces au plus par message" }],
  ])("checks %o with %i files already attached", (file, alreadyAttached, expected) => {
    const result = checkAttachment(file, alreadyAttached)

    expect(result).toEqual(expected)
  })
})
```

Autres `it` : `route.test.ts` : 401 sans session ; corps et nom relayés à `uploadAttachment` ; 413 et 415 d'`agent-os` rendus avec la raison de `checkAttachment` ; `client.integration.test.ts` : envoi brut avec `Content-Disposition` encodé ; `assistant.test.ts` : message avec une pièce et sans texte transmis avec `attachments`, noms gardés dans le tour, titre égal au nom de la pièce ; 409 `attachment_unavailable` rendu « Une pièce jointe n'est plus disponible : joignez-la de nouveau », rien d'enregistré

- [ ] **Step 4: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project unit src/lib/assistant/attachments.test.ts && pnpm vitest run --project server src/server/actions/assistant.test.ts "src/app/admin/(protected)/api/attachments/route.test.ts"`
Expected: FAIL

- [ ] **Step 5: Écrire le client, la route, le contrôle et la saisie** : la route (`getCurrentUser()` en tête) relaie `request.body` sans le lire en mémoire ; `ChatPrompt` gagne `attachments` et `onAttach` : bouton « Joindre un fichier » (`Paperclip`), fichiers en `Attachment` `sm` dans l'addon `block-start` (« Retirer <nom> »), états `uploading`, `done`, `error` avec la raison ; envoi désactivé pendant un dépôt ; `AssistantPanel` passe les pièces terminées à `sendAssistantMessage`

- [ ] **Step 6: `docs/DESIGN.md`** par `Skill[design-doc]` : `Attachment` rangé dans sa famille (pièce jointe d'un message : `sm` dans la saisie, états, « Retirer »)

- [ ] **Step 7: Lancer les tests, ils doivent passer**

Run: `just test-unit && just test-integration && pnpm typecheck && just lint`
Expected: PASS, vert

- [ ] **Step 8: Vérifier au rendu** : scénario 11 du spec ; pièce en envoi, terminée et en erreur, clair et sombre ; fichier retiré avant l'envoi

- [ ] **Step 9: Commit**

```bash
git add src/server/agent-os src/app/admin src/lib/assistant src/lib/schemas/assistant.ts src/server/actions src/components docs/DESIGN.md
git commit -m "feat(assistant): attach files to an assistant message"
```

### Task 13: Repli de la dictée (après `POST /transcriptions` d'agent-os v1.3.0 en production)

**Files:**
- Create: `src/lib/assistant/transcription.ts`, `src/lib/assistant/fetch-failure.ts`, `src/lib/schemas/content-length.ts`, `src/app/admin/(protected)/api/transcriptions/route.ts`, `route.test.ts`, `src/components/features/admin/agents/use-recorded-dictation.ts`
- Modify: `src/server/agent-os/openapi.json`, `src/server/agent-os/client.ts`, `client.integration.test.ts`, `src/components/features/admin/agents/use-dictation.ts`, `ChatPrompt.tsx`, `src/components/features/admin/assistant/use-prompt-attachments.ts`, `src/app/admin/(protected)/api/attachments/route.ts`, `docs/VERSIONS.md`, `docs/PRODUCTION.md`, `docs/DESIGN.md`, `docs/registre-traitements.md`, `.claude/skills/verify/SKILL.md`, `next.config.ts`

**Interfaces:**
- Consumes : `POST /transcriptions` d'`agent-os` (corps brut `audio/webm`, 2 Mio au plus, 200 `TranscriptionOut { text }`, 503 `transcription_unavailable`, 502 `transcription_failed`, 413, 415, réponse jusqu'à 75 s)
- Produces : `transcribeAudio(body, size)` ; `POST /admin/api/transcriptions` → `{ ok: true, text } | { ok: false, failure: "unavailable" | "failed" }` ; `useDictation` rend `{ state, toggle, cancel }`, `state` gagne `transcribing`

- [x] **Step 1: Vérifier le prérequis** : v1.3.0 d'`agent-os` en production (message de sa session, 2026-12-01)
- [x] **Step 2: Rafraîchir la copie du contrat** hors ligne (`docs/VERSIONS.md`), puis `pnpm generate:agent-os`
- [x] **Step 3: Écrire les tests de la route et du client**, puis la route, `transcribeAudio` et le repli `useRecordedDictation` branché derrière la sonde de la dictée sur l'appareil
- [x] **Step 4: Porter au registre** le relais de l'audio vers OpenRouter puis Mistral (Traitement 7), les événements au journal (`docs/PRODUCTION.md`)
- [ ] **Step 5: Commit**

```bash
git add <fichiers de la tâche>
git commit -m "feat(assistant): repli de la dictée par enregistrement transcrit par agent-os"
```
