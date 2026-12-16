# Jobs de mission : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** lancer depuis l'en-tête de mission la revue du matin, la clôture du soir et le CRA de la semaine, exécutés par `agent-os`, un seul run à la fois par mission.

**Architecture:**
- **`agent-os`** : trois types de run qui exécutent les commandes du 08.
- **Ce dépôt** :
  - une cible de run « mission » (l'opportunité acceptée), sur le modèle des fiches ;
  - une Server Action de lancement ;
  - trois boutons dans `MissionHeader`, dont un bouton à menu pour les semaines du CRA ;
  - la règle des boutons réduits à leur seul glyphe, rendue carrée dans toute l'admin.
- **Design system et maquette** : alignés en dernière tâche.

**Tech Stack:** Next.js 16 (App Router, Server Actions), Prisma 7, Zod 4, shadcn/ui, Vitest ; Python 3.14, pydantic et pytest pour `agent-os` ; artifacts Claude par l'outil Artifact.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/09-jobs-missions-design.md`. Il s'appuie sur les plans du même dossier :
- `01` : `ClientMission`, `PhasePeriod`, `missionClientIdOf`, `seedAcceptedOpportunity`, `ADMIN_MISSIONS_PATH` ;
- `03` : `loadMissionPage`, `missionHeaderProps`, `MissionHeader` (props `{ client; missions; selectedId; dayPhaseLabel; ongoing; via }`), page Mission ;
- `05` : page CRA (qui rend `MissionHeader`), `monthWorkWeeks`, `weekHeading` ;
- `08` : commandes `mission-*`, domaine `missions` des jobs d'`agent-os`.

## Global Constraints

- **Ordre** : les 01, 03, 05 et 08 sont implémentés avant ce plan. La PR d'`agent-os` du 08 est fusionnée dans `develop` avant la Task 1 : sa release et son Deploy se sont faits à l'étape 7 de la Task 12 du 08.
- **Dépôts** : chemins relatifs à la racine de chacun, `agent-os` étant le dossier voisin `../agent-os`.
- **Valeurs** :
  - jobs `MISSION_DAILY_REVIEW`, `MISSION_DAILY_WRAP`, `MISSION_CRA` ;
  - types de run `mission_daily_review`, `mission_daily_wrap`, `mission_cra` ;
  - commandes `mission-daily-review`, `mission-daily-wrap`, `mission-cra` ;
  - arguments `"<id>"`, puis `"<id>" "<JJ/MM/AAAA>"` pour le CRA.
- **Libellés** :

| Job | Libellé | Toast | Origine | Glyphe |
|---|---|---|---|---|
| `MISSION_DAILY_REVIEW` | Revue du matin | Revue du matin lancée | Suivi mission | `Sun` |
| `MISSION_DAILY_WRAP` | Clôture du soir | Clôture du soir lancée | Suivi mission | `Moon` |
| `MISSION_CRA` | CRA de la semaine | CRA de la semaine lancé | Suivi mission | `FilePenLine` |

- **Messages** :
  - « Cette mission n'existe plus » ;
  - « Un run « `<libellé>` » est déjà en cours pour cette mission » ;
  - « Date de semaine invalide » ;
  - « Aucune semaine à écrire » ;
  - entrées du menu « Cette semaine » et « Semaine `<n>` », dates « JJ/MM → JJ/MM » ;
  - Telegram : « Revue du matin », « Clôture du soir », « CRA de la semaine · `<JJ/MM/AAAA>` ».
- **Tests** : AAA, noms en anglais au présent, données fictives (Acme, Globex), helpers dans `src/testing/`.
- **Commits** :
  - aucun `git commit` dans ce dépôt pendant l'exécution ;
  - dans `agent-os`, commit et PR sont un « point de reprise (propriétaire) », selon sa convention (`feat/jobs-missions` depuis `develop`).
- **Design system et maquette** : modifiés à la seule Task 9, dans la session principale (`.design-sync/NOTES.md`).

## Review Focus

- **Lundi 00 h 30 à Paris** : la semaine qui commence est « Cette semaine ». La page passe le jour de `zonedIsoDay(now)`, jamais `new Date()` en UTC. Contrôle en Task 7.
- **Bouton « Colonnes » ou « Filtres » avec son compteur au téléphone** : il garde sa largeur, seul un bouton réduit à son glyphe devient carré. Contrôle mesuré en Task 6.
- **Deux clics rapides sur deux semaines différentes du menu** : le premier lance, le second est refusé comme run actif et chaque semaine garde sa propre clé d'idempotence. Test en Task 4 (lancements simultanés), clé en Task 7.
- **Semaine à cheval sur deux mois dont un seul CRA est envoyé** : elle reste à écrire si l'autre part manque. Test en Task 2.
- **Opportunité repassée hors `ACCEPTEE` pendant qu'un run tourne** : la suite demandée depuis son fil est refusée. Test en Task 4.

---

### Task 1 : types de run de mission dans `agent-os`

**Files (`agent-os`):**
- Modify: `src/agent_os/domain/runs.py`, `src/agent_os/domain/jobs.py`, `src/agent_os/domain/profiles.py`, `src/agent_os/profiles/catalog.py`, `src/agent_os/profiles/parsing.py`, `src/agent_os/telegram/rendering.py`
- Modify: `tests/helpers/runs.py`, `tests/domain/test_jobs.py`, `tests/domain/test_profiles.py`, `tests/profiles/test_parsing.py`, `tests/telegram/test_rendering.py`, `tests/api/test_wire.py`
- Modify: `docs/BRAINSTORM.md`, `docs/ARCHITECTURE_AUTOMATION.md`, `docs/ARCHITECTURE.md`

**Interfaces:**
- Produces :
  - `RunType.MISSION_DAILY_REVIEW`, `RunType.MISSION_DAILY_WRAP`, `RunType.MISSION_CRA` (`auto()`, valeurs en snake case) ;
  - `OpportunityId = NewType("OpportunityId", str)` à côté de `LeadId` ;
  - `MissionDailyReviewJob(opportunity_id: OpportunityId)`, `MissionDailyWrapJob(opportunity_id: OpportunityId)`, `MissionCraJob(opportunity_id: OpportunityId, day: date)`, chacun avec `model` et `thinking` facultatifs, gelé, `require_job_text("opportunity_id", …)` dans `__post_init__` ;
  - les trois dans `JobRun`, `LaunchableRunRequest`, `RunRequest` et la branche sans pièce jointe d'`attachment_ids_of`.

- [ ] **Step 1 : branche** `feat/jobs-missions` depuis `develop` à jour (PR du 08 fusionnée)
- [ ] **Step 2 : écrire les tests**
  - `tests/helpers/runs.py` : `OPPORTUNITY_ID = OpportunityId("opportunity-1")`, `MISSION_DAILY_REVIEW_JOB`, `MISSION_DAILY_WRAP_JOB`, `MISSION_CRA_JOB = MissionCraJob(opportunity_id=OPPORTUNITY_ID, day=date(2027, 3, 1))`, ajoutés à `JOB_RUNS` ;
  - `test_jobs.py`, lignes du paramétrage (ids `mission-daily-review`, `mission-daily-wrap`, `mission-cra`) :
    - `exécute mission-daily-review "opportunity-1"` ;
    - `exécute mission-daily-wrap "opportunity-1"` ;
    - `exécute mission-cra "opportunity-1" "01/03/2027"` ;
  - `test_profiles.py` : `_JOB_COMMANDS` et `_RUN_OF_TYPE` portent les trois types, commandes `mission-daily-review`, `mission-daily-wrap`, `mission-cra` ;
  - `test_parsing.py` :
    - valides : `{"type": "mission_cra", "opportunity_id": "opportunity-1", "day": "2027-03-01"}` et les deux revues ;
    - refusés, le champ nommé sans sa valeur : `opportunity_id` vide, `opportunity_id` `'a"b'`, `day` absent, `day` `"2027-13-01"` ;
  - `test_rendering.py` : « Revue du matin », « Clôture du soir », « CRA de la semaine · 01/03/2027 », aucun `opportunity-1` dans un libellé ;
  - `test_wire.py` : `mission_cra` ajouté aux variantes paramétrées.
- [ ] **Step 3 : lancer, constater l'échec** : `uv run pytest tests/domain tests/profiles tests/telegram tests/api -x -q`, FAIL
- [ ] **Step 4 : implémenter** :
  - `job_arguments` : `_quoted(opportunity_id)` et pour le CRA `_quoted(opportunity_id, f"{day:%d/%m/%Y}")` ;
  - `initial_message` et `_end_instruction_of` : les trois jobs rejoignent la branche des jobs ;
  - `profile_for` : `_job_profile("mission-daily-review")`, `("mission-daily-wrap")`, `("mission-cra")` ;
  - `_FREE_TEXT_FIELDS` += `"opportunity_id"` ;
  - `run_label` : libellés de Global Constraints, date du CRA en `%d/%m/%Y`.
- [ ] **Step 5 : lancer, constater le succès** : même commande, PASS, puis `just lint`, `just typecheck`, `just test` verts
- [ ] **Step 6 : docs**, chacun par son skill :
  - `docs/BRAINSTORM.md` § jobs (`brainstorm-doc`) : les trois jobs de mission listés, la ligne « attendent la Feature 5 du portfolio » retirée ;
  - `docs/ARCHITECTURE_AUTOMATION.md` (`architecture-doc`) : les trois `type` dans le contrat de `POST /runs` ;
  - `docs/ARCHITECTURE.md` (`architecture-doc`) : missions et CRA retirés des commandes en attente.
- [ ] **Step 7 : point de reprise (propriétaire)** : commit et PR vers `develop`, fusionnée dès sa revue (release et Deploy : Task 9, Step 1)

---

### Task 2 : semaines à écrire du CRA

**Files:**
- Create: `src/lib/missions/cra-weeks.ts`
- Test: `src/lib/missions/cra-weeks.test.ts`

**Interfaces:**
- Consumes : `PhasePeriod` (`src/lib/missions/phases.ts`, 01), `monthWorkWeeks` (`src/lib/missions/activity-report-content.ts`, 05), `isoDayToDate`, `dateColumnIsoDay` (`src/lib/date-time.ts`)
- Produces :
  - `interface CraWeek { monday: Date; friday: Date; isoWeek: number; current: boolean }` (dates en UTC, comme les colonnes `@db.Date`) ;
  - `craWeeksToWrite(input: { phases: readonly PhasePeriod[]; reports: readonly { month: Date; sentAt: Date | null; content: string | null }[]; today: Date }): CraWeek[]` ;
  - `craWeekLabel(week: CraWeek): { label: string; meta: string }` ;
  - `isMondayIso(isoDay: string): boolean`.

- [ ] **Step 1 : écrire les tests** (project `unit`). Base : phase du 2027-01-04 au 2027-03-31 ; CRA de janvier envoyé le 2027-02-01 ; CRA de février en brouillon, contenu à « ## Semaine 5 : 01 au 05/02 », « ## Semaine 6 : 08 au 12/02 », « ## Semaine 7 : 15 au 19/02 » ; jour 2027-03-17.
  - `it("lists the current week then the missing past weeks, most recent first")` : `isoWeek` `[11, 10, 9, 8]`, `current` `[true, false, false, false]`, première semaine du 2027-03-15 au 2027-03-19
  - `it("skips every week of a sent report")` : février envoyé aussi, `[11, 10, 9]`
  - `it("keeps a week across two months while one of its parts lacks its heading")` : phase du 2027-03-01 au 2027-04-30, jour 2027-04-07, mars en brouillon avec les semaines 9 à 12, avril avec « ## Semaine 13 : 01 au 02/04 » : `[14, 13]` ; « ## Semaine 13 » ajoutée à mars : `[14]`
  - `it("ignores work days outside every phase")` : phases 2027-01-04 → 2027-01-29 et 2027-02-15 → 2027-03-31, aucun CRA, jour 2027-02-24 : `[8, 7, 4, 3, 2, 1]`
  - `it("returns nothing for a mission without phase")`
  - `it("keeps the current week even when written")` : base, mars en brouillon avec « ## Semaine 11 » : la semaine 11 reste en tête, `current: true`
  - `it("drops the current week once all its parts are sent")` : jour 2027-03-31, mars envoyé : aucune semaine `current`
  - `it("labels the current and the past weeks")` : « Cette semaine », meta « 15/03 → 19/03 » ; « Semaine 9 », meta « 01/03 → 05/03 »
  - `it("tells whether an ISO day is a Monday")` : `"2027-03-01"` vrai, `"2027-03-03"` faux
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/missions/cra-weeks.test.ts`, FAIL
- [ ] **Step 3 : implémenter** :
  - parts d'une semaine par `monthWorkWeeks` de chaque mois touché ;
  - un jour compte s'il est ouvré et couvert par une phase (bornes incluses) ;
  - une part est écrite quand le CRA de son mois est envoyé, ou que son contenu porte une ligne qui commence par `## Semaine <n>` suivi d'un espace ou de « : » ;
  - semaines candidates de la semaine du premier début de phase à celle de `today`.
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 3 : cible de run « mission »

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<horodatage>_crm_job_runs_mission/migration.sql`
- Modify: `src/server/crm/job-runs.ts`, `src/testing/prisma.ts`
- Test: `src/server/crm/job-runs.integration.test.ts`

**Interfaces:**
- Consumes : `seedAcceptedOpportunity` (01), `OpportunityId`, `opportunityIdSchema` (`src/lib/ids.ts`)
- Produces :
  - `CrmJob` : `MISSION_DAILY_REVIEW`, `MISSION_DAILY_WRAP`, `MISSION_CRA` ;
  - `CrmJobRun.opportunityId String?`, relation `opportunity Opportunity? @relation(fields: [opportunityId], references: [id], onDelete: Cascade)`, `@@index([opportunityId, createdAt])`, `Opportunity.jobRuns CrmJobRun[]` ;
  - `JobRunTarget` += `{ kind: "mission"; opportunityId: OpportunityId }` ;
  - `seedMissionTarget(data?: Partial<Prisma.OpportunityUncheckedCreateInput>): Promise<{ kind: "mission"; opportunityId: OpportunityId }>` (`src/testing/prisma.ts`).

- [ ] **Step 1 : écrire le test** (project `integration`) : `it("reads back a mission target from a recorded run")` : `recordJobRun({ runId: "run-1", job: "MISSION_DAILY_REVIEW", target })`, puis `jobRunOf("run-1")` vaut `{ job: "MISSION_DAILY_REVIEW", target }` et `latestRunOfTarget(target)` vaut `{ runId: "run-1", job: "MISSION_DAILY_REVIEW" }`
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/crm/job-runs.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** :
  - schéma puis `just db-migrate crm_job_runs_mission` ;
  - commentaire du modèle : un job de page n'a ni entreprise, ni personne, ni candidat, ni mission ;
  - `NO_TARGET` += `opportunityId: null`, `matchOf` et `targetOf` (après le candidat), `jobRunOf` lit la colonne.
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS, puis `just typecheck`

---

### Task 4 : lancement d'un job de mission

**Files:**
- Create: `src/server/missions/mission-jobs.ts`
- Modify: `src/server/crm/agent-jobs.ts`
- Modify: `src/server/agent-os/openapi.json` (copie depuis la branche de la Task 1)
- Test: `src/server/crm/agent-jobs.integration.test.ts`

**Interfaces:**
- Consumes : `JobRunTarget` mission, `seedMissionTarget` (Task 3)
- Produces :
  - `findMissionJobFacts(opportunityId: OpportunityId, db: Prisma.TransactionClient): Promise<{ opportunityId: OpportunityId } | null>`, `null` pour une opportunité absente ou hors `ACCEPTEE` ;
  - `LaunchError` += `{ code: "mission_gone" }` ;
  - `JobLaunch` += `{ job: "MISSION_DAILY_REVIEW" | "MISSION_DAILY_WRAP"; opportunityId: OpportunityId }` et `{ job: "MISSION_CRA"; opportunityId: OpportunityId; day: string }` (jour ISO d'un lundi).

- [ ] **Step 1 : contrat** : `just agent-os-contract` sur la branche `feat/jobs-missions` d'`agent-os` (la recette affiche `git describe --dirty`). Les types générés portent `mission_cra`.
- [ ] **Step 2 : écrire les tests** (project `integration`), `describe("launchJob on a mission")` :
  - `it("records a mission job run on its opportunity with the request sent to agent-os")` : `launchJob({ job: "MISSION_CRA", opportunityId, day: "2027-03-01" }, "key-1")` ; `createRun` appelé avec `{ type: "mission_cra", opportunity_id: opportunityId, day: "2027-03-01" }` et `"key-1"` ; `latestRunOfTarget(target)` vaut `{ runId: RUN_1, job: "MISSION_CRA" }`
  - `it("refuses any mission job while another run of the same mission is active")` : run `MISSION_DAILY_REVIEW` enregistré et `running` ; `MISSION_DAILY_WRAP` rend `{ code: "run_active", job: "MISSION_DAILY_REVIEW" }`, `createRun` jamais appelé
  - `it.each` sous `it("refuses a mission job on an opportunity no longer accepted or deleted")` : opportunité `EN_PAUSE`, puis identifiant sans opportunité : `{ code: "mission_gone" }`, `createRun` jamais appelé
  - `it("launches a single run under two simultaneous launches on the same mission")` : `useSlowAgentOs`, revue du matin et CRA lancés ensemble : un succès, un `run_active`, `countRuns()` vaut 1
  - `it("refuses a follow-up of a mission run once the opportunity is no longer accepted")` : run enregistré, opportunité passée `EN_PAUSE` : `followUpRefusalOf({ job: "MISSION_DAILY_REVIEW", target })` vaut `{ code: "mission_gone" }`
- [ ] **Step 3 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/crm/agent-jobs.integration.test.ts`, FAIL
- [ ] **Step 4 : implémenter** :
  - `planOf` : demandes `{ type: "mission_daily_review" | "mission_daily_wrap", opportunity_id }` et `{ type: "mission_cra", opportunity_id, day }`, cible `mission`, `lockScope` `mission:<id>` ;
  - `missionRefusalOf(opportunityId, db): Promise<LaunchError | null>`, appelé par `refusalOf` pour les trois jobs et par `followUpRefusalOf` pour une cible `mission` (le `relaunchOf` du serveur reste aux fiches entreprise et lead).
- [ ] **Step 5 : lancer, constater le succès** : même commande, PASS

---

### Task 5 : Server Action, libellés et panneau des runs

**Files:**
- Modify: `src/lib/schemas/agent-job.ts`, `src/server/actions/agent-jobs.ts`, `src/server/actions/agent-jobs.types.ts`
- Modify: `src/lib/agent-jobs/jobs.ts`, `src/lib/agent-jobs/active-runs.ts`, `src/lib/schemas/active-runs.ts`, `src/server/queries/job-runs.ts`
- Modify: `src/components/features/admin/agents/ActiveRunsPanel.tsx`
- Test: `src/server/actions/agent-jobs.test.ts`, `src/lib/agent-jobs/active-runs.test.ts`

**Interfaces:**
- Consumes : `isMondayIso` (Task 2), `JobLaunch` mission (Task 4), `missionClientIdOf` (01)
- Produces :
  - `MISSION_DAILY_JOBS = ["MISSION_DAILY_REVIEW", "MISSION_DAILY_WRAP"] as const`, `type MissionDailyJob` ;
  - `WEEK_DATE_INVALID_MESSAGE = "Date de semaine invalide"`, `weekMondaySchema` (`z.iso.date` avec `abort: true`, puis `isMondayIso`) ;
  - `missionJobSchema` : union discriminée sur `job`, `{ job: z.enum(MISSION_DAILY_JOBS), opportunityId }` et `{ job: z.literal("MISSION_CRA"), opportunityId, day: weekMondaySchema }` ;
  - `type MissionJobInput = z.infer<typeof missionJobSchema>` (`agent-jobs.types.ts`) ;
  - `launchMissionJob(rawInput: MissionJobInput, rawIdempotencyKey: string): Promise<JobActionResult<{ runId: string }>>` ;
  - `MISSION_JOBS` (les trois, `satisfies readonly CrmJob[]`) et `isMissionJob(job: CrmJob): boolean` (`jobs.ts`) ;
  - `RunTargetRef` += `{ kind: "mission"; id: string }` ; `Relaunch` += `{ kind: "mission"; job: MissionDailyJob; opportunityId: string }`.

- [ ] **Step 1 : écrire les tests**
  - `agent-jobs.test.ts` (project `server`) :
    - `it("launches a mission job through the domain and revalidates the mission pages")` : `launchJob` reçoit `{ job: "MISSION_CRA", opportunityId, day: "2027-03-01" }` et la clé ; `revalidatePath("/admin/missions", "layout")`
    - `it("refuses a weekly report launch whose day is not a Monday")` : `day: "2027-03-03"` rend `{ ok: false, message: "Date de semaine invalide" }`, `launchJob` jamais appelé
    - `it("names the mission when one of its runs is already active")` : `run_active` sur `MISSION_DAILY_REVIEW` rend « Un run « Revue du matin » est déjà en cours pour cette mission »
  - `active-runs.test.ts` (project `unit`) :
    - `it.each` sous `it("relaunches a failed daily review or wrap on the same mission")` : `{ kind: "mission", job, opportunityId: "opportunity-1" }`
    - `it("never relaunches a failed weekly report")` : `MISSION_CRA` rend `null`
    - `it("keeps the latest run per job and per mission")` : deux revues du matin sur la même mission, une sur une autre, une clôture sur la première : trois runs, dont la revue la plus récente
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project server src/server/actions/agent-jobs.test.ts` et `pnpm vitest run --project unit src/lib/agent-jobs/active-runs.test.ts`, FAIL
- [ ] **Step 3 : implémenter** :
  - libellés, toasts et origines de Global Constraints ;
  - `REVALIDATED_PATHS` des trois jobs et `FOLLOW_UP_REVALIDATED_PATHS.mission` : `[ADMIN_MISSIONS_PATH]` ;
  - `runActiveMessage` dit « pour cette mission » quand `isMissionJob` ;
  - `mission_gone` rend « Cette mission n'existe plus » ;
  - `findActiveJobRuns` lit `opportunityId` et le nom du client de l'opportunité, à défaut celui de l'intermédiaire ;
  - `runTargetOf` range un run de mission avant le cas de l'ajout de lead ;
  - `launcherOf` relance par `launchMissionJob`.
- [ ] **Step 4 : lancer, constater le succès** : mêmes commandes, PASS, puis `just typecheck`

---

### Task 6 : boutons réduits à leur seul glyphe, carrés

**Files:**
- Modify: `src/components/layout/admin/AdminPageShell.tsx`

**Interfaces:**
- Produces : `PHONE_COMPACT_BUTTONS`, dont le sélecteur de taille vise le parent direct d'un `[data-compact-label]` qui ne porte pas de `[data-slot=badge]`, quel que soit son `data-slot`.

- [ ] **Step 1 : implémenter** : sous `sm`, `aspect-square` et `px-0` sur ce parent, à la place du `px-2` limité à `data-slot=button`. Si le padding du bouton l'emporte au rendu, poser ces utilitaires en `!`, avec le pourquoi en commentaire.
- [ ] **Step 2 : vérifier au rendu mesuré** (`.claude/skills/verify/SKILL.md`, `just dev-login`, 360 px, tailles des `getBoundingClientRect`) :
  - 32 × 32 : « Nouvelle entreprise », « Nouveau lead », « Revue du jour », « Nouvelle action », « Préparer avec l'agent », « Clôturer la semaine », « Nouveau tag », « Nouvelle clé », « Déposer un fichier », « Ne plus contacter » ;
  - « Colonnes » à compteur : largeur relevée avant le changement, inchangée ; « Filtres » sans compteur : carré à sa hauteur ;
  - à 1280 px, aucun bouton ne change.

---

### Task 7 : boutons de l'en-tête de mission

**Files:**
- Modify: `src/components/features/admin/agents/job-icons.ts`, `src/components/features/admin/agents/JobButton.tsx`, `src/components/features/admin/agents/JobButtonSlot.tsx`
- Create: `src/components/features/admin/agents/JobMenuButton.tsx`
- Create: `src/components/features/admin/missions/MissionJobButtons.tsx`
- Modify: `src/components/features/admin/missions/MissionHeader.tsx`
- Modify: `src/app/admin/(protected)/missions/[companyId]/page.tsx`, `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx`

**Interfaces:**
- Consumes : `craWeeksToWrite`, `craWeekLabel` (Task 2), `launchMissionJob` (Task 5), `loadMissionPage` (03), `PHONE_COMPACT_BUTTONS` rendu carré (Task 6), `zonedIsoDay`, `isoDayToDate`, `dateColumnIsoDay`
- Produces :
  - `ActiveJobButton({ job, label, size, run, target })` : rendu d'un run actif tiré de `JobButton`, qui l'emploie ;
  - `interface JobChoice { key: string; label: string; meta: string; tone: "current" | "missing"; launch: (idempotencyKey: string) => Promise<JobActionResult<{ runId: string }>> }` ;
  - `JobMenuButton({ job, label, size, lastRun, target, choices, emptyLabel })` (client) et `JobMenuButtonSlot` (`JobButtonSlot.tsx`, même cadre `Slot` que `JobButtonSlot`) ;
  - `MissionJobButtons({ mission, clientName, today }: { mission: ClientMission; clientName: string; today: Date })` (serveur) ;
  - `MissionHeader` : prop `actions?: ReactNode`, ajoutée aux props du 03 (`client`, `missions`, `selectedId`, `dayPhaseLabel`, `ongoing`, `via`).

- [ ] **Step 1 : glyphes et bouton à menu** :
  - `JOB_ICONS` : `Sun`, `Moon`, `FilePenLine` ;
  - `JobMenuButton` au repos : `Button` `outline`, glyphe du job, puis `CompactLabel` qui contient le libellé et `ChevronDown` (masqués ensemble au téléphone) ;
  - son `DropdownMenu` : une entrée par choix, `CalendarDays` pour `current`, `CircleAlert` en `text-warning` pour `missing`, `meta` en mono ;
  - chaque entrée lance par `useLaunchJob` sous la portée `choice.key` ;
  - sans choix : bouton désactivé dans `FocusableTooltip` (`emptyLabel`) ;
  - run actif du job : `ActiveJobButton`.
- [ ] **Step 2 : `MissionJobButtons`** :
  - revue du matin et clôture du soir : `JobButtonSlot`, cible `{ kind: "mission", opportunityId: mission.id }`, `launch={launchMissionJob.bind(null, { job, opportunityId: mission.id })}`, `target={clientName}`, rendus si `mission.ongoing` ;
  - CRA : `JobMenuButtonSlot`, choix tirés de `craWeeksToWrite({ phases: mission.phases, reports: mission.activityReports, today })` :
    - clé `cra:<lundi ISO>` ;
    - `launch` lié à `{ job: "MISSION_CRA", opportunityId: mission.id, day: <lundi ISO> }` ;
    - libellés de `craWeekLabel` ;
    - `emptyLabel` « Aucune semaine à écrire ».
- [ ] **Step 3 : en-tête et pages** :
  - `MissionHeader` rend `actions` après la phase et le badge, dans un conteneur qui applique lui-même `PHONE_COMPACT_BUTTONS` (import d'`AdminPageShell.tsx`, comme `FormPage.tsx` et `DataTable.tsx`) : les pages Mission et CRA suivent `AdminFormPage` et ne passent pas par `AdminPageShell`, qui seul l'applique à ses actions ;
  - le groupe des boutons ne se coupe jamais (`flex-nowrap`) et passe en entier à la ligne, calé à gauche au téléphone, à droite dès `sm`. Un `Separator` vertical le précède dès `sm` ;
  - les deux pages passent `actions={<MissionJobButtons … />}`, avec `today = isoDayToDate(zonedIsoDay(now))` et le nom du client de `loadMissionPage` (03).
- [ ] **Step 4 : vérifier** :
  - `just typecheck` et `just lint` verts ;
  - sur `just dev`, contre un faux agent-os jetable (recette `/verify`, relais), page de la mission de démonstration Acme via Globex à 1280 px : trois boutons libellés après « via Globex ». Un lancement ouvre le fil sur « Lancé depuis Suivi mission · Acme » et un second lancement est refusé par le toast de Global Constraints ;
  - menu du CRA conforme au scénario 3 du spec sur des CRA semés ;
  - mission terminée : revues absentes, CRA désactivé avec son infobulle ;
  - à 360 px : boutons carrés de 32 px sur la ligne de la phase et du badge. Avec un intermédiaire au nom long, le groupe passe entier à la ligne ;
  - horloge du navigateur et du serveur au lundi 00 h 30 à Paris (Review Focus) : « Cette semaine » est la semaine qui commence.

---

### Task 8 : docs et recette de ce dépôt

**Files:**
- Modify: `docs/ARCHITECTURE.md`, `docs/PRODUCTION.md`
- Modify: `.claude/skills/verify/SKILL.md`

- [ ] **Step 1 : `docs/ARCHITECTURE.md`** par `Skill[architecture-doc]` : le verrou de lancement vaut aussi par mission ; `CrmJobRun` se rattache aussi à une mission.
- [ ] **Step 2 : `docs/PRODUCTION.md`** par `Skill[production-doc]` :
  - `target` `mission` sur `agent_job:launched` et `agent_job:last_runs_unavailable` ;
  - ligne « Contrat OpenAPI d'`agent-os` » : un nouveau type de run se déploie dans `agent-os` avant l'app, qui sinon reçoit un `422`.
- [ ] **Step 3 : recette** (écrite directement) :
  - flux « Jobs du CRM » : jobs de mission contre le faux agent-os (boutons, menu, refus, fil) ;
  - flux « Runs en cours » : relance d'une clôture du soir en échec, CRA en échec absent du panneau ;
  - ligne des écrans `missions` ;
  - mesure des boutons carrés au téléphone.

---

### Task 9 : contrat, gate, design system, maquette et déploiement

**Moment** : après la chaîne de revue et le `/verify` de `/implement-subproject`, avant le commit, dans la session principale (un sous-agent n'a pas toujours l'outil Artifact).

**Files:**
- Modify: `src/server/agent-os/openapi.json`, `docs/VERSIONS.md`, `docs/DESIGN.md`
- Modify (design system, artifact et `.design-sync/design-system/`) : `components/bundle.css`, `components/AdminPageShell/README.md`, `github.md`, `design-system.json`
- Modify (maquette, artifact et `.design-sync/maquette/`) : `Espace admin.dc.html`

- [ ] **Step 1 : release et déploiement d'`agent-os` (propriétaire)**, selon son `docs/PRODUCTION.md` :
  - la PR de la Task 1 est déjà fusionnée dans `develop` ;
  - PR `develop` vers `main` en squash titrée `feat:` (nouveau type de run), PR release-please mergée (tag) ;
  - Deploy lancé à la main dans Dokploy juste après le tag, sans run en cours (celui du 08 fait avant).
- [ ] **Step 2 : contrat sur le tag** :
  - `just agent-os-contract` avec `../agent-os` sur le tag de la release ;
  - le diff de `openapi.json` contre la copie de la Task 4 est vide ;
  - ligne agent-os de `docs/VERSIONS.md` par `Skill[versions-doc]`.
- [ ] **Step 3 : gate** : `just lint`, `just typecheck`, `just test`, `just build` verts
- [ ] **Step 4 : design system** (`.design-sync/NOTES.md`) :
  - relire les fichiers distants et garder une copie intacte ;
  - règle `[data-compact-buttons]` de `bundle.css` alignée sur la Task 6 ;
  - fiche `AdminPageShell` : bouton réduit à son seul glyphe, carré ;
  - publier, `design-system.json` en dernier avec son `lastChange`, puis `github.md` ;
  - rapatrier la copie locale.
- [ ] **Step 5 : maquette** :
  - écran `isMissions` : les trois boutons par `jobButton` après la phase et le badge, le CRA en menu des semaines ;
  - libellés et glyphes des trois jobs dans les tables `JOB_LABELS` et `JOB_ICONS` de son script ;
  - publier par l'outil Artifact après relecture du distant, puis rapatrier la copie locale ;
  - `_ds/` n'est pas touché ;
  - contrôle : rendu de l'écran à 1280 px et 360 px.
- [ ] **Step 6 : `docs/DESIGN.md`** par `Skill[design-doc]`. La ligne « Bouton de job » du Mapping décrit déjà `JobMenuButton` (choix au repos, désactivé sans choix, glyphe au téléphone). Une fois la maquette réalignée (Step 5), il reste :
  - les deux arbitrages du 2026-12-09 (boutons de l'en-tête de mission, bouton réduit à son seul glyphe) quittent § Arbitrages ;
  - ce que cette ligne ne dit pas encore la rejoint : revue du matin `Sun`, clôture du soir `Moon` et CRA `FilePenLine` à droite de la phase du jour et du badge dans l'en-tête de mission, le groupe passant en entier à la ligne quand la place manque ; bouton réduit à son glyphe carré à la hauteur de son palier (32 px, 28 px en `sm`), sa largeur gardée avec un compteur.
- [ ] **Step 7 : déploiement de l'app (propriétaire)** : release de ce dépôt après celle d'`agent-os`, puis un essai sur la mission fictive Acme via Globex : revue du matin jusqu'à sa proposition (« Refuser »), puis menu du CRA.
