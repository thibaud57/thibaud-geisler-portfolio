# Lancement et fil d'un job Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lancer un job d'enrichissement depuis une fiche entreprise, suivre son run par un badge et le piloter dans son fil.

**Architecture:** Le portfolio garde la référence de chaque run qu'il lance (`CrmJobRun`), `agent-os` reste la source de son état, lu en direct par le client du `04`. Des Server Actions lancent, répondent, décident, arrêtent et demandent une suite ; le fil, monté une fois dans le shell admin, lit le relais SSE du `04` et réduit ses événements en contenu par une fonction pure (`thread.ts`). La vue détail et la liste des entreprises portent le bouton, la ligne et la colonne Run, fidèles à la maquette (version 14).

**Tech Stack:** Next.js 16 App Router (Server Actions, Server Components), React 19, TypeScript strict, Prisma 7, Zod 4, shadcn/ui (`radix-nova`, primitives de chat sur `@shadcn/react`), `react-markdown`, `remark-gfm`, `remend`, Web Speech API, Vitest (projets `unit`, `server`, `integration`).

**Spec:** `docs/superpowers/specs/agents-internes/05-jobs-fil-de-run-design.md`

## Global Constraints

- Interfaces du `04` consommées telles quelles (`docs/superpowers/plans/agents-internes/04-client-agent-os.md`) : `createRun`, `getRun`, `stopRun`, `answerRun`, `decideRun`, `sendRunMessage` (`src/server/agent-os/client.ts`), `AgentOsError`, `AgentOsResult` (`src/server/agent-os/errors.ts`), `runEventSchema`, `RunEvent`, `isActiveRunStatus` (`src/lib/agent-os/run-events.ts`), relais `/admin/api/runs/[id]/events`
- Requête du job : `{ type: "enrich_company", company_id: <id de l'entreprise> }`, forme confirmée dans la copie du contrat
- Libellés d'état : `queued` En file, `running` En cours, `waiting` En attente, `done` Terminé, `failed` Échec, `interrupted` Interrompu ; glyphes et tokens de `docs/DESIGN.md` § Icônes (le token colore le glyphe seul)
- Proposition d'écriture : question d'en-tête `Proposition` aux deux options `Accepter` et `Refuser` (ADR-027) ; toute autre question est un `Questionnaire`
- Chaque Server Action : `await getCurrentUser()` en première ligne, hors de `createActionLogger` ; aucune n'écrit de `CrmJobRun` sans run créé par `agent-os`
- Messages d'erreur rendus à l'admin en français, apostrophe droite (`.claude/rules/shadcn-ui/admin-textes.md`) : quota « Quota atteint, reprise possible le <date et heure> » (`formatShortDateTime`), service injoignable « agent-os ne répond pas, réessayez plus tard », run déjà actif « Un run est déjà en cours pour cette fiche », conflit « Le run a changé entre-temps, le fil se recharge »
- Journal : `agent_job:launched`, `agent_job:launch_failed`, `agent_job:answered`, `agent_job:decided`, `agent_job:stopped`, `agent_job:followed_up`, avec le job et l'identifiant du run, jamais le texte d'une réponse
- Fil d'un job : saisie sans trombone ; Entrée envoie, Maj+Entrée passe à la ligne
- Dictée : `SpeechRecognition` en `fr-FR` avec `processLocally = true`, jamais d'audio vers un serveur ; indisponible, micro désactivé avec une infobulle
- Aucune valeur visuelle en dur : tokens et échelles de `docs/DESIGN.md`, composants du design system (`.claude/rules/design/claude-design.md`)
- Tests : règle métier du projet seulement, aucun test de composant, AAA séparé par une ligne vide, noms en anglais au présent, helpers dans `src/testing/`
- Docs en français sans tiret cadratin, données fictives uniquement

## Review Focus

- **Double clic sur « Enrichir »** : le bouton se désactive pendant l'action, et l'action refuse un lancement quand le dernier run de la fiche est actif (Tasks 4 et 10)
- **Proposition sans ligne d'écriture ou aux options dans l'autre ordre** (`Refuser` puis `Accepter`) : reste une carte, titre seul s'il n'y a pas de ligne (Task 3)
- **Run parent purgé dans une chaîne de suites** : la chaîne commence au plus ancien run encore lisible, sans erreur (Task 4)
- **Attente d'un accord d'outil** (`waiting` sans question) : saisie fermée, seule la carte répond (Task 3)
- **Session expirée pendant le fil** : `EventSource` qui échoue trois fois de suite s'arrête et le fil propose de recharger, sans boucle de reconnexion (Task 9)

---

### Task 1: Dernier run d'une fiche

**Files:**
- Modify: `prisma/schema.prisma` (enum `CrmJob`, modèle `CrmJobRun`, relations `Company.jobRuns`, `Person.jobRuns`)
- Create: `prisma/migrations/<horodatage>_crm_job_runs/migration.sql`
- Create: `src/server/crm/job-runs.ts`
- Test: `src/server/crm/job-runs.integration.test.ts`

**Interfaces:**
- Produces:
  - `enum CrmJob { SOURCE_LEADS ADD_LEAD ENRICH_COMPANY QUALIFY_LEAD PREFILL_LEGAL_ENTITY DAILY_REVIEW WEEKLY_REVIEW }` (`@@schema("freelance")`)
  - `model CrmJobRun { id String @id @default(uuid(7)); runId String @unique; job CrmJob; companyId String?; personId String?; createdAt DateTime @default(now()) @db.Timestamptz }`, relations `onDelete: Cascade`, index `@@index([job, companyId, createdAt])`
  - `type JobRunTarget = { kind: "company"; companyId: CompanyId } | { kind: "person"; personId: PersonId } | { kind: "page" }`
  - `recordJobRun(input: { runId: string; job: CrmJob; target: JobRunTarget }): Promise<void>`
  - `latestCompanyRunIds(job: CrmJob): Promise<ReadonlyMap<CompanyId, string>>` (identifiant d'entreprise vers l'identifiant de run d'`agent-os`, le plus récent)
  - `latestRunIdOf(job: CrmJob, target: JobRunTarget): Promise<string | null>`
  - `jobRunOf(runId: string): Promise<{ job: CrmJob; target: JobRunTarget } | null>`

- [ ] **Step 1: Écrire les tests qui échouent** (`resetDatabase`, `seedCompany` de `src/testing/prisma.ts`)

```ts
describe("latestRunIdOf", () => {
  it("returns the most recent run of a company for a job", async () => {
    const company = await seedCompany()
    const target = { kind: "company", companyId: companyIdOf(company) } as const
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    await recordJobRun({ runId: "run-2", job: "ENRICH_COMPANY", target })

    const latest = await latestRunIdOf("ENRICH_COMPANY", target)

    expect(latest).toBe("run-2")
  })
})
```

Autres `it` : un run d'un autre job ne compte pas ; `latestCompanyRunIds` rend une entrée par entreprise, la plus récente ; `jobRunOf` rend job et cible d'un run, `null` pour un identifiant inconnu ; la suppression de l'entreprise emporte ses runs.

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project integration src/server/crm/job-runs.integration.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire le modèle et migrer**

Run: `just db-migrate crm_job_runs`
Expected: migration créée et appliquée, client Prisma régénéré

- [ ] **Step 4: Écrire `src/server/crm/job-runs.ts`** (`import "server-only"`) : `recordJobRun` crée la ligne ; `latestRunIdOf` et `latestCompanyRunIds` lisent par `createdAt` décroissant (`distinct: ["companyId"]` pour la seconde)

- [ ] **Step 5: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project integration src/server/crm/job-runs.integration.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/server/crm/job-runs.ts src/server/crm/job-runs.integration.test.ts
git commit -m "feat(agent-jobs): keep the latest run of each record"
```

### Task 2: Libellés d'état, raisons d'échec et étapes d'outils

**Files:**
- Create: `src/lib/agent-jobs/run-display.ts`, `src/lib/agent-jobs/tool-labels.ts`
- Test: `src/lib/agent-jobs/run-display.test.ts`, `src/lib/agent-jobs/tool-labels.test.ts`

**Interfaces:**
- Consumes: `type RunStatus` (généré, `04`)
- Produces:
  - `RUN_STATUS_LABELS: Record<RunStatus, string>`, `RUN_STATUS_ICONS: Record<RunStatus, IconComponent>` (`Clock`, `LoaderCircle`, `CirclePause`, `CircleCheck`, `CircleX`, `OctagonX`), `RUN_STATUS_TONES: Record<RunStatus, string>` (classes de token : `text-muted-foreground`, `text-warning`, `text-info`, `text-success`, `text-destructive`, `text-muted-foreground`)
  - `failureText(reason: string | null, resetsAt: Date | null): string`
  - `toolLabel(name: string): string`

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
describe("failureText", () => {
  it("gives the reset time of an exhausted quota", () => {
    const text = failureText("quota_exhausted", new Date("2026-11-27T13:30:00Z"))

    expect(text).toBe(`quota atteint, reprise possible le ${formatShortDateTime(new Date("2026-11-27T13:30:00Z"))}`)
  })

  it("falls back to a generic text for an unknown reason", () => {
    const text = failureText("new_reason", null)

    expect(text).toBe("erreur de la session")
  })
})

describe("toolLabel", () => {
  it.each([
    ["mcp__crm__crm_search", "Recherche dans le CRM"],
    ["mcp__crm__crm_fetch", "Lecture d'une fiche"],
    ["mcp__crm__crm_update", "Écriture dans le CRM"],
    ["mcp__jina__search_web", "Recherche web"],
    ["mcp__jina__read_url", "Lecture d'une page"],
    ["SomeNewTool", "SomeNewTool"],
  ])("labels %s", (name, label) => {
    const result = toolLabel(name)

    expect(result).toBe(label)
  })
})
```

Autres cas : `RUN_STATUS_LABELS` pour les six statuts ; `crm_create` et `crm_update` donnent « Écriture dans le CRM », `crm_query` « Liste de fiches », `crm_fetch_company_logo` « Logo de l'entreprise », `WebSearch` « Recherche web », `WebFetch` « Lecture d'une page » ; `quota_exhausted` sans heure rend « quota atteint ».

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project unit src/lib/agent-jobs`
Expected: FAIL (modules absents)

- [ ] **Step 3: Écrire les deux modules** : tables `as const` ; `failureText` lit une table des raisons connues (`quota_exhausted` « quota atteint », `authentication_lost` « session Claude déconnectée », `worker_lost` « session perdue », `screened` « contenu web refusé par le criblage », `screening_unavailable` « criblage indisponible »), toute autre raison rendue « erreur de la session »

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project unit src/lib/agent-jobs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent-jobs
git commit -m "feat(agent-jobs): label run statuses, failure reasons and tool steps"
```

### Task 3: Réduction des événements en fil

**Files:**
- Create: `src/lib/agent-jobs/thread.ts`
- Test: `src/lib/agent-jobs/thread.test.ts`

**Interfaces:**
- Consumes: `type RunEvent` (`04`), `toolLabel`, `failureText` (Task 2)
- Produces:
  - `type ThreadEntry = { runId: string; event: RunEvent }`
  - `type Step = { callId: string; label: string; state: "running" | "done" | "error"; durationMs: number | null }`
  - `type ProposalOutcome = "Acceptée" | "Refusée" | "Remplacée"` ; `type ApprovalOutcome = "Autorisé" | "Refusé"`
  - `type ThreadItem =` `{ kind: "steps"; steps: readonly Step[] }` | `{ kind: "text"; markdown: string }` | `{ kind: "entity"; entity: string; id: string; action: "created" | "updated" }` | `{ kind: "proposal"; question: string; title: string; lines: readonly string[]; outcome: ProposalOutcome | null }` | `{ kind: "questionnaire"; questions: RunQuestion[] }` | `{ kind: "approval"; approvalId: string; toolName: string; arguments: string; reason: string | null; outcome: ApprovalOutcome | null }` | `{ kind: "status"; status: "queued" | "failed" | "interrupted"; text: string }` | `{ kind: "telegram" }` | `{ kind: "follow-up" }`
  - `type PendingInput = { kind: "none" } | { kind: "question"; question: string } | { kind: "questionnaire" } | { kind: "approval"; approvalId: string } | { kind: "follow-up" }`
  - `type Thread = { items: readonly ThreadItem[]; status: RunStatus | null; pending: PendingInput }`
  - `reduceThread(entries: readonly ThreadEntry[], context: { quotaResetsAt: Date | null }): Thread`
  - `parseProposal(question: RunQuestion): { title: string; lines: readonly string[] } | null`

Règles : outils consécutifs groupés dans un `steps`, état `running` au `started`, `done` ou `error` au `finished` avec la durée ; textes consécutifs joints dans un `text`, un autre élément en ouvre un nouveau ; changement de `runId` entre deux entrées : un `follow-up` ; `status` `queued`, `failed` (texte de `failureText`) ou `interrupted` : un `status` en fin de fil, retiré si un statut suivant le remplace ; `pending` : la dernière question ou le dernier accord quand le statut est `waiting` (une question seule : `question`, plusieurs : `questionnaire`, un accord : `approval`), `follow-up` quand le statut est `done`, `none` sinon ; `telegram` sous l'élément en attente.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
describe("reduceThread", () => {
  it("turns a two-option Proposition question into a proposal card", () => {
    const entries = [
      entry("run-1", { type: "status", status: "waiting", failureReason: null, at: AT }),
      entry("run-1", { type: "question", questions: [{ question: "Écrire la fiche d'Acme ?\n- Entreprise Acme : secteur, taille", header: "Proposition", options: [{ label: "Accepter", description: "" }, { label: "Refuser", description: "" }], multiSelect: false }], at: AT }),
    ]

    const thread = reduceThread(entries, { quotaResetsAt: null })

    expect(thread.items).toContainEqual({ kind: "proposal", question: "Écrire la fiche d'Acme ?\n- Entreprise Acme : secteur, taille", title: "Écrire la fiche d'Acme ?", lines: ["Entreprise Acme : secteur, taille"], outcome: null })
    expect(thread.pending).toEqual({ kind: "question", question: "Écrire la fiche d'Acme ?\n- Entreprise Acme : secteur, taille" })
  })
})
```

`entry(runId, event)` et `AT` : fabriques locales au fichier de test. Autres `it` :
- `tool` started puis finished deux secondes plus tard : une étape `done`, `durationMs: 2000`, libellée par `toolLabel` ; `isError: true` : `error`
- trois `text` consécutifs : un seul `text` joint ; un `tool` entre deux `text` : deux `text`
- options `Refuser` puis `Accepter` : carte ; question sans ligne `- ` : carte au titre seul ; en-tête `Proposition` à trois options : questionnaire
- deux questions dans un même événement : `questionnaire`, `pending.kind` `questionnaire`
- `approval` sous `waiting` : carte d'accord, `pending.kind` `approval`, `telegram` présent
- `status` `queued` : un `status` « En file » ; puis `running` : il disparaît
- `failed` avec `quota_exhausted` et `quotaResetsAt` : texte avec l'heure de reprise ; `done` : `pending.kind` `follow-up`
- entrées de deux runs : un `follow-up` entre les deux

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project unit src/lib/agent-jobs/thread.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire `reduceThread` et `parseProposal`** dans `src/lib/agent-jobs/thread.ts` (sans `server-only`) : un `reduce` sur les entrées, `switch` exhaustif sur `event.type` (`assertNever`), aucun état mutable hors de l'accumulateur ; `end` sans effet sur le contenu

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project unit src/lib/agent-jobs/thread.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent-jobs/thread.ts src/lib/agent-jobs/thread.test.ts
git commit -m "feat(agent-jobs): reduce run events into a thread"
```

### Task 4: Server Actions des jobs

**Files:**
- Create: `src/server/actions/agent-jobs.ts`, `src/server/actions/agent-jobs.types.ts`
- Test: `src/server/actions/agent-jobs.test.ts`

**Interfaces:**
- Consumes: client et erreurs (`04`), `recordJobRun`, `latestRunIdOf`, `jobRunOf` (Task 1), `failureText` (Task 2), `createActionLogger` (`src/lib/server-utils.ts`)
- Produces (`agent-jobs.types.ts` pour les types, `"use server"` pour les fonctions) :
  - `type JobActionResult<T> = { ok: true; value: T } | { ok: false; message: string }`
  - `launchCompanyJob(companyId: string, idempotencyKey: string): Promise<JobActionResult<{ runId: string }>>`
  - `answerJobRun(runId: string, answers: AnswerIn["answers"]): Promise<JobActionResult<null>>`
  - `decideJobRun(runId: string, approvalId: string, decision: "approve" | "deny"): Promise<JobActionResult<null>>`
  - `stopJobRun(runId: string): Promise<JobActionResult<{ outcome: "interrupted" | "abort_requested" | "already_finished" }>>`
  - `followUpJobRun(runId: string, message: string, idempotencyKey: string): Promise<JobActionResult<{ runId: string }>>`
  - `readJobRunChain(runId: string): Promise<JobActionResult<{ runIds: readonly string[]; status: RunStatus; quotaResetsAt: string | null }>>` (du plus ancien au plus récent, en remontant `parent_run_id`)
  - `jobErrorMessage(error: AgentOsError): string` (dans `agent-jobs.types.ts`, pure, messages de Global Constraints)

- [ ] **Step 1: Écrire les tests qui échouent** : `getCurrentUser`, `next/headers`, `next/cache`, `@/lib/logger`, `@/server/agent-os/client` et `@/server/crm/job-runs` mockés, comme dans `src/server/actions/leads.test.ts`

```ts
describe("launchCompanyJob", () => {
  it("refuses a launch while the latest run of the company is active", async () => {
    vi.mocked(latestRunIdOf).mockResolvedValueOnce("run-1")
    vi.mocked(getRun).mockResolvedValueOnce(ok(runOut({ id: "run-1", status: "waiting" })))

    const result = await launchCompanyJob(COMPANY_ID, "key-1")

    expect(result).toEqual({ ok: false, message: "Un run est déjà en cours pour cette fiche" })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("records nothing when agent-os refuses for quota", async () => {
    vi.mocked(latestRunIdOf).mockResolvedValueOnce(null)
    vi.mocked(createRun).mockResolvedValueOnce(fail({ code: "quota", window: "five_hour", resetsAt: RESET_AT }))

    const result = await launchCompanyJob(COMPANY_ID, "key-1")

    expect(result).toEqual({ ok: false, message: `Quota atteint, reprise possible le ${formatShortDateTime(RESET_AT)}` })
    expect(recordJobRun).not.toHaveBeenCalled()
  })
})
```

`runOut`, `COMPANY_ID`, `RESET_AT` : fabriques et constantes locales au test. Autres `it` :
- lancement réussi : `createRun` appelé avec `{ type: "enrich_company", company_id: COMPANY_ID }` et la clé, `recordJobRun` avec `ENRICH_COMPANY` et la cible entreprise, `revalidatePath` des entreprises ; un run précédent terminé ou purgé (`rejected` 404) n'empêche pas le lancement
- service injoignable : message dédié, aucune écriture
- `answerJobRun` transmet `{ "Écrire la fiche d'Acme ?": { kind: "choice", labels: ["Accepter"] } }` puis `{ kind: "text", text: "le secteur est la fintech" }` ; `rejected` `not_waiting` rend le message de conflit
- `decideJobRun` transmet `deny` ; `stale_approval` rend le message de conflit
- `stopJobRun` rend les trois issues
- `followUpJobRun` enregistre le run créé avec le job et la cible du run d'origine (`jobRunOf`) ; quota rendu avec l'heure ; message de 1501 caractères ou vide après `trim` refusé sans appel au client (règle `is_valid_instructions` d'`agent-os` : 1 à 1500 caractères, aucun caractère de contrôle hors saut de ligne)
- `readJobRunChain` sur une suite de suite rend trois identifiants dans l'ordre ; un parent purgé (404) arrête la remontée sans erreur
- `getCurrentUser` qui lève : aucune fonction n'appelle le client

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project server src/server/actions/agent-jobs.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire les actions** : `await getCurrentUser()` en tête, puis `createActionLogger("<nom>", async ({ log }) => …)` ; identifiants validés (`companyIdSchema`, `z.uuid()` pour un run, clé `^[A-Za-z0-9_-]{1,64}$`) ; journal de Global Constraints

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project server src/server/actions/agent-jobs.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/actions/agent-jobs.ts src/server/actions/agent-jobs.types.ts src/server/actions/agent-jobs.test.ts
git commit -m "feat(agent-jobs): launch, answer, stop and follow up a job run"
```

### Task 5: États des derniers runs des entreprises

**Files:**
- Create: `src/server/queries/job-runs.ts`
- Test: `src/server/queries/job-runs.test.ts`

**Interfaces:**
- Consumes: `latestCompanyRunIds` (Task 1), `getRun` (`04`)
- Produces:
  - `type LastRun = { runId: string; status: RunStatus }`
  - `findCompanyLastRuns(job: CrmJob): Promise<Readonly<Record<string, LastRun>>>` (clé : identifiant d'entreprise ; lectures en parallèle ; run purgé ou service injoignable : absent, journalisé en `warn` une fois par rendu)

- [ ] **Step 1: Écrire les tests qui échouent** (client et domaine mockés)

```ts
describe("findCompanyLastRuns", () => {
  it("leaves out a run purged by agent-os", async () => {
    vi.mocked(latestCompanyRunIds).mockResolvedValueOnce(new Map([[COMPANY_A, "run-a"], [COMPANY_B, "run-b"]]))
    vi.mocked(getRun).mockImplementation(async (runId) => runId === "run-a" ? ok(runOut({ id: "run-a", status: "running" })) : fail({ code: "rejected", status: 404, reason: "run_not_found", requestId: null }))

    const lastRuns = await findCompanyLastRuns("ENRICH_COMPANY")

    expect(lastRuns).toEqual({ [COMPANY_A]: { runId: "run-a", status: "running" } })
  })
})
```

Autre `it` : service injoignable, objet vide sans exception.

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project server src/server/queries/job-runs.test.ts`
Expected: FAIL

- [ ] **Step 3: Écrire `findCompanyLastRuns`** (`import "server-only"`, sans `'use cache'`, lecture admin)

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project server src/server/queries/job-runs.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/queries/job-runs.ts src/server/queries/job-runs.test.ts
git commit -m "feat(agent-jobs): read the live state of the latest company runs"
```

### Task 6: Primitives de chat

**Files:**
- Create: `src/components/ui/` (fichiers produits par la CLI)
- Modify: `package.json`, `pnpm-lock.yaml`
- Modify: `docs/DESIGN.md` (§ Mapping Composants), `docs/VERSIONS.md`

**Interfaces:**
- Produces: composants `Message`, `MessageContent`, `Bubble`, `BubbleContent`, `MessageScroller` et ses parties, `Marker`, `MarkerIcon`, `MarkerContent`, `Questionnaire` et ses parties, `Trace`, `TraceLine`, `TraceIcon`, `TraceTitle`, `TraceDescription`, `Item`, `ItemHeader`, `ItemTitle`, `ItemContent`, `ItemDescription`, aux noms exacts relevés au Step 1

- [ ] **Step 1: Relever les noms du registry**

Run: `pnpm dlx shadcn@latest view message bubble message-scroller marker questionnaire trace item`
Expected: chaque composant résolu dans le registry du projet (`radix-nova`), avec ses dépendances (`@shadcn/react`) ; un nom introuvable se cherche par `pnpm dlx shadcn@latest search <terme>` et le nom retenu remplace celui de ce plan

- [ ] **Step 2: Vérifier `remend`** par `Agent(subagent_type: "docs/tech-researcher")` (version stable, API de réparation du markdown incomplet, compatibilité `react-markdown` 10), puis

Run: `pnpm dlx shadcn@latest add <noms relevés> && pnpm add -E remend@<version vérifiée>`
Expected: fichiers créés dans `src/components/ui/`, `@shadcn/react` et `remend` dans `package.json`

- [ ] **Step 3: Régler les composants** selon leurs fiches du design system (`.design-sync/design-system/components/<Nom>/README.md`) : interligne `leading-sm` du fil dans le thème des composants de chat, `Questionnaire` à l'échelle admin (titre 14px, 500, contrôles 32px), retrait des `cursor-*` livrés (`.claude/rules/tailwind/conventions.md`)

- [ ] **Step 4: Documenter** par `Skill[design-doc]` (les entrées Post-MVP installées rejoignent leur famille : fil, saisie, questions, étapes, proposition, réponse en streaming) et `Skill[versions-doc]` (`@shadcn/react`, `remend`)

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 5: Commit**

```bash
git add src/components/ui package.json pnpm-lock.yaml docs/DESIGN.md docs/VERSIONS.md
git commit -m "feat(agent-jobs): install the chat primitives"
```

### Task 7: Fenêtre flottante et fil monté dans le shell

**Files:**
- Create: `src/components/features/admin/agents/FloatingPanel.tsx`, `src/components/features/admin/agents/JobThreadProvider.tsx`
- Modify: `src/app/admin/(protected)/layout.tsx` (`Shell`)

**Interfaces:**
- Produces:
  - `FloatingPanel({ title, icon, actions, footer, onClose, children }: Props)` : fiche du design system (380 × 520 sous l'en-tête à droite, `minTop` 56, déplacée par son en-tête, redimensionnée par ses coins bas, minimum 320 × 360, non modale, sous menus, popovers et modales)
  - `JobThreadProvider({ children })` et `useJobThread(): { open(input: { runId: string; from: string; target: string; job: CrmJob }): void; close(): void }`

- [ ] **Step 1: Écrire `FloatingPanel`** : position et taille en state local, déplacement et redimensionnement par `pointer` events bornés à la fenêtre, croix de fermeture nommée « Fermer », `role="dialog"` non modal avec `aria-label` égal au titre ; valeurs de la fiche, tokens de `docs/DESIGN.md`

- [ ] **Step 2: Écrire `JobThreadProvider`** (`"use client"`) : contexte qui garde le run ouvert et rend `JobThread` (Task 9) dans `FloatingPanel` ; un nouveau `open` remplace le fil ouvert

- [ ] **Step 3: Monter le provider** dans `Shell` de `src/app/admin/(protected)/layout.tsx`, autour de `SidebarInset`, dans le `TooltipProvider`

- [ ] **Step 4: Vérifier**

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 5: Commit**

```bash
git add src/components/features/admin/agents "src/app/admin/(protected)/layout.tsx"
git commit -m "feat(agent-jobs): mount a floating job thread in the admin shell"
```

### Task 8: Saisie, bulle markdown en streaming et dictée

**Files:**
- Create: `src/components/features/admin/agents/ChatPrompt.tsx`, `StreamingMarkdown.tsx`, `use-dictation.ts`

**Interfaces:**
- Produces:
  - `ChatPrompt({ placeholder, onSend, attach, disabled }: { placeholder: string; onSend(text: string): Promise<boolean>; attach: boolean; disabled?: boolean })` : `InputGroup`, texte vidé seulement quand `onSend` rend `true`
  - `StreamingMarkdown({ markdown }: { markdown: string })`
  - `useDictation(onText: (text: string) => void): { state: "unavailable" | "idle" | "listening"; toggle(): void }`

- [ ] **Step 1: Écrire `StreamingMarkdown`** : `remend` répare le markdown reçu à chaque rendu, puis `react-markdown` et `remark-gfm` avec les mêmes composants et la même transformation d'URL que `src/components/markdown/MarkdownContent.tsx` (variante admin) ; découpage en blocs mémoïsés, seul le dernier se rend à nouveau (ADR-027)

- [ ] **Step 2: Écrire `useDictation`** : `window.SpeechRecognition ?? window.webkitSpeechRecognition` absent : `unavailable` ; `lang = "fr-FR"`, `interimResults = true`, `continuous = true`, `processLocally = true` ; `SpeechRecognition.available({ langs: ["fr-FR"], processLocally: true })` : `unavailable` laisse le micro désactivé, `downloadable` lance `install` au premier `toggle` ; chaque résultat transmet le texte provisoire à `onText` ; types déclarés pour ces membres expérimentaux, sans `any`

- [ ] **Step 3: Écrire `ChatPrompt`** (maquette `chatPrompt`) : `InputGroupTextarea`, rangée `block-end` avec le micro `outline` rond (`aria-pressed`, fond `--accent` et glyphe `--primary` pendant la dictée, « Dicter un message » ou « Arrêter la dictée », infobulle « Dictée sur l'appareil indisponible dans ce navigateur » quand `unavailable`), le trombone seulement si `attach`, l'envoi `default` rond à droite ; Entrée envoie, Maj+Entrée passe à la ligne

- [ ] **Step 4: Vérifier**

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 5: Commit**

```bash
git add src/components/features/admin/agents
git commit -m "feat(agent-jobs): add the chat prompt, streaming markdown and on-device dictation"
```

### Task 9: Fil du job

**Files:**
- Create: `src/components/features/admin/agents/use-run-events.ts`, `JobThread.tsx`, `ThreadProposal.tsx`, `StopRunDialog.tsx`

**Interfaces:**
- Consumes: `runEventSchema` (`04`), `reduceThread`, `Thread`, `ThreadItem` (Task 3), `RUN_STATUS_*` (Task 2), actions (Task 4), `FloatingPanel`, `useJobThread` (Task 7), `ChatPrompt`, `StreamingMarkdown`, `useDictation` (Task 8), primitives (Task 6), `detailHref`, `ADMIN_COMPANIES_PATH`, `ADMIN_LEADS_PATH`
- Produces:
  - `useRunEvents(runIds: readonly string[]): { entries: readonly ThreadEntry[]; failed: boolean }` : un `EventSource` par run, du plus ancien au plus récent, le suivant ouvert après l'`end` du précédent ; reprise native d'`EventSource` ; trois erreurs consécutives sans événement : `failed`, connexions fermées
  - `JobThread({ runId, from, target, job })`
  - `ThreadProposal({ icon, title, lines, outcome, verbs, onAccept, onRefuse })` (proposition et accord)
  - `StopRunDialog({ runId, name, open, onOpenChange })`

- [ ] **Step 1: Écrire `useRunEvents`** : chaque message lu par `runEventSchema.safeParse` (un échec sauté), entrées étiquetées de leur `runId`, fermeture sur `end` et au démontage

- [ ] **Step 2: Écrire `JobThread`** (maquette `jobThreadPanel`) : au montage, `readJobRunChain(runId)` donne la chaîne et `quotaResetsAt` ; `reduceThread` sur les entrées ; rendu par `kind` :
  - `Marker` « Lancé depuis <from> · <target> » en tête, `Marker` « Suite demandée » pour `follow-up`
  - `steps` : `Trace` et `TraceLine` (`running`, faite avec sa durée en `TraceDescription`, `error`)
  - `text` : `StreamingMarkdown` dans `MessageContent`
  - `entity` : ligne « Fiche écrite », lien `detailHref` pour `company` et `lead`, texte seul sinon
  - `proposal` et `approval` : `ThreadProposal` (icône du job, verbes Refuser puis Accepter ou Autoriser, issue en glyphe coloré avec infobulle, carte à 50 % pour Remplacée)
  - `questionnaire` : `Questionnaire` à libellés français, `QuestionnaireInput` toujours présent
  - `status` : `Marker` au glyphe coloré (`RUN_STATUS_ICONS`, `RUN_STATUS_TONES`) ; `telegram` : `Marker` séparateur « Aussi envoyé sur Telegram »
  - en-tête : badge d'état et, run actif, bouton `ghost` `icon-sm` à icône `octagon-x` « Arrêter le run » avec infobulle qui ouvre `StopRunDialog`
  - pied : `ChatPrompt` sans trombone pour `pending` `question` (« Répondre au job… », `answerJobRun` en texte) et `follow-up` (« Demander une suite au job… », `followUpJobRun` puis le fil suit le nouveau run) ; fermé sinon
  - Accepter et Refuser : `answerJobRun` par le choix ; Autoriser et Refuser : `decideJobRun` ; un `Questionnaire` répond par ses choix ou son texte libre
  - à chaque nouveau `status`, `router.refresh()` ; `failed` du hook : message « Le fil ne répond plus » avec un bouton « Recharger la page »
  - erreur d'une action : toast destructif avec son message, texte de la saisie gardé

- [ ] **Step 3: Écrire `StopRunDialog`** (maquette `dlgRunStop`) : `AlertDialog`, `AlertDialogMedia` `triangle-alert` 32px `--destructive`, titre « Arrêter le run de « <name> » ? », description « Le job s'interrompt tout de suite. Les écritures déjà acceptées restent, son bouton en lance un nouveau. », « Annuler » puis « Arrêter le run » `destructive` ; `stopJobRun`, toast « Run arrêté » puis `router.refresh()`

- [ ] **Step 4: Vérifier**

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 5: Commit**

```bash
git add src/components/features/admin/agents
git commit -m "feat(agent-jobs): render and drive a job thread"
```

### Task 10: Bouton, ligne et colonne Run des entreprises

**Files:**
- Modify: `src/components/features/admin/detail/DetailDialog.tsx`
- Create: `src/components/features/admin/agents/JobBadge.tsx`
- Modify: `src/components/features/admin/companies/company-detail.tsx`, `CompaniesTable.tsx`, `company-table-widths.ts`, `CompaniesViewPage.tsx`
- Modify: `src/lib/crm/companies.ts` (`COMPANY_FIELD_LABELS.run` : « Run »)

**Interfaces:**
- Consumes: `LastRun`, `findCompanyLastRuns` (Task 5), `launchCompanyJob` (Task 4), `useJobThread` (Task 7), `StopRunDialog` (Task 9), `RUN_STATUS_*` (Task 2), `isActiveRunStatus` (`04`)
- Produces:
  - `DetailContent.actions?: readonly DetailAction[]`, `type DetailAction = { key: string; label: string; icon: IconComponent; variant: "outline" | "destructive"; onClick: () => void }`, rendues entre « Fermer » et « Modifier », la vue fermée puis l'action lancée au tour suivant (motif de `handleEdit`)
  - `JobBadge({ run, onOpen }: { run: LastRun; onOpen: () => void })` : bouton nu qui contient le badge `secondary`, glyphe 12px coloré, `aria-label` « Ouvrir le fil du job Enrichissement : <état> », `stopPropagation`, fond `--accent` au survol, anneau `--ring` au focus
  - `buildCompanyDetail(company, onEdit, now, onOpenSignal, run: { lastRun: LastRun | null; onEnrich(): void; onStop(): void; onOpenThread(): void })`

- [ ] **Step 1: Ajouter `actions` à `DetailDialog`**

- [ ] **Step 2: Passer les derniers runs à la table** : `CompaniesSection` lit `findAllCompaniesForAdmin()` et `findCompanyLastRuns("ENRICH_COMPANY")` en parallèle et passe `lastRuns` à `CompaniesTable`

- [ ] **Step 3: Colonne Run** : clé `run` dans `COMPANY_COLUMN_WIDTHS` (120, multiple de 8, à vérifier sur le badge le plus large « En attente » au Step 6) et dans `ALL_COMPANY_COLUMNS` après `relationStatus` ; cellule `JobBadge` ou valeur absente ; ni tri ni facette

- [ ] **Step 4: Vue détail** : ligne « Run » en fin du bloc Identité (`JobBadge` ou valeur absente) ; `actions` : run actif, « Arrêter le run » (`OctagonX`, `destructive`) qui ouvre `StopRunDialog` ; sinon « Enrichir » (`Building2`, `outline`) qui appelle `launchCompanyJob(company.id, crypto.randomUUID())`, désactivé pendant l'appel, puis toast « Enrichissement lancé » (« <société> · Telegram te prévient s'il attend une réponse et quand il se termine. ») et `useJobThread().open` ; erreur : toast destructif avec le message de l'action

- [ ] **Step 5: Vérifier**

Run: `pnpm typecheck && just lint && just test-unit`
Expected: vert

- [ ] **Step 6: Vérifier au rendu** (`just dev`, agent-os local lancé) : liste des entreprises et vue détail à 1280 et 390 px, clair et sombre, comparées à la maquette (`isCompanies`, `companyDetail`) par `getBoundingClientRect` et `getComputedStyle` ; largeur de la colonne Run ajustée au badge le plus large sans troncature

- [ ] **Step 7: Commit**

```bash
git add src/components/features/admin src/lib/crm/companies.ts
git commit -m "feat(agent-jobs): launch, follow and stop the enrichment of a company"
```

### Task 11: Exploitation et recette

**Files:**
- Modify: `docs/PRODUCTION.md`
- Modify: `.claude/skills/verify/SKILL.md`

- [ ] **Step 1: `docs/PRODUCTION.md`** par `Skill[production-doc]` : événements `agent_job:*` dans la liste des événements filtrables, sans donnée personnelle

- [ ] **Step 2: Recette** par `Skill[verify-creator]` : flux « Job d'enrichissement » (zones `server/actions/agent-jobs.ts`, `components/features/admin/agents/`, écran `entreprises`) : lancer « Enrichir » sur une entreprise de test, ouvrir le fil, répondre à la proposition, arrêter un second run, relire la fiche ; prérequis : agent-os local lancé

- [ ] **Step 3: Vérifier**

Run: `grep -n "agent_job" docs/PRODUCTION.md && grep -c "—" docs/PRODUCTION.md`
Expected: les événements présents, aucun tiret cadratin ajouté

- [ ] **Step 4: Commit**

```bash
git add docs/PRODUCTION.md .claude/skills/verify/SKILL.md
git commit -m "docs(agent-jobs): document job events and the job verification flow"
```

### Task 12: Quality gate et run réel

**Files:** aucun

- [ ] **Step 1: Quality gate**

Run: `just lint && just typecheck && just test-unit && just test-integration`
Expected: vert, couverture au seuil du projet

- [ ] **Step 2: Run réel en local** (agent-os local, toolkit du `03` sur sa branche principale) : « Enrichir » sur une entreprise de test, fil au fil de l'eau (étapes, texte, fiche écrite), proposition acceptée, fiche relue complétée ; second lancement refusé pendant le run ; arrêt confirmé (Interrompu, « Enrichir » revient) ; suite demandée sur un run terminé ; dictée dans Chrome (texte dans le champ, micro enfoncé), micro désactivé dans un navigateur sans reconnaissance sur l'appareil
Expected: scénarios 1, 2, 3 (sans l'issue rejouée), 5, 6, 8 du spec observés

### Task 13: Issues des questions et des accords (après la PR d'agent-os)

**Files:**
- Modify: `src/server/agent-os/openapi.json`, `src/server/agent-os/events.ts`, `src/server/agent-os/events.integration.test.ts`
- Modify: `src/lib/agent-os/run-events.ts`, `src/lib/agent-os/run-events.test.ts`
- Modify: `src/lib/agent-jobs/thread.ts`, `src/lib/agent-jobs/thread.test.ts`

**Interfaces:**
- Consumes: événements `answer` (`AnswerEventOut` : `answers`, `at`) et `decision` (`DecisionEventOut` : `approval_id`, `decision`, `at`) d'`agent-os` v1.1.0 (sub-project `attente-longue-et-reprise/04` d'`agent-os`), sans provenance
- Produces: `RunEvent` gagne `{ type: "answer"; answers: Record<string, { kind: "choice"; labels: string[] } | { kind: "text"; text: string }>; at: string }` et `{ type: "decision"; approvalId: string; decision: "approve" | "deny"; at: string }`

- [ ] **Step 1: Vérifier le prérequis** : l'`agent-os` local répond en v1.1.0 ou plus, son `/openapi.json` porte `AnswerEventOut` et `DecisionEventOut`. Sinon, la tâche s'arrête et le dit au propriétaire

- [ ] **Step 2: Rafraîchir le contrat**

Run: `just agent-os-contract`
Expected: copie mise à jour, génération verte

- [ ] **Step 3: Écrire les tests qui échouent**

```ts
it("marks a proposal replaced when a typed answer precedes a new proposal", () => {
  const entries = [waitingProposal("run-1", "Écrire la fiche d'Acme ?"), entry("run-1", { type: "answer", answers: { "Écrire la fiche d'Acme ?": { kind: "text", text: "le secteur est la fintech" } }, at: AT }), waitingProposal("run-1", "Écrire la fiche d'Acme ? (fintech)")]

  const thread = reduceThread(entries, { quotaResetsAt: null })

  expect(thread.items.filter((item) => item.kind === "proposal").map((item) => item.outcome)).toEqual(["Remplacée", null])
})
```

`waitingProposal` : fabrique locale. Autres `it` : choix `Accepter` donne Acceptée, `Refuser` Refusée (le flux ne distingue pas une réponse donnée sur Telegram) ; `decision` `approve` donne Autorisé, `deny` Refusé, rattachée à l'accord de même `approvalId` ; une issue rejouée remplace l'état local du clic (Task 9) ; traduction des deux événements dans `run-events.test.ts` ; lecture des deux `kind` dans `events.integration.test.ts`

- [ ] **Step 4: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project unit src/lib/agent-jobs/thread.test.ts src/lib/agent-os/run-events.test.ts`
Expected: FAIL

- [ ] **Step 5: Étendre** `agentOsEventSchema`, `runEventSchema` et `toRunEvent`, puis `reduceThread` : un `answer` tranche la question en attente qui le précède, un `decision` l'accord de même `approvalId`

- [ ] **Step 6: Lancer les tests, ils doivent passer**

Run: `just test-unit && just test-integration`
Expected: PASS

- [ ] **Step 7: Vérifier au rendu** : fil rouvert après une proposition acceptée sur Telegram, issue Acceptée affichée (scénario 3 complet)

- [ ] **Step 8: Commit**

```bash
git add src/server/agent-os src/lib/agent-os src/lib/agent-jobs
git commit -m "feat(agent-jobs): show the outcome of past answers and decisions"
```
