# Données des chantiers d'une mission : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** poser le modèle et la logique métier des chantiers d'une mission avec leurs tâches, livrables, points ouverts et notes.

**Architecture:** six modèles Prisma dans le schema `freelance` rattachés à `Opportunity`, règles pures dans `src/lib/missions/workstreams.ts`, logique de domaine en `DomainResult` dans `src/server/missions/workstream-*.ts`, Server Actions minces, route de fichier hors proxy pour les livrables jusqu'à 32 Mio.

**Tech Stack:** Next.js 16 (Server Actions, Route Handlers), Prisma 7 + PostgreSQL 18, Zod 4, Vitest, AWS SDK S3 vers Cloudflare R2.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/02-chantiers-donnees-design.md` (interfaces du `01` : `docs/superpowers/plans/domaine-freelance-missions/01-phases-cra-donnees.md`)

## Global Constraints

- Schema `freelance`, ids `uuid(7)`, jours en `@db.Date`
- `WorkstreamStatus` : `BACKLOG`, `EN_COURS`, `FAIT`, `EN_PAUSE`, `ABANDONNE` (défaut `BACKLOG`) ; `WorkstreamPriority` : `HAUTE`, `MOYENNE`, `BASSE` (requise) ; `WorkstreamType` : `ANALYSE`, `ARCHITECTURE`, `DEVELOPPEMENT`, `CADRAGE`, `MENTORAT`, `OFFRES`, `FORMATION`, `SUPPORT`, `INFRA` (au moins un) ; `DeliverableStatus` : `PREVU`, `EN_COURS`, `EN_PAUSE`, `FAIT` (défaut `PREVU`)
- Libellés : « Backlog », « En cours », « Fait », « En pause », « Abandonné » ; « Haute », « Moyenne », « Basse » ; « Analyse », « Architecture », « Développement », « Cadrage », « Mentorat », « Offres », « Formation », « Support », « Infra » ; « Prévu », « En cours », « En pause », « Fait »
- `WORKSTREAM_DETAILS_TEMPLATE` = `# 🎯 Contexte\n\n\n# 🔗 Ressources\n` (sections `#`, comme `OPPORTUNITY_DETAILS_TEMPLATE`)
- Fichiers de livrable : `pdf`, `docx`, `xlsx`, `pptx`, `csv`, `txt`, `md`, `png`, `jpg`, `jpeg`, `webp` ; 32 Mio ; clé `freelance/missions/livrables/<id du chantier>/<uuid>.<ext>`
- « Aujourd'hui » = `isoDayToDate(zonedIsoDay(now))`
- Server Action : `await getCurrentUser()` en première ligne hors de `createActionLogger`, `revalidatePath(ADMIN_MISSIONS_PATH)` après succès
- Logs : ids et tailles, jamais un texte saisi
- Mises à jour par patch (`updateTask`, `updateDeliverable`, `updateOpenPoint`, `updateNote`, `updateWorkstream`) : `Partial<…Input>`, champ absent inchangé, `null` efface ; les champs effaçables (`estimatedDays`, `details`, `group`, `ticketRef`, `ticketUrl`, `resolution`) sont typés `T | null` dans les schémas (valeur vide du formulaire transformée en `null`), sans `.nullish()` ; `status`, `takenOn`, `openedOn` et la date d'une note ne sont jamais nuls ; les outils MCP du `07` les appellent sans version
- `CHECK` nommés `<Table>_<règle>_check`, colonnes camelCase entre guillemets doubles dans le SQL ; une violation se teste par `checkViolation(<nom>)` (`src/testing/matchers.ts`, `01`)
- Créer un chantier : `lockRow(tx, "Opportunity", opportunityId)` en premier ordre de la transaction (`src/server/record-version.ts`), puis lecture du statut
- Tests : AAA, noms en anglais au présent, données fictives (Acme, Globex), helpers dans `src/testing/`
- Aucun `git commit` pendant l'exécution

## Review Focus

- **Dépôt d'un fichier sur un livrable supprimé entre-temps** : réponse 404, aucun objet orphelin. Test en Task 9
- **Deux dépôts successifs sur le même livrable** : un seul fichier en base, l'ancien objet supprimé. Test en Task 5
- **Chantier supprimé avec des livrables à fichier** : tous les objets supprimés après commit. Test en Task 3
- **Lien posé dans les deux sens** (A→B puis B→A) : refusé comme doublon. Test en Task 7
- **Remplacement de section sur un chantier créé sans détails** : la section existe grâce au gabarit. Test en Task 3

---

### Task 1 : schéma, migration, ids et helpers de test

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<horodatage>_workstreams/migration.sql`
- Modify: `src/lib/ids.ts`
- Modify: `src/testing/prisma.ts`
- Test: `src/server/missions/workstream-schema.integration.test.ts`

**Interfaces:**
- Consumes : `seedAcceptedOpportunity`, `checkViolation` (Task 1 du `01`)
- Produces (Prisma) :
  - `Workstream { id, opportunityId, title, status, priority, types WorkstreamType[], estimatedDays Float?, takenOn @db.Date, details String?, createdAt, updatedAt }`, `onDelete: Restrict` sur l'opportunité, `@@index([opportunityId])`
  - `WorkstreamTask { id, workstreamId, label, group String?, ticketRef String?, ticketUrl String?, doneOn DateTime? @db.Date, createdAt, updatedAt }`
  - `WorkstreamDeliverable { id, workstreamId, label, group String?, status, statusChangedOn @db.Date, url String?, reference String?, fileKey String? @unique, fileName String?, contentType String?, size Int?, createdAt, updatedAt }`
  - `WorkstreamOpenPoint { id, workstreamId, text, openedOn @db.Date, resolvedOn DateTime? @db.Date, resolution String?, createdAt, updatedAt }`
  - `WorkstreamNote { id, workstreamId, date @db.Date, text, createdAt, updatedAt }`
  - `WorkstreamLink { id, aId, bId, createdAt, @@unique([aId, bId]) }` (deux relations vers `Workstream`, `Cascade`)
  - éléments en `onDelete: Cascade` sur `workstreamId`, `@@index([workstreamId])`
- Produces (`ids.ts`) : `workstreamIdSchema`, `workstreamTaskIdSchema`, `workstreamDeliverableIdSchema`, `workstreamOpenPointIdSchema`, `workstreamNoteIdSchema` et leurs types
- Produces (`testing/prisma.ts`) : `resetDatabase` étendu aux six tables ; `seedWorkstream(opportunityId: OpportunityId, data?: Partial<Prisma.WorkstreamUncheckedCreateInput>): Promise<WorkstreamId>` (défauts : « Refonte du moteur de recherche », `HAUTE`, `["ARCHITECTURE"]`, `takenOn` 2027-01-04)

- [ ] **Step 1 : écrire les tests des contraintes**
- `it("rejects a workstream without type")` : `types: []` rejette `checkViolation("Workstream_types_check")`
- `it("rejects a non half-day estimate")` : `estimatedDays: 2.3` rejette `checkViolation("Workstream_estimatedDays_check")`, `2.5` accepté
- `it("rejects a deliverable with both a url and a reference")` : rejette `checkViolation("WorkstreamDeliverable_location_check")`
- `it("rejects a resolution on an open point")` : `resolution` sans `resolvedOn` rejette `checkViolation("WorkstreamOpenPoint_resolution_check")`
- `it("rejects a link whose ids are not ordered")` : `aId >= bId` rejette `checkViolation("WorkstreamLink_order_check")`
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/missions/workstream-schema.integration.test.ts`, FAIL
- [ ] **Step 3 : écrire les modèles, puis la migration en trois temps** (`.claude/rules/prisma/schema-migrations.md`) : `pnpm prisma migrate dev --create-only --name workstreams` (génère le SQL sans l'appliquer : `just db-migrate` l'appliquerait avant l'ajout des `CHECK`), ajouter à la main dans `migration.sql` les `CHECK` ci-dessous, `pnpm prisma migrate dev` (applique), `pnpm prisma generate` (`migrate dev` ne le lance plus en Prisma 7) :
  - `Workstream_types_check` : `cardinality("types") > 0`
  - `Workstream_estimatedDays_check` : `"estimatedDays" IS NULL OR ("estimatedDays" >= 0 AND "estimatedDays" * 2 = round("estimatedDays" * 2))`
  - `WorkstreamDeliverable_location_check` : `num_nonnulls("url", "reference", "fileKey") <= 1`
  - `WorkstreamOpenPoint_resolution_check` : `"resolvedOn" IS NOT NULL OR "resolution" IS NULL`
  - `WorkstreamLink_order_check` : `"aId" < "bId"`

  Puis ids et helpers
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS ; `just typecheck` vert

---

### Task 2 : règles pures et schémas Zod

**Files:**
- Create: `src/lib/missions/workstreams.ts`, `src/lib/missions/deliverable-files.ts`
- Create: `src/lib/schemas/workstream.ts`, `src/lib/schemas/workstream-items.ts`
- Test: `src/lib/missions/workstreams.test.ts`, `src/lib/missions/deliverable-files.test.ts`, `src/lib/schemas/workstream.test.ts`

**Interfaces:**
- Consumes : `PhasePeriod` (`src/lib/missions/phases.ts` du `01`)
- Produces (`workstreams.ts`, enums depuis `@/generated/prisma/browser`) :
  - `WORKSTREAM_STATUS_LABELS`, `WORKSTREAM_PRIORITY_LABELS`, `WORKSTREAM_TYPE_LABELS`, `DELIVERABLE_STATUS_LABELS` (valeurs : Global Constraints)
  - `WORKSTREAM_DETAILS_TEMPLATE: string`
  - `compareWorkstreams(a: { priority: WorkstreamPriority; takenOn: Date }, b: same): number` (Haute < Moyenne < Basse, puis `takenOn` croissant)
  - `taskProgress(tasks: readonly { doneOn: Date | null }[]): { done: number; total: number }`
  - `nextDeliverableStatus(status: DeliverableStatus): DeliverableStatus`
  - `notesInPeriod<T extends { date: Date }>(notes: readonly T[], period: PhasePeriod): T[]`
  - `deliverablesAdvancedInPeriod<T extends { status: DeliverableStatus; statusChangedOn: Date }>(items: readonly T[], period: PhasePeriod): T[]`
  - `groupItems<T extends { group: string | null }>(items: readonly T[]): { group: string | null; items: T[] }[]`
- Produces (`deliverable-files.ts`) : `DELIVERABLE_FILE_TYPES` (extension → type canonique), `DELIVERABLE_MAX_BYTES = 32 * 1024 * 1024`, `deliverableExtensionOf(filename: string): DeliverableExtension | null`
- Produces (schémas, champs effaçables en `T | null`, cf. Global Constraints) : `workstreamInputSchema` (`title`, `status` optionnel parmi `WorkstreamStatus`, `priority`, `types` ≥ 1, `estimatedDays` au demi-jour `number | null`, `takenOn` optionnelle « AAAA-MM-JJ », `details` `string | null`), `workstreamStatusInputSchema` (le statut seul, pour `setWorkstreamStatus`), `taskInputSchema` (`label`, `group`, `ticketRef`, `ticketUrl` en `z.url()` restreint à `http`/`https`, les trois `string | null`), `deliverableInputSchema` (`label`, `group` `string | null`, `status?`, `location`: union discriminée `{ kind: "none" } | { kind: "url"; url } | { kind: "reference"; reference }`, `none` efface l'emplacement), `openPointInputSchema` (`text`, `openedOn?`), `openPointResolutionSchema` (`resolution` `string | null`), `noteInputSchema` (`date?`, `text`) ; types par `z.infer`

- [ ] **Step 1 : écrire les tests**
- `workstreams.test.ts` : tri (Haute avant Moyenne, puis `takenOn` le plus ancien) ; `taskProgress` vaut `{ done: 1, total: 2 }` ; `it.each` de `nextDeliverableStatus` (`PREVU`→`EN_COURS`, `EN_COURS`→`FAIT`, `FAIT`→`FAIT`, `EN_PAUSE`→`EN_COURS`) ; notes du 2027-01-11 au 2027-01-15 parmi 05, 12 et 19 janvier → seule la note du 12 ; livrables avancés : `FAIT` changé le 12 inclus, `EN_PAUSE` changé le 12 exclu, `FAIT` changé le 05 exclu ; `groupItems` : sans groupe d'abord, puis « Lot 1 », « Lot 2 » dans l'ordre de première apparition
- `deliverable-files.test.ts` : `pptx` et `md` admis, `zip` et `exe` refusés, type canonique de `csv` = `text/csv`
- `workstream.test.ts` : `types: []` refusé ; `estimatedDays: "2.3"` refusé ; `ticketUrl: "ftp://example.com"` refusé (un livrable à deux emplacements est impossible par construction de l'union, le `CHECK` de la Task 1 le garde en base)
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/missions src/lib/schemas/workstream.test.ts`, FAIL
- [ ] **Step 3 : implémenter**
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 3 : chantier

**Files:**
- Create: `src/server/missions/workstreams.ts`
- Modify: `src/server/record-version.ts` (`Workstream`, `WorkstreamDeliverable` dans `LOCKABLE_TABLES`)
- Modify: `src/server/missions/mission-data.ts` (`hasMissionData` compte les chantiers)
- Test: `src/server/missions/workstreams.integration.test.ts`, `src/server/crm/opportunities.integration.test.ts` (ajout)

**Interfaces:**
- Consumes : Task 2 ; `resolveDetailsSection` (`src/server/crm/details-section.ts`) ; `deleteMissionFile` (`src/server/missions/storage.ts` du `01`)
- Produces :
  - `type WorkstreamError = { code: "not_found" } | { code: "opportunity_not_accepted" } | StaleError | DetailsSectionError`
  - `createWorkstream(opportunityId: OpportunityId, input: WorkstreamInput, today: Date): Promise<DomainResult<{ id: WorkstreamId }, WorkstreamError>>` (`lockRow` sur l'opportunité en premier ordre ; gabarit posé si `details` vide, `takenOn` = `today` si absente, `status` = `BACKLOG` si absent)
  - `updateWorkstream(id: WorkstreamId, patch: Partial<WorkstreamInput>, expectedVersion?: string): Promise<DomainResult<{ id: WorkstreamId }, WorkstreamError>>` (patch fusionné sous `lockRow` ; version vérifiée seulement quand elle est fournie, l'écran la fournit toujours, un outil MCP du `07` jamais)
  - `setWorkstreamStatus(id: WorkstreamId, status: WorkstreamStatus): Promise<DomainResult<true, WorkstreamError>>` (`lockRow`, sans version ; pour les changements hors formulaire, le formulaire passe par `updateWorkstream` dont le patch porte aussi `status`)
  - `replaceWorkstreamDetailsSection(id: WorkstreamId, section: DetailsSection): Promise<DomainResult<true, WorkstreamError>>` (`lockRow`, sans version)
  - `deleteWorkstream(id: WorkstreamId): Promise<DomainResult<true, WorkstreamError>>` (clés des fichiers relues avant suppression, objets supprimés après commit, échec loggé `workstream_deliverable:orphan_file`)

- [ ] **Step 1 : écrire les tests**
- `it("creates a backlog workstream with the details template")` : sans `status` fourni, `status` `BACKLOG`, `details` = `WORKSTREAM_DETAILS_TEMPLATE`, `takenOn` = aujourd'hui
- `it("creates a workstream with the status of the form")` : `status: "EN_COURS"` enregistré
- `it("keeps provided details as is")`
- `it("refuses a workstream on a non accepted opportunity")` → `opportunity_not_accepted`
- `it("refuses a stale update")` → `stale`
- `it("changes the status alone")` : tâches inchangées
- `it("replaces a section of a workstream created without details")` (Review Focus) ; section absente → `section_not_found`
- `it("deletes the workstream with its items and file objects")` (Review Focus)
- `opportunities.integration.test.ts` : `it("refuses leaving accepted while a workstream exists")` → `has_mission_data`
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/missions/workstreams.integration.test.ts src/server/crm/opportunities.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** sur le modèle de `src/server/crm/opportunities.ts`
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 4 : tâches

**Files:**
- Create: `src/server/missions/workstream-tasks.ts`
- Test: `src/server/missions/workstream-tasks.integration.test.ts`

**Interfaces:**
- Produces :
  - `type WorkstreamItemError = { code: "workstream_not_found" } | { code: "not_found" }`
  - `addTask(workstreamId: WorkstreamId, input: TaskInput): Promise<DomainResult<{ id: WorkstreamTaskId }, WorkstreamItemError>>`
  - `updateTask(id: WorkstreamTaskId, patch: Partial<TaskInput>): Promise<DomainResult<true, WorkstreamItemError>>` (champ absent inchangé, `null` efface)
  - `setTaskDone(id: WorkstreamTaskId, done: boolean, today: Date): Promise<DomainResult<true, WorkstreamItemError>>`
  - `deleteTask(id: WorkstreamTaskId): Promise<DomainResult<true, WorkstreamItemError>>`

- [ ] **Step 1 : écrire les tests** : `it("adds a task with a ticket reference and a group")` ; `it("checks a task on today and unchecks it")` (`doneOn` 2027-01-12 puis `null`) ; `it("refuses a task on a missing workstream")` → `workstream_not_found` ; `it("deletes a task")`
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/missions/workstream-tasks.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** (une instruction par écriture, `P2003` → `workstream_not_found`, `P2025` → `not_found`)
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 5 : livrables

**Files:**
- Create: `src/server/missions/workstream-deliverables.ts`
- Modify: `src/lib/asset-keys.ts` (`deliverableFileKey(workstreamId: WorkstreamId, token: string, extension: DeliverableExtension): string`)
- Test: `src/server/missions/workstream-deliverables.integration.test.ts`, `src/lib/asset-keys.test.ts` (ajout)

**Interfaces:**
- Consumes : Task 2 (`nextDeliverableStatus`, `DELIVERABLE_FILE_TYPES`, `DELIVERABLE_MAX_BYTES`) ; `putMissionFile`, `deleteMissionFile`, `newFileToken` (`01`)
- Produces :
  - `type DeliverableFileError = { code: "file_empty" } | { code: "file_too_large" } | { code: "file_type_not_allowed" }` et `type DeliverableError = WorkstreamItemError | DeliverableFileError`
  - `addDeliverable(workstreamId: WorkstreamId, input: DeliverableInput, today: Date)`, `updateDeliverable(id: WorkstreamDeliverableId, patch: Partial<DeliverableInput>, today: Date)` (statut changé → `statusChangedOn` = `today` ; emplacement `url` ou `reference` posé → fichier existant supprimé après commit)
  - `advanceDeliverable(id: WorkstreamDeliverableId, today: Date): Promise<DomainResult<{ status: DeliverableStatus }, DeliverableError>>`
  - `attachDeliverableFile(id: WorkstreamDeliverableId, file: File): Promise<DomainResult<true, { code: "not_found" } | DeliverableFileError>>` (dépôt R2, puis transaction `lockRow("WorkstreamDeliverable")`, relecture de l'ancienne `fileKey`, écriture du fichier et effacement de `url`/`reference` ; compensation si la transaction échoue ; ancien objet supprimé après commit)
  - `detachDeliverableFile(id: WorkstreamDeliverableId)`, `deleteDeliverable(id: WorkstreamDeliverableId)`

- [ ] **Step 1 : écrire les tests** (R2 mocké)
- `it("advances a planned deliverable and stamps the day")` : `PREVU` → `EN_COURS` → `FAIT`, `statusChangedOn` 2027-01-15
- `it("attaches a pptx and clears the url")` : clé `freelance/missions/livrables/<id>/…pptx`, type `application/vnd.openxmlformats-officedocument.presentationml.presentation`
- `it("replaces the file and deletes the previous object")` (Review Focus)
- `it("deletes the file when a reference is set")`
- `it("refuses a zip and a 33 MiB file without writing")`
- `it("removes the uploaded object when the deliverable vanished")` → `not_found`, `DeleteObjectCommand` envoyé
- `asset-keys.test.ts` : `deliverableFileKey` commence par `freelance/missions/livrables/` et `isGuardedAssetKey` l'accepte
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/missions/workstream-deliverables.integration.test.ts` et `--project unit src/lib/asset-keys.test.ts`, FAIL
- [ ] **Step 3 : implémenter**
- [ ] **Step 4 : lancer, constater le succès** : mêmes commandes, PASS

---

### Task 6 : points ouverts et notes

**Files:**
- Create: `src/server/missions/workstream-open-points.ts`, `src/server/missions/workstream-notes.ts`
- Test: `src/server/missions/workstream-open-points.integration.test.ts`, `src/server/missions/workstream-notes.integration.test.ts`

**Interfaces:**
- Produces :
  - `addOpenPoint(workstreamId, input: OpenPointInput, today: Date)` (`openedOn` = `today` par défaut ; date future → `{ code: "opened_in_future" }`), `updateOpenPoint`, `resolveOpenPoint(id: WorkstreamOpenPointId, input: OpenPointResolution, today: Date)`, `reopenOpenPoint(id)` (efface `resolvedOn` et `resolution`), `deleteOpenPoint(id)` ; erreurs `WorkstreamItemError | { code: "opened_in_future" }`
  - `addNote(workstreamId, input: NoteInput, today: Date)` (`date` = `today` par défaut), `updateNote`, `deleteNote` ; erreurs `WorkstreamItemError`

- [ ] **Step 1 : écrire les tests** : point ouvert le 2027-01-06, résolu le 2027-01-11 avec « Accès ouvert par l'équipe infra de Globex », puis rouvert ; date future refusée ; note du jour par défaut, note datée, modification, suppression
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/missions/workstream-open-points.integration.test.ts src/server/missions/workstream-notes.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter**
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 7 : chantiers liés

**Files:**
- Create: `src/server/missions/workstream-links.ts`
- Test: `src/server/missions/workstream-links.integration.test.ts`

**Interfaces:**
- Produces :
  - `type WorkstreamLinkError = { code: "not_found" } | { code: "self_link" } | { code: "link_other_mission" } | { code: "already_linked" }`
  - `linkWorkstreams(a: WorkstreamId, b: WorkstreamId): Promise<DomainResult<true, WorkstreamLinkError>>` (couple trié avant écriture, `P2002` → `already_linked`)
  - `unlinkWorkstreams(a: WorkstreamId, b: WorkstreamId): Promise<DomainResult<true, WorkstreamLinkError>>`

- [ ] **Step 1 : écrire les tests** : lien lu des deux côtés ; `B→A` après `A→B` → `already_linked` (Review Focus) ; `self_link` ; `link_other_mission` ; lien supprimé avec l'un des chantiers
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/missions/workstream-links.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter**
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 8 : lectures

**Files:**
- Create: `src/server/queries/workstreams.ts`
- Test: `src/server/queries/workstreams.integration.test.ts`

**Interfaces:**
- Produces (sans `'use cache'`) :
  - `findMissionWorkstreamsForAdmin(opportunityId: OpportunityId): Promise<WorkstreamRow[]>`, triés par `compareWorkstreams`, avec `WorkstreamRow = { id, title, status, priority, types, estimatedDays, takenOn, taskProgress: { done, total }, openPointsCount }`
  - `findWorkstreamForAdmin(id: WorkstreamId): Promise<WorkstreamDetail | null>`, avec `WorkstreamDetail = WorkstreamRow & { opportunityId, details, version, taskGroups, deliverableGroups, groups, openPoints, resolvedPoints, notes, links }` :
    - `taskGroups` et `deliverableGroups` : sortie de `groupItems` (sans groupe d'abord), tâches `{ id, label, group, ticketRef, ticketUrl, doneOn }`, livrables `{ id, label, group, status, statusChangedOn, url, reference, fileName, size }` ;
    - `groups` : groupes employés dans le chantier ;
    - `openPoints` puis `resolvedPoints` : `{ id, text, openedOn, resolvedOn, resolution }` ;
    - `notes` : `{ id, date, text }`, de la plus récente à la plus ancienne ;
    - `links` : `{ id, title, status }` de l'autre chantier, statut à jour
  - `findDeliverableFileForAdmin(id: WorkstreamDeliverableId): Promise<{ fileKey: string; fileName: string; contentType: string } | null>` (`null` : livrable inconnu ou sans fichier ; lu par `GET` de la Task 9)
  - `findWorkstreamItemsInPeriod(opportunityId: OpportunityId, period: PhasePeriod): Promise<{ workstreamId: WorkstreamId; title: string; notes: { date: Date; text: string }[]; deliverables: { label: string; status: DeliverableStatus; statusChangedOn: Date }[]; openPoints: { text: string; openedOn: Date; resolvedOn: Date | null }[] }[]>` (points ouverts pendant la période : `openedOn` au plus tard à sa fin, non résolus avant son début ; chantiers sans élément dans la période omis ; lu par le `05`)

- [ ] **Step 1 : écrire les tests** : liste triée avec compteur et points ouverts ; détail groupé (sans groupe, « Lot 1 », « Lot 2 ») avec chantiers liés et statut à jour ; éléments d'une période par chantier, dont un point ouvert avant la période et résolu pendant, un point résolu avant la période exclu ; `findDeliverableFileForAdmin` rend la clé, le nom et le type d'un livrable à fichier, `null` pour un livrable sans fichier et pour un id inconnu
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/queries/workstreams.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter**
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 9 : route de fichier des livrables

**Files:**
- Create: `src/app/admin/(protected)/api/deliverables/[id]/file/route.ts`
- Modify: `src/proxy.ts` (matcher : exclure `admin/api/deliverables/[^/]+/file$` à côté de `admin/api/attachments$`)
- Modify: `docs/ARCHITECTURE.md` via `Skill[architecture-doc]` (`portfolio-admin` porte `freelance/missions/livrables/` ; seconde route admin hors du matcher, qui vérifie la session elle-même)
- Modify: `docs/PRODUCTION.md` via `Skill[production-doc]` (dépôt des fichiers de livrable : 32 Mio, formats, route hors proxy, à côté des pièces jointes de l'assistant)
- Test: `src/app/admin/(protected)/api/deliverables/[id]/file/route.integration.test.ts`

**Interfaces:**
- Consumes : Task 5 (`attachDeliverableFile`), Task 8 (`findDeliverableFileForAdmin`), `contentDispositionOf` (`src/lib/assistant/attachments.ts`), `workstreamDeliverableIdSchema` (Task 1)
- Produces : `POST` (`multipart/form-data`, champ `file`) → 200 `{ ok: true }`, 400 `{ code: <code d'erreur> }` (`file_missing` quand le corps n'est pas multipart ou que `file` manque, sinon le code de `DeliverableFileError` ; liste dans le spec, § Fichiers de livrable), 401 sans session, 404 livrable inconnu (`not_found` de `attachDeliverableFile`, ou `id` invalide) ; `GET` → corps relayé en flux depuis `adminR2` sous la `fileKey` lue, `Content-Type` stocké, `Content-Disposition: contentDispositionOf(fileName)` (`attachment; filename*=UTF-8''…`, nom encodé : l'en-tête ne porte jamais un nom brut), `Cache-Control: no-store`, 404 sans livrable, sans fichier ou avec un `id` invalide. Session vérifiée comme dans `src/app/admin/(protected)/api/attachments/route.ts`

- [ ] **Step 1 : écrire les tests** : `POST` sans session → 401, aucun appel Prisma ni R2 ; `POST` accepté ; `POST` d'un `zip` → 400 `{ code: "file_type_not_allowed" }`, `POST` sans champ `file` → 400 `{ code: "file_missing" }` ; `POST` sur un livrable supprimé → 404 et aucun objet restant (Review Focus) ; `GET` → en-têtes attendus, `Content-Disposition` relu par `fileNameOf` égal au nom enregistré (accentué) ; `GET` sans fichier → 404
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration "src/app/admin/(protected)/api/deliverables"`, FAIL
- [ ] **Step 3 : implémenter la route et le matcher, puis écrire les deux docs par leur skill**
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 10 : Server Actions et écran Assets

**Files:**
- Create: `src/server/actions/workstreams.ts` + `.types.ts`, `src/server/actions/workstream-items.ts` + `.types.ts`
- Modify: `src/server/queries/assets.ts`, `src/server/actions/assets.ts` (`WorkstreamDeliverable.fileKey` compte comme référence, `asset_in_use`)
- Test: `src/server/actions/workstreams.test.ts`, `src/server/actions/assets.test.ts` (ajout)

**Interfaces:**
- Consumes : Tasks 3 à 7
- Produces : `createWorkstreamAction`, `updateWorkstreamAction`, `setWorkstreamStatusAction`, `deleteWorkstreamAction` ; `addTaskAction`, `updateTaskAction`, `setTaskDoneAction`, `deleteTaskAction`, `addDeliverableAction`, `updateDeliverableAction`, `advanceDeliverableAction`, `detachDeliverableFileAction`, `deleteDeliverableAction`, `addOpenPointAction`, `updateOpenPointAction`, `resolveOpenPointAction`, `reopenOpenPointAction`, `deleteOpenPointAction`, `addNoteAction`, `updateNoteAction`, `deleteNoteAction`, `linkWorkstreamsAction`, `unlinkWorkstreamsAction` ; formulaires par `saveEntity` + `onDomainError`, suppressions par `deleteEntity`, états dans les `.types.ts`

- [ ] **Step 1 : écrire les tests** : `workstreams.test.ts` : `it("rejects an anonymous call before any read")` ; `assets.test.ts` : `it("refuses deleting a key used by a deliverable")` → `asset_in_use`, avec une clé `.pdf` (les formats `docx`, `pptx`, `xlsx`, `csv`, `txt`, `md` sortent de la liste blanche de `validateAssetPath` : `deleteAsset` les refuse déjà en `invalid_path`, avant la précondition)
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project server src/server/actions/workstreams.test.ts src/server/actions/assets.test.ts`, FAIL
- [ ] **Step 3 : implémenter**
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 11 : vérification d'ensemble

- [ ] **Step 1 : quality gate** : `just lint`, `just typecheck`, `just test` ; tout vert, couverture ≥ 80 % lignes et branches
- [ ] **Step 2 : état livré** : `pnpm vitest run --project integration src/server/missions src/server/queries/workstreams.integration.test.ts "src/app/admin/(protected)/api/deliverables"` ; PASS et chaque scénario 1 à 9 du spec a au moins un test vert (correspondance relue à la main)
