# Écrans des jobs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Brancher sur leurs écrans les jobs de pré-remplissage d'entité légale, de qualification, d'ajout de lead, de revues et de sourcing, avec la vue Sourcing qui trie les candidats.

**Architecture:** Le socle du `05` (`CrmJobRun`, actions de job, fil, `JobBadge`, `StopRunDialog`, `DetailDialog.actions`) s'étend aux six autres jobs : une cible candidat pour les ajouts lancés depuis la vue Sourcing, le dernier run d'une fiche tous jobs confondus, un bouton de job réutilisable en card et en en-tête. Les règles d'affichage de la vue Sourcing et les libellés des jobs sont des fonctions pures ; les formulaires entreprise et lead portent une version de la fiche, vérifiée à l'enregistrement, pour qu'un formulaire ouvert n'écrase pas l'écriture d'un agent.

**Tech Stack:** Next.js 16 App Router (Server Actions, Server Components, Suspense), React 19, TypeScript strict, Prisma 7, Zod 4, shadcn/ui (`radix-nova`), lucide-react, Vitest (projets `unit`, `server`, `integration`).

**Spec:** `docs/superpowers/specs/agents-internes/06-jobs-ecrans-design.md`

## Noms du `05` que le `06` généralise

- `JobRunTarget` gagne `{ kind: "candidate"; candidateId: SourcingCandidateId }` ; `CrmJobRun` gagne `candidateId`
- `latestCompanyRunIds(job)` est remplacé par `latestRunsByTarget("company")`, tous jobs confondus ; `latestRunIdOf(job, target)` reste pour l'état d'un bouton
- `LastRun` quitte `src/server/queries/job-runs.ts` pour `src/lib/agent-jobs/jobs.ts` et gagne `job: CrmJob` ; `findCompanyLastRuns(job)` devient `findCompanyLastRuns()`, tous jobs confondus
- `launchCompanyJob(companyId, idempotencyKey)` devient `launchCompanyJob(job, companyId, idempotencyKey)` ; le message de run actif nomme le job en cours (« Un run « Enrichissement » est déjà en cours pour cette fiche »), le test du `05` suit
- `JobBadge` lit son libellé dans `JOB_LABELS[run.job]` au lieu de « Enrichissement » en dur ; l'en-tête et la carte de proposition de `JobThread` lisent `JOB_LABELS` et `JOB_ICONS` ; le `Marker` de lancement passe par `launchedFromText`
- `runOut` (fabrique de `RunOut`, locale aux tests du `04` et du `05`) rejoint `src/testing/agent-os.ts`, les copies locales sont remplacées

## Global Constraints

- Requêtes au contrat d'`agent-os` (`src/server/agent-os/openapi.json`) : `{ type: "prefill_legal_entity", company_id }`, `{ type: "qualify_lead", lead_id }`, `{ type: "add_lead", company, name? }` (`name` omis quand il manque, jamais vide), `{ type: "source_leads" }` (sans `focus`), `{ type: "daily_review" }`, `{ type: "weekly_review", friday: "AAAA-MM-JJ" }`
- Texte d'un job : espaces de bord retirés, non vide, une ligne, 200 caractères au plus, sans guillemet double (règle `require_job_text` d'`agent-os`)
- Clé d'idempotence : `^[A-Za-z0-9_-]{1,64}$` ; clé d'un candidat : SHA-256 hexadécimal (64 caractères) de la clé du clic et de l'identifiant du candidat
- Un run actif par fiche, tous jobs confondus ; un job de page a son propre dernier run ; un ajout lancé depuis « Nouveau lead » n'a pas de fiche et aucune garde de run actif
- Runs relus dans `agent-os` sur 30 jours au plus (`RUN_RETENTION_DAYS`), un plus ancien comptant comme purgé
- Libellés des jobs (maquette `JOB_LABELS`) : Ajout de lead, Sourcing, Enrichissement, Qualification, Entité légale, Revue du jour, Revue de la semaine
- Messages : run actif « Un run « <job> » est déjà en cours pour cette fiche », société du propriétaire « Votre société : son entité légale se saisit à la main », lead en opposition « Ce lead est en opposition : aucun job ne le traite », version dépassée « La fiche a changé depuis son ouverture : rechargez la page » ; les autres messages d'erreur sont ceux du `05` (`jobErrorMessage`)
- Chaque Server Action : `await getCurrentUser()` en première ligne ; aucun `CrmJobRun` sans run créé par `agent-os`, aucun sur un rejeu (`created: false`)
- Journal : `agent_job:launched` (job, cible), `agent_job:candidates_kept` et `agent_job:candidates_dropped` (comptes), jamais un nom ni une société
- Maquette version 15, lue par identifiant (grep puis plage, jamais le fichier entier) : `compLegalAction`, `leadQualifAction`, `leadJobActions`, `leadDetail`, `dlgAddLead`, `addLeadSearch`, `isLeads`, vue `atrier` (`CAND_COLUMNS`, `candBusy`, `candRows`, `candDetail`, `keepCands`, `dropCands`), `isActions`, `isRevue`, `jobButton`, `jobBadge`, `launchJob` ; aucune valeur visuelle en dur (`.claude/rules/design/claude-design.md`)
- Tests : règle métier seulement, aucun test de composant, AAA séparé par une ligne vide, noms en anglais au présent, helpers dans `src/testing/`
- Docs en français sans tiret cadratin, données fictives uniquement

## Review Focus

- **Double clic sur « Garder la sélection »** : la même clé de clic rejoue les mêmes runs (`created: false`), aucun `CrmJobRun` en double ni erreur d'unicité (Task 6)
- **Sélection périmée** : un candidat dont l'ajout a démarré entre-temps dans un autre onglet reste sélectionné ; « Garder » le refuse (« Ajout déjà en cours ») et lance les autres (Task 6)
- **Société ou contact au format refusé par `agent-os`** (guillemet double, plus de 200 caractères) : le candidat est rendu en échec sans appel au service, les autres partent (Task 6)
- **Lead en opposition** : « Qualifier » absent et le lancement refusé côté serveur (Tasks 5 et 10)
- **Vendredi d'une revue lancée la nuit** : le vendredi se calcule dans le navigateur par `defaultClosingFriday`, comme « Clôturer la semaine », et l'action refuse un jour qui n'est pas un vendredi (Tasks 5 et 13)

---

### Task 1: Libellés des jobs et texte d'un job

**Files:**
- Create: `src/lib/agent-jobs/jobs.ts`, `src/lib/schemas/agent-jobs.ts`
- Test: `src/lib/agent-jobs/jobs.test.ts`, `src/lib/schemas/agent-jobs.test.ts`

**Interfaces:**
- Consumes: `CrmJob` (`05`), `RunStatus` et `RunOut` (générés, `04`), `IconComponent` (`@/lib/icons`), `PersonId` (`@/lib/ids`)
- Produces:

```ts
// src/lib/agent-jobs/jobs.ts
export type LastRun = { runId: string; status: RunStatus; job: CrmJob }
export const RUN_RETENTION_DAYS = 30
export function runRetentionCutoff(now: Date): Date
export const JOB_LABELS: Readonly<Record<CrmJob, string>>
export const JOB_ICONS: Readonly<Record<CrmJob, IconComponent>> // UserPlus, UserSearch, Building2, Gauge, Landmark, ListTodo, CalendarCheck
export const JOB_LAUNCHED_TOASTS: Readonly<Record<CrmJob, string>> // « Ajout de lead lancé », « Sourcing lancé », « Enrichissement lancé », « Qualification lancée », « Pré-remplissage lancé », « Revue du jour lancée », « Revue de la semaine lancée »
export const JOB_DEFAULT_ORIGINS: Readonly<Record<CrmJob, string>> // « Leads », « Leads · Sourcing », « la fiche de l'entreprise », « la fiche du lead », « l'entité légale », « Actions », « Revue hebdo »
export function launchedFromText(from: string, target: string | null): string
export function createdLeadId(entities: RunOut["entities"]): PersonId | null

// src/lib/schemas/agent-jobs.ts
export const JOB_TEXT_MAX_LENGTH = 200
export const jobTextSchema // z.string() : trim, min 1, max 200, refuse « " » et tout caractère de contrôle (\p{Cc})
export const addLeadSchema // z.object({ name, company }) : name vide ou absent devient null
export type AddLeadInput = z.infer<typeof addLeadSchema> // { name: string | null; company: string }
```

Messages de `jobTextSchema` : « Indiquez la société » (vide), « Sur une seule ligne », « Sans guillemet double », « 200 caractères au plus ».

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
describe("addLeadSchema", () => {
  it("turns a blank name into no name and trims the company", () => {
    const result = addLeadSchema.parse({ name: "  ", company: " Acme " })

    expect(result).toEqual({ name: null, company: "Acme" })
  })

  it.each([['Acme "SAS"'], ["Acme\nSAS"], ["A".repeat(201)], [""]])("refuses %j as a company", (company) => {
    const result = addLeadSchema.safeParse({ name: "Jane Doe", company })

    expect(result.success).toBe(false)
  })
})

describe("launchedFromText", () => {
  it("leaves out an empty target", () => {
    const text = launchedFromText("Actions", null)

    expect(text).toBe("Lancé depuis Actions")
  })
})

describe("createdLeadId", () => {
  it("returns the lead created by an addition", () => {
    const id = createdLeadId([{ entity: "company", id: "c-1", action: "created" }, { entity: "lead", id: PERSON_ID, action: "created" }])

    expect(id).toBe(PERSON_ID)
  })
})
```

Autres `it` : `launchedFromText("Leads · Sourcing", "Jane Doe · Acme")` rend « Lancé depuis Leads · Sourcing · Jane Doe · Acme » ; `createdLeadId` rend `null` pour un lead seulement mis à jour ; un nom de 200 caractères passe, un nom avec un guillemet double est refusé.

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project unit src/lib/agent-jobs/jobs.test.ts src/lib/schemas/agent-jobs.test.ts`
Expected: FAIL (modules absents)

- [ ] **Step 3: Écrire les deux modules** ; `CrmJob` importé en type depuis `@/generated/prisma/client`, en valeur depuis `@/generated/prisma/browser` si besoin (`.claude/rules/typescript/conventions.md`)

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project unit src/lib/agent-jobs/jobs.test.ts src/lib/schemas/agent-jobs.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent-jobs/jobs.ts src/lib/agent-jobs/jobs.test.ts src/lib/schemas/agent-jobs.ts src/lib/schemas/agent-jobs.test.ts
git commit -m "feat(agent-jobs): label every job and validate a job text"
```

### Task 2: Règles de la vue Sourcing

**Files:**
- Create: `src/lib/agent-jobs/sourcing-view.ts`, `src/testing/agent-jobs.ts`
- Modify: `src/lib/crm/sourcing-candidates.ts` (libellés), `src/testing/agent-os.ts` (`runOut` partagé)
- Test: `src/lib/agent-jobs/sourcing-view.test.ts`

**Interfaces:**
- Consumes: `LastRun`, `AddLeadInput` (Task 1), `candidateFreshness`, `SignalFreshness` (`01`, `src/lib/crm/signals.ts`), `RunOut`
- Produces:

```ts
// src/lib/crm/sourcing-candidates.ts
export const CANDIDATE_FIELD_LABELS // name « Candidat », run « Run », relevance « Pertinence », family « Famille », freshness « Fraîcheur », zone « Localité », contact « Contact », createdAt « Repéré le », contactName « Nom », contactJobTitle « Poste », matchReason « Raison du match », sourceUrl « Source »
export const CANDIDATE_FAMILY_LABELS: Readonly<Record<CandidateFamily, string>> // « Offre de mission », « Signal entreprise »
export const CANDIDATE_RELEVANCE_LABELS: Readonly<Record<CandidateRelevance, string>> // « Haute », « Moyenne », « Faible »
export const CANDIDATE_RELEVANCE_RANK: Readonly<Record<CandidateRelevance, number>> // HAUTE 0, MOYENNE 1, FAIBLE 2

// src/lib/agent-jobs/sourcing-view.ts
export type SourcingViewCandidate = {
  id: string; status: "A_TRIER" | "GARDE"; companyName: string; title: string
  family: CandidateFamily; relevance: CandidateRelevance; freshness: SignalFreshness | null; zone: Zone | null
  contactName: string | null; contactJobTitle: string | null; matchReason: string; sourceUrl: string; createdAt: Date
}
export type CandidateRunState = { kind: "run"; run: LastRun } | { kind: "unknown" }
export type SourcingRow = { candidate: SourcingViewCandidate; run: LastRun | null; selectable: boolean }
export function sourcingRows(candidates: readonly SourcingViewCandidate[], runs: Readonly<Record<string, CandidateRunState>>): readonly SourcingRow[]
export function relaunchArgs(request: RunOut["request"]): AddLeadInput | null

// src/testing/agent-jobs.ts
export function sourcingViewCandidate(overrides?: Partial<SourcingViewCandidate>): SourcingViewCandidate // Acme, « Mission freelance : agents IA », OFFRE_MISSION, HAUTE, RECENT, contact « Jane Doe » « CTO »
export function lastRun(overrides?: Partial<LastRun>): LastRun
// src/testing/agent-os.ts
export function runOut(overrides?: Partial<RunOut>): RunOut
```

Règle de `sourcingRows` : `A_TRIER` montré, sélectionnable ; `GARDE` avec un run actif (`isActiveRunStatus`) montré sans case, en `failed` ou `interrupted` montré avec sa case, en `done` ou sans état caché, à l'état `unknown` montré sans badge ni case ; tri par `CANDIDATE_RELEVANCE_RANK` puis `createdAt` décroissant.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
describe("sourcingRows", () => {
  it("shows a kept candidate without a box while its addition runs", () => {
    const kept = sourcingViewCandidate({ id: "cd-1", status: "GARDE", contactName: null })

    const rows = sourcingRows([kept], { "cd-1": { kind: "run", run: lastRun({ status: "waiting", job: "ADD_LEAD" }) } })

    expect(rows).toEqual([{ candidate: kept, run: lastRun({ status: "waiting", job: "ADD_LEAD" }), selectable: false }])
  })

  it.each(["failed", "interrupted"] as const)("gives back the box of a kept candidate whose addition is %s", (status) => {
    const kept = sourcingViewCandidate({ id: "cd-1", status: "GARDE" })

    const rows = sourcingRows([kept], { "cd-1": { kind: "run", run: lastRun({ status, job: "ADD_LEAD" }) } })

    expect(rows[0]?.selectable).toBe(true)
  })
})

describe("relaunchArgs", () => {
  it("keeps a missing name missing", () => {
    const args = relaunchArgs({ type: "add_lead", company: "Acme" })

    expect(args).toEqual({ name: null, company: "Acme" })
  })
})
```

Autres `it` : gardé à l'ajout `done` ou sans état : aucune ligne ; état `unknown` : ligne sans run ni case ; tri `FAIBLE` récent après `HAUTE` ancien ; `relaunchArgs` rend nom et société d'un `add_lead` et `null` pour un `qualify_lead`.

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project unit src/lib/agent-jobs/sourcing-view.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire les libellés, les règles et les fabriques** ; déplacer `runOut` des tests du `04` et du `05` dans `src/testing/agent-os.ts` et y faire pointer ces tests

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project unit src/lib/agent-jobs/sourcing-view.test.ts && pnpm vitest run --project server src/server/actions/agent-jobs.test.ts src/server/queries/job-runs.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent-jobs/sourcing-view.ts src/lib/agent-jobs/sourcing-view.test.ts src/lib/crm/sourcing-candidates.ts src/testing
git commit -m "feat(agent-jobs): decide which sourcing candidates show and can be selected"
```

### Task 3: Runs par cible et ajout rattaché au lead

**Files:**
- Modify: `prisma/schema.prisma` (`CrmJobRun.candidateId`, `SourcingCandidate.jobRuns`)
- Create: `prisma/migrations/<horodatage>_crm_job_runs_candidate/migration.sql`
- Modify: `src/server/crm/job-runs.ts`, `src/server/crm/job-runs.integration.test.ts`
- Modify: `src/testing/prisma.ts` (`personIdOf`, sur le modèle de `companyIdOf`)

**Interfaces:**
- Consumes: `recordJobRun`, `latestRunIdOf`, `JobRunTarget` (`05`), `getRun` (`04`), `createdLeadId`, `runRetentionCutoff` (Task 1), `seedSourcingCandidate` (`01`), `runOut` (Task 2)
- Produces:

```prisma
model CrmJobRun { /* champs du 05 */ candidateId String?; candidate SourcingCandidate? @relation(fields: [candidateId], references: [id], onDelete: Cascade); @@index([candidateId, createdAt]) }
```

```ts
export type JobRunTarget = /* cas du 05 */ | { kind: "candidate"; candidateId: SourcingCandidateId }
export type JobRunRef = { runId: string; job: CrmJob }
export function latestRunOfTarget(target: Exclude<JobRunTarget, { kind: "page" }>): Promise<JobRunRef | null> // tous jobs
export function latestRunsByTarget(kind: "company" | "person" | "candidate", since?: Date): Promise<ReadonlyMap<string, JobRunRef>>
export function attachPersonToRun(runId: string, personId: PersonId): Promise<void> // ne touche qu'un run sans personne
export function settleAddLeadRuns(now: Date): Promise<void>
```

`settleAddLeadRuns` : runs `ADD_LEAD` sans `personId` créés depuis `runRetentionCutoff(now)`, lus en parallèle par `getRun` ; un run `done` dont `createdLeadId(entities)` rend une personne existante reçoit `personId` ; tout autre résultat (actif, échec, purgé, injoignable) est laissé tel quel. `latestCompanyRunIds` du `05` est retiré, ses appelants passent à `latestRunsByTarget("company")` (Task 7).

- [ ] **Step 1: Écrire les tests qui échouent** (`@/server/agent-os/client` mocké, `resetDatabase`, `seedCompany`, `seedPerson`, `seedSourcingCandidate`)

```ts
describe("latestRunOfTarget", () => {
  it("returns the latest run of a company whatever its job", async () => {
    const company = await seedCompany()
    const target = { kind: "company", companyId: companyIdOf(company) } as const
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    await recordJobRun({ runId: "run-2", job: "PREFILL_LEGAL_ENTITY", target })

    const latest = await latestRunOfTarget(target)

    expect(latest).toEqual({ runId: "run-2", job: "PREFILL_LEGAL_ENTITY" })
  })
})

describe("settleAddLeadRuns", () => {
  it("attaches the created lead to its addition once", async () => {
    const person = await seedPerson()
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target: { kind: "page" } })
    vi.mocked(getRun).mockResolvedValue(ok(runOut({ id: "run-1", status: "done", entities: [{ entity: "lead", id: person.id, action: "created" }] })))

    await settleAddLeadRuns(NOW)
    await settleAddLeadRuns(NOW)

    expect(await latestRunOfTarget({ kind: "person", personId: personIdOf(person) })).toEqual({ runId: "run-1", job: "ADD_LEAD" })
    expect(getRun).toHaveBeenCalledTimes(1)
  })
})
```

Autres `it` : dernier run d'un candidat ; `latestRunsByTarget("candidate", since)` ignore un run plus ancien ; un ajout `failed` n'est pas rattaché ; supprimer le candidat emporte ses runs.

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project integration src/server/crm/job-runs.integration.test.ts`
Expected: FAIL

- [ ] **Step 3: Migrer le schéma**

Run: `pnpm prisma migrate dev --name crm_job_runs_candidate`
Expected: migration créée, client régénéré (`.claude/rules/prisma/schema-migrations.md`)

- [ ] **Step 4: Écrire les fonctions du domaine** (`import "server-only"`)

- [ ] **Step 5: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project integration src/server/crm/job-runs.integration.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add prisma src/server/crm/job-runs.ts src/server/crm/job-runs.integration.test.ts src/testing/prisma.ts
git commit -m "feat(agent-jobs): track runs by candidate and attach an addition to its lead"
```

### Task 4: Version de la fiche

**Files:**
- Create: `src/lib/crm/record-version.ts`, `src/lib/schemas/record-version.ts`
- Modify: `src/server/crm/companies.ts`, `src/server/crm/leads.ts`, `src/server/crm/companies.integration.test.ts`, `src/server/crm/leads.integration.test.ts`
- Modify: `src/server/actions/companies.ts`, `companies.types.ts`, `companies.test.ts`, `src/server/actions/leads.ts`, `leads.types.ts`, `leads.test.ts`
- Modify: `src/server/queries/companies.ts`, `src/server/queries/leads.ts` (horodatages lus), `src/lib/admin/toasts.ts`
- Modify: `src/components/features/admin/companies/CompanyForm.tsx`, `src/components/features/admin/leads/LeadForm.tsx`, `src/app/admin/(protected)/entreprises/[id]/page.tsx`, `src/app/admin/(protected)/leads/[id]/page.tsx`

`src/lib/schemas/record-version.ts` remplace les retouches de `src/lib/schemas/company.ts` et `lead.ts` prévues au spec : la version n'entre pas dans les schémas partagés avec la création et les outils.

**Interfaces:**
- Produces:

```ts
// src/lib/crm/record-version.ts
export type StaleError = { code: "stale" }
export function recordVersion(timestamps: readonly (Date | null | undefined)[]): string // ISO du plus récent
export function companyVersion(company: { updatedAt: Date; legalEntity: { updatedAt: Date; address: { updatedAt: Date } | null } | null }): string
export function leadVersion(lead: { personUpdatedAt: Date; leadUpdatedAt: Date }): string
// src/lib/schemas/record-version.ts
export const recordVersionSchema // z.iso.datetime()
// src/server/crm/companies.ts : nouvelle surcharge, celles des outils inchangées
export function updateCompany(id: CompanyId, patch: FieldsPatch, expectedVersion: string): Promise<DomainResult<CompanySummary, CompanyFieldsError | StaleError>>
// src/server/crm/leads.ts
export function updateLead(personId: PersonId, patch: LeadFieldsPatch, expectedVersion: string): LeadWriteResult<PersonFieldsError | StaleError>
// messages de formulaire
type CompanyFormMessage = /* existants */ | "company_stale"
type LeadFormMessage = /* existants */ | "lead_stale"
export const STALE_RECORD_TOAST = "La fiche a changé depuis son ouverture : rechargez la page"
```

La version courante se relit dans la transaction de l'écriture, avant elle ; une différence rend `stale` sans rien écrire. L'action lit `version` dans le `FormData` par `recordVersionSchema` : absente ou malformée, elle rend `*_stale` sans appeler le domaine. Les formulaires reçoivent `version: string | null` (null à la création), la posent en champ caché `version` et passent `messages: { <entité>_stale: STALE_RECORD_TOAST }` à `useSaveFeedback` ; la page d'édition calcule la version depuis la lecture et rend le formulaire avec `key={version}`. Les lectures `findCompanyByIdForAdmin` et `findLeadByIdForAdmin` rendent les horodatages nécessaires s'ils manquent (`AdminLead` gagne `personUpdatedAt` et `leadUpdatedAt`).

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
// src/server/crm/companies.integration.test.ts
it("refuses an update after an agent wrote the legal entity", async () => {
  const company = await seedCompanyWithLegalEntity()
  const before = companyVersion(await storedCompanyWithLegalEntity(company.id))
  await updateCompany(companyIdOf(company), { kind: "fields", fields: { legalEntityCity: "Lyon" } })

  const result = await updateCompany(companyIdOf(company), { kind: "fields", fields: { legalEntityCity: "Metz" } }, before)

  expect(result).toEqual({ ok: false, error: { code: "stale" } })
  expect((await storedCompanyWithLegalEntity(company.id)).legalEntity?.address?.city).toBe("Lyon")
})
```

Autres `it` : mise à jour acceptée à la version courante (entreprise, lead) ; lead refusé après une écriture de `interest` sans version ; `companies.test.ts` et `leads.test.ts` (domaine mocké) : `stale` rendu en message `company_stale` / `lead_stale`, version absente rendue `*_stale` sans appel au domaine. `storedCompanyWithLegalEntity` : helper de lecture ajouté à `src/testing/prisma.ts` s'il n'existe pas d'équivalent.

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project integration src/server/crm/companies.integration.test.ts src/server/crm/leads.integration.test.ts && pnpm vitest run --project server src/server/actions/companies.test.ts src/server/actions/leads.test.ts`
Expected: FAIL

- [ ] **Step 3: Écrire la version, les surcharges, les messages, puis brancher formulaires et pages**

- [ ] **Step 4: Lancer les tests, ils doivent passer** (mêmes commandes)

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/crm/record-version.ts src/lib/schemas/record-version.ts src/lib/admin/toasts.ts src/server src/components/features/admin/companies/CompanyForm.tsx src/components/features/admin/leads/LeadForm.tsx "src/app/admin/(protected)" src/testing/prisma.ts
git commit -m "feat(crm): refuse a form save over a record an agent changed"
```

### Task 5: Lancement des six jobs

**Files:**
- Modify: `src/server/actions/agent-jobs.ts`, `agent-jobs.types.ts`, `agent-jobs.test.ts`
- Modify: `src/server/crm/companies.ts` (`findCompanyJobFacts`), `src/server/crm/leads.ts` (`findLeadJobFacts`)

**Interfaces:**
- Consumes: `createRun`, `getRun` (`04`), `recordJobRun`, `latestRunIdOf` (`05`), `latestRunOfTarget` (Task 3), `JOB_LABELS`, `addLeadSchema` (Task 1), `isFridayIso`, `isoDayToDate`, `jobErrorMessage`, `JobActionResult`
- Produces:

```ts
export function findCompanyJobFacts(id: CompanyId): Promise<{ ownCompany: boolean } | null> // ownCompany : types contient MA_SOCIETE
export function findLeadJobFacts(personId: PersonId): Promise<{ optedOut: boolean } | null>
export type PageJobInput = { job: "SOURCE_LEADS" } | { job: "DAILY_REVIEW" } | { job: "WEEKLY_REVIEW"; friday: string }
export async function launchCompanyJob(job: "ENRICH_COMPANY" | "PREFILL_LEGAL_ENTITY", companyId: string, idempotencyKey: string): Promise<JobActionResult<{ runId: string }>>
export async function launchLeadJob(personId: string, idempotencyKey: string): Promise<JobActionResult<{ runId: string }>> // qualify_lead
export async function launchAddLead(input: AddLeadInput, idempotencyKey: string): Promise<JobActionResult<{ runId: string }>>
export async function launchPageJob(input: PageJobInput, idempotencyKey: string): Promise<JobActionResult<{ runId: string }>>
```

Garde de run actif : `latestRunOfTarget` de l'entreprise ou de la personne, `latestRunIdOf(job, { kind: "page" })` d'un job de page, état lu par `getRun` (purgé ou terminé : pas de garde) ; aucune garde pour `launchAddLead`. `CrmJobRun` : cible entreprise, personne ou page ; rien sur un rejeu. `revalidatePath` en `layout` : entreprises (jobs d'entreprise), leads (qualification, sourcing), actions de prospection (revue du jour), revues hebdo (revue de la semaine) ; aucune pour un ajout. Entreprise inconnue : « Cette entreprise a été supprimée » ; lead inconnu : « Ce lead a été supprimé » ; vendredi invalide : « Date de revue invalide ».

- [ ] **Step 1: Écrire les tests qui échouent** (mocks du `05`)

```ts
describe("launchCompanyJob", () => {
  it("refuses a launch while another job runs on the same company", async () => {
    vi.mocked(findCompanyJobFacts).mockResolvedValueOnce({ ownCompany: false })
    vi.mocked(latestRunOfTarget).mockResolvedValueOnce({ runId: "run-1", job: "ENRICH_COMPANY" })
    vi.mocked(getRun).mockResolvedValueOnce(ok(runOut({ id: "run-1", status: "running" })))

    const result = await launchCompanyJob("PREFILL_LEGAL_ENTITY", COMPANY_ID, "key-1")

    expect(result).toEqual({ ok: false, message: "Un run « Enrichissement » est déjà en cours pour cette fiche" })
    expect(createRun).not.toHaveBeenCalled()
  })
})

describe("launchPageJob", () => {
  it("sends the friday of the weekly review", async () => {
    vi.mocked(latestRunIdOf).mockResolvedValueOnce(null)
    vi.mocked(createRun).mockResolvedValueOnce(ok({ run: runOut({ id: "run-1", status: "queued" }), created: true }))

    await launchPageJob({ job: "WEEKLY_REVIEW", friday: "2026-11-27" }, "key-1")

    expect(createRun).toHaveBeenCalledWith({ type: "weekly_review", friday: "2026-11-27" }, "key-1")
  })
})
```

Autres `it` : entité légale refusée sur la société du propriétaire sans appel ; qualification refusée pour un lead en opposition ; `launchLeadJob` envoie `{ type: "qualify_lead", lead_id: PERSON_ID }` et enregistre la cible personne ; `launchAddLead({ name: null, company: "Acme" })` envoie `{ type: "add_lead", company: "Acme" }` sans `name`, cible page, sans garde ; société invalide refusée sans appel ; `launchPageJob` `SOURCE_LEADS` refusé quand le dernier sourcing est actif ; `2026-11-26` refusé (« Date de revue invalide ») ; rejeu (`created: false`) sans `recordJobRun` ; test du `05` sur `launchCompanyJob` repris à trois arguments.

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project server src/server/actions/agent-jobs.test.ts`
Expected: FAIL

- [ ] **Step 3: Écrire les lectures de faits et les actions** : un lancement commun privé (garde, `createRun`, `recordJobRun`, `revalidatePath`, journal) appelé par les quatre actions

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project server src/server/actions/agent-jobs.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/actions/agent-jobs.ts src/server/actions/agent-jobs.types.ts src/server/actions/agent-jobs.test.ts src/server/crm/companies.ts src/server/crm/leads.ts
git commit -m "feat(agent-jobs): launch the legal entity, qualification, addition and review jobs"
```

### Task 6: Garder et écarter des candidats

**Files:**
- Modify: `src/server/actions/agent-jobs.ts`, `agent-jobs.types.ts`, `agent-jobs.test.ts`

**Interfaces:**
- Consumes: `findSourcingCandidateById`, `triageSourcingCandidate` (amendé : `GARDE` vers `ECARTE`), `revalidateCandidateLists` (`01`), `latestRunOfTarget`, `recordJobRun` (Task 3), `relaunchArgs` (Task 2), `addLeadSchema` (Task 1)
- Produces:

```ts
export type KeepFailure = { candidateId: string; companyName: string; message: string }
export async function keepCandidates(candidateIds: readonly string[], clickKey: string): Promise<JobActionResult<{ launched: number; failures: readonly KeepFailure[] }>>
export async function dropCandidates(candidateIds: readonly string[]): Promise<JobActionResult<{ dropped: number }>>
```

Par candidat, dans l'ordre reçu : lecture (`findSourcingCandidateById(id, now)`) ; `A_TRIER` : arguments tirés de la société et du contact ; `GARDE` : dernier run du candidat lu par `getRun`, `failed` ou `interrupted` : arguments de `relaunchArgs`, actif : « Ajout déjà en cours », autre : « Candidat déjà gardé » ; arguments passés par `addLeadSchema`, refusés : « Nom ou société illisible pour l'agent : ajoutez-le par « Nouveau lead » » ; `createRun` avec `sha256(clickKey + ":" + candidateId)` en hexadécimal (`node:crypto`) ; créé : `recordJobRun` à cible candidat ; puis tri `GARDE` d'un candidat `A_TRIER` (un échec du tri n'annule pas le lancement). Quota : ce candidat et les suivants sont rendus en échec avec le message de quota, sans autre appel. `revalidateCandidateLists()` une fois à la fin. Écarter : `triageSourcingCandidate(id, "ECARTE", now)` par candidat, un refus (`already_triaged`, `not_found`) n'est pas compté.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
describe("keepCandidates", () => {
  it("launches the addition before the triage that erases the contact", async () => {
    vi.mocked(findSourcingCandidateById).mockResolvedValueOnce(sourcingCandidateRow({ id: C1, status: "A_TRIER", companyName: "Acme", contactName: "Jane Doe" }))
    vi.mocked(createRun).mockResolvedValueOnce(ok({ run: runOut({ id: "run-1", status: "queued" }), created: true }))
    vi.mocked(triageSourcingCandidate).mockResolvedValueOnce(ok({ id: C1 }))

    const result = await keepCandidates([C1], CLICK_KEY)

    expect(result).toEqual({ ok: true, value: { launched: 1, failures: [] } })
    expect(createRun).toHaveBeenCalledWith({ type: "add_lead", company: "Acme", name: "Jane Doe" }, expect.stringMatching(/^[0-9a-f]{64}$/))
    expect(vi.mocked(createRun).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(triageSourcingCandidate).mock.invocationCallOrder[0] ?? 0)
    expect(recordJobRun).toHaveBeenCalledWith({ runId: "run-1", job: "ADD_LEAD", target: { kind: "candidate", candidateId: C1 } })
  })
})
```

`sourcingCandidateRow(overrides?: Partial<SourcingCandidate>): SourcingCandidate` : fabrique en mémoire ajoutée à `src/testing/agent-jobs.ts` (distincte de `storedCandidate` du `01`, qui relit la base). Autres `it` :
- candidat sans contact : requête sans `name`
- quota sur le second de trois : `launched: 1`, deux échecs au message de quota, `createRun` appelé deux fois, tri appelé une fois
- société avec un guillemet double : échec « Nom ou société illisible… », aucun appel pour lui, le suivant part
- gardé à l'ajout `failed` : `createRun` avec le nom et la société de la requête lue, aucun tri
- gardé à l'ajout actif : échec « Ajout déjà en cours »
- rejeu (`created: false`) : aucun `recordJobRun`
- deux candidats d'un même clic : deux clés différentes ; le même candidat rejoué du même clic : la même clé
- `dropCandidates` : tri `ECARTE` de chaque identifiant, un `already_triaged` non compté

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project server src/server/actions/agent-jobs.test.ts`
Expected: FAIL

- [ ] **Step 3: Écrire `keepCandidates` et `dropCandidates`** ; identifiants validés (`z.uuid()`), clé du clic au motif du contrat ; journal `agent_job:candidates_kept` (`launched`, `failed`) et `agent_job:candidates_dropped` (`dropped`)

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project server src/server/actions/agent-jobs.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/actions/agent-jobs.ts src/server/actions/agent-jobs.types.ts src/server/actions/agent-jobs.test.ts src/testing/agent-jobs.ts
git commit -m "feat(agent-jobs): keep sourcing candidates as lead additions or drop them"
```

### Task 7: Lectures des derniers runs et des candidats de la vue

**Files:**
- Modify: `src/server/queries/job-runs.ts`, `src/server/queries/job-runs.test.ts`
- Modify: `src/server/queries/sourcing-candidates.ts` (lecture de la vue)

**Interfaces:**
- Consumes: `latestRunsByTarget`, `latestRunIdOf` (Task 3, `05`), `getRun`, `LastRun`, `runRetentionCutoff` (Task 1), `CandidateRunState`, `SourcingViewCandidate` (Task 2), `candidateFreshness`, `candidateRetentionCutoff` (`01`)
- Produces:

```ts
// src/server/queries/job-runs.ts
export function findCompanyLastRuns(): Promise<Readonly<Record<string, LastRun>>> // tous jobs
export function findLeadLastRuns(): Promise<Readonly<Record<string, LastRun>>> // clé : personId
export function findLastRun(job: CrmJob, target: JobRunTarget): Promise<LastRun | null>
export function findCandidateRuns(now: Date): Promise<Readonly<Record<string, CandidateRunState>>> // runs de moins de 30 jours
// src/server/queries/sourcing-candidates.ts
export function findSourcingViewCandidates(now: Date): Promise<readonly SourcingViewCandidate[]> // A_TRIER, et GARDE avec un run de moins de 30 jours ; échus ignorés
```

Un run purgé (`rejected` 404) est absent ; `unreachable` : absent des trois premières lectures (journalisé en `warn` une fois par rendu, comme au `05`), `{ kind: "unknown" }` dans `findCandidateRuns`.

- [ ] **Step 1: Écrire les tests qui échouent** (domaine et client mockés)

```ts
describe("findCandidateRuns", () => {
  it("marks the runs agent-os cannot read as unknown", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(new Map([["cd-1", { runId: "run-1", job: "ADD_LEAD" }]]))
    vi.mocked(getRun).mockResolvedValueOnce(fail({ code: "unreachable" }))

    const runs = await findCandidateRuns(NOW)

    expect(runs).toEqual({ "cd-1": { kind: "unknown" } })
  })
})
```

Autres `it` : run purgé absent de `findCandidateRuns` ; `findLeadLastRuns` rend le job de chaque run ; `findLastRun("SOURCE_LEADS", { kind: "page" })` rend `null` sans run. `findSourcingViewCandidates` est couvert par la recette (lecture Prisma sans règle propre).

- [ ] **Step 2: Lancer les tests, ils doivent échouer**

Run: `pnpm vitest run --project server src/server/queries/job-runs.test.ts`
Expected: FAIL

- [ ] **Step 3: Écrire les lectures** ; `findCandidateRuns` passe `runRetentionCutoff(now)` à `latestRunsByTarget("candidate", …)`

- [ ] **Step 4: Lancer les tests, ils doivent passer**

Run: `pnpm vitest run --project server src/server/queries/job-runs.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/queries/job-runs.ts src/server/queries/job-runs.test.ts src/server/queries/sourcing-candidates.ts
git commit -m "feat(agent-jobs): read the latest runs of every target and the sourcing view"
```

### Task 8: Bouton de job, badge et fil généralisés

**Files:**
- Create: `src/components/features/admin/agents/JobButton.tsx`, `src/components/features/admin/agents/PageJobButton.tsx`
- Modify: `src/components/features/admin/agents/JobBadge.tsx`, `JobThread.tsx`

**Interfaces:**
- Consumes: `LastRun`, `JOB_LABELS`, `JOB_ICONS`, `JOB_LAUNCHED_TOASTS`, `launchedFromText` (Task 1), `useJobThread` (`05`), `RUN_STATUS_*` (`05`), `isActiveRunStatus`, `launchPageJob`, `PageJobInput` (Task 5), `defaultClosingFriday`, `toIsoDate`
- Produces:

```ts
export function JobButton(props: {
  job: CrmJob; label: string; icon: IconComponent; size?: "sm"
  lastRun: LastRun | null
  launch: (idempotencyKey: string) => Promise<JobActionResult<{ runId: string }>>
  from: string; target: string | null
}): React.ReactNode
export function PageJobButton(props: { job: PageJobInput["job"]; label: string; icon: IconComponent; lastRun: LastRun | null }): React.ReactNode
```

`JobButton` (maquette `jobButton`, `docs/DESIGN.md` § Mapping, Bouton de job) : `outline`, `size` transmis ; au repos, clic : `launch(crypto.randomUUID())`, désactivé pendant l'appel, succès : toast `JOB_LAUNCHED_TOASTS[job]` (description « <target> · Telegram te prévient s'il attend une réponse et quand il se termine. », sans « <target> · » sans cible) puis `useJobThread().open({ runId, from, target, job })` ; erreur : toast destructif avec le message. Run de son job actif : glyphe d'état coloré à la place de l'icône, « · <état> » en `--muted-foreground`, `aria-label` « <label> : <état>, ouvrir le fil », clic qui ouvre le fil. `PageJobButton` (client) : `JobButton` dont `launch` appelle `launchPageJob` ; pour `WEEKLY_REVIEW`, `friday` vaut `toIsoDate(defaultClosingFriday(new Date()))`, calculé au clic dans le navigateur ; `from` et `target` : `JOB_DEFAULT_ORIGINS[job]` et `null`. `JobBadge` : `aria-label` « Ouvrir le fil du job <JOB_LABELS[run.job]> : <état> ». `JobThread` : titre « Fil du job · <JOB_LABELS[job]> », icône de carte `JOB_ICONS[job]`, `Marker` `launchedFromText(from, target)`.

- [ ] **Step 1: Écrire les composants et retoucher badge et fil**

- [ ] **Step 2: Vérifier**

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 3: Commit**

```bash
git add src/components/features/admin/agents
git commit -m "feat(agent-jobs): share a job button and label badges and threads by job"
```

### Task 9: Entreprise : « Pré-remplir » et run tous jobs confondus

**Files:**
- Modify: `src/components/features/admin/companies/LegalEntityCard.tsx`, `CompanyForm.tsx`, `company-detail.tsx`, `CompaniesTable.tsx`, `CompaniesViewPage.tsx`
- Modify: `src/app/admin/(protected)/entreprises/[id]/page.tsx`

**Interfaces:**
- Consumes: `JobButton` (Task 8), `launchCompanyJob` (Task 5), `findLastRun`, `findCompanyLastRuns` (Task 7), `buildCompanyDetail` (`05`)
- Produces: `LegalEntityCard({ …, action?: ReactNode })` posé en `FormCard` `action` ; `CompanyForm({ …, legalEntityAction?: ReactNode })`

La page d'édition lit `findLastRun("PREFILL_LEGAL_ENTITY", { kind: "company", companyId })` avec l'entreprise et passe, sauf pour une entreprise dont les `types` contiennent `MA_SOCIETE`, `<JobButton job="PREFILL_LEGAL_ENTITY" label="Pré-remplir" icon={Landmark} size="sm" launch={launchCompanyJob.bind(null, "PREFILL_LEGAL_ENTITY", company.id)} from={JOB_DEFAULT_ORIGINS.PREFILL_LEGAL_ENTITY} target={company.name} />` (maquette `compLegalAction`) ; la création n'a pas de bouton. Liste et vue détail : `findCompanyLastRuns()` sans job ; la vue détail montre « Arrêter le run » pour le run actif quel qu'en soit le job, « Enrichir » appelle `launchCompanyJob("ENRICH_COMPANY", …)`.

- [ ] **Step 1: Brancher la card, le formulaire, la page, la liste et la vue détail**

- [ ] **Step 2: Vérifier**

Run: `pnpm typecheck && just lint && just test-unit`
Expected: vert

- [ ] **Step 3: Vérifier au rendu** (`just dev`, agent-os local) : card Entité légale d'une entreprise cliente (bouton `sm` aligné en bas du titre, état pendant un run) et de la société du propriétaire (aucun bouton), à 1280 et 390 px, clair et sombre, comparées à `compLegalAction` par `getBoundingClientRect` et `getComputedStyle`

- [ ] **Step 4: Commit**

```bash
git add src/components/features/admin/companies "src/app/admin/(protected)/entreprises"
git commit -m "feat(agent-jobs): prefill the legal entity of a company from its form"
```

### Task 10: Lead : « Qualifier », colonne et ligne Run

**Files:**
- Modify: `src/components/features/admin/leads/QualificationCard.tsx`, `LeadForm.tsx`, `lead-detail.tsx`, `LeadsTable.tsx`, `lead-table-widths.ts`, `LeadsViewPage.tsx`
- Modify: `src/lib/crm/leads.ts` (`LEAD_FIELD_LABELS.run` : « Run »), `src/app/admin/(protected)/leads/[id]/page.tsx`

**Interfaces:**
- Consumes: `JobButton` (Task 8), `JobBadge`, `StopRunDialog`, `useJobThread`, `DetailAction` (`05`), `launchLeadJob` (Task 5), `settleAddLeadRuns` (Task 3), `findLeadLastRuns`, `findLastRun` (Task 7), `QualificationCard` (`01`)
- Produces: `QualificationCard({ …, action?: ReactNode })` ; `buildLeadDetail(…, run: { lastRun: LastRun | null; onQualify(): void; onStop(): void; onOpenThread(): void })` ; `LeadsTable({ …, lastRuns: Readonly<Record<string, LastRun>> })`

- Card Qualification (édition, maquette `leadQualifAction`) : `JobButton` `QUALIFY_LEAD` « Qualifier », icône `Gauge`, `size="sm"`, état du dernier run de qualification (`findLastRun` dans la page d'édition) ; absent pour un lead en opposition
- Vue détail (maquette `leadJobActions`, `leadDetail`) : ligne « Run » après « Score » du bloc Qualification (`JobBadge` ou valeur absente) ; `actions` : run actif de la fiche, « Arrêter le run » (`OctagonX`, `destructive`) qui ouvre `StopRunDialog` ; sinon « Qualifier » (`Gauge`, `outline`) ; lead en opposition : aucune action
- Liste (maquette `isLeads`) : colonne `run` de 120 px après `status` dans `LEAD_COLUMN_WIDTHS`, visible par défaut dans toutes les vues, masquable, ni tri ni facette ; `LeadsSection` appelle `settleAddLeadRuns(now)` puis lit `findLeadLastRuns()` avec les leads

- [ ] **Step 1: Brancher la card, la page d'édition, la vue détail et la liste**

- [ ] **Step 2: Vérifier**

Run: `pnpm typecheck && just lint && just test-unit`
Expected: vert

- [ ] **Step 3: Vérifier au rendu** : liste « Tous », vue détail d'un lead pendant une qualification (« Arrêter le run » entre « Fermer » et « Modifier »), card Qualification, à 1280 et 390 px, clair et sombre, comparées à `isLeads`, `leadDetail`, `leadQualifAction` ; largeur de la colonne Run vérifiée sur « En attente »

- [ ] **Step 4: Commit**

```bash
git add src/components/features/admin/leads src/lib/crm/leads.ts "src/app/admin/(protected)/leads/[id]"
git commit -m "feat(agent-jobs): qualify a lead and show its latest run"
```

### Task 11: « Nouveau lead » et « Rechercher et créer »

**Files:**
- Create: `src/components/features/admin/leads/AddLeadDialog.tsx`
- Modify: `src/components/features/admin/leads/LeadsViewPage.tsx`

**Interfaces:**
- Consumes: `addLeadSchema` (Task 1), `launchAddLead` (Task 5), `useJobThread` (`05`), `JOB_LAUNCHED_TOASTS`
- Produces: `AddLeadDialog(): React.ReactNode` (bouton d'en-tête « Nouveau lead » `default` à icône `Plus` et sa modale)

Modale (maquette `dlgAddLead`) : `Dialog` contrôlé `size="lg"`, titre « Nouveau lead », description « Rechercher et créer lance un job : fiche entreprise, signaux et critères, une question si besoin, puis un récap avant d'écrire. », deux champs en grille de deux colonnes (Nom, placeholder « Jane Doe » ; Société, placeholder « Acme »), erreurs de `addLeadSchema` sous leur champ ; pied : « Annuler » `outline`, « Créer vide » `outline` (vers `${ADMIN_LEADS_PATH}/nouveau`, valeurs non reportées), « Rechercher et créer » `default` à icône `Search`, désactivé pendant l'appel. Succès : modale fermée, toast « Ajout de lead lancé » (« <nom> · <société> · Telegram te prévient… », nom omis sans nom), fil ouvert (`from` « Leads », `target` « <nom> · <société> » ou la société). `LeadsViewPage` passe `actions={<AddLeadDialog />}` à la place de `create`.

- [ ] **Step 1: Écrire la modale et la brancher**

- [ ] **Step 2: Vérifier**

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 3: Vérifier au rendu** : modale à 1280 et 390 px, clair et sombre, comparée à `dlgAddLead` (largeur, pied à trois boutons) ; société vide refusée sous son champ sans requête réseau

- [ ] **Step 4: Commit**

```bash
git add src/components/features/admin/leads
git commit -m "feat(agent-jobs): search and create a lead from the new lead dialog"
```

### Task 12: Vue Sourcing

**Files:**
- Create: `src/app/admin/(protected)/leads/sourcing/page.tsx`
- Create: `src/components/features/admin/sourcing/SourcingViewPage.tsx`, `SourcingTable.tsx`, `SourcingActions.tsx`, `SourcingSelection.tsx`, `sourcing-detail.tsx`, `sourcing-table-widths.ts`
- Modify: `src/config/admin-nav-items.ts`, `src/lib/admin/routes.ts` (`ADMIN_SOURCING_PATH`)

**Interfaces:**
- Consumes: `findSourcingViewCandidates`, `findCandidateRuns`, `findLastRun` (Task 7), `settleAddLeadRuns` (Task 3), `sourcingRows`, `SourcingRow` (Task 2), `CANDIDATE_*` (Task 2), `keepCandidates`, `dropCandidates` (Task 6), `PageJobButton` (Task 8), `JobBadge`, `useJobThread` (`05`), `DataTable`, `DetailDialog`, `Checkbox`, `TitleCell`, `enumBadge`, `SIGNAL_FRESHNESS_LABELS`, `ZONE_LABELS`
- Produces:

```ts
export const ADMIN_SOURCING_PATH = "/admin/leads/sourcing"
export function SourcingSelectionProvider({ children }: { children: React.ReactNode }): React.ReactNode
export function useSourcingSelection(): { selected: readonly string[]; toggle(id: string): void; retain(ids: readonly string[]): void; clear(): void }
export const SOURCING_COLUMN_WIDTHS // pick 48, name 296, run 120, relevance 120, family 168, freshness 128, zone 128, contact 176, createdAt 112
```

- Page : `await getCurrentUser()`, `SourcingViewPage` ; menu : « Sourcing » entre « Stand-by » et « Tous » (`.claude/rules/shadcn-ui/admin.md`, vue d'une autre entité)
- `SourcingViewPage` : `SourcingSelectionProvider` autour d'`AdminListPage` (titre « Sourcing », sous-titre « Sortis du dernier sourcing, les plus pertinents d'abord. Garder lance un ajout de lead par candidat, suivi ici jusqu'à la fin de son run. »), `actions` : `SourcingActions` sous un `Suspense` (repli : boutons désactivés, motif de `NewActionHeaderButton`), table sous le `Suspense` de la page ; la section appelle `settleAddLeadRuns(now)` puis lit candidats et runs en parallèle
- `SourcingTable` (maquette `CAND_COLUMNS`, `candRows`) : `DataTable` sur `sourcingRows(…)` ; colonne `pick` d'en-tête vide, non masquable, `Checkbox` à `aria-label` « Sélectionner <société> » quand `selectable`, rien sinon ; Candidat (`TitleCell` société et intitulé, triable, recherche sur société et intitulé), Run (`JobBadge` qui ouvre le fil, `from` « Leads · Sourcing », `target` la société), Pertinence (badge `secondary` sans glyphe, triable par rang), Famille et Fraîcheur (badge `secondary` sans glyphe), Localité (`enumBadge`), Contact (`TitleCell` nom et poste ou valeur absente), Repéré le (date courte, triable) ; `noun` « candidat » ; état vide `Inbox`, « Aucun candidat », « Rien à trier. Lancez un sourcing via le bouton ci-dessus. » ; clic sur une ligne : détail ; `retain` des lignes présentes à chaque rendu
- Détail (maquette `candDetail`) : `DetailDialog` sans `onEdit` ni `actions`, titre société, sous-titre intitulé, badge de pertinence ; blocs Candidat (Famille, Fraîcheur, Localité, Repéré le, Run), Contact (Nom, Poste), Raison du match et Source (lien externe) en pleine largeur
- `SourcingActions` : `PageJobButton` `SOURCE_LEADS` « Lancer un sourcing » (`UserSearch`), « Écarter » `outline` (`X`), « Garder la sélection » `default` (`UserPlus`) suivi de « (N) » quand N > 0, les deux derniers désactivés sans sélection ou pendant l'appel ; Garder : `keepCandidates(selected, crypto.randomUUID())`, toast « N ajout(s) de lead lancé(s) » (« Un job par candidat · Telegram te prévient s'il attend une réponse et quand il se termine. »), avec les échecs nommés (« <société> : <message> ») quand il y en a, toast destructif si aucun n'est parti ; Écarter : toast « N candidat(s) écarté(s) » ; puis `clear()` et `router.refresh()`

- [ ] **Step 1: Écrire la route, le menu, la sélection, la table, le détail et l'en-tête**

- [ ] **Step 2: Vérifier**

Run: `pnpm typecheck && just lint && just test-unit`
Expected: vert

- [ ] **Step 3: Vérifier au rendu** : vue Sourcing avec un candidat à trier, un gardé en cours (sans case, badge) et un gardé en échec (case), à 1280 et 390 px, clair et sombre, comparée à la vue `atrier` (largeurs de colonnes, cases, en-tête, état vide) ; sélection gardée après une recherche puis vidée après « Écarter »

- [ ] **Step 4: Commit**

```bash
git add "src/app/admin/(protected)/leads/sourcing" src/components/features/admin/sourcing src/config/admin-nav-items.ts src/lib/admin/routes.ts
git commit -m "feat(agent-jobs): sort sourcing candidates in the sourcing view"
```

### Task 13: « Revue du jour » et « Préparer avec l'agent »

**Files:**
- Modify: `src/components/features/admin/prospecting-actions/ActionsViewPage.tsx`
- Modify: `src/components/features/admin/weekly-reviews/ReviewsViewPage.tsx`

**Interfaces:**
- Consumes: `PageJobButton` (Task 8), `findLastRun` (Task 7)

Actions de prospection (maquette `isActions`) : `PageJobButton` `DAILY_REVIEW` « Revue du jour » (`ListTodo`) à gauche de « Nouvelle action », sur toutes les vues. Revues hebdo (maquette `isRevue`) : `PageJobButton` `WEEKLY_REVIEW` « Préparer avec l'agent » (`Sparkles`) à gauche de « Clôturer la semaine », sur toutes les vues. Chacun lit son dernier run de page sous un `Suspense` (repli : bouton désactivé) ; les deux boutons d'en-tête s'espacent comme les actions d'en-tête existantes.

- [ ] **Step 1: Brancher les deux en-têtes**

- [ ] **Step 2: Vérifier**

Run: `pnpm typecheck && just lint`
Expected: vert

- [ ] **Step 3: Vérifier au rendu** : en-têtes des deux écrans à 1280 et 390 px, clair et sombre, comparés à `isActions` et `isRevue`

- [ ] **Step 4: Commit**

```bash
git add src/components/features/admin/prospecting-actions/ActionsViewPage.tsx src/components/features/admin/weekly-reviews/ReviewsViewPage.tsx
git commit -m "feat(agent-jobs): launch the daily and weekly reviews from their screens"
```

### Task 14: Exploitation, recette et run réel

**Files:**
- Modify: `docs/PRODUCTION.md`, `.claude/skills/verify/SKILL.md`

- [ ] **Step 1: `docs/PRODUCTION.md`** par `Skill[production-doc]` : `agent_job:candidates_kept` et `agent_job:candidates_dropped` rejoignent les événements `agent_job:*` du `05`, sans donnée personnelle

- [ ] **Step 2: Recette** par `Skill[verify-creator]` : le flux « Job d'enrichissement » du `05` devient « Jobs du CRM » (zones `server/actions/agent-jobs.ts`, `components/features/admin/agents/`, `components/features/admin/sourcing/`, écrans `entreprises`, `leads`, `leads/sourcing`, `actions-prospection`, `revues-hebdo`) : Pré-remplir, Qualifier, Rechercher et créer, Revue du jour, Préparer avec l'agent, Lancer un sourcing, garder deux candidats, en écarter un ; prérequis : agent-os local lancé

- [ ] **Step 3: Quality gate**

Run: `just lint && just typecheck && just test-unit && just test-integration`
Expected: vert, couverture au seuil du projet

- [ ] **Step 4: Run réel en local** (agent-os local, toolkit du `03`) : scénarios 1 à 9 du spec ; « Pré-remplir » absent de la société du propriétaire ; un ajout gardé en échec relancé ; formulaire d'entreprise enregistré après un pré-remplissage fil fermé : refus de version
Expected: scénarios observés, captures prises comme preuve de la vérification

- [ ] **Step 5: Commit**

```bash
git add docs/PRODUCTION.md .claude/skills/verify/SKILL.md
git commit -m "docs(agent-jobs): document candidate events and the CRM jobs verification flow"
```
