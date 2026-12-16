# Outils MCP du domaine missions : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** exposer aux agents le domaine missions (missions, phases, CRA, chantiers et leurs éléments) par les outils MCP génériques, suppression et dépôt de fichiers compris, et faire connaître à l'assistant la fiche de mission ouverte.

**Architecture:**
- **Serveur MCP** : le domaine `missions` rejoint le socle générique (ADR-025). Huit entités `defineEntity` appellent les fonctions de domaine du `01` et du `02`, dont les mises à jour prennent un patch à version facultative, avec les lectures de `src/server/queries/`, étendues pour lire une mission, une phase ou un CRA par id.
- **Section de CRA** : un remplacement pur qui s'appuie sur `insertWeekSection` du `05`, puis une écriture sous verrou.
- **Suppression et dépôt** : `missions_delete` et `missions_upload` viennent du socle de la Feature 3 (08, 09). Les suppressions appellent les fonctions de domaine existantes, derrière des refus propres aux agents ; les cibles de dépôt (`DomainUploads`) rangent un fichier de livrable, de pièce contractuelle ou de document de CRA par les fonctions de domaine.
- **Gardes de `crm_delete`** : l'entreprise, le contact et la personne d'un lead ou d'un contact nomment ou conservent ce que portent les données de mission.
- **Contexte de l'assistant** : la fiche publiée par la page passe sur deux niveaux (page et détail) et porte son entité, jusqu'à la ligne de contexte que `sendMessage` envoie à l'agent.

**Tech Stack:** Next.js 16, `@modelcontextprotocol/server`, Prisma 7, Zod 4, Vitest.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/07-outils-mcp-missions-design.md`. Il s'appuie sur les interfaces des plans du même dossier :
- **`01`** : `updateMissionPhase` et `updateActivityReport` par patch, `createMissionPhase`, `createActivityReport`, `ClientMission`, `ClientMissionPhase`, `ClientMissionReport`, `findClientMissionsForAdmin` ;
- **`02`** : `createWorkstream`, `updateWorkstream` par patch, `setWorkstreamStatus`, `replaceWorkstreamDetailsSection`, fonctions des éléments, `linkWorkstreams`, `unlinkWorkstreams`, `findWorkstreamForAdmin`, `findMissionWorkstreamsForAdmin`, `findWorkstreamItemsInPeriod` ;
- **`03`** : `loadMissionPage`, pages Mission ;
- **`05`** : `ACTIVITY_REPORT_TEMPLATE`, `monthWorkWeeks`, `weekHeading`, `insertWeekSection`, `reportToolRows`, page CRA.

Et sur le code livré de la Feature 3 « Outils de l'app pour les agents » (08 et 09, `docs/superpowers/specs/outils-de-l-app-pour-les-agents/`) : `deleteRecord` (`src/server/mcp/results.ts`), `deleteSchemaOf` (`delete-input.ts`), `deleteTextOf` (`delete-text.ts`), `uploadTextOf` (`upload-text.ts`), `fileCascade` et `presentCascade` (`entity-definition.ts`), `DomainUploads` (`upload/targets.ts`), `attachOrDiscard` et `resolvedOrThrow` (`upload/attach.ts`), `uploadsOf` (`upload/registry.ts`), helpers de test `src/testing/upload.ts`.

## Global Constraints

- **Outils** : `missions_search`, `missions_fetch`, `missions_query`, `missions_create`, `missions_update`, `missions_delete`, `missions_upload`.
- **Entités** : `mission` (lecture seule), `phase`, `activity-report`, `workstream`, `workstream-task`, `workstream-deliverable`, `workstream-open-point`, `workstream-note`.
- **Instructions du serveur** : « Freelance missions of this app (an accepted opportunity and its follow-up), entities: `<liste>`. Use these tools when the user asks about a mission, its phases, its activity reports or its workstreams. »
- **Libellé du domaine** : « Missions » (`MCP_DOMAIN_LABELS`).
- **Textes des outils** : en anglais, au modèle de `src/server/mcp/crm/domain.ts`. Chaque erreur de domaine dit quoi faire ensuite (`.claude/rules/modelcontextprotocol-server/tool-results.md`).
- **Écritures** : patch (champ absent inchangé, `null` efface), sans version, par les fonctions de domaine, jamais Prisma dans un outil. Le schéma `fields` d'une entité est `.partial()`, ses champs effaçables `.nullable()` et jamais `.nullish()` (comme `opportunityEntity` du CRM).
- **Entrée de `missions_update`** : `updateInputSchema` du socle (`src/server/mcp/domain-tools.ts`) est un `strictObject` de `entity`, `id`, `fields` et `detailsSection` ; le socle n'est pas modifié. Le domaine pose `detailsSectionDescription` (seul `workstream` a des détails, les autres entités refusent `detailsSection` par `updateSchemaWithoutDetailsOf`). `recipientIds`, `reportSection`, `status`, `done`, `resolved`, `link` et `unlink` sont des champs de `fields` de leur entité ; un `fields` qui en porte un qui appelle une fonction de domaine à part n'en porte aucun autre (un appel, une écriture).
- **Suppression** : l'enum `entity` de `missions_delete` ne porte que les entités qui se suppriment (`mission` absente) ; le libellé est celui de `missions_search`, ou le champ lisible de `fetch` pour une entité sans recherche (`label` d'une phase, d'une tâche, d'un livrable ; mois « AAAA-MM » d'un CRA ; `text` d'un point ou d'une note), comparé avant toute suppression ; ligne de Proposition « - <Entité> : supprimer « <libellé> » (<id>) ». Les refus propres aux agents (CRA envoyé, chantier non vide) vivent dans `current` de l'entité, les gardes de structure dans le domaine.
- **Dépôt** : types et taille du socle (png, jpeg, webp, pdf, plafond `MAX_FILE_BYTES` de `src/lib/file-limits.ts`) ; `entity` du dépôt : `workstream-deliverable`, `contract-document`, `activity-report` ; ligne de Proposition « - <Entité> : <emplacement> depuis <nom du fichier local> ».
- **Cache** : les lectures admin du domaine n'ont aucun `'use cache'`, donc aucun tag : ni `revalidateTag(tag, "max")` ni `updateTag` (réservé aux Server Actions). Toute écriture réussie (création, mise à jour, suppression, dépôt) appelle `revalidateMissionPages` (`revalidatePath(ADMIN_ROOT, "layout")`), passée à `writeRecord` et à `deleteRecord` comme `invalidate`, et appelée par `store` de chaque cible de dépôt.
- **Tests** : AAA, noms en anglais au présent, données fictives (Acme, Globex, Initech), helpers `src/testing/mcp.ts`.
- **Commit** : aucun `git commit` pendant l'exécution.

## Review Focus

- **`missions_create` sur l'entité `mission`** : erreur qui renvoie à `crm_update`, jamais une création silencieuse. Test en Task 4.
- **`period` sans `missionId`** : erreur de schéma lisible. Test en Task 5.
- **Semaine absente du contenu d'un CRA** : insérée à sa place, jamais en fin de texte. Test en Task 1.
- **`fields` qui mélange deux écritures** (`reportSection` avec `workedDays`, `done` avec `label`, `resolved` avec `text`) : refusé sans rien écrire. Tests en Tasks 4 et 5.
- **Clé sans le domaine `missions`** : `403`. Test en Task 9.
- **Fiche de détail fermée** : la fiche de page reprend le contexte, sur une page de mission (mission seule comprise) comme sur une fiche du CRM (aucune fiche restante). Test en Task 10.
- **Entité publiée absente de la ligne reçue par l'agent** : `sendMessage` la lit. Test en Task 10.
- **Libellé qui diffère** : `missions_delete` ne supprime rien et rend le libellé attendu. Test en Task 6.
- **CRA envoyé et chantier non vide** : refusés à l'agent avec leur consigne, l'admin gardant sa suppression. Test en Task 6.
- **Fichier de livrable supprimé** : retiré de R2 après le commit, jamais avant. Test en Task 6.
- **Dépôt sur une cible disparue** : rien d'écrit, ou l'objet écrit est retiré. Test en Task 7.
- **Personne destinataire d'un CRA envoyé** : le rôle part, la personne et sa ligne de destinataire restent. Test en Task 8.
- **Entreprise cocontractante** : refusée avec ses pièces et ses phases nommées, pour l'admin comme pour l'agent. Test en Task 8.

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
- Consumes : fonctions du `02`, `WORKSTREAM_DETAILS_TEMPLATE` (`src/lib/missions/workstreams.ts`), `detailsSectionSchema` (socle), `revalidateMissionPages` (Task 4), Task 2
- Produces :
  - `workstreamEntity` : `create` = `missionId` et `WorkstreamInput`, `details` posé au gabarit `WORKSTREAM_DETAILS_TEMPLATE` quand l'appel n'en envoie aucun (`data.details === undefined`), `null` sans détails ; `update` = `detailsSection` à la racine, `fields` en trois formes (champs de `WorkstreamInput` dont `status`, ou `{ link }` seul, ou `{ unlink }` seul, ids d'un chantier de la même mission) ; `query` = `filters` `missionId` requis, avec `status` ou `period` (`from`, `to`), qui rend les lignes de `findWorkstreamItemsInPeriod` ;
  - `workstreamTaskEntity` (`update` : champs, ou `{ done }` seul), `workstreamDeliverableEntity` (`status`, au plus un de `url` et `reference`), `workstreamOpenPointEntity` (`update` : `{ text }`, `{ resolved: true, resolution? }` ou `{ resolved: false }`), `workstreamNoteEntity` ;
  - pour ces quatre, `search` rend `[]`, `fetch` et `query` (`filters.workstreamId` requis) passent par la Task 2.

- [ ] **Step 1 : écrire les tests**
  - `it("creates a workstream with the details template and refuses one without type")` : gabarit posé par l'outil, `details` absent de l'appel
  - `it("keeps the details sent with a workstream and creates one without details for null")`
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
- [ ] **Step 3 : implémenter** les entités et leurs `docs` (le gabarit des détails se pose dans `create` de `workstream`, comme `company.ts` du CRM) ; chaque `update` appelle une seule fonction de domaine, le mélange de champs est refusé par un `superRefine` du schéma `fields` ; générer l'instantané au premier passage, puis le relire
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 6 : suppression par les agents

**Files:**
- Create: `src/server/mcp/missions/delete-refusals.ts`
- Modify: `src/server/mcp/missions/domain.ts` (`delete: deleteTextOf(...)`)
- Modify: `src/server/mcp/missions/entities/phase.ts`, `activity-report.ts`, `workstream.ts`, `workstream-task.ts`, `workstream-deliverable.ts`, `workstream-open-point.ts`, `workstream-note.ts` (`docs.delete`, `deleteSchema`, `delete`)
- Modify: `src/server/missions/activity-reports.ts`, `src/server/missions/workstream-deliverables.ts`, `src/server/missions/workstreams.ts`
- Test: `src/server/missions/activity-reports.integration.test.ts`, `src/server/missions/workstream-deliverables.integration.test.ts`, `src/server/missions/workstreams.integration.test.ts` (ajouts)
- Modify: `src/server/mcp/missions/tools.integration.test.ts`, `src/server/mcp/missions/tools-list.snapshot.json`

**Interfaces:**
- Consumes : `deleteRecord`, `deleteSchemaOf`, `deleteTextOf`, `presentCascade`, `fileCascade` (socle) ; `deleteMissionPhase`, `deleteActivityReport`, `deleteWorkstream`, `deleteTask`, `deleteDeliverable`, `deleteOpenPoint`, `deleteNote` (`01` et `02`) ; lectures des Tasks 2 et 3 pour le libellé et les faits du refus
- Produces :
  - `activityReportRefusal(facts: { sentAt: Date | null }): string | null` et `workstreamRefusal(facts: { taskCount: number; deliverableCount: number; openPointCount: number; noteCount: number }): string | null` (`delete-refusals.ts`) ; le refus d'un CRA envoyé dit qu'il se garde, celui d'un chantier non vide dit de le passer `ABANDONNE` par `missions_update` ;
  - `deleteActivityReport(id)` rend `{ removedFiles: readonly string[] }`, `deleteDeliverable(id)` rend `{ removedFiles: readonly string[] }`, `deleteWorkstream(id)` rend `{ linkIds: readonly string[]; removedFiles: readonly string[] }` (lus sous le verrou, avant la suppression, rendus en cascade `file` et `workstream-link`) ; `src/server/actions/` les appelle sans lire la valeur ;
  - `delete` des sept entités supprimables (`mission` n'en a pas) ; la phase s'appuie sur `has_activity_reports` de `deleteMissionPhase`, dont le message renvoie à `missions_update` (`phaseId`) et à `missions_delete`.

- [ ] **Step 1 : écrire les tests**
  - `tools.integration.test.ts` :
    - `it("does not offer to delete a mission")` : `mission` absente de l'enum de `missions_delete`
    - `it("deletes a task with its exact label and refuses another label")` : libellé différent, rien supprimé, libellé attendu rendu (Review Focus)
    - `it("deletes an open point and a note")`
    - `it("deletes a deliverable and its file after the commit")` : cascade `file`, R2 simulé (Review Focus)
    - `it("refuses a phase that has reports")` : `has_activity_reports`, renvoi à `missions_update` et `missions_delete`
    - `it("refuses a sent report and deletes an unsent one with its documents")` (Review Focus)
    - `it("refuses a workstream that has items and deletes an empty one with its links")` : consigne `ABANDONNE` (Review Focus)
  - `activity-reports.integration.test.ts` : `it("returns the files removed with a report")` ; `workstream-deliverables.integration.test.ts` : `it("returns the file removed with a deliverable")` ; `workstreams.integration.test.ts` : `it("returns the links and files removed with a workstream")`
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/mcp/missions/tools.integration.test.ts src/server/missions`, FAIL
- [ ] **Step 3 : implémenter** : `deleteSchemaOf(entity, idSchema)` et `delete` par `deleteRecord` pour chaque entité, son `current` rendant le libellé et le refus propre aux agents (`null` sans refus) ; `docs.delete` dit le libellé de l'entité ; `revalidateMissionPages` en `invalidate` ; régénérer l'instantané (`missions_delete` ajouté)
- [ ] **Step 4 : lancer, constater le succès** : mêmes commandes, PASS

---

### Task 7 : dépôt de fichiers par les agents

**Files:**
- Create: `src/server/mcp/missions/uploads.ts`, `src/server/mcp/missions/uploads.integration.test.ts`
- Modify: `src/server/mcp/upload/registry.ts` (`uploadsOf` couvre `missions`)
- Modify: `src/server/mcp/missions/domain.ts` (`upload: uploadTextOf(...)`)
- Modify: `src/server/missions/contract-documents.ts`, `src/server/missions/contract-documents.integration.test.ts` (ajout)
- Modify: `src/app/api/mcp/uploads/[ticket]/route.integration.test.ts` (ajout)
- Modify: `src/server/mcp/missions/tools-list.snapshot.json`

**Interfaces:**
- Consumes : `DomainUploads`, `attachOrDiscard`, `resolvedOrThrow`, `fileCascade`, `uploadTextOf` (socle) ; `attachDeliverableFile` (`02`), `depositActivityReportDocument` et `expectedTool` (`01`) ; `revalidateMissionPages` (Task 4) ; helpers de `src/testing/upload.ts`
- Produces :
  - `attachContractDocumentFile(id: ContractDocumentId, file: File): Promise<DomainResult<true, NotFound | MissionFileError>>` : fichier d'une pièce existante, sans version, l'ancien objet retiré après le commit ;
  - `missionsUploads: DomainUploads` : `entities` = `workstream-deliverable`, `contract-document`, `activity-report` ; `slots` = `file` et `document`, acceptant les quatre types du socle ; `files` vide ; `check` valide la cible (fiche, outil attendu par son nom, nom unique parmi les outils du client et du cocontractant), `store` la relit (`target_gone`), reconstitue un `File` de nom construit depuis la fiche et l'extension du type, appelle la fonction de domaine, puis `revalidateMissionPages`.

- [ ] **Step 1 : écrire les tests**
  - `uploads.integration.test.ts` (R2 admin simulé) :
    - `it("exposes the three targets and no fixed file")`
    - `it("replaces the location of a deliverable with the file")` : référence effacée, ancien fichier retiré
    - `it("replaces the file of a contract document")`
    - `it("deposits the document of an expected report tool")` ; `it("refuses a tool the report does not expect")` et `it("refuses an ambiguous tool name")`
    - `it("writes nothing when the target is gone")` ; `it("deletes the object it wrote when the target disappears before the attachment")` (Review Focus)
    - `it("refuses an unknown deliverable and an SVG at the ticket")`
  - `contract-documents.integration.test.ts` : `it("replaces the file of a contract document and removes the old object after the commit")`
  - `route.integration.test.ts` : `it("stores the file of a deliverable through its ticket")` : ticket consommé au premier PUT, second PUT `404`
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/mcp/missions/uploads.integration.test.ts src/server/missions/contract-documents.integration.test.ts "src/app/api/mcp/uploads/[ticket]/route.integration.test.ts"`, FAIL
- [ ] **Step 3 : implémenter** : cibles sur le modèle de `src/server/mcp/crm/uploads.ts` (`resolveTarget`, `check`, `store`, `attachOrDiscard`) ; `DOCS` de la cible dit les trois emplacements et l'origine de l'id d'une pièce (`document` de la phase par `missions_fetch`) ; instantané régénéré (`missions_upload` ajouté)
- [ ] **Step 4 : lancer, constater le succès** : mêmes commandes, PASS

---

### Task 8 : gardes que `crm_delete` attend du domaine missions

**Files:**
- Modify: `src/server/queries/companies.ts`, `src/server/queries/companies.integration.test.ts`
- Modify: `src/server/crm/companies.ts`, `src/server/crm/companies.integration.test.ts`
- Modify: `src/lib/crm/companies.ts`, `src/lib/crm/companies.test.ts`
- Modify: `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/server/actions/companies.test.ts`, `src/components/features/admin/companies/DeleteCompanyDialog.tsx`
- Modify: `src/server/queries/contacts.ts`
- Modify: `src/server/crm/person-guards.ts`, `src/server/crm/leads.integration.test.ts`, `src/server/crm/contacts.integration.test.ts`
- Modify: `src/server/mcp/crm/delete-refusals.ts`, `src/server/mcp/crm/delete-refusals.test.ts`
- Modify: `src/server/mcp/crm/entities/company.ts`, `contact.ts`, `opportunity.ts`
- Modify: `src/server/mcp/crm/tools-list.snapshot.json`, `src/server/mcp/crm/tools.integration.test.ts`

**Interfaces:**
- Consumes : `findCompanyDeletionFacts`, `companyLinksRefusal`, `contactRefusal`, `deletePersonIfRoleless`, `hasMissionData` (Feature 3, 09 et `01`) ; modèles `ContractDocument` (relation `contractDocuments` de `Company`), `MissionPhase` (relation `phasesAsContractor`), `ActivityReport` (`recipients`, `sentAt`)
- Produces :
  - `CompanyDeletionFacts` gagne `contractDocuments: readonly { id: string; kind: ContractDocumentKind; reference: string | null }[]` et `phases: readonly { id: string; label: string }[]` ; l'erreur `company_in_use` les porte ; `companyLinksRefusal` les nomme, avec `missions_update` (`contractorId`) ou `missions_delete` pour une phase et « à retirer dans l'admin » pour une pièce ; `companyInUseReason` et `DeleteCompanyDialog` les nomment aussi ;
  - `ContactDeletionFacts` gagne `reports: readonly { id: string; month: string; sent: boolean }[]` (CRA dont la personne est destinataire) ; `contactRefusal` les liste, avec `recipientIds` de `missions_update` pour un CRA non envoyé ;
  - `deletePersonIfRoleless` ne supprime pas la personne tant qu'un CRA envoyé la compte parmi ses destinataires (`activityReports: { none: { sentAt: { not: null } } }` dans son `where` unique) ;
  - messages de `has_mission_data` de `crm_delete` et de `crm_update` : chantiers nommés avec les phases et les CRA ; message de repli de `company_in_use` sans cause lisible retiré.

- [ ] **Step 1 : écrire les tests**
  - `companies.integration.test.ts` (queries et domaine) : `it("names the contract documents and the phases of a contractor company")` ; `deleteCompany` refuse `company_in_use` avec pièces et phases (Review Focus)
  - `leads.integration.test.ts`, `contacts.integration.test.ts` : `it("keeps a person who is a recipient of a sent report, without role")` : ligne de `_ActivityReportRecipients` conservée, `personRemoved` faux ; `it("removes a person who is a recipient of an unsent report only")` : ses lignes partent avec elle (Review Focus)
  - `delete-refusals.test.ts` : entreprise (pièces et phases avec l'outil qui détache) ; contact destinataire (CRA envoyé et non envoyé distingués)
  - `companies.test.ts` (lib) : `companyInUseReason` nomme pièces et phases ; `actions/companies.test.ts` : l'état du refus les porte
  - `tools.integration.test.ts` (CRM) : `crm_delete` d'une entreprise cocontractante, d'un contact destinataire d'un CRA et d'une opportunité `ACCEPTEE` qui porte un chantier ; `has_mission_data` nomme les chantiers
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/crm/companies.test.ts src/server/mcp/crm/delete-refusals.test.ts` et `pnpm vitest run --project integration src/server/crm src/server/queries/companies.integration.test.ts src/server/mcp/crm/tools.integration.test.ts src/server/actions/companies.test.ts`, FAIL
- [ ] **Step 3 : implémenter** : lectures des pièces et des phases dans `findCompanyDeletionFacts` (avant la transaction, comme opportunités et projets) ; destinataires par la relation `activityReports` de `Person` ; instantané du CRM régénéré (descriptions de `delete` des trois entités)
- [ ] **Step 4 : lancer, constater le succès** : mêmes commandes, PASS

---

### Task 9 : route, clés et documentation d'exploitation

**Files:**
- Modify: `src/app/api/mcp/[domain]/route.integration.test.ts`
- Modify: `docs/registre-traitements.md`
- Modify: `docs/PRODUCTION.md`

**Interfaces:**
- Consumes : Task 4 (domaine enregistré), `MCP_DOMAIN_OPTIONS` (formulaire de clé, inchangé)

- [ ] **Step 1 : écrire les tests** : `it("rejects /api/mcp/missions without key")` (`401`) ; `it("rejects a key without the missions domain")` (`403`, `forbidden`) (Review Focus)
- [ ] **Step 2 : lancer, constater l'échec puis le succès** : `pnpm vitest run --project integration "src/app/api/mcp/[domain]/route.integration.test.ts"`. Le refus `403` passe dès la Task 4 ; constater le vert.
- [ ] **Step 3 : écrire les docs** :
  - **registre**, Traitement 7, ligne Destinataires (à sa densité, sans skill) : les sessions d'`agent-os` et l'assistant lisent, mettent à jour et suppriment les fiches du suivi de mission, et y déposent des fichiers (livrables, pièces, documents de CRA), par les outils `missions_*`, dont les contacts destinataires des CRA, les notes et points des chantiers ;
  - **`docs/PRODUCTION.md`** par le skill `production-doc` : smoke test `POST /api/mcp/missions` sans clé `401` et appels authentifiés sans écriture (`tools/list`, puis `missions_query`), `missions_*` dans la rotation de clé, dépôt de fichiers du domaine `missions` (route de dépôt et bucket admin). Ce smoke test sert aussi à contrôler une clé neuve avant de la poser (08).

---

### Task 10 : contexte de page de l'assistant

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

### Task 11 : gate qualité et état livré

**Files:**
- Modify: `.claude/skills/verify/SKILL.md` (flux `missions_delete` et `missions_upload`, par `Skill[verify-creator]`)

- [ ] **Step 1 : quality gate** : `just lint`, `just typecheck`, `just test`, tout vert
- [ ] **Step 2 : `/verify`**, selon la recette `.claude/skills/verify/SKILL.md` :
  1. `POST /api/mcp/missions` sans clé : `401`.
  2. Avec une clé du domaine `missions` : `tools/list`, puis `missions_search`, `missions_fetch` et `missions_query` en lecture.
  3. Sur une mission d'essai fictive : `missions_delete` d'une tâche d'essai avec son libellé exact, puis `missions_upload` d'un PDF fictif sur un livrable d'essai par la commande rendue (le dépôt écrit dans le bucket R2 admin de dev : retirer le fichier après la recette).
  4. Sur la page Mission, le détail d'un chantier ouvert, la ligne de contexte de l'assistant nomme le chantier, puis la mission une fois le détail fermé ; même contrôle sur la page CRA et sur une mission seule.
