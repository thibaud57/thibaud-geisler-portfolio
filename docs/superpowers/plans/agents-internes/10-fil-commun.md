# Fil commun des runs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rendre le même fil dans la fenêtre d'un job, de l'assistant et d'un run de dev à partir du contrat commun d'agent-os : messages du propriétaire en bulle avec leurs pièces, étapes d'outils nommées et regroupées, avancement en bandeau, trombone sur chaque saisie.

**Architecture:** Le contrat régénéré traverse le relais SSE tel quel. Un seul réducteur (`reduceThread`) produit le fil de toute surface : tours du propriétaire, blocs d'étapes où les sous-agents portent leurs étapes, liste de tâches à part. Des fonctions pures donnent le titre d'une étape et le résumé d'un groupe ; le nom d'une fiche vient d'une route de lecture, par lot. Les composants du fil sont partagés, seuls l'en-tête, les textes d'état et la saisie changent d'une fenêtre à l'autre.

**Tech Stack:** Next.js 16 (App Router, Route Handlers), React 19, TypeScript strict, Tailwind 4, shadcn/ui `radix-nova` (`Trace`, `Bubble`, `Attachment`, `Marker`, `Item`, `InputGroup`), zod, Prisma, Vitest (projets `dom`, `node`, `server`, `integration`), Testing Library.

**Spec:** `docs/superpowers/specs/agents-internes/10-fil-commun-design.md`

## Global Constraints

- Livrés avant ce plan : la version d'agent-os qui porte `message`, `tool.target`, `tool.label`, `tool.agent_id`, les pièces de `answer` et de `message`, `todo`, `agent` et `entity` pour tout run, `attachments` sur la réponse et sur la suite ; la règle de proposition du toolkit freelance (question réduite aux suppressions) ; le sub-project 05 de la Feature 9, sur `feat/suivi-du-cycle-de-developpement`, base de ce plan (`RunThreadFrame`, `DevRunThread`, `AnswerPrompt`, `TraceEntry`, `RunProgressList`, `thread-segments`, `thread-activity`). Les noms de ses fichiers sont vérifiés sur `edf5d82e`
- Chaque tâche laisse `just typecheck` vert : un type élargi dans une tâche reçoit dans la même tâche le minimum qui fait compiler ses lecteurs
- Six arbitrages priment sur la maquette (`docs/DESIGN.md` § Maquette et design system externes > Arbitrages, 2026-12-23) ; lire `jobThreadPanel`, `devThreadPanel` et `assistantPanel` dans `.design-sync/maquette/` avant tout composant (`.claude/rules/design/claude-design.md`). Hors de ces six points et de la narration gardée en entier (`docs/BRAINSTORM.md` Feature 4, Fil commun), le rendu du sub-project 05 de la Feature 9 ne change pas
- Toute valeur visuelle vient d'un token ou d'une échelle de `docs/DESIGN.md` ; `cn()` ; aucun `cursor-*` ajouté ; libellés en français en dur, apostrophe droite
- Aucune branche par type de run dans `src/lib/agent-jobs/` ; un fil d'avant la release d'agent-os se lit comme aujourd'hui
- Jamais le nom d'une personne opposée à la prospection, ni le titre d'une action qui lui est liée, dans le fil : `labelOf` passe par le masque de chaque définition
- `getCurrentUser()` en première ligne de chaque action et de chaque Route Handler ; schémas zod dans `src/lib/schemas`
- Tests : colocalisés, AAA sans commentaire, noms en anglais au présent, helpers de `src/testing/`, valeurs fictives (Jane Doe, Acme, `example.com`) ; aucun test du rendu d'un composant du registry
- Vérification par tâche : `just vitest <fichiers de la tâche>`, `just lint-code`, `just typecheck` ; le rendu par `/verify` sur le faux agent-os, à 380 px puis 320 px, thème clair et sombre

## Review Focus

- Étape d'un sous-agent reçue avant l'événement `agent` de ce sous-agent : elle le rejoint dès qu'il arrive (Task 3)
- Événement `tool` fini dont le départ manque (flux repris en cours) : la ligne existe, sans durée, avec sa cible (Task 3)
- Vingt fiches lues d'un coup : une seule requête de libellés part ; un fil rejoué de cent vingt fiches en envoie trois (Task 5)
- Identifiant d'une déclaration (`urssaf:2027-02`) : la référence se coupe au premier `:` seulement (Task 5)
- Réponse à un ticket : le run repasse en file, sa narration reste affichée (Task 8)
- Texte tapé pendant le travail, puis question : le même texte part comme réponse, la saisie n'a pas été remontée (Task 11)
- Bandeau déplié sur trente tâches dans une fenêtre de 360 px de haut : il défile, le fil reste visible (Task 8)

---

### Task 1: Contrat régénéré, relais et faux agent-os

**Files:**
- Modify: `src/server/agent-os/openapi.json` (par `just agent-os-contract`), `src/server/agent-os/events.ts`, `src/lib/agent-os/run-events.ts`
- Modify: `src/lib/agent-jobs/thread.ts` (branche `message` neutre), `src/testing/agent-os.ts`, `src/testing/agent-os-fixtures.ts`, `src/testing/thread-entries.ts`
- Modify: `src/app/admin/(protected)/api/runs/[id]/events/route.test.ts`, `src/components/features/admin/agents/use-run-events.test.ts`, `src/lib/assistant/conversations.test.ts` (littéraux `tool`)
- Modify: `.claude/skills/verify/scripts/_agent-os.mjs`
- Test: `src/server/agent-os/events.test.ts`, `src/lib/agent-os/run-events.test.ts`

**Interfaces:**
- Consumes: types générés de `src/generated/agent-os/`
- Produces (`src/lib/agent-os/run-events.ts`) :
  - `type StepTarget = { kind: "entity"; entity: string; id: string | null } | { kind: "path"; path: string }`
  - `type AttachmentRef = { id: string; name: string; mediaType: string; sizeBytes: number }`
  - `RunEvent` : `tool` gagne `target: StepTarget | null`, `label: string | null`, `agentId: string | null` ; `answer` gagne `attachments: AttachmentRef[]` ; nouveau `{ type: "message"; text: string; attachments: AttachmentRef[] }`
  - builders existants de `agent-os-fixtures.ts` et de `thread-entries.ts` étendus de ces champs, un builder de `message` ajouté à chacun
  - faux agent-os : émet `message`, `tool` enrichi, `todo`, `agent` ; sert `POST /attachments`, `POST /runs/{id}/messages` et `POST /runs/{id}/answer` avec `attachments` ; `GET /runs/{id}/attachments/{attachment_id}` rend aussi une pièce citée, avec son type et ses octets (image, PDF) ; une panne forcée peut porter son code (`{"status":409,"code":"attachment_unavailable"}`)

- [ ] **Step 1: Régénérer le contrat**

Run: `just agent-os-contract <dossier d'agent-os qui porte cette version>`
Expected: `openapi.json` porte `MessageEventOut`, `EntityTargetOut`, `PathTargetOut`, `AttachmentRefOut`

- [ ] **Step 2: Write the failing tests**

- `relays the target, label and agent of a tool event` (`it.each` : cible fiche, cible fichier, sans cible)
- `relays a message event with its attachments` ; `relays the attachments of an answer`
- `reads an event written before the release` : `tool` dont `target`, `label` et `agent_id` sont nuls (agent-os relit ainsi ses anciennes lignes, les trois clés sont obligatoires au contrat) ; `answer` sans `attachments` → liste vide
- `keeps skipping an unknown kind`

- [ ] **Step 3: Run to verify they fail**

Run: `just vitest src/server/agent-os/events.test.ts src/lib/agent-os/run-events.test.ts`
Expected: FAIL

- [ ] **Step 4: Implement**

- `agentOsEventSchema` : genre `message` ; `toRunEvent` recopie les champs un à un, en camelCase
- `reduceThread` : `case "message": return acc`, le temps de la Task 2

- [ ] **Step 5: Run to verify they pass**

Run: `just vitest src/server/agent-os src/lib/agent-os src/lib/agent-jobs && just lint-code && just typecheck`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/server/agent-os/ src/lib/ src/testing/ src/app/admin/ src/components/features/admin/agents/use-run-events.test.ts .claude/skills/verify/scripts/_agent-os.mjs
git commit -m "feat(agents): contrat commun d'agent-os relayé au fil"
```

---

### Task 2: Tour du propriétaire et textes dans le modèle

**Files:**
- Modify: `src/lib/agent-jobs/thread.ts`, `src/lib/agent-jobs/thread-segments.ts`, `src/lib/dev/run-thread.ts` (`reduceDevThread` adapté, gardé jusqu'à la Task 8)
- Modify: `src/components/features/admin/agents/ThreadItems.tsx` (segment `owner` rendu au minimum)
- Test: `src/lib/agent-jobs/thread.test.ts`, `src/lib/agent-jobs/thread-segments.test.ts`, `src/lib/dev/run-thread.test.ts`

**Interfaces:**
- Consumes: Task 1 (`RunEvent`, `AttachmentRef`)
- Produces :
  - `type OwnerAttachment = { name: string; id?: string }`
  - élément `{ kind: "owner"; runId: string; text: string; attachments: OwnerAttachment[] }`
  - `ThreadSegment` gagne `{ kind: "owner"; key: string; item: OwnerItem }` ; `MessageItem` exclut `OwnerItem`
  - `ThreadContext = { quotaResetsAt: Date | null; statusTexts?: ThreadStatusTexts }`, sans `dev` (textes du job par défaut) ; `reduceThread(entries, context): Thread`
  - `Thread.tasks` et `Thread.agents` remplis pour tout fil, `image` rendu partout où il arrive

- [ ] **Step 1: Write the failing tests**

- `turns a message into an owner turn with its attachments` ; `turns each typed answer into an owner turn` ; `puts the attachments of an answer under its first owner turn` ; `adds no owner turn for a choice answer`
- `drops the follow-up separator when the next run opens with a message` ; `keeps it for a run without message`
- `marks a proposal answered by a text as replaced, then the owner turn`
- `opens a text on startsMessage or after another item` (`it.each` : suite de blocs, texte après une étape, deux messages séparés par un `todo`)
- `reads the status lines from statusTexts`
- `reads the tasks and images of any thread` ; `clears the tasks on an empty todo`
- Deux tests existants disent l'inverse et disparaissent : `keeps the text of a job in one piece across message starts`, `leaves out the tasks, sub-agents and images of a dev run`
- `gives an owner turn its own segment`

- [ ] **Step 2: Run to verify they fail**

Run: `just vitest src/lib/agent-jobs/thread.test.ts src/lib/agent-jobs/thread-segments.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement**

- `answer` : un tour `owner` par réponse `text`, les pièces de l'événement sur le premier
- Jonction des textes : une seule règle, celle du spec, à la place des deux branches selon `dev`
- `todo`, `agent`, `image` : plus de condition `dev` ; `image` garde ses règles actuelles
- `reduceDevThread` appelle `reduceThread` avec ses `statusTexts` et garde son filtre ; `ThreadItems` rend le segment `owner` par la bulle déjà employée pour l'assistant, en attendant `OwnerTurn`

- [ ] **Step 4: Run to verify they pass**

Run: `just vitest src/lib/agent-jobs src/lib/dev && just lint-code && just typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent-jobs/ src/lib/dev/ src/components/features/admin/agents/ThreadItems.tsx
git commit -m "feat(agents): tours du propriétaire et jonction des textes dans le modèle du fil"
```

---

### Task 3: Étapes, sous-agents et entités dans le modèle

**Files:**
- Modify: `src/lib/agent-jobs/thread.ts`, `src/lib/agent-jobs/thread-activity.ts`, `src/lib/dev/run-thread.ts`, `src/lib/dev/run-progress.ts` (`RunAgent` retiré)
- Modify: `src/components/features/admin/agents/ThreadContentItem.tsx` (adapté au minimum pour compiler)
- Delete: `src/components/features/admin/agents/RunAgents.tsx`
- Test: `src/lib/agent-jobs/thread.test.ts`, `src/lib/agent-jobs/thread-activity.test.ts`, `src/lib/dev/run-thread.test.ts`

**Interfaces:**
- Consumes: Task 1 (`StepTarget`), Task 2 (`reduceThread`)
- Produces :
  - `type StepState = "running" | "done" | "error" | "stopped"`
  - `type ToolStep = { kind: "tool"; callId: string; toolName: string; target: StepTarget | null; label: string | null; agentId: string | null; state: StepState; durationMs: number | null; written: "created" | "updated" | "deleted" | null }`
  - `type AgentStep = { kind: "agent"; id: string; label: string; state: StepState; durationMs: number | null; steps: ToolStep[] }`
  - `type Step = ToolStep | AgentStep` ; l'élément `steps` porte `steps: Step[]` ; l'élément `agents` et `Thread.agents` disparaissent

- [ ] **Step 1: Write the failing tests**

- `keeps the target and label of a step` ; `takes the target of the finished event` (identifiant d'une création)
- `nests the steps of a sub-agent under its agent step` ; `adopts a step received before its agent` ; `keeps a step whose agent is never announced in its block`
- `finishes a step whose start was missed`
- `attaches an entity to the write step of the same target` ; `keeps the entity line without a matching step`
- `closes the running steps and agents with their run` (`it.each` : échec, arrêt et relance → `stopped`, fin → `done`)
- `keeps the texts and steps of a run queued again after an answer`
- `does not count a running agent as a running step` (`thread-activity.test.ts`)

- [ ] **Step 2: Run to verify they fail**

Run: `just vitest src/lib/agent-jobs/thread.test.ts src/lib/agent-jobs/thread-activity.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement**

- `applyTool` : étape créée au départ ou à l'arrivée ; une étape dont `agentId` désigne une étape `agent` du fil la rejoint, sinon elle attend dans le bloc et la rejoint à l'arrivée de l'agent
- `applyStatus` : `failed`, `interrupted` et le `queued` d'une relance ferment en `stopped` ce qui est en cours, `done` le ferme en `done` ; le `queued` qui suit une réponse ne ferme rien
- `ThreadContentItem` : titre d'une étape par `toolLabel(toolName)`, ligne d'un sous-agent à plat, reprise de `RunAgents`, le temps de la Task 6
- `reduceDevThread` : ses sous-agents passent dans un élément `steps` fait des seules étapes `agent`, à la même place

- [ ] **Step 4: Run to verify they pass**

Run: `just vitest src/lib/agent-jobs src/lib/dev && just lint-code && just typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A src/lib/agent-jobs/ src/lib/dev/ src/components/features/admin/agents/
git commit -m "feat(agents): étapes avec cible, libellé et sous-agent dans le modèle du fil"
```

---

### Task 4: Titre d'une étape et résumé d'un groupe

**Files:**
- Create: `src/lib/agent-jobs/step-summary.ts`, `src/lib/agent-jobs/step-summary.test.ts`, `src/lib/admin/record-types.ts`
- Modify: `src/lib/agent-jobs/tool-labels.ts`, `tool-labels.test.ts`, `src/components/features/admin/agents/tool-icons.ts`, `tool-icons.test.ts`

**Interfaces:**
- Consumes: Task 3 (`Step`, `ToolStep`)
- Produces :
  - `type StepNature = "record-read" | "record-written" | "record-deleted" | "file-read" | "file-written" | "file-search" | "command" | "web-search" | "page-read" | "browser" | "agent" | "other"`
  - `natureOf(step: Step): StepNature`, par le nom de l'outil : `fetch` lit une fiche, `create`, `update` et `upload` en écrivent une, `search` et `query` restent `other`
  - `recordTypeOf(entity: string): { label: string; gender: "f" | "m" }` (`src/lib/admin/record-types.ts`)
  - `stepTitle(step: ToolStep, recordLabel: string | null): { title: string; description: string | null }`
  - `isHiddenTool(toolName: string): boolean`
  - `summaryOf(steps: Step[]): string | null`

- [ ] **Step 1: Write the failing tests**

- `titles a step` (`it.each`) : fiche nommée (« Jane Doe », « lead, lu » ; « F202701-1 », « facture, modifiée ») ; fiche sans libellé (« Lecture d'une fiche », « lead ») ; type inconnu (« fiche ») ; liste (« Liste de fiches », « lead ») ; fichier (« src/export/csv.ts », « lu » ou « modifié ») ; `Read` sans cible (« Lecture d'un fichier ») ; `Edit` sans cible (« Écriture d'un fichier ») ; `Grep` et `Glob` (« Recherche dans les fichiers ») ; commande avec libellé ; commande sans libellé (« Commande ») ; skill (« crm-daily-review », « skill ») ; table (« Recherche web », « Lecture d'une page », « Recherche dans Gmail », « Navigateur ») ; `mcp__crm__crm_update` et `mcp__crm__crm_upload` sans cible (libellés actuels de `verbLabel`) ; `mcp__meteo__get_forecast` (« Meteo · get forecast ») ; forme plugin ; nom sans préfixe (nom brut)
- `hides the internal tools` (`ToolSearch`)
- `summarizes a group` (`it.each`) : « 12 fiches lues », « 1 fiche écrite », « 1 fiche supprimée », « 8 fichiers lus, 3 fichiers modifiés, 4 commandes », « 2 recherches dans les fichiers », « 2 recherches web », « 3 pages lues », « 14 actions dans le navigateur », « 2 agents », « 3 étapes », « 3 fiches écrites, 1 en échec », ordre des natures du type, singulier et pluriel ; une étape seule → `null`
- `gives the new tools their icon` (fichier, commande, skill, Gmail, navigateur), les icônes existantes inchangées

- [ ] **Step 2: Run to verify they fail**

Run: `just vitest src/lib/agent-jobs/tool-labels.test.ts src/lib/agent-jobs/step-summary.test.ts src/components/features/admin/agents/tool-icons.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement**

- `recordTypeOf` : entreprise (f), lead (m), contact (m), opportunité (f), journal d'expérience (m), note (f, les deux), entretien (m), action (f), signal (m), revue hebdo (f), candidat (m), mission (f), phase (f), CRA (m), chantier (m), epic (m), tâche (f), point ouvert (m), projet (m), tag (m), facture (f), taux (m), déclaration URSSAF (f), déclaration TVA (f), carte (f), projet de développement (m) ; « fiche » (f) pour un type inconnu
- `stepTitle` suit l'ordre du spec ; `toolLabel` existant en reste le rang « table » et « verbe de l'app »

- [ ] **Step 4: Run to verify they pass**

Run: `just vitest src/lib/agent-jobs/tool-labels.test.ts src/lib/agent-jobs/step-summary.test.ts src/components/features/admin/agents/tool-icons.test.ts && just lint-code && just typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent-jobs/ src/lib/admin/record-types.ts src/components/features/admin/agents/tool-icons.ts src/components/features/admin/agents/tool-icons.test.ts
git commit -m "feat(agents): titre d'une étape par sa cible ou son libellé, résumé d'un groupe"
```

---

### Task 5: Nom d'une fiche

**Files:**
- Create: `src/lib/admin/record-href.ts`, `src/lib/admin/record-href.test.ts`
- Create: `src/server/mcp/record-labels.ts`, `src/server/mcp/record-labels.integration.test.ts`
- Create: `src/app/admin/(protected)/api/record-labels/route.ts`, `route.test.ts`
- Create: `src/components/features/admin/agents/use-record-labels.ts`, `use-record-labels.test.ts`
- Modify: `src/server/mcp/entity-definition.ts`, chaque définition de `src/server/mcp/{crm,missions,portfolio,comptabilite,dev}/entities/`
- Modify: `src/components/features/admin/agents/ThreadContentItem.tsx` (`entityHref` remplacé par `recordHref`)
- Test: `src/components/features/admin/agents/ThreadContentItem.test.tsx` (liens comptables, inchangé et vert)

**Interfaces:**
- Consumes: registre des entités du MCP (`RegisteredEntity`), `detailHref` (`src/lib/admin/detail-links.ts`), `missionRecordPath` (`src/lib/missions/record-links.ts`), `accountingRecordHref` (`src/lib/comptabilite/record-links.ts`), `recordTypeOf` (Task 4)
- Produces :
  - `type RecordLabel = { label: string | null }`
  - `RegisteredEntity.labelOf(id: string): Promise<RecordLabel | null>` (`null` : fiche introuvable ; `label` nul : fiche sans nom)
  - `type RecordRef = { entity: string; id: string }`
  - `recordHref(entity: string, id: string): string | null`
  - `findRecordLabels(refs: RecordRef[]): Promise<Map<string, RecordLabel | null>>` (clé `"<entity>:<id>"`, coupée au premier `:`)
  - `GET /admin/api/record-labels?ref=<entity>:<id>&ref=…` → `{ labels: Record<string, RecordLabel | null> }`, cinquante références au plus
  - `useRecordLabels(refs: RecordRef[]): (ref: RecordRef) => RecordLabel | null | undefined` (`undefined` : pas encore lu)

- [ ] **Step 1: Write the failing tests**

- `links a record to its page` (`it.each` : entreprise, lead, engagement, fiche de mission, déclaration) ; `has no link for a type without page`
- `finds the label of a record` (`integration`, `it.each` : entreprise, lead, action de prospection, mission, facture)
- `returns null for a missing record` (`it.each` : fiche introuvable, type inconnu) ; `leaves a record unnamed` (`it.each` : personne opposée à la prospection, action liée à cette personne, note, taux)
- `names the type of every registered entity`
- Route : `refuses an unauthenticated read` ; `refuses more than fifty references` ; `reads an id that contains a colon`
- `asks for the references of a render in one request` ; `splits a long replay into batches of fifty` ; `does not ask again for a known reference` ; `leaves the label undefined when the request fails` (projet `dom`, `fetch` simulé)

- [ ] **Step 2: Run to verify they fail**

Run: `just vitest src/lib/admin/record-href.test.ts src/server/mcp/record-labels.integration.test.ts src/components/features/admin/agents/use-record-labels.test.ts "src/app/admin/(protected)/api/record-labels"`
Expected: FAIL

- [ ] **Step 3: Implement**

- `labelOf` : le nom que la définition donne déjà à la fiche avant sa suppression, extrait pour servir aux deux, avec son masque : `OPTED_OUT_HIT_LABEL` devient `{ label: null }` ; `{ label: null }` aussi pour les deux notes et pour un taux ; sans suppression, titre pour une mission, entreprise pour un candidat, comme en recherche
- `recordHref` reprend la table de `entityHref`, comptabilité comprise, sans import serveur
- Route Handler : `getCurrentUser()`, références validées par zod, réponse sans cache
- Hook : références nouvelles réunies par rendu, une requête par lot de cinquante, cache par clé pour la durée de la fenêtre

- [ ] **Step 4: Run to verify they pass**

Run: `just vitest src/lib/admin/record-href.test.ts src/server/mcp src/components/features/admin/agents/use-record-labels.test.ts src/components/features/admin/agents/ThreadContentItem.test.tsx "src/app/admin/(protected)/api/record-labels" && just lint-code && just typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/admin/ src/server/mcp/ "src/app/admin/(protected)/api/record-labels/" src/components/features/admin/agents/
git commit -m "feat(agents): nom et lien d'une fiche par son type et son identifiant"
```

---

### Task 6: Étapes regroupées et état par le glyphe

**Files:**
- Create: `src/components/features/admin/agents/StepGroup.tsx`
- Modify: `src/components/ui/trace.tsx`, `src/components/features/admin/agents/TraceEntry.tsx`, `RunProgressList.tsx`, `ThreadContentItem.tsx`

**Interfaces:**
- Consumes: Task 3 (`Step`), Task 4 (`stepTitle`, `summaryOf`, `isHiddenTool`, `toolIcon`), Task 5 (`useRecordLabels`, `recordHref`)
- Produces :
  - `TraceIcon` : prop `tone?: "destructive" | "warning" | "info" | "success"` ; `status="error"` ne colore plus le titre de `TraceLine` ni `TraceCollapsibleTrigger`
  - `TraceEntry` : props `tone?` et `href?`
  - `StepGroup({ steps }: { steps: Step[] })`

- [ ] **Step 1: Lire la maquette et les fiches** : `traceLine`, `todoTrace`, fiche `Trace` (`TraceCollapsible`), arbitrages « Étapes d'outils d'un fil » et « État d'une ligne de fil »

- [ ] **Step 2: Implement**

- `StepGroup` : une étape seule en `TraceEntry` ; deux étapes finies ou plus sous `TraceCollapsible` titré par `summaryOf`, replié ; l'étape en cours sous le groupe ; groupe ouvert avec `triangle-alert` en ton `warning` s'il contient une erreur ; une étape `agent` en `TraceCollapsible` sur ses propres étapes, simple ligne sans étape ; une étape `stopped` ne brille plus
- Ligne d'étape : titre et description par `stepTitle`, lien quand `recordHref` en rend un, sauf pour une suppression ou une fiche lue comme introuvable, durée à droite, ton `destructive` sur le glyphe d'une étape en erreur
- `ui/trace.tsx` : retouche du registry signalée par un commentaire (`.claude/rules/shadcn-ui/setup.md`)
- `RunProgressList` : tâche en échec au glyphe `destructive`, titre neutre
- `ThreadContentItem` : l'élément `steps` passe par `StepGroup` ; `EntityLine` ne sert plus qu'à l'élément `entity` d'un fil d'avant la release

- [ ] **Step 3: Vérifier par le rendu**

Run: `just lint-code && just typecheck`, puis `/verify` sur le fil d'un job et sur la fiche d'une carte de dev : groupe replié et déplié, étape en cours, groupe avec erreur, sous-agent déplié, tâche en échec
Expected: titre d'une ligne en erreur en `--muted-foreground`, glyphe en `--destructive`, aucun débordement à 320 px

- [ ] **Step 4: Commit**

```bash
git add -A src/components/ui/trace.tsx src/components/features/admin/agents/
git commit -m "feat(agents): étapes regroupées et dépliables, état porté par le glyphe"
```

---

### Task 7: Bulle du propriétaire et lecture d'une pièce

**Files:**
- Create: `src/components/features/admin/agents/OwnerTurn.tsx`
- Modify: `src/components/features/admin/agents/ThreadItems.tsx`
- Modify: `src/app/admin/(protected)/api/runs/[id]/attachments/[attachmentId]/route.ts` et son test

**Interfaces:**
- Consumes: Task 2 (`OwnerItem`, segment `owner`), `runAttachmentPath` (`src/lib/agent-jobs/run-attachment-path.ts`)
- Produces :
  - `OwnerTurn({ text, attachments, runId }: { text: string; attachments: OwnerAttachment[]; runId: string | null })`
  - route de lecture : les types de `ATTACHMENT_EXTENSIONS`, image matricielle en ligne, autre type en `Content-Disposition: attachment` (`servingHeadersOf`) ; tout le reste, `image/svg+xml` et `text/html` compris, garde son refus 415

- [ ] **Step 1: Write the failing tests**

- `serves an image inline` ; `serves another file as a download` (PDF, texte) ; le test `refuses %s` (`image/svg+xml`, `text/html`) reste tel quel

- [ ] **Step 2: Lire la maquette et les fiches** : `chatYou`, fiches `Bubble` et `Attachment`, arbitrage « Messages du propriétaire dans un fil »

- [ ] **Step 3: Implement**

- `OwnerTurn` : `Message` `align="end"`, `Bubble` `muted`, pièces dessous en `Attachment` `sm` ; une pièce avec identifiant s'ouvre par la route de lecture (`target="_blank"` pour une image, attribut `download` au nom de la pièce sinon) ; sans identifiant, glyphe et nom seuls ; sans texte, les pièces seules, aucune bulle vide
- `ThreadItems` rend le segment `owner` par `OwnerTurn`

- [ ] **Step 4: Run to verify they pass, puis vérifier par le rendu**

Run: `just vitest "src/app/admin/(protected)/api/runs" && just lint-code && just typecheck`, puis `/verify` : bulle avec deux pièces, ouverture d'une image et d'un PDF
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/features/admin/agents/ "src/app/admin/(protected)/api/runs/"
git commit -m "feat(agents): bulle du propriétaire et ses pièces dans le fil"
```

---

### Task 8: Bandeau d'avancement et run de dev sur le modèle commun

**Files:**
- Create: `src/components/features/admin/agents/RunProgressStrip.tsx`
- Modify: `src/components/features/admin/agents/RunThreadFrame.tsx`, `JobThread.tsx`, `DevRunThread.tsx`, `ThreadContentItem.tsx`, `ThreadItems.tsx`
- Modify: `src/lib/dev/run-thread.ts` et son test (supprimés, `runAttachmentPath` vivant dans `src/lib/agent-jobs/run-attachment-path.ts`), `src/lib/dev/run-progress.ts`, `src/lib/agent-jobs/thread-segments.test.ts`

**Interfaces:**
- Consumes: Task 3 (`Thread.tasks`), `RunProgressList`, `progressSummaryOf`
- Produces :
  - `runTimesOf(entries: ThreadEntry[]): RunTimes` (`src/lib/dev/run-progress.ts`, heures du dernier run de la chaîne)
  - `RunProgressStrip({ tasks, times }: { tasks: RunTask[]; times: RunTimes })`
  - `RunThreadFrame` : props `tasks`, `times` et `working`, dont il rend `RunProgressStrip` sous l'en-tête, hors de la zone qui défile

- [ ] **Step 1: Write the failing tests**

- `reads the times of the last run of a chain` (`run-progress.test.ts`)
- `reads a whole dev chain through the common reducer` (`thread-segments.test.ts`, sur `reduceThread`) : textes de tous les runs, étapes, textes d'état du run de dev ; une chaîne remise en file après une réponse garde sa narration

- [ ] **Step 2: Lire la maquette** : `todoTrace`, `devThreadPanel`, arbitrage « Liste de tâches d'un fil »

- [ ] **Step 3: Implement**

- `RunProgressStrip` : `TraceCollapsible` sous l'en-tête : tâche en cours (tronquée), « x sur y », durée ; déplié sur `RunProgressList`, hauteur bornée à la moitié de la fenêtre, défilement interne ; rien sans tâche
- `DevRunThread` lit la chaîne par `reduceThread` avec ses `statusTexts` ; `reduceDevThread`, `TasksCard` et `standaloneKinds` de `tasks` disparaissent ; le masquage de la suite, propre au run de dev, passe au composant ; le silence d'un run remis en file n'est pas repris ; ses marqueurs d'origine et de liens restent
- `JobThread` et `DevRunThread` passent leur liste et ses heures à `RunThreadFrame`

- [ ] **Step 4: Run to verify they pass, puis vérifier par le rendu**

Run: `just vitest src/lib/dev src/lib/agent-jobs && just lint-code && just typecheck`, puis `/verify` : bandeau replié et déplié sur trente tâches à 320 × 360 px, fil d'un ticket avec toute sa narration
Expected: PASS ; le fil reste visible sous le bandeau déplié

- [ ] **Step 5: Commit**

```bash
git add -A src/components/features/admin/agents/ src/lib/dev/ src/lib/agent-jobs/
git commit -m "feat(agents): avancement en bandeau, run de dev sur le modèle commun du fil"
```

---

### Task 9: Proposition remplacée repliée

**Files:**
- Modify: `src/components/features/admin/agents/ThreadProposal.tsx`

**Interfaces:**
- Consumes: issue `Remplacée` d'une proposition (`thread.ts`)
- Produces: rien pour une autre tâche

- [ ] **Step 1: Lire la maquette et la fiche** : `chatProposal`, fiche `Item`, arbitrage « Proposition d'écriture »

- [ ] **Step 2: Implement** : issue `Remplacée` rendue en `TraceCollapsible` replié, glyphe `repeat`, titre « Proposition remplacée », déplié sur la carte entière, sans opacité ; les autres issues inchangées

- [ ] **Step 3: Vérifier par le rendu**

Run: `just lint-code && just typecheck`, puis `/verify` : proposition répondue par un texte, puis nouvelle proposition
Expected: ligne repliée, bulle du propriétaire, nouvelle carte, dans cet ordre

- [ ] **Step 4: Commit**

```bash
git add src/components/features/admin/agents/ThreadProposal.tsx
git commit -m "feat(agents): proposition remplacée repliée en une ligne"
```

---

### Task 10: Pièces de la réponse et de la suite, côté serveur

**Files:**
- Create: `src/lib/agent-jobs/follow-up-scope.ts`, `src/lib/agent-jobs/follow-up-scope.test.ts`
- Modify: `src/lib/schemas/agent-job.ts`, `src/server/actions/agent-jobs.ts`, `src/server/actions/agent-jobs.types.ts`, `src/server/agent-os/client.ts`
- Test: `src/lib/schemas/agent-job.test.ts`, `src/server/actions/agent-jobs.test.ts`, `src/server/agent-os/client.test.ts`

**Interfaces:**
- Consumes: Task 1 (contrat), `ATTACHMENT_LIMITS` (`src/lib/assistant/attachments.ts`)
- Produces :
  - `followUpScope(runId: string, text: string, attachmentIds: string[]): string` (pièces triées)
  - `answerSchema` et `followUpSchema` : `attachments: string[]` (`ATTACHMENT_LIMITS.maxCount` au plus, distincts, vide par défaut)
  - `answerJobRun(runId, answers, attachments?)`, `followUpJobRun(runId, text, idempotencyKey, attachments?)`
  - `answerRun(runId, answers, attachments)`, `sendRunMessage(runId, message, idempotencyKey, attachments)`
  - `JobActionResult` : `reason?: "attachment_unavailable"` sur un échec

- [ ] **Step 1: Write the failing tests**

- `gives the same scope to the same attachments in another order` ; `gives another scope with one more attachment`
- `refuses too many attachments and a duplicate` (schémas) ; `sends the attachment ids with the answer` ; `sends them with the follow-up`
- `sends the attachments in the body` (`client.test.ts`, réponse et suite ; liste vide sans pièce)
- `reports an unavailable attachment` : 409 `attachment_unavailable` d'agent-os → échec avec `reason`

- [ ] **Step 2: Run to verify they fail**

Run: `just vitest src/lib/agent-jobs/follow-up-scope.test.ts src/lib/schemas/agent-job.test.ts src/server/actions/agent-jobs.test.ts src/server/agent-os/client.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement** : les paramètres ajoutés sont optionnels, les appelants actuels compilent sans changement

- [ ] **Step 4: Run to verify they pass**

Run: `just vitest src/lib/agent-jobs/follow-up-scope.test.ts src/lib/schemas/agent-job.test.ts src/server/actions/agent-jobs.test.ts src/server/agent-os/client.test.ts && just lint-code && just typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent-jobs/ src/lib/schemas/ src/server/
git commit -m "feat(agents): pièces jointes portées par la réponse et la suite d'un run"
```

---

### Task 11: Saisie contrôlée, retenue et avec pièces

**Files:**
- Create: `src/hooks/use-prompt-attachments.ts` et son test (déplacés de `src/components/features/admin/assistant/`)
- Delete: `src/components/features/admin/assistant/use-prompt-attachments.ts`, `src/components/features/admin/agents/AnswerPrompt.tsx`
- Modify: `src/components/features/admin/agents/ChatPrompt.tsx`, `JobThread.tsx`, `DevRunThread.tsx`, `ThreadItems.tsx`, `src/components/features/admin/assistant/AssistantThread.tsx` (import du hook, saisie contrôlée)

**Interfaces:**
- Consumes: Task 10 (`answerJobRun`, `followUpJobRun`, `followUpScope`, `reason`), `ATTACHMENT_LIMITS`
- Produces :
  - `ChatPrompt` : `value: string`, `onChange(value: string)`, `hold?: string`, `requireText?: boolean`, en plus de ses props actuelles
  - une saisie par fenêtre, brouillon (texte et pièces) tenu par `JobThread` et `DevRunThread`

- [ ] **Step 1: Lire la maquette et la fiche** : `chatPrompt`, fiche `InputGroup`, arbitrage « Saisie d'un fil »

- [ ] **Step 2: Implement**

- `ChatPrompt` contrôlé ; avec `hold`, champ actif, bouton d'envoi désactivé, Entrée sans effet, aide sous le champ ; `hold` levé, rien ne part seul ; avec `requireText`, l'envoi exige un texte même avec des pièces
- `JobThread` : une instance, dont le mode suit le fil : `hold` (« Envoi à la prochaine question ») en file, en cours, tant qu'une suite demandée n'a rien émis (`awaitingNewRun`), pendant un questionnaire ou un accord ; réponse sur une question ; suite sur un job terminé ; absente sur un job échoué ou interrompu. Trombone dans les trois modes, `requireText` vrai
- `DevRunThread` : `hold` pendant le travail, réponse sur une question, mêmes règles
- Échec `reason: "attachment_unavailable"` : toast, texte gardé, pièces citées retirées de la saisie
- `AssistantThread` : même `ChatPrompt` contrôlé, `requireText` faux pour son message ; comportement inchangé à ce stade

- [ ] **Step 3: Vérifier**

Run: `just vitest src/hooks src/components/features/admin && just lint-code && just typecheck`, puis `/verify` : texte tapé pendant le travail puis envoyé à la question, réponse avec une pièce, suite avec un PDF, refus d'une pièce, job échoué
Expected: PASS ; le texte survit au passage de `hold` à réponse

- [ ] **Step 4: Commit**

```bash
git add -A src/hooks/ src/components/features/admin/
git commit -m "feat(agents): saisie présente pendant le travail, pièces sur la réponse et la suite"
```

---

### Task 12: Assistant sur le fil commun

**Files:**
- Modify: `src/components/features/admin/assistant/AssistantThread.tsx`, `src/components/features/admin/agents/ChatPrompt.tsx` (`textOnly` retiré)

**Interfaces:**
- Consumes: Task 7 (`OwnerTurn`), Task 8 (`RunProgressStrip`), Task 11 (`ChatPrompt`), Task 10 (pièces de la réponse)
- Produces: rien pour une autre tâche

- [ ] **Step 1: Lire la maquette** : `assistantPanel`

- [ ] **Step 2: Implement**

- Tours du propriétaire, gardés ou en cours, par `OwnerTurn` (pièces d'un tour gardé : nom seul, sans lien)
- Bandeau d'avancement sous l'en-tête pour le tour actif
- Réponse à une question : trombone actif (`textOnly` retiré), `requireText` vrai ; le message libre garde sa règle
- Un tour réglé reste son message, le nom de ses pièces et son texte

- [ ] **Step 3: Vérifier par le rendu**

Run: `just vitest src/components/features/admin/assistant && just lint-code && just typecheck`, puis `/verify` : tour avec étapes et liste de tâches, réponse à une question avec une pièce, conversation reprise
Expected: PASS ; mêmes composants que dans le fil d'un job

- [ ] **Step 4: Commit**

```bash
git add src/components/features/admin/assistant/ src/components/features/admin/agents/ChatPrompt.tsx
git commit -m "feat(agents): assistant sur les composants du fil commun"
```

---

### Task 13: Recette `/verify` et documents

**Files:**
- Modify: `.claude/skills/verify/SKILL.md`, un script de scénario `fil-commun` sous `.claude/skills/verify/scripts/` (forme de ceux du dossier)
- Modify: `docs/DESIGN.md`, `docs/adrs/027-composants-chat.md`, `docs/ARCHITECTURE.md`, `docs/BRAINSTORM.md`
- Modify: `docs/superpowers/specs/suivi-du-cycle-de-developpement/05-*-design.md`, `07-*-design.md`, `09-*-design.md`, `10-*-design.md`
- Modify: `docs/superpowers/plans/suivi-du-cycle-de-developpement/07-audits-depots.md`, `09-createur-specs-lancement.md`, `10-createur-specs-session.md`

**Interfaces:**
- Consumes: Tasks 1 à 12
- Produces: rien pour une autre tâche

- [ ] **Step 1: Écrire le scénario** (par `Skill[verify-creator]`) : sur le faux agent-os, un job (douze lectures, une écriture, une erreur, une liste de quatre tâches, une question, une suite avec pièce), un tour de l'assistant et un ticket (fichiers, commande, sous-agent, échec en cours d'étape) ; il couvre les scénarios 1, 3, 4, 6, 9 et 13 du spec. Il se joue contre l'app lancée sur le faux agent-os (`SKILL.md` § Faux agent-os), donc hors de `verify-all`

- [ ] **Step 2: Jouer la recette**

Run: `just verify fil-commun`, app lancée sur le faux agent-os, à 380 px, thème clair puis sombre
Expected: PASS

- [ ] **Step 3: Écrire les documents**

- `docs/DESIGN.md` (par `Skill[design-doc]`) : § Conversation relu contre l'écran livré, une ligne par composant partagé ajouté, rien de l'ancien fil d'un run de dev (card « Avancement », dernier message seul)
- `docs/ARCHITECTURE.md` § API (par `Skill[architecture-doc]`) : `/admin/api/runs/[id]/attachments/[attachmentId]` sert aussi les pièces du propriétaire, `/admin/api/record-labels` s'ajoute
- `docs/BRAINSTORM.md` Feature 9 (par `Skill[brainstorm-doc]`) : le fil d'un run ne se réduit plus à son dernier message
- `SKILL.md` de `/verify` : lignes du fil d'un job et d'un run de dev (« Fiche écrite », card « Avancement », tâche en échec en rouge)
- `docs/adrs/027-composants-chat.md` (par `Skill[architecture-doc]`) : la proposition d'écriture ne porte plus « une ligne par écriture », le détail vit dans le fil
- Specs de la Feature 9 (par `Skill[specs-doc]`) et leurs plans, en remplaçant le texte devenu faux : 05 (le fil d'un run de dev n'est plus réduit à son dernier message), 07 (le fil d'un audit compose `StepGroup` et `RunProgressStrip`, ses textes d'état passent par `statusTexts`), 09 (le hook vit déjà dans `src/hooks/use-prompt-attachments.ts`, sans déplacement ni changement de nom), 10 (la session lit `reduceThread`, sans `session-thread.ts` ni `reduceSessionThread` ; sa saisie reste active en `hold` pendant le travail)

- [ ] **Step 4: Commit**

```bash
git add .claude/skills/verify/ docs/
git commit -m "docs(agents): fil commun, recette et specs de la Feature 9 réalignés"
```
