# Client de l'API interne d'agent-os Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Donner à l'app un client typé de l'API interne d'agent-os et un relais SSE authentifié vers le navigateur.

**Architecture:** Une copie versionnée du contrat OpenAPI d'`agent-os` génère au `postinstall` les types et les schémas Zod des routes (`src/generated/agent-os/`). Un client serveur (`src/server/agent-os/`) appelle ces routes en `fetch` avec le jeton de service, valide chaque réponse et rend un `DomainResult` aux erreurs typées ; un lecteur découpe le flux SSE d'un run. Le relais `/admin/api/runs/[id]/events`, gardé par la session admin, traduit ce flux vers le format d'événements du portfolio (`src/lib/agent-os/run-events.ts`), partagé avec le navigateur.

**Tech Stack:** Next.js 16 App Router (route handler, `connection()`), TypeScript strict, Zod 4, `@hey-api/openapi-ts` et son plugin Zod, `eventsource-parser`, Pino, Vitest (projets `unit`, `server`, `integration`), Docker Compose.

**Spec:** `docs/superpowers/specs/agents-internes/04-client-agent-os-design.md`

## Global Constraints

- Variables serveur obligatoires : `AGENT_OS_URL` (`z.url()`) et `AGENT_OS_SERVICE_TOKEN` (`z.string().min(32)`), jamais en `NEXT_PUBLIC_`, déclarées dans `src/env.ts` (bloc `server` et `runtimeEnv`) et documentées dans `docs/PRODUCTION.md`
- Chaque appel porte `Authorization: Bearer <AGENT_OS_SERVICE_TOKEN>` et un délai (`AGENT_OS_TIMEOUT_MS = 10_000`), sauf l'ouverture du flux, bornée par le signal d'abandon
- Le client lit `env` à chaque appel, jamais au chargement du module : les tests remplacent l'URL par celle du faux `agent-os`
- Aucune fonction du client ne lève pour une réponse d'`agent-os` : tout refus, quota, 422, panne réseau ou corps hors schéma devient une `AgentOsError`
- Codes d'erreur et types d'événement inconnus de la copie du contrat : jamais une exception, un code `"unknown"` ou un événement ignoré et journalisé
- Identifiant d'événement SSE gardé en `string` de bout en bout (entier jusqu'à 2^63)
- Statuts actifs d'un run (contrat d'`agent-os`) : `queued`, `running`, `waiting` ; tout autre statut est terminé
- Journal : événements préfixés `agent_os:`, jamais le jeton, le texte d'un message, une réponse du propriétaire ni les arguments d'un outil
- Aucun faux contrat écrit à la main : `src/server/agent-os/openapi.json` vient toujours de `GET /openapi.json` de l'`agent-os` local
- Versions des dépendances vérifiées par `docs/tech-researcher` avant l'installation, installées par `pnpm add`, écrites dans `docs/VERSIONS.md`
- Tests : règle métier du projet seulement, AAA séparé par une ligne vide, noms en anglais au présent, helpers dans `src/testing/` ; les tests à faux serveur HTTP vivent dans le projet `integration` (base de test démarrée par `just db`, même si ces tests ne la lisent pas)
- Docs en français sans tiret cadratin, données fictives uniquement

## Review Focus

- **Flux amont coupé en plein run** (connexion réinitialisée, redémarrage d'`agent-os`) : le relais ferme sans `end`, journalise en `warn`, le navigateur reprend (Task 8)
- **`data` illisible dans un événement amont** (JSON cassé, champ manquant) : l'événement est sauté et journalisé, le flux continue (Task 7)
- **`Last-Event-ID` invalide envoyé par le navigateur** (non numérique, négatif, trop long) : ignoré au lieu d'être transmis, sinon `agent-os` répondrait 422 et le relais 502 (Task 8)
- **Relecture du run impossible à la fin du flux** (service injoignable juste après) : le relais ferme sans `end`, le navigateur reprendra plus tard (Task 8)
- **Quota sans fenêtre ni heure de reprise** (`window` et `resets_at` nuls) : reste une erreur `quota`, champs à `null`, jamais un corps illisible (Task 4)

---

### Task 1: Variables d'environnement et réseau Docker

**Files:**
- Modify: `src/env.ts` (bloc `server` après `ADMIN_EMAIL`, `runtimeEnv`)
- Modify: `.env.example`
- Modify: `compose.yaml` (service `nextjs`, bloc `networks` racine)

**Interfaces:**
- Produces: `env.AGENT_OS_URL: string`, `env.AGENT_OS_SERVICE_TOKEN: string`

- [ ] **Step 1: Déclarer les variables** dans `src/env.ts`

```ts
AGENT_OS_URL: z.url(),
AGENT_OS_SERVICE_TOKEN: z.string().min(32),
```

et leurs lignes `process.env["AGENT_OS_URL"]`, `process.env["AGENT_OS_SERVICE_TOKEN"]` dans `runtimeEnv`.

- [ ] **Step 2: Documenter les valeurs locales** dans `.env.example` : `AGENT_OS_URL=http://localhost:8010` (port de l'`api` d'`agent-os` en dev) et `AGENT_OS_SERVICE_TOKEN=` suivi d'un commentaire « le `SERVICE_TOKEN` de l'agent-os local, 32 caractères au moins »

- [ ] **Step 3: Rattacher le service au réseau d'agent-os** dans `compose.yaml`, sur le modèle de `docs/knowledges/dokploy.md` (§ réseau externe) : le service `nextjs` liste `default` et `dokploy-network` ; le bloc `networks` racine déclare `dokploy-network: { external: true }`. `compose.override.yaml` ne lance `nextjs` que sous le profil `validation` : y redéclarer `dokploy-network` non externe (`external: false`) pour que `just docker-up` fonctionne sans le réseau de Dokploy

- [ ] **Step 4: Vérifier la configuration**

Run: `pnpm typecheck && docker compose config --quiet && docker compose --profile validation config --quiet`
Expected: aucune erreur ; la sortie de `docker compose config` montre `nextjs` sur `default` et `dokploy-network`

- [ ] **Step 5: Commit**

```bash
git add src/env.ts .env.example compose.yaml compose.override.yaml
git commit -m "chore(agent-os): declare service variables and join the agent-os network"
```

### Task 2: Copie du contrat et génération des types

**Files:**
- Create: `src/server/agent-os/openapi.json`
- Create: `openapi-ts.config.ts`
- Modify: `package.json` (dépendances, script `generate:agent-os`, `postinstall`)
- Modify: `Justfile` (recette `agent-os-contract`, groupe `dev`)
- Modify: `Dockerfile` (stage `deps`)
- Modify: `docs/VERSIONS.md`
- Create: `docs/knowledges/hey-api-openapi-ts.md`

**Interfaces:**
- Produces: `src/generated/agent-os/types.gen.ts` et `src/generated/agent-os/zod.gen.ts` (noms par défaut du générateur, à confirmer au Step 6) : types `RunOut`, `RunCreate`, `RunPage`, `StopOut`, `AnswerIn`, `DecisionIn`, `FollowUpIn`, `MessageIn`, `ConversationRunOut`, `RunStatus`, `ErrorCode` et leurs schémas `zRunOut`, `zRunPage`, `zStopOut`, `zConversationRunOut`, `zRunStatus`, `zErrorCode`

- [ ] **Step 1: Vérifier les versions** par `Agent(subagent_type: "docs/tech-researcher")` pour `@hey-api/openapi-ts` (prise en charge d'OpenAPI 3.1 et du plugin Zod avec Zod 4, nom exact du plugin et des fichiers produits) et `eventsource-parser` (export `EventSourceParserStream`, compatibilité Node 26), type de recherche « version stable et breaking changes » ; garder les versions rendues, n'en inventer aucune

- [ ] **Step 2: Installer**

Run: `pnpm add -D -E @hey-api/openapi-ts@<version vérifiée> && pnpm add -E eventsource-parser@<version vérifiée>`
Expected: `package.json` et `pnpm-lock.yaml` à jour, versions exactes

- [ ] **Step 3: Écrire la recette** `agent-os-contract` dans `Justfile` (groupe `dev`, recette `[script]`) : `curl -fsS -H "Authorization: Bearer $AGENT_OS_SERVICE_TOKEN" "$AGENT_OS_URL/openapi.json"`, JSON réindenté sur deux espaces (par `node -e`) écrit dans `src/server/agent-os/openapi.json`, puis `pnpm generate:agent-os`. Commentaire de tête : prérequis, l'`agent-os` local lancé et configuré, son `SERVICE_TOKEN` dans l'environnement local

- [ ] **Step 4: Configurer la génération** dans `openapi-ts.config.ts` : entrée `src/server/agent-os/openapi.json`, sortie `src/generated/agent-os`, plugins des types et de Zod seuls (les appels HTTP restent ceux de `client.ts`) ; script `"generate:agent-os": "openapi-ts"` et `"postinstall": "prisma generate && pnpm generate:agent-os"` dans `package.json`

- [ ] **Step 5: Produire la première copie** : le propriétaire lance l'`agent-os` local (son `just dev`, port 8010), puis

Run: `just agent-os-contract`
Expected: `src/server/agent-os/openapi.json` non vide, `src/generated/agent-os/` produit. Si la génération refuse la description du flux (`itemSchema` sous `text/event-stream` de `/runs/{run_id}/events`) : la recette retire ce contenu de la copie avant la génération (filtre `node -e` sur ce seul chemin) et l'écrit dans son commentaire et dans la fiche de connaissance

- [ ] **Step 6: Relever les noms générés** dans `src/generated/agent-os/` et corriger le bloc Interfaces de cette tâche et des Tasks 3 à 8 s'ils diffèrent

- [ ] **Step 7: Générer dans l'image Docker** : le stage `deps` copie `openapi-ts.config.ts` et `src/server/agent-os/openapi.json` avant l'installation, comme `prisma.config.ts` ; le stage `builder` ramène déjà `src/generated/` depuis `deps`

Run: la recette « Image de production » de `.claude/skills/verify/SKILL.md` (build de l'image)
Expected: build vert, `src/generated/agent-os/zod.gen.ts` présent dans le stage `builder`, stage `deploy-prisma` vert (si `pnpm deploy --prod` rejoue le `postinstall` sans le générateur, n'appeler `generate:agent-os` que dans `deps` et le dire dans la fiche)

- [ ] **Step 8: Documenter** par `Skill[versions-doc]` (lignes de `@hey-api/openapi-ts` et `eventsource-parser` dans `docs/VERSIONS.md`) et `Skill[knowledge-doc]` (fiche `docs/knowledges/hey-api-openapi-ts.md` : configuration, fichiers produits, rafraîchissement du contrat, contournement éventuel du flux)

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 9: Commit**

```bash
git add src/server/agent-os/openapi.json openapi-ts.config.ts package.json pnpm-lock.yaml Justfile Dockerfile docs/VERSIONS.md docs/knowledges/hey-api-openapi-ts.md
git commit -m "chore(agent-os): version the agent-os contract and generate its types"
```

### Task 3: Format d'événements du portfolio

**Files:**
- Create: `src/lib/agent-os/run-events.ts`
- Test: `src/lib/agent-os/run-events.test.ts`

**Interfaces:**
- Consumes: `zRunStatus` (Task 2) ; `type AgentOsEvent` de `src/server/agent-os/events.ts` (Task 7), importé en `import type` seulement
- Produces:
  - `runEventSchema` (union Zod discriminée par `type`) et `type RunEvent = z.infer<typeof runEventSchema>` :
    - `{ type: "status"; status: RunStatus; failureReason: string | null; at: string }`
    - `{ type: "text"; text: string; at: string }`
    - `{ type: "question"; questions: { question: string; header: string; options: { label: string; description: string }[]; multiSelect: boolean }[]; at: string }`
    - `{ type: "approval"; approvalId: string; toolName: string; arguments: string; decisionReason: string | null; blockedPath: string | null; at: string }`
    - `{ type: "tool"; callId: string; name: string; phase: "started" | "finished"; isError: boolean | null; at: string }`
    - `{ type: "entity"; entity: string; id: string; action: "created" | "updated"; at: string }`
    - `{ type: "end" }`
  - `type RunQuestion` (un élément de `questions` d'un événement `question`), consommé par le `05`
  - `toRunEvent(event: AgentOsEvent): RunEvent | null` (`null` pour un `finding`)
  - `isActiveRunStatus(status: RunStatus): boolean` (`queued`, `running`, `waiting`)

La Task 7 définit `AgentOsEvent` : écrire d'abord son type (Task 7, Step 1) si l'ordre d'exécution l'impose, ou réaliser les Tasks 3 et 7 dans l'ordre 7 puis 3.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
describe("toRunEvent", () => {
  it("translates a question into the portfolio format", () => {
    const event = { kind: "question", questions: [{ question: "Quelle société ?", header: "Société", options: [{ label: "Acme", description: "Paris" }], multi_select: false }], at: "2026-11-27T10:00:00Z" } as const

    const translated = toRunEvent(event)

    expect(translated).toEqual({ type: "question", questions: [{ question: "Quelle société ?", header: "Société", options: [{ label: "Acme", description: "Paris" }], multiSelect: false }], at: "2026-11-27T10:00:00Z" })
  })

  it("drops a finding", () => {
    const event = { kind: "finding", id: "f-1", severity: "low", category: "docs", title: "Typo", path: null, line: null, at: "2026-11-27T10:00:00Z" } as const

    const translated = toRunEvent(event)

    expect(translated).toBeNull()
  })
})
```

Un `it` par autre type (`status` avec `failure_reason` nul, `text`, `approval` avec `arguments` en texte, `tool` avec `is_error` nul, `entity`) : chaque champ renommé en camelCase, `at` gardé. Un `it.each` sur `isActiveRunStatus` : vrai pour `queued`, `running`, `waiting`, faux pour `done`, `failed`, `interrupted`.

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project unit src/lib/agent-os/run-events.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire `runEventSchema`, `toRunEvent`, `isActiveRunStatus`** dans `src/lib/agent-os/run-events.ts` (sans `server-only` : le navigateur du `05` l'importe) ; `switch` exhaustif sur `event.kind` (`assertNever`)

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project unit src/lib/agent-os/run-events.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent-os/run-events.ts src/lib/agent-os/run-events.test.ts
git commit -m "feat(agent-os): add the portfolio run event format"
```

### Task 4: Erreurs typées

**Files:**
- Create: `src/server/agent-os/errors.ts`
- Test: `src/server/agent-os/errors.test.ts`

**Interfaces:**
- Consumes: `zErrorCode`, `type ErrorCode` (Task 2)
- Produces:
  - `type AgentOsError =`
    - `{ code: "rejected"; status: number; reason: ErrorCode | "unknown"; requestId: string | null }`
    - `{ code: "quota"; window: string | null; resetsAt: Date | null }`
    - `{ code: "invalid_request"; issues: readonly { loc: readonly (string | number)[]; msg: string; type: string }[] }`
    - `{ code: "unreachable" }`
    - `{ code: "unexpected_response"; status: number }`
  - `type AgentOsResult<T> = DomainResult<T, AgentOsError>`
  - `readErrorResponse(status: number, body: unknown): AgentOsError` (pure : schéma Zod écrit ici, `code` lu en `string` puis rapproché de `zErrorCode.options`)

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
describe("readErrorResponse", () => {
  it("keeps an error code unknown to the contract copy", () => {
    const error = readErrorResponse(409, { code: "future_code", request_id: "req-1" })

    expect(error).toEqual({ code: "rejected", status: 409, reason: "unknown", requestId: "req-1" })
  })

  it("reads a quota refusal without window nor reset time", () => {
    const error = readErrorResponse(429, { code: "quota_guard", window: null, resets_at: null, request_id: null })

    expect(error).toEqual({ code: "quota", window: null, resetsAt: null })
  })
})
```

Autres `it` : `run_not_found` en 404 rendu `rejected` à raison connue ; 429 avec `window: "five_hour"` et `resets_at` ISO rendu `resetsAt` en `Date` ; 422 `{ detail: [{ type: "missing", loc: ["body", "request"], msg: "Field required" }] }` rendu `invalid_request` ; corps `"<html>"` en 502 rendu `unexpected_response` au statut 502.

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project server src/server/agent-os/errors.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire `readErrorResponse` et les types** dans `src/server/agent-os/errors.ts` (`import "server-only"`)

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project server src/server/agent-os/errors.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/agent-os/errors.ts src/server/agent-os/errors.test.ts
git commit -m "feat(agent-os): type the agent-os error responses"
```

### Task 5: Faux agent-os

**Files:**
- Create: `src/testing/agent-os.ts`

**Interfaces:**
- Produces:
  - `startFakeAgentOs(): Promise<FakeAgentOs>` : serveur `node:http` sur `127.0.0.1`, port 0
  - `interface FakeAgentOs { url: string; token: string; reply(method: "GET" | "POST", path: string, response: { status: number; body: unknown }): void; script(runId: string, events: readonly FakeEvent[], end: "close" | "hang"): void; requests: readonly RecordedRequest[]; close(): Promise<void> }`
  - `type FakeEvent = { id: string; kind: string; data: unknown } | { comment: string }`
  - `interface RecordedRequest { method: string; path: string; authorization: string | undefined; lastEventId: string | undefined; body: unknown }`
  - `FAKE_TOKEN` : 32 caractères fictifs
  - Comportement : toute requête sans `Authorization: Bearer <FAKE_TOKEN>` reçoit 401 `{ code: "unauthorized", request_id: null }` ; une route non programmée reçoit 404 `{ code: "not_found", request_id: null }` ; `GET /runs/{id}/events` sert les événements scriptés d'identifiant strictement supérieur au `Last-Event-ID` reçu, écrits `event: <kind>`, `data: <json>`, `id: <id>`, un `{ comment }` écrit `: <comment>`, puis ferme (`close`) ou garde la connexion ouverte jusqu'à sa coupure par le client (`hang`)

- [ ] **Step 1: Écrire le faux** dans `src/testing/agent-os.ts`, sans dépendance nouvelle ; chaque requête enregistrée dans `requests` dans l'ordre d'arrivée

- [ ] **Step 2: Vérifier le typage**

Run: `pnpm typecheck`
Expected: vert (le faux s'éprouve par les tests des Tasks 6 à 8)

- [ ] **Step 3: Commit**

```bash
git add src/testing/agent-os.ts
git commit -m "test(agent-os): add an in-memory fake agent-os"
```

### Task 6: Client des runs, des conversations et de la santé

**Files:**
- Create: `src/server/agent-os/client.ts`
- Test: `src/server/agent-os/client.integration.test.ts`

**Interfaces:**
- Consumes: types et schémas générés (Task 2), `readErrorResponse`, `AgentOsResult` (Task 4), `startFakeAgentOs`, `FAKE_TOKEN` (Task 5)
- Produces (toutes `async`, `import "server-only"`) :
  - `createRun(request: RunCreate["request"], idempotencyKey: string): Promise<AgentOsResult<{ run: RunOut; created: boolean }>>` (201 vaut `created: true`, 200 un rejeu)
  - `getRun(runId: string): Promise<AgentOsResult<RunOut>>`
  - `listRuns(page: { limit?: number; before?: string }): Promise<AgentOsResult<RunPage>>`
  - `stopRun(runId: string): Promise<AgentOsResult<StopOut>>`
  - `answerRun(runId: string, answers: AnswerIn["answers"]): Promise<AgentOsResult<RunOut>>`
  - `decideRun(runId: string, approvalId: string, decision: DecisionIn["decision"]): Promise<AgentOsResult<RunOut>>`
  - `retryRun(runId: string): Promise<AgentOsResult<RunOut>>`
  - `sendRunMessage(runId: string, message: string, idempotencyKey: string): Promise<AgentOsResult<RunOut>>`
  - `startConversation(input: MessageIn): Promise<AgentOsResult<ConversationRunOut>>`
  - `sendConversationMessage(conversationId: string, input: MessageIn): Promise<AgentOsResult<ConversationRunOut>>`
  - `getHealth(): Promise<AgentOsResult<{ up: boolean; stopped: readonly string[] }>>` (503 `{ status: "down", stopped }` rendu `up: false`, jamais une erreur)
  - `agentOsFetch(path: string, init: RequestInit): Promise<Response | null>` (interne, exporté pour la Task 7 : URL et jeton lus dans `env` à l'appel, `null` sur erreur réseau)

- [ ] **Step 1: Écrire les tests qui échouent** : `env` remplacé par un objet mutable, renseigné une fois le faux démarré

```ts
const config = vi.hoisted(() => ({ AGENT_OS_URL: "", AGENT_OS_SERVICE_TOKEN: "" }))
vi.mock("@/env", () => ({ env: config }))

let fake: FakeAgentOs
beforeAll(async () => {
  fake = await startFakeAgentOs()
  config.AGENT_OS_URL = fake.url
  config.AGENT_OS_SERVICE_TOKEN = FAKE_TOKEN
})
afterAll(() => fake.close())

describe("createRun", () => {
  it("tells a replayed idempotency key from a new run", async () => {
    fake.reply("POST", "/runs", { status: 200, body: runOut({ status: "queued" }) })

    const result = await createRun({ type: "enrich_company", company_id: "c-1" }, "key-1")

    expect(result).toEqual({ ok: true, value: { run: expect.objectContaining({ status: "queued" }), created: false } })
    expect(fake.requests.at(-1)).toMatchObject({ authorization: `Bearer ${FAKE_TOKEN}`, body: { idempotency_key: "key-1" } })
  })
})
```

`runOut(overrides)` : fabrique locale au fichier de test, un `RunOut` complet aux valeurs fictives. La forme exacte de `request` pour `enrich_company` se lit dans la copie du contrat (Task 2). Autres `it` :
- jeton refusé : `config.AGENT_OS_SERVICE_TOKEN` faux, `getRun` rend `{ code: "rejected", status: 401, reason: "unauthorized" }`
- `getRun` rend 404 `run_not_found`, puis un 409 au code absent du contrat, puis un 429 avec heure de reprise (scénario 2)
- `stopRun` rend `outcome: "interrupted"` puis `"already_finished"`
- `answerRun` envoie `{ answers: { "Quelle société ?": { kind: "choice", labels: ["Acme"] } } }` ; `decideRun` envoie `{ approval_id, decision: "deny" }`
- `startConversation` puis `sendConversationMessage` sur le `conversation_id` rendu
- réponse 200 hors schéma rendue `unexpected_response`
- `config.AGENT_OS_URL` vers un port fermé : `getRun` rend `unreachable`
- `getHealth` sur 503 rend `{ up: false, stopped: ["telegram"] }`

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project integration src/server/agent-os/client.integration.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire le client** dans `src/server/agent-os/client.ts` : `agentOsFetch` pose `Authorization`, `Content-Type: application/json` pour un corps, `signal: AbortSignal.timeout(AGENT_OS_TIMEOUT_MS)` sauf signal fourni ; chaque fonction valide la réponse par son schéma généré (`safeParse`), un échec rendant `unexpected_response`, et passe un statut non attendu à `readErrorResponse`

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project integration src/server/agent-os/client.integration.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/agent-os/client.ts src/server/agent-os/client.integration.test.ts
git commit -m "feat(agent-os): add the typed agent-os client"
```

### Task 7: Lecteur du flux d'un run

**Files:**
- Create: `src/server/agent-os/events.ts`
- Test: `src/server/agent-os/events.integration.test.ts`

**Interfaces:**
- Consumes: `agentOsFetch` (Task 6), `readErrorResponse`, `AgentOsResult` (Task 4)
- Produces:
  - `agentOsEventSchema` (union Zod discriminée par `kind`, écrite ici d'après `src/agent_os/wire/events.py` : `status`, `text`, `question`, `approval`, `finding`, `tool`, `entity`, champs snake_case, `failure_reason` en `string | null`) et `type AgentOsEvent = z.infer<typeof agentOsEventSchema>`
  - `openRunEvents(runId: string, options: { lastEventId?: string; signal: AbortSignal }): Promise<AgentOsResult<AsyncIterable<{ id: string; event: AgentOsEvent }>>>` : statut non 200 rendu par `readErrorResponse` avant tout flux, panne réseau rendue `unreachable`

- [ ] **Step 1: Écrire les tests qui échouent** (même remplacement d'`env` que la Task 6)

```ts
describe("openRunEvents", () => {
  it("resumes after the given event id", async () => {
    fake.script("run-1", fiveEvents, "close")

    const opened = await openRunEvents("run-1", { lastEventId: "3", signal: new AbortController().signal })
    const ids = opened.ok ? (await Array.fromAsync(opened.value)).map(({ id }) => id) : []

    expect(ids).toEqual(["4", "5"])
    expect(fake.requests.at(-1)?.lastEventId).toBe("3")
  })
})
```

`fiveEvents` : cinq événements fictifs (`status` running, `tool` started, `text`, `tool` finished, `status` done), identifiants `"1"` à `"5"`. Autres `it` :
- sans `lastEventId`, les cinq événements, aucun en-tête `Last-Event-ID` envoyé
- un `{ comment: "ping" }`, un événement de `kind` `image` et un `data` JSON cassé au milieu : seuls les événements valides sortent, le `kind` inconnu et le `data` cassé journalisés en `warn` (`agent_os:event_skipped`, sans le `data`)
- run inconnu : 404 `run_not_found` rendu avant tout flux
- `end: "hang"` puis `abort()` du signal après le premier événement : l'itération se termine sans erreur

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project integration src/server/agent-os/events.integration.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire le lecteur** dans `src/server/agent-os/events.ts` : `agentOsFetch` avec `Accept: text/event-stream`, `Last-Event-ID` si fourni et le signal du client ; corps passé par `TextDecoderStream` puis `EventSourceParserStream` d'`eventsource-parser` (commentaires ignorés par le parseur) ; chaque message lu par `JSON.parse` puis `agentOsEventSchema.safeParse`, un échec journalisé et sauté ; l'itération s'arrête à la fin du corps ou sur le signal

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project integration src/server/agent-os/events.integration.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/agent-os/events.ts src/server/agent-os/events.integration.test.ts
git commit -m "feat(agent-os): read the run event stream with resumption"
```

### Task 8: Relais du flux sous session admin

**Files:**
- Create: `src/app/admin/(protected)/api/runs/[id]/events/route.ts`
- Test: `src/app/admin/(protected)/api/runs/[id]/events/route.integration.test.ts`

**Interfaces:**
- Consumes: `getCurrentUser` (`src/lib/get-current-user.ts`), `openRunEvents` (Task 7), `getRun` (Task 6), `toRunEvent`, `isActiveRunStatus`, `type RunEvent` (Task 3), `logger` (`src/lib/logger.ts`)
- Produces: `GET(request: Request, context: RouteContext<"/admin/api/runs/[id]/events">): Promise<Response>`, flux `text/event-stream; charset=utf-8` d'événements `RunEvent` : `event: <type>`, `data: <json>`, `id: <identifiant amont>` (sans `id` pour `end`)

- [ ] **Step 1: Écrire les tests qui échouent** : `getCurrentUser` mocké, `env` remplacé, logger espionné comme dans `src/app/api/mcp/[domain]/route.integration.test.ts`

```ts
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))

describe("GET /admin/api/runs/[id]/events", () => {
  it("never calls agent-os when the guard refuses the session", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))
    const before = fake.requests.length

    const response = GET(new Request(`http://localhost/admin/api/runs/${RUN_ID}/events`), contextFor(RUN_ID))

    await expect(response).rejects.toThrow("unauthorized")
    expect(fake.requests.length).toBe(before)
  })

  it("ends with an end event once the run is finished", async () => {
    fake.script(RUN_ID, fiveEvents, "close")
    fake.reply("GET", `/runs/${RUN_ID}`, { status: 200, body: runOut({ id: RUN_ID, status: "done" }) })

    const response = await GET(new Request(`http://localhost/admin/api/runs/${RUN_ID}/events`), contextFor(RUN_ID))
    const text = await response.text()

    expect(response.headers.get("content-type")).toContain("text/event-stream")
    expect(text).toContain("event: tool\n")
    expect(text).toContain("id: 5\n")
    expect(text.trimEnd().endsWith("event: end\ndata: {}")).toBe(true)
  })
})
```

`RUN_ID` : un UUID fictif ; `contextFor(id)` rend `{ params: Promise.resolve({ id }) }`. Le 401 lui-même vient de `unauthorized()` traduit par Next, plomberie du framework : le test prouve l'absence d'appel amont. Autres `it` :
- run encore actif à la fin du flux amont (`status: "waiting"`) : aucune ligne `event: end`
- relecture du run en échec (route non programmée, 404) : aucune ligne `event: end`
- `Last-Event-ID: 3` transmis à `agent-os` ; `Last-Event-ID: abc` non transmis
- run inconnu en amont : 404 ; `config.AGENT_OS_URL` vers un port fermé : 502 et `logger.error` avec `event: "agent_os:relay_unavailable"`, sans le jeton dans les arguments du log
- identifiant de run qui n'est pas un UUID : 404 sans appel amont
- flux `hang` puis `abort()` du `request.signal` : la requête amont se ferme (la connexion du faux est terminée)
- un `finding` scripté n'apparaît pas dans la sortie

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project integration "src/app/admin/(protected)/api/runs/[id]/events/route.integration.test.ts"`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire la route** : `await getCurrentUser()` en tête, `await connection()`, `await context.params`, identifiant validé par `z.uuid()` (404 sinon) ; `Last-Event-ID` gardé seulement s'il correspond à `^\d{1,19}$` ; `openRunEvents` : `rejected` 404 rendu 404, tout autre échec rendu 502 et journalisé ; `ReadableStream` dont `start()` lance la boucle sans l'attendre (`.claude/rules/nextjs/api-routes.md`) : chaque événement traduit par `toRunEvent`, `null` sauté ; à la fin du flux amont, `getRun` puis `end` si `isActiveRunStatus` est faux ; un commentaire `: ping` toutes les 15 secondes tant que le flux est ouvert (le lecteur ne rend pas ceux d'`agent-os`) ; `request.signal` passé à `openRunEvents` ; en-têtes `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache`, `X-Accel-Buffering: no` ; une erreur en cours de flux journalisée en `warn` (`agent_os:relay_interrupted`) puis fermeture sans `end`

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project integration "src/app/admin/(protected)/api/runs/[id]/events/route.integration.test.ts"`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add "src/app/admin/(protected)/api/runs/[id]/events"
git commit -m "feat(agent-os): relay a run event stream to the admin"
```

### Task 9: Documentation d'exploitation et d'architecture

**Files:**
- Modify: `docs/PRODUCTION.md`
- Modify: `docs/ARCHITECTURE.md` (§ Backend > Services Externes)

**Interfaces:**
- Consumes: variables (Task 1), recette et génération (Task 2), relais (Task 8)

- [ ] **Step 1: `docs/PRODUCTION.md`** par `Skill[production-doc]` : `AGENT_OS_URL` (hôte du service `api` d'`agent-os` sur `dokploy-network`, relevé au déploiement) et `AGENT_OS_SERVICE_TOKEN` (le `SERVICE_TOKEN` d'`agent-os`) dans le tableau des variables ; rotation du jeton (posé des deux côtés, puis redéploiement des deux) ; rattachement de `nextjs` à `dokploy-network` ; réglage du middleware de compression de Traefik du VPS : `text/event-stream` dans ses types exclus, sans quoi le relais arrive par paquets ; rafraîchissement du contrat par `just agent-os-contract` à chaque PR de contrat d'`agent-os`

- [ ] **Step 2: `docs/ARCHITECTURE.md`** par `Skill[architecture-doc]` : une ligne pour le client d'`agent-os` (copie versionnée du contrat, types générés, relais traduit vers le format du portfolio), renvoi à l'ADR-019 et à l'ADR-027, sans recopier le spec

- [ ] **Step 3: Vérifier**

Run: `grep -n "AGENT_OS_URL\|AGENT_OS_SERVICE_TOKEN\|event-stream" docs/PRODUCTION.md && grep -c "—" docs/PRODUCTION.md docs/ARCHITECTURE.md`
Expected: les variables et le réglage présents ; aucun tiret cadratin ajouté

- [ ] **Step 4: Commit**

```bash
git add docs/PRODUCTION.md docs/ARCHITECTURE.md
git commit -m "docs(agent-os): document the agent-os client and its operation"
```

### Task 10: Quality gate et run réel

**Files:** aucun

- [ ] **Step 1: Quality gate**

Run: `just lint && just typecheck && just test-unit && just test-integration`
Expected: vert, couverture de `src/server/agent-os/` et `src/lib/agent-os/` au seuil du projet

- [ ] **Step 2: Run réel en production** (après déploiement, variables posées dans Dokploy, réglage de Traefik appliqué par le propriétaire) : depuis une session admin, lancer un run d'`agent-os` puis ouvrir `/admin/api/runs/<id>/events` dans le navigateur. Expected : événements affichés au fil de l'eau, `event: end` à la fin

- [ ] **Step 3: Refus sans session**

Run: `curl -s -o /dev/null -w "%{http_code}" https://<domaine>/admin/api/runs/<id>/events` puis la même commande avec `-H "Cookie: better-auth.session_token=forged.value"`
Expected: `307` sans cookie, `401` avec le cookie forgé
