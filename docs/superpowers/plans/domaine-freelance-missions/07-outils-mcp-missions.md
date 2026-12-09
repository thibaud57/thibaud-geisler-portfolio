# Outils MCP du domaine missions : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** exposer aux agents le domaine missions (missions, phases, CRA, chantiers et leurs éléments) par les outils MCP génériques et faire connaître à l'assistant la fiche de mission ouverte.

**Architecture:**
- **Serveur MCP** : le domaine `missions` rejoint le socle générique (ADR-025). Huit entités `defineEntity` appellent les fonctions de domaine du `01` et du `02`, dont les mises à jour prennent un patch à version facultative, avec les lectures de `src/server/queries/`, étendues pour lire une mission, une phase ou un CRA par id.
- **Section de CRA** : un remplacement pur qui s'appuie sur `insertWeekSection` du `05`, puis une écriture sous verrou.
- **Contexte de l'assistant** : la fiche publiée par la page passe sur deux niveaux (page et détail) et porte son entité, jusqu'à la ligne de contexte que `sendMessage` envoie à l'agent.

**Tech Stack:** Next.js 16, `@modelcontextprotocol/server`, Prisma 7, Zod 4, Vitest.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/07-outils-mcp-missions-design.md`. Il s'appuie sur les interfaces des plans du même dossier :
- **`01`** : `updateMissionPhase` et `updateActivityReport` par patch, `createMissionPhase`, `createActivityReport`, `ClientMission`, `ClientMissionPhase`, `ClientMissionReport`, `findClientMissionsForAdmin` ;
- **`02`** : `createWorkstream`, `updateWorkstream` par patch, `setWorkstreamStatus`, `replaceWorkstreamDetailsSection`, fonctions des éléments, `linkWorkstreams`, `unlinkWorkstreams`, `findWorkstreamForAdmin`, `findMissionWorkstreamsForAdmin`, `findWorkstreamItemsInPeriod` ;
- **`03`** : `loadMissionPage`, pages Mission ;
- **`05`** : `ACTIVITY_REPORT_TEMPLATE`, `monthWorkWeeks`, `weekHeading`, `insertWeekSection`, `reportToolRows`, page CRA.

## Global Constraints

- **Outils** : `missions_search`, `missions_fetch`, `missions_query`, `missions_create`, `missions_update` ; aucune suppression ni aucun dépôt de fichier.
- **Entités** : `mission` (lecture seule), `phase`, `activity-report`, `workstream`, `workstream-task`, `workstream-deliverable`, `workstream-open-point`, `workstream-note`.
- **Instructions du serveur** : « Freelance missions of this app (an accepted opportunity and its follow-up), entities: `<liste>`. Use these tools when the user asks about a mission, its phases, its activity reports or its workstreams. »
- **Libellé du domaine** : « Missions » (`MCP_DOMAIN_LABELS`).
- **Textes des outils** : en anglais, au modèle de `src/server/mcp/crm/domain.ts`. Chaque erreur de domaine dit quoi faire ensuite (`.claude/rules/modelcontextprotocol-server/tool-results.md`).
- **Écritures** : patch (champ absent inchangé, `null` efface), sans version, par les fonctions de domaine, jamais Prisma dans un outil. Le schéma `fields` d'une entité est `.partial()`, ses champs effaçables `.nullable()` et jamais `.nullish()` (comme `opportunityEntity` du CRM).
- **Entrée de `missions_update`** : `updateInputSchema` du socle (`src/server/mcp/domain-tools.ts`) est un `strictObject` de `entity`, `id`, `fields` et `detailsSection` ; le socle n'est pas modifié. Le domaine pose `detailsSectionDescription` (seul `workstream` a des détails, les autres entités refusent `detailsSection` par `updateSchemaWithoutDetailsOf`). `recipientIds`, `reportSection`, `status`, `done`, `resolved`, `link` et `unlink` sont des champs de `fields` de leur entité ; un `fields` qui en porte un qui appelle une fonction de domaine à part n'en porte aucun autre (un appel, une écriture).
- **Cache** : les lectures admin du domaine n'ont aucun `'use cache'`, donc aucun tag : ni `revalidateTag(tag, "max")` ni `updateTag` (réservé aux Server Actions). Toute écriture réussie appelle `revalidateMissionPages` (`revalidatePath(ADMIN_ROOT, "layout")`), passée à `writeRecord` comme `invalidate`.
- **Tests** : AAA, noms en anglais au présent, données fictives (Acme, Globex, Initech), helpers `src/testing/mcp.ts`.
- **Commit** : aucun `git commit` pendant l'exécution.

## Review Focus

- **`missions_create` sur l'entité `mission`** : erreur qui renvoie à `crm_update`, jamais une création silencieuse. Test en Task 4.
- **`period` sans `missionId`** : erreur de schéma lisible. Test en Task 5.
- **Semaine absente du contenu d'un CRA** : insérée à sa place, jamais en fin de texte. Test en Task 1.
- **`fields` qui mélange deux écritures** (`reportSection` avec `workedDays`, `done` avec `label`, `resolved` avec `text`) : refusé sans rien écrire. Tests en Tasks 4 et 5.
- **Clé sans le domaine `missions`** : `403`. Test en Task 6.
- **Fiche de détail fermée** : la fiche de page reprend le contexte, sur une page de mission (mission seule comprise) comme sur une fiche du CRM (aucune fiche restante). Test en Task 7.
- **Entité publiée absente de la ligne reçue par l'agent** : `sendMessage` la lit. Test en Task 7.

---

### Task 1 : sections du contenu d'un CRA

**Files:**
- Create: `src/lib/missions/report-sections.ts`
- Test: `src/lib/missions/report-sections.test.ts`
- Modify: `src/server/missions/activity-reports.ts`
- Test: `src/server/missions/activity-reports.integration.test.ts` (ajout)

**Interfaces:**
- Consumes : `ACTIVITY_REPORT_TEMPLATE`, `monthWorkWeeks`, `weekHeading`, `insertWeekSection` (`src/lib/missions/activity-report-content.ts`, `05`), `lockRow` (`src/server/record-version.ts`)
- Produces :
  - `interface ReportSection { heading: string; content: string }` (`heading` sans les `#`)
  - `type ReportSectionError = { code: "section_not_found" } | { code: "week_not_in_month" }`
  - `replaceReportSection(content: string | null, section: ReportSection, month: Date): DomainResult<string, ReportSectionError>` (pur) :
    - un contenu vide part du gabarit ;
    - section `#` : son corps est remplacé, un titre `#` absent est refusé ;
    - sous-section `## Semaine <n> …` : la semaine de ce numéro est cherchée dans `monthWorkWeeks(month)` (absente : `week_not_in_month`), puis `insertWeekSection(content, week, section.content)` remplace la section ou l'insère dans l'ordre des numéros sous « 📅 Prestations réalisées », sous le titre `weekHeading(week)`, sans réécrire cette logique ici.
  - `replaceActivityReportSection(id: ActivityReportId, section: ReportSection): Promise<DomainResult<true, ActivityReportError | ReportSectionError>>` (`lockRow`, sans version, mois lu sous le verrou)

- [ ] **Step 1 : écrire les tests**
  - `report-sections.test.ts` (project `unit`), mars 2027 :
    - `it("replaces the body of one week only")` : semaines 9 et 10 écrites, la 10 remplacée, la 9 identique ;
    - `it("inserts a missing week in order")` : semaines 9 et 11 écrites, la 10 s'insère entre les deux ;
    - `it("replaces a top level section")` : « 📈 Avancement » ;
    - `it("refuses an unknown top level section")` : `section_not_found` ;
    - `it("refuses a week outside the month")` : « Semaine 20 » pour mars, `week_not_in_month` ;
    - `it("starts from the template when the content is empty")`.
  - `activity-reports.integration.test.ts` : `it("replaces a section under lock without version")`.
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/missions/report-sections.test.ts` et `pnpm vitest run --project integration src/server/missions/activity-reports.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** : les titres `#` se comparent sans les `#` ni les espaces de bord ; un titre de semaine se reconnaît à `Semaine <n>` en tête, le texte qui suit est ignoré (le titre écrit est celui de `weekHeading`)
- [ ] **Step 4 : lancer, constater le succès** : mêmes commandes, PASS

---

### Task 2 : lectures des éléments d'un chantier

**Files:**
- Modify: `src/server/queries/workstreams.ts`
- Test: `src/server/queries/workstreams.integration.test.ts` (ajout)

**Interfaces:**
- Consumes : `seedWorkstream` et seeds des éléments (`02`)
- Produces :
  - `type WorkstreamItemEntity = "workstream-task" | "workstream-deliverable" | "workstream-open-point" | "workstream-note"`
  - `findWorkstreamItemForAdmin(entity: WorkstreamItemEntity, id: string): Promise<(object & { workstreamId: WorkstreamId }) | null>` (champs de l'élément, id de son chantier)
  - `findWorkstreamItemsForAdmin(entity: WorkstreamItemEntity, workstreamId: WorkstreamId): Promise<object[]>` (ordre du `02` : création, notes de la plus récente à la plus ancienne)

- [ ] **Step 1 : écrire les tests** : `it("reads an item with its workstream id")` pour une tâche et une note ; `it("lists the items of a workstream in display order")`
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/queries/workstreams.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** (`select` typés par entité)
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 3 : lectures d'une mission, d'une phase et d'un CRA par id

**Files:**
- Modify: `src/server/queries/missions.ts`
- Test: `src/server/queries/missions.integration.test.ts` (ajout)

**Interfaces:**
- Consumes : `findClientMissionsForAdmin`, `ClientMission`, `ClientMissionPhase`, `ClientMissionReport` (`01`, même fichier : le `select` et les valeurs déduites de la Task 10 du `01` sont partagés, pas recopiés), seeds du `01` (`seedAcceptedOpportunity`, phases, CRA)
- Produces (sans `'use cache'`) :
  - `interface MissionRow { id: OpportunityId; title: string; client: { id: CompanyId; name: string } | null; intermediary: { id: CompanyId; name: string } | null; startMonth: Date | null; durationMonths: number | null; ongoing: boolean }`
  - `findMissionRowsForAdmin(now: Date): Promise<MissionRow[]>` : opportunités `ACCEPTEE` avec un client ou un intermédiaire, triées par nom de client puis titre
  - `findMissionForAdmin(opportunityId: OpportunityId, now: Date): Promise<ClientMission | null>` : `null` pour une opportunité absente, non acceptée, ou sans client ni intermédiaire
  - `findMissionPhaseForAdmin(id: MissionPhaseId, now: Date): Promise<(ClientMissionPhase & { opportunityId: OpportunityId }) | null>`
  - `findMissionReportForAdmin(id: ActivityReportId): Promise<(ClientMissionReport & { opportunityId: OpportunityId }) | null>`

- [ ] **Step 1 : écrire les tests** (Acme via Globex acceptée avec une phase et un CRA, Initech `EN_PROCESS`, une acceptée sans client ni intermédiaire)
  - `it("lists accepted missions with their ongoing flag")` : Initech et l'opportunité sans client ni intermédiaire absentes
  - `it("reads a mission by id and refuses an opportunity that is not accepted")` : `null` pour Initech
  - `it("reads a phase and a report with the id of their mission")` : `opportunityId` d'Acme
  - `it("returns null for an unknown phase or report")`
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/queries/missions.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** : une fonction interne partagée avec `findClientMissionsForAdmin` produit les `ClientMission` d'un `where` d'opportunités, les trois lectures par id la réutilisent
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 4 : domaine `missions` et entités mission, phase, CRA

**Files:**
- Modify: `src/lib/mcp-domains.ts`
- Modify: `src/server/mcp/server.ts`
- Create: `src/server/mcp/missions/domain.ts`
- Create: `src/server/mcp/missions/registry.ts`
- Create: `src/server/mcp/missions/invalidate.ts`
- Create: `src/server/mcp/missions/entities/mission.ts`
- Create: `src/server/mcp/missions/entities/phase.ts`
- Create: `src/server/mcp/missions/entities/activity-report.ts`
- Create: `src/server/mcp/missions/tools.integration.test.ts`

**Interfaces:**
- Consumes : `defineEntity`, `entityTable`, `docsOf`, `McpDomainConfig`, `writeRecord`, `updateSchemaWithoutDetailsOf` (socle) ; Tasks 1 et 3 ; fonctions du `01` ; `findMissionWorkstreamsForAdmin` (`02`) ; `reportToolRows` (`05`)
- Produces :
  - `MCP_DOMAINS = ["crm", "portfolio", "missions"]` ;
  - `missionsDomain: McpDomainConfig<MissionsEntity>` (`prefix: "missions"`, `detailsSectionDescription` qui dit que seul un chantier a des détails) ;
  - `revalidateMissionPages(): void` (`revalidatePath(ADMIN_ROOT, "layout")`) ;
  - `MISSIONS_ENTITY_BY_NAME`, `MISSIONS_ENTITIES`, `MISSIONS_ENTITY_NAMES` (Task 5 y ajoute les entités de chantier) ;
  - entités `missionEntity`, `phaseEntity`, `activityReportEntity`, chacune avec ses `docs`.

- [ ] **Step 1 : écrire les tests** (client MCP en mémoire, clé du domaine `missions`, base réelle)
  - `it("finds an accepted mission by its client and ignores other opportunities")` : `missions_search` « acme » rend la mission d'Acme, rien pour l'opportunité en process d'Initech
  - `it("fetches a mission with its phases, workstreams and reports")`
  - `it("refuses to create a mission and points to the CRM")` (Review Focus)
  - `it("lists the phases and the reports of a mission")` : `missionId` requis
  - `it("creates a phase and patches its daily rate without version")`
  - `it("detaches the document of a phase with null")`
  - `it("reports an overlapping phase with a hint")` : `phase_overlap` dans le texte d'erreur, renvoi à `missions_fetch`
  - `it("patches a report with its recipients in one call")` : `fields` = `workedDays` et `recipientIds`
  - `it("replaces one week of a report content")` : `fields` = `{ reportSection }`, section « Semaine 10 : 08 au 12/03 » remplacée seule
  - `it("refuses a report section sent with another field")` (Review Focus) : rien d'écrit
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/mcp/missions/tools.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** :
  - `mission` : `search` (`findMissionRowsForAdmin`), `fetch` (`findMissionForAdmin` et `findMissionWorkstreamsForAdmin`, CRA réduits à mois, phase, jours, envoi), `query` (`ongoing`) ; `create` et `update` acceptent un objet quelconque et renvoient un `toolError` qui renvoie à `crm_update`.
  - `phase` : `fetch` (`findMissionPhaseForAdmin`), `query` (`filters.missionId` requis) ; `create` : `data` = `missionId` et les champs du `01`, `documentId` vers une pièce existante ; `update` : `fields` partiel sans `missionId`, `documentId` nullable.
  - `activity-report` : `fetch` (`findMissionReportForAdmin`, relevés manquants par `reportToolRows`), `query` (`filters.missionId` requis) ; `create` : `data` = `missionId`, `month`, `phaseId`, `workedDays`, `recipientIds` facultatif ; `update` : `fields` = soit `workedDays`, `sentAt`, `content`, `phaseId`, `recipientIds` (un au moins, appel de `updateActivityReport(id, patch, undefined, recipientIds)`), soit `reportSection` seul (Task 1), un `superRefine` refuse le mélange.
  - chaque écriture passe `revalidateMissionPages` à `writeRecord` ; un code d'erreur de domaine devient un `toolError` qui dit quoi faire ensuite.
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 5 : entités du chantier et de ses éléments

**Files:**
- Create: `src/server/mcp/missions/entities/workstream.ts`
- Create: `src/server/mcp/missions/entities/workstream-task.ts`
- Create: `src/server/mcp/missions/entities/workstream-deliverable.ts`
- Create: `src/server/mcp/missions/entities/workstream-open-point.ts`
- Create: `src/server/mcp/missions/entities/workstream-note.ts`
- Modify: `src/server/mcp/missions/registry.ts`
- Create: `src/server/mcp/missions/tools-list.snapshot.json`
- Modify: `src/server/mcp/missions/tools.integration.test.ts`

**Interfaces:**
- Consumes : fonctions du `02`, `detailsSectionSchema` (socle), `revalidateMissionPages` (Task 4), Task 2
- Produces :
  - `workstreamEntity` : `create` = `missionId` et `WorkstreamInput` ; `update` = `detailsSection` à la racine, `fields` en trois formes (champs de `WorkstreamInput` dont `status`, ou `{ link }` seul, ou `{ unlink }` seul, ids d'un chantier de la même mission) ; `query` = `filters` `missionId` requis, avec `status` ou `period` (`from`, `to`), qui rend les lignes de `findWorkstreamItemsInPeriod` ;
  - `workstreamTaskEntity` (`update` : champs, ou `{ done }` seul), `workstreamDeliverableEntity` (`status`, au plus un de `url` et `reference`), `workstreamOpenPointEntity` (`update` : `{ text }`, `{ resolved: true, resolution? }` ou `{ resolved: false }`), `workstreamNoteEntity` ;
  - pour ces quatre, `search` rend `[]`, `fetch` et `query` (`filters.workstreamId` requis) passent par la Task 2.

- [ ] **Step 1 : écrire les tests**
  - `it("creates a workstream with the details template and refuses one without type")`
  - `it("moves a workstream to another status without version")` : `fields` réduit à `status`
  - `it("fills one details section of a workstream")` : `detailsSection` à la racine ; refusé sur une phase
  - `it("links then unlinks two workstreams of a mission")` : `fields` = `{ link }` puis `{ unlink }`
  - `it("checks then unchecks a task")` : `doneOn` du jour puis nul ; compteur « 1 sur 1 » dans `missions_fetch` du chantier
  - `it("refuses done sent with another task field")` (Review Focus)
  - `it("moves a deliverable to done with today's date")`
  - `it("resolves then reopens an open point")` ; `it("refuses resolved sent with text")` (Review Focus)
  - `it("adds a note dated today by default")`
  - `it("returns the items of a period for a mission")` : notes, livrables avancés et points ouverts ; `period` sans `missionId` refusé (Review Focus)
  - `it("matches the tools list snapshot")`
- [ ] **Step 2 : lancer, constater l'échec** : même commande que la Task 4, FAIL
- [ ] **Step 3 : implémenter** les entités et leurs `docs` ; chaque `update` appelle une seule fonction de domaine, le mélange de champs est refusé par un `superRefine` du schéma `fields` ; générer l'instantané au premier passage, puis le relire
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 6 : route, clés et documentation d'exploitation

**Files:**
- Modify: `src/app/api/mcp/[domain]/route.integration.test.ts`
- Modify: `docs/registre-traitements.md`
- Modify: `docs/PRODUCTION.md`

**Interfaces:**
- Consumes : Task 4 (domaine enregistré), `MCP_DOMAIN_OPTIONS` (formulaire de clé, inchangé)

- [ ] **Step 1 : écrire les tests** : `it("rejects /api/mcp/missions without key")` (`401`) ; `it("rejects a key without the missions domain")` (`403`, `forbidden`) (Review Focus)
- [ ] **Step 2 : lancer, constater l'échec puis le succès** : `pnpm vitest run --project integration "src/app/api/mcp/[domain]/route.integration.test.ts"`. Le refus `403` passe dès la Task 4 ; constater le vert.
- [ ] **Step 3 : écrire les docs** :
  - **registre**, Traitement 7, ligne Destinataires (à sa densité, sans skill) : les sessions d'`agent-os` et l'assistant lisent et mettent à jour les fiches du suivi de mission par les outils `missions_*`, dont les contacts destinataires des CRA, les notes et points des chantiers ;
  - **`docs/PRODUCTION.md`** par le skill `production-doc` : smoke test `POST /api/mcp/missions` sans clé `401` et appels authentifiés sans écriture (`tools/list`, puis `missions_query`), `missions_*` dans la rotation de clé. Ce smoke test sert aussi à contrôler une clé neuve avant de la poser (08).

---

### Task 7 : contexte de page de l'assistant

**Files:**
- Modify: `src/components/features/admin/detail/page-record.tsx`
- Modify: `src/components/features/admin/detail/use-row-detail.tsx`
- Modify: `src/components/features/admin/assistant/AssistantThread.tsx`
- Modify: `src/lib/schemas/assistant.ts`, `src/lib/schemas/assistant.test.ts`
- Modify: `src/lib/assistant/page-context.ts`, `src/lib/assistant/page-context.test.ts`
- Modify: `src/server/assistant/turns.ts`, `src/server/assistant/turns.integration.test.ts`
- Create: `src/components/features/admin/missions/MissionRecordPublisher.tsx`
- Modify: `src/app/admin/(protected)/missions/[companyId]/page.tsx`, `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx` (rendent `MissionRecordPublisher`)
- Modify: `src/components/features/admin/missions/PhasesCard.tsx`, `workstreams/WorkstreamsCard.tsx`, `cra/ActivityReportsCard.tsx` (`entity` passé à `useRowDetail`)

**Interfaces:**
- Consumes : noms d'entités des Tasks 4 et 5 ; `loadMissionPage` (`03`) pour `page.mission.id`
- Produces :
  - `PageRecordPublisher` : `publishPage(id: string, entity: AssistantEntity)`, `publish(id: string, entity?: AssistantEntity)`, `clear()` (efface la fiche de détail) ;
  - `usePageRecord(): { id: string; entity: AssistantEntity | null } | null` : la fiche de détail, à défaut celle de page ;
  - `useRowDetail` gagne `entity?: AssistantEntity` et efface la fiche de détail à la fermeture ;
  - `type AssistantEntity` : union fermée des entités CRM et missions (`src/lib/schemas/assistant.ts`) ;
  - `detailEntity` optionnel dans `assistantMessageSchema` ;
  - `pageContextLine({ pathname, detailId, detailEntity })` ;
  - `sendMessage` (`turns.ts`) destructure `detailEntity` de l'entrée et le passe à `pageContextLine` ;
  - `MissionRecordPublisher({ opportunityId }: { opportunityId: string })` (client, rend `null`) : appelle `publishPage(opportunityId, "mission")` dans un effet, pour toute mission choisie, `MissionSelect` ne se rendant que pour plusieurs missions.

- [ ] **Step 1 : écrire les tests**
  - project `unit`, `page-context.test.ts` :
    - `it("prefers the published entity over the path one")` ;
    - `it("names a mission on a mission page without published entity")` : `/admin/missions/<id entreprise>` ;
    - `it("falls back to the page record once the detail is closed")`, sur le modèle de deux niveaux du provider, via ses fonctions pures si besoin (Review Focus).
  - project `unit`, `assistant.test.ts` : `it("refuses an unknown detail entity")`, `it("accepts a request without detail entity")`.
  - project `integration`, `turns.integration.test.ts` : `it("puts the published entity in the context line sent to agent-os")` : `sendMessage` avec `pathname` `/admin/missions/<id entreprise>`, `detailId` et `detailEntity: "workstream"` ; `startConversation` reçoit un message dont la première ligne finit par « fiche workstream `<id>` » (Review Focus).
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/assistant src/lib/schemas/assistant.test.ts` et `pnpm vitest run --project integration src/server/assistant/turns.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** :
  - `ENTITY_PATHS` gagne `{ path: ADMIN_MISSIONS_PATH, entity: "mission" }` ;
  - la page Mission et la page CRA rendent `MissionRecordPublisher` pour la mission choisie, dans leur section async ;
  - les cards passent `entity` à `useRowDetail` : `phase`, `workstream`, `activity-report`.
- [ ] **Step 4 : lancer, constater le succès** : mêmes commandes, PASS ; `just typecheck` vert

---

### Task 8 : gate qualité et état livré

- [ ] **Step 1 : quality gate** : `just lint`, `just typecheck`, `just test`, tout vert
- [ ] **Step 2 : `/verify`**, selon la recette `.claude/skills/verify/SKILL.md` :
  1. `POST /api/mcp/missions` sans clé : `401`.
  2. Avec une clé du domaine `missions` : `tools/list`, puis `missions_search`, `missions_fetch` et `missions_query` en lecture.
  3. Sur la page Mission, le détail d'un chantier ouvert, la ligne de contexte de l'assistant nomme le chantier, puis la mission une fois le détail fermé ; même contrôle sur la page CRA et sur une mission seule.
