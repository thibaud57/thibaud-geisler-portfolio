# Données des phases et des CRA d'une mission : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** poser le modèle et la logique métier des phases contractuelles et des CRA d'une mission (opportunité acceptée), avec leurs pièces déposées dans le bucket admin.

**Architecture:** cinq modèles Prisma dans le schema `freelance` rattachés à `Opportunity` et `Company`, règles déduites pures dans `src/lib/missions/`, logique de domaine en `DomainResult` dans `src/server/missions/` (commune à l'admin et aux futurs outils MCP), Server Actions minces, fichiers sur `portfolio-admin` sous `freelance/missions/`.

**Tech Stack:** Next.js 16 (Server Actions), Prisma 7 + PostgreSQL 18, Zod 4, Vitest (projects `unit`, `server`, `integration`), AWS SDK S3 vers Cloudflare R2.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/01-phases-cra-donnees-design.md`

## Global Constraints

- Schema `freelance` pour tout modèle et enum, `@@schema("freelance")`, ids `@default(uuid(7))`, dates `@db.Date` (jours) ou `@db.Timestamptz` (instants)
- `ContractDocumentKind` : `CONTRAT_CADRE`, `CONTRAT`, `BON_DE_COMMANDE`, `AVENANT`, `FEUILLE_DE_MISSION`, `ACCORD_CONFIDENTIALITE`
- Statut de phase, ordre d'évaluation : `A_SIGNER`, `TERMINEE`, `A_VENIR`, `EN_COURS` ; libellés « À signer », « Terminée », « À venir », « En cours »
- `soldDays` strictement positif, `workedDays` positif ou nul (un CRA en brouillon à 0 jour existe) : `Float`, multiples de 0,5 (`CHECK` en base)
- `CHECK` nommés `<Table>_<règle>_check`, colonnes camelCase entre guillemets doubles dans le SQL (`"endDate"`, `"soldDays"`) ; une violation se teste par `checkViolation(<nom>)` (`src/testing/matchers.ts`)
- Patch `Partial<…Input>` : champ absent inchangé, `null` efface ; les champs effaçables sont typés `T | null` dans les schémas (valeur vide du formulaire transformée en `null`, comme `opportunitySchema`), sans `.nullish()`
- Version d'une fiche : `recordVersion([updatedAt])` ou `withVersion(row)` (`src/lib/record-version.ts`, la fonction prend un tableau), contrôlée par `checkRowVersion`
- Créer une phase ou un CRA : `lockRow(tx, "Opportunity", opportunityId)` en premier ordre de la transaction (`src/server/record-version.ts`), puis lecture du statut : un passage hors `ACCEPTEE` concurrent est refusé d'un côté ou de l'autre
- Mois d'un CRA : 1er du mois en UTC, `@@unique([opportunityId, month])`
- Fichiers : extensions `png`, `jpg`, `jpeg`, `webp`, `pdf`, plafond `MAX_ASSET_BYTES` (8 Mo), clés `freelance/missions/pieces/<uuid>.<ext>` et `freelance/missions/cra/<id du CRA>/<uuid>.<ext>`, `<uuid>` = `crypto.randomUUID()`
- « Aujourd'hui » d'une règle de date = `isoDayToDate(zonedIsoDay(now))` (`src/lib/date-time.ts`), comparé aux colonnes `@db.Date`
- Server Action : `await getCurrentUser()` en première ligne, hors de `createActionLogger` ; `revalidatePath(ADMIN_MISSIONS_PATH)` après succès
- Logs : ids, clés, tailles ; jamais un nom de personne ni d'entreprise
- Tests : AAA séparés par une ligne vide, noms en anglais au présent, données fictives (Acme, Globex, Initech, `example.com`), helpers dans `src/testing/`
- Aucun `git commit` pendant l'exécution : `/implement-subproject` commite à la fin du sub-project

## Review Focus

- **Fichier déposé puis transaction en échec** (contrainte d'unicité, ligne disparue) : aucun objet ne doit rester sur R2. Test en Task 6 et Task 9
- **Personne passée en opposition entre deux CRA** : elle ne doit pas être reprise par le CRA suivant. Test en Task 8
- **Phase raccourcie qui laisserait un CRA hors période** : refus, rien d'écrit. Test en Task 7
- **Clé d'un fichier de mission supprimée depuis l'écran Assets** : refus `asset_in_use`, la pièce reste lisible. Test en Task 12
- **Opportunité acceptée sans client ni intermédiaire** : ne compte pour aucun client actif et ne casse pas la lecture. Test en Task 10

---

### Task 1 : schéma, migration, ids et helpers de test

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<horodatage>_mission_phases_activity_reports/migration.sql`
- Modify: `src/lib/ids.ts`
- Modify: `src/testing/prisma.ts`
- Modify: `src/testing/matchers.ts`
- Test: `src/server/missions/schema.integration.test.ts`

**Interfaces:**
- Produces (Prisma) : enum `ContractDocumentKind` ; modèles `ContractDocument { id, companyId, kind, reference String?, signedAt DateTime? @db.Date, fileKey String? @unique, fileName String?, contentType String?, size Int?, createdAt, updatedAt }`, `MissionPhase { id, opportunityId, label, contractorId, startDate @db.Date, endDate @db.Date, dailyRate Int, soldDays Float, documentId String?, createdAt, updatedAt }`, `ActivityReport { id, opportunityId, phaseId, month @db.Date, workedDays Float, sentAt DateTime? @db.Date, content String?, recipients Person[] @relation("ActivityReportRecipients"), createdAt, updatedAt, @@unique([opportunityId, month]) }`, `CompanyTool { id, companyId, name, position Int, @@unique([companyId, name]) }`, `ActivityReportDocument { id, reportId, toolId String?, toolName, fileKey @unique, fileName, contentType, size Int, createdAt, @@unique([reportId, toolId]) }`. Relations : `Opportunity.phases`, `Opportunity.activityReports`, `Company.contractDocuments`, `Company.phasesAsContractor @relation("MissionPhaseContractor")`, `Company.tools`, `Person.activityReports`. `onDelete` : `Restrict` pour `opportunityId`, `contractorId`, `documentId`, `phaseId`, `ContractDocument.companyId` ; `Cascade` pour `CompanyTool.companyId` et `ActivityReportDocument.reportId` ; `SetNull` pour `ActivityReportDocument.toolId`.
- Produces (`src/lib/ids.ts`) : `contractDocumentIdSchema`, `missionPhaseIdSchema`, `activityReportIdSchema`, `activityReportDocumentIdSchema`, `companyToolIdSchema` (brandés comme `interviewIdSchema`) et leurs types `ContractDocumentId`, `MissionPhaseId`, `ActivityReportId`, `ActivityReportDocumentId`, `CompanyToolId`.
- Produces (`src/testing/prisma.ts`) : `resetDatabase` tronque aussi les cinq tables et la table de jointure des destinataires ; `seedAcceptedOpportunity(data?: Partial<Prisma.OpportunityUncheckedCreateInput>): Promise<OpportunityId>` ; `seedContractDocument(companyId: CompanyId, data?: Partial<Prisma.ContractDocumentUncheckedCreateInput>): Promise<ContractDocumentId>` ; `seedMissionPhase(opportunityId: OpportunityId, contractorId: CompanyId, data?: Partial<Prisma.MissionPhaseUncheckedCreateInput>): Promise<MissionPhaseId>` (défauts : « BDC T1 », 2027-01-04 → 2027-03-31, TJM 600, 60 jours) ; `seedActivityReport(opportunityId: OpportunityId, phaseId: MissionPhaseId, data?: Partial<Prisma.ActivityReportUncheckedCreateInput>): Promise<ActivityReportId>` (défauts : mois 2027-01-01, 19,5 jours).
- Produces (`src/testing/matchers.ts`) : `checkViolation(constraint: string)`, motif pour `toMatchObject` d'une violation de `CHECK`. SQLSTATE `23514` n'est pas mappé par `@prisma/adapter-pg` (`mapDriverError` rend `kind: "postgres"`) : le client lève un `P2039` dont `meta.driverAdapterError.cause` porte `originalCode: "23514"` et `originalMessage` (`new row for relation "<Table>" violates check constraint "<nom>"`). Le motif vérifie `code`, `originalCode` et le nom entre guillemets doubles dans `originalMessage` (`constraintViolation` ne couvre que P2002 et P2003).

- [ ] **Step 1 : écrire les tests des contraintes en base**

`src/server/missions/schema.integration.test.ts` :
- `it("rejects a phase whose end precedes its start")` : `prisma.missionPhase.create` avec `endDate < startDate` rejette `checkViolation("MissionPhase_period_check")`
- `it("rejects a non half-day sold or worked days value")` : `soldDays: 60.3` rejette `checkViolation("MissionPhase_soldDays_check")`, `workedDays: 19.3` rejette `checkViolation("ActivityReport_workedDays_check")`
- `it("accepts half days and a draft report at zero days")` : `soldDays: 60.5`, `workedDays: 19.5` puis `workedDays: 0` passent
- `it("rejects a non positive daily rate")` : `dailyRate: 0` rejette `checkViolation("MissionPhase_dailyRate_check")`
- `it("rejects an empty file size")` : `size: 0` sur une pièce rejette `checkViolation("ContractDocument_size_check")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `pnpm vitest run --project integration src/server/missions/schema.integration.test.ts`
Expected : FAIL, modèles absents.

- [ ] **Step 3 : écrire les modèles, puis la migration en trois temps** (`.claude/rules/prisma/schema-migrations.md`) : `pnpm prisma migrate dev --create-only --name mission_phases_activity_reports` (génère le SQL sans l'appliquer : `just db-migrate` l'appliquerait avant l'ajout des `CHECK`), ajouter à la main dans `migration.sql` les `CHECK` ci-dessous, `pnpm prisma migrate dev` (applique), `pnpm prisma generate` (`migrate dev` ne le lance plus en Prisma 7). Contraintes, sur le modèle de `Opportunity_intermediary_client_check` :
  - `MissionPhase_period_check` : `"endDate" >= "startDate"`
  - `MissionPhase_dailyRate_check` : `"dailyRate" > 0`
  - `MissionPhase_soldDays_check` : `"soldDays" > 0 AND "soldDays" * 2 = round("soldDays" * 2)`
  - `ActivityReport_workedDays_check` : `"workedDays" >= 0 AND "workedDays" * 2 = round("workedDays" * 2)`
  - `ContractDocument_size_check` : `"size" IS NULL OR "size" > 0`
  - `ActivityReportDocument_size_check` : `"size" > 0`

  Puis les ids, `checkViolation` et les helpers de test.

- [ ] **Step 4 : lancer, constater le succès**

Run : `pnpm vitest run --project integration src/server/missions/schema.integration.test.ts`
Expected : PASS. Puis `just typecheck` vert.

---

### Task 2 : règles déduites des phases et des missions

**Files:**
- Create: `src/lib/missions/phases.ts`, `src/lib/missions/missions.ts`, `src/lib/missions/contract-documents.ts`
- Modify: `src/lib/crm/company-relation-status.ts` (`missionPeriodEnd` exportée)
- Test: `src/lib/missions/phases.test.ts`, `src/lib/missions/missions.test.ts`

**Interfaces:**
- Produces (`phases.ts`) :
  - `type PhaseStatus = "A_SIGNER" | "A_VENIR" | "EN_COURS" | "TERMINEE"` et `PHASE_STATUS_LABELS: Record<PhaseStatus, string>`
  - `interface PhasePeriod { startDate: Date; endDate: Date }`
  - `phaseAmount(phase: { dailyRate: number; soldDays: number }): number`
  - `consumedDays(reports: readonly { workedDays: number }[]): number`
  - `phaseStatus(phase: PhasePeriod & { document: { signedAt: Date | null } | null }, today: Date): PhaseStatus`
  - `periodsOverlap(a: PhasePeriod, b: PhasePeriod): boolean` (bornes incluses)
  - `coversMonth(period: PhasePeriod, month: Date): boolean` (au moins un jour du mois)
  - `proposedPhaseForMonth<T extends PhasePeriod>(phases: readonly T[], month: Date): T | null` (celle qui couvre le 1er, à défaut la première qui couvre le mois)
  - `phasesSpan(phases: readonly PhasePeriod[]): PhasePeriod | null` (premier début, dernière fin)
- Produces (`missions.ts`) :
  - `interface MissionTimeline { status: OpportunityStatus; startMonth: Date | null; durationMonths: number | null; phases: readonly PhasePeriod[] }`
  - `isMissionOngoing(mission: MissionTimeline, today: Date): boolean` (sans phase : `startMonth` au plus égal à `today` ; avec une durée, `missionPeriodEnd(startMonth, durationMonths) > today` en plus)
  - `missionClientIdOf(o: { clientId: string | null; intermediaryId: string | null }): string | null`
  - `proposedContractorIdOf(o: { clientId: string | null; intermediaryId: string | null }): string | null`
- Produces (`contract-documents.ts`) : `CONTRACT_DOCUMENT_KIND_LABELS: Record<ContractDocumentKind, string>` (« Contrat-cadre », « Contrat », « Bon de commande », « Avenant », « Feuille de mission », « Accord de confidentialité », déclarés dans cet ordre) et `CONTRACT_DOCUMENT_KINDS: ContractDocumentKind[]` = `keysOf(CONTRACT_DOCUMENT_KIND_LABELS)` (`src/lib/keys-of.ts`), l'ordre des types que le `03` affiche ; type importé de `@/generated/prisma/browser`.
- Produces (`company-relation-status.ts`) : `missionPeriodEnd(startMonth: Date, durationMonths: number): Date` (fin de la période d'une mission, mois civils en UTC)

- [ ] **Step 1 : écrire les tests**

`phases.test.ts` :
- `it("computes the amount from daily rate and sold days")` : `phaseAmount({ dailyRate: 600, soldDays: 60 })` vaut `36000` ; `{ dailyRate: 600, soldDays: 0.5 }` vaut `300`
- `it("sums worked days of the given reports")` : `consumedDays([{ workedDays: 19.5 }, { workedDays: 20 }])` vaut `39.5`
- `it("reports an unsigned phase as to sign even when ended")` : pièce `null` ou `signedAt: null`, fin passée, vaut `"A_SIGNER"`
- `it.each` des statuts datés : signée, `startDate` demain → `"A_VENIR"` ; signée, couvre aujourd'hui (bornes incluses) → `"EN_COURS"` ; signée, `endDate` hier → `"TERMINEE"`
- `it("detects overlapping periods including shared bounds")`
- `it("tells whether a period covers at least one day of a month")`
- `it("proposes the phase covering the first day of the month")` et le repli sur la première qui couvre le mois

`missions.test.ts` :
- `it.each` de `isMissionOngoing` avec phases : aujourd'hui dans une phase → `true` ; entre deux phases → `true` ; après la dernière → `false` ; statut autre qu'`ACCEPTEE` → `false`
- `it.each` sans phase : `startMonth` passé et `durationMonths: null` → `true` ; période bornée qui couvre aujourd'hui → `true` ; échue → `false` ; future → `false` ; `startMonth: null` → `false`
- `it("takes the client, then the intermediary, as the mission client")`
- `it("proposes the intermediary, then the client, as contractor")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `pnpm vitest run --project unit src/lib/missions`
Expected : FAIL, modules absents.

- [ ] **Step 3 : implémenter les signatures ci-dessus.** `missionInteractionAt` reste privée : sans durée elle rend le début de la mission, alors que la mission court. Seule la fin de période est commune : `missionInteractionAt` appelle `missionPeriodEnd` (`addMonths` de `date-fns` avec `tz("UTC")`, déplacé tel quel) et `isMissionOngoing` la réutilise sans la recalculer.

- [ ] **Step 4 : lancer, constater le succès**

Run : `pnpm vitest run --project unit src/lib/missions`
Expected : PASS.

---

### Task 3 : règles déduites des CRA

**Files:**
- Create: `src/lib/missions/activity-reports.ts`
- Create: `src/lib/schemas/activity-report.ts`
- Test: `src/lib/missions/activity-reports.test.ts`

**Interfaces:**
- Consumes : `startMonthToDate(month: string): Date` (`src/lib/schemas/opportunity.ts`)
- Produces (`activity-reports.ts`) :
  - `expectedTools<T extends { id: string }>(clientTools: readonly T[], contractorTools: readonly T[]): T[]` (union par id, outils du client d'abord)
  - `missingTools<T extends { id: string }>(expected: readonly T[], deposited: readonly { toolId: string | null }[]): T[]`
  - `recipientCandidateCompanyIds(mission: { clientId: string | null; intermediaryId: string | null; contractorIds: readonly string[] }): string[]` (sans doublon)
- Produces (`schemas/activity-report.ts`) : `activityReportInputSchema` (`month` « AAAA-MM » transformé par `startMonthToDate`, `phaseId`, `workedDays` multiple de 0,5 et ≥ 0, `sentAt` et `content` effaçables, `Date | null` et `string | null`), `activityReportRecipientsSchema` (`personIds: string[]`), types `ActivityReportInput`, `ActivityReportRecipientsInput` par `z.infer`.

- [ ] **Step 1 : écrire les tests**

- `it("normalizes a month input to its first day in UTC")` : `activityReportInputSchema.parse({ month: "2027-01", ... }).month` vaut `new Date("2027-01-01T00:00:00Z")`
- `it("rejects a non half-day worked days input")` : `19.3` refusé, `19.5` accepté
- `it("unions client and contractor tools without duplicates")`
- `it("lists expected tools without a deposited document")`
- `it("collects candidate companies from client, intermediary and contractors")` : ids dédoublonnés, `null` ignorés

- [ ] **Step 2 : lancer, constater l'échec**

Run : `pnpm vitest run --project unit src/lib/missions/activity-reports.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter**, enums éventuels depuis `@/generated/prisma/browser` (`.claude/rules/typescript/conventions.md`).

- [ ] **Step 4 : lancer, constater le succès**

Run : `pnpm vitest run --project unit src/lib/missions/activity-reports.test.ts`
Expected : PASS.

---

### Task 4 : schémas Zod des phases, pièces et outils

**Files:**
- Create: `src/lib/schemas/mission-phase.ts`, `src/lib/schemas/contract-document.ts`, `src/lib/schemas/company-tool.ts`
- Test: `src/lib/schemas/mission-phase.test.ts`

**Interfaces:**
- Produces : `missionPhaseInputSchema` (`label` non vide, `contractorId`, `startDate`, `endDate` en « AAAA-MM-JJ » par `isoDayToDate`, `dailyRate` entier > 0, `soldDays` > 0 multiple de 0,5, `documentId` effaçable, `string | null` ; `superRefine` fin ≥ début sur `endDate`) ; `contractDocumentInputSchema` (`kind` `z.enum(ContractDocumentKind)`, `reference` effaçable, `string | null`, `signedAt` effaçable, `Date | null`) ; `companyToolsInputSchema` (`tools: { id?: string; name: string }[]`, noms non vides, uniques sans tenir compte de la casse). Types par `z.infer`.

- [ ] **Step 1 : écrire les tests** : `it("rejects an end date before the start date")` (erreur sur `endDate`), `it("rejects a non integer daily rate")`, `it("accepts half sold days")`, `it("rejects duplicate tool names ignoring case")`
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/schemas/mission-phase.test.ts`, FAIL
- [ ] **Step 3 : implémenter les trois schémas** (`.claude/rules/zod/schemas.md` : champ numérique requis par `z.string().trim().min(1).pipe(z.coerce.number<string>())`)
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 5 : stockage des fichiers de mission

**Files:**
- Create: `src/lib/missions/document-files.ts`
- Modify: `src/lib/asset-keys.ts`
- Create: `src/server/missions/storage.ts`
- Modify: `docs/ARCHITECTURE.md` (contenu de `portfolio-admin`), via `Skill[architecture-doc]`
- Modify: `docs/PRODUCTION.md` (formats et plafond des pièces de mission, à côté de `MAX_ASSET_BYTES`), via `Skill[production-doc]`
- Test: `src/lib/asset-keys.test.ts` (ajouts), `src/server/missions/storage.test.ts`

**Interfaces:**
- Produces (`document-files.ts`) : `MISSION_DOCUMENT_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "pdf"] as const satisfies readonly AssetExtension[]`, `type MissionDocumentExtension`, `missionDocumentExtensionOf(filename: string): MissionDocumentExtension | null`
- Produces (`asset-keys.ts`) : `MISSION_FOLDER = "freelance/missions"`, `contractDocumentKey(token: string, extension: MissionDocumentExtension): string` → `freelance/missions/pieces/<token>.<ext>`, `activityReportDocumentKey(reportId: ActivityReportId, token: string, extension: MissionDocumentExtension): string` → `freelance/missions/cra/<reportId>/<token>.<ext>` (import de types seulement, pas de Zod : cf. Gotcha de `.claude/rules/nextjs/assets.md`)
- Produces (`storage.ts`, `server-only`) :
  - `type MissionFileError = { code: "file_empty" } | { code: "file_too_large" } | { code: "file_type_not_allowed" } | { code: "file_type_mismatch" }`
  - `checkMissionFile(file: File): DomainResult<{ extension: MissionDocumentExtension; contentType: string }, MissionFileError>` (type vide toléré, type renseigné comparé à `getContentType`)
  - `putMissionFile(key: string, file: File, contentType: string): Promise<void>` (refuse une clé hors de `MISSION_FOLDER`, `PutObjectCommand` sur `adminR2` / `R2_ADMIN_BUCKET` avec `ContentLength`) : générique, le `02` y dépose aussi des fichiers bureautiques de livrable ; la conformité à `validateAssetPath` est portée par les constructeurs de clés et leur test
  - `deleteMissionFile(key: string): Promise<void>` (`DeleteObjectCommand`)
  - `newFileToken(): string` (`crypto.randomUUID()`)

- [ ] **Step 1 : écrire les tests**

`asset-keys.test.ts` : `it("builds mission keys guarded by the admin route")` : les deux constructeurs rendent une clé que `isGuardedAssetKey` accepte et que `validateAssetPath(key.split("/"))` valide (5 segments au plus).
`storage.test.ts` (project `server`, `vi.mock("@/lib/r2")` comme `src/server/actions/assets.test.ts`) :
- `it.each` refus : `.xlsx` → `file_type_not_allowed` ; `.svg` → `file_type_not_allowed` ; 8 Mo + 1 octet → `file_too_large` ; taille 0 → `file_empty` ; `contrat.pdf` annoncé `image/png` → `file_type_mismatch`
- `it("accepts a png capture with an empty browser type")`
- `it("puts the file on the admin bucket under its key")` : `adminR2.send` reçoit un `PutObjectCommand` avec `Bucket: R2_ADMIN_BUCKET`, `Key`, `ContentType`

- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/asset-keys.test.ts` puis `pnpm vitest run --project server src/server/missions/storage.test.ts`, FAIL
- [ ] **Step 3 : implémenter**, puis écrire les deux docs par leur skill : ARCHITECTURE (`portfolio-admin` porte aussi `freelance/missions/pieces/` et `freelance/missions/cra/<id du CRA>/`), PRODUCTION (pièces de mission : `png`, `jpg`, `jpeg`, `webp`, `pdf`, plafond `MAX_ASSET_BYTES`, bucket non sauvegardé, copie de secours en Feature 13)
- [ ] **Step 4 : lancer, constater le succès** : mêmes commandes, PASS

---

### Task 6 : pièces contractuelles

**Files:**
- Create: `src/server/missions/contract-documents.ts`
- Modify: `src/server/record-version.ts` (`ContractDocument`, `MissionPhase`, `ActivityReport` dans `LOCKABLE_TABLES`, tables qualifiées `"freelance"."…"`)
- Test: `src/server/missions/contract-documents.integration.test.ts`

**Interfaces:**
- Consumes : Task 5 (`checkMissionFile`, `putMissionFile`, `deleteMissionFile`, `newFileToken`, `contractDocumentKey`), Task 4 (`ContractDocumentInput`)
- Produces :
  - `type ContractDocumentError = { code: "company_not_found" } | { code: "not_found" } | { code: "document_in_use" } | StaleError | MissionFileError`
  - `createContractDocument(companyId: CompanyId, input: ContractDocumentInput, file: File | null): Promise<DomainResult<{ id: ContractDocumentId }, ContractDocumentError>>`
  - `updateContractDocument(id: ContractDocumentId, input: ContractDocumentInput, file: File | null, expectedVersion: string): Promise<DomainResult<{ id: ContractDocumentId }, ContractDocumentError>>` (fichier `null` = inchangé ; entreprise immuable)
  - `deleteContractDocument(id: ContractDocumentId): Promise<DomainResult<true, ContractDocumentError>>`
  - Version de fiche = `recordVersion([updatedAt])` (`src/lib/record-version.ts`, tableau en argument), contrôlée par `checkRowVersion`, comme le CRM

- [ ] **Step 1 : écrire les tests** (R2 mocké par `vi.mock("@/lib/r2")`, base réelle)
- `it("creates a document without file for a platform purchase order")` : `kind: "BON_DE_COMMANDE"`, `reference: "BC-0001"`, `fileKey` nul, aucun appel R2
- `it("stores the file under a pieces key and records its metadata")` : `fileKey` commence par `freelance/missions/pieces/`, `fileName`, `contentType`, `size` renseignés
- `it("removes the uploaded object when the transaction fails")` : entreprise inexistante → `company_not_found` et un `DeleteObjectCommand` sur la clé déposée
- `it("adds a signature date afterwards")` puis `it("replaces the file and deletes the previous object")`
- `it("refuses a stale update")` → `stale`
- `it("refuses to delete a document used by a phase")` → `document_in_use`, puis suppression acceptée une fois la phase retirée, objet R2 supprimé

- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/missions/contract-documents.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter.** Ordre des effets : contrôle du fichier, dépôt R2, transaction (`lockRow` puis `checkRecordVersion` en mise à jour), compensation par `deleteMissionFile` si la transaction lève ou rend un échec ; suppression de l'ancien objet après commit d'un remplacement (échec loggé en `warn`, `event: "contract_document:orphan_file"`). Clé étrangère violée (`P2003`) lue par `isPrismaError` / `violatedConstraint` (`src/lib/server-utils.ts`)
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 7 : phases

**Files:**
- Create: `src/server/missions/phases.ts`
- Test: `src/server/missions/phases.integration.test.ts`

**Interfaces:**
- Consumes : Task 2 (`periodsOverlap`, `coversMonth`), Task 4 (`MissionPhaseInput`), Task 6 (`lockRow` sur `MissionPhase`), `lockRow` sur `Opportunity` (déjà dans `LOCKABLE_TABLES`)
- Produces :
  - `type MissionPhaseError = { code: "not_found" } | { code: "opportunity_not_accepted" } | { code: "contractor_not_found" } | { code: "document_not_found" } | { code: "document_other_contractor" } | { code: "phase_overlap" } | { code: "invalid_period" } | { code: "activity_reports_outside_period" } | { code: "has_activity_reports" } | StaleError`
  - `createMissionPhase(opportunityId: OpportunityId, input: MissionPhaseInput): Promise<DomainResult<{ id: MissionPhaseId }, MissionPhaseError>>` (`lockRow` sur l'opportunité en premier ordre, puis contrôle du statut `ACCEPTEE`)
  - `updateMissionPhase(id: MissionPhaseId, patch: Partial<MissionPhaseInput>, expectedVersion?: string): Promise<DomainResult<{ id: MissionPhaseId }, MissionPhaseError>>` (patch fusionné sous `lockRow` puis revalidé en entier, `documentId: null` détache la pièce ; version vérifiée seulement quand elle est fournie, l'écran la fournit toujours, un outil MCP du `07` jamais, comme `updateOpportunity` du CRM)
  - `deleteMissionPhase(id: MissionPhaseId): Promise<DomainResult<true, MissionPhaseError>>`

- [ ] **Step 1 : écrire les tests**
- `it("creates a phase on an accepted opportunity with its contractor")` : Acme cliente, Globex intermédiaire et cocontractant, pièce `BON_DE_COMMANDE` signée de Globex pointée
- `it("refuses a phase on a non accepted opportunity")` → `opportunity_not_accepted`
- `it("refuses a document belonging to another company")` → `document_other_contractor`
- `it("refuses an end date before the start date")` → `invalid_period` : phase du 2027-01-04 au 2027-03-31, `updateMissionPhase(id, { endDate: 2027-01-01 })`, phase inchangée
- `it("refuses a phase overlapping another phase of the mission")` → `phase_overlap` ; deux missions distinctes peuvent se chevaucher
- `it("refuses shortening a phase that would leave a report outside")` → `activity_reports_outside_period`, phase inchangée
- `it("refuses a stale update")` → `stale`
- `it("refuses to delete a phase that carries reports")` → `has_activity_reports`

- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/missions/phases.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** sur le modèle de `src/server/crm/opportunities.ts` (contrôles purs avant la transaction, lectures sous verrou dans la transaction, `P2003` traduit en erreur de champ)
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 8 : outils du client et CRA

**Files:**
- Create: `src/server/missions/company-tools.ts`, `src/server/missions/activity-reports.ts`
- Modify: `src/testing/prisma.ts` (`seedActivityReportDocument`)
- Modify: `docs/registre-traitements.md` (Traitement 7 : finalité étendue à l'exécution des missions, destinataires des CRA parmi les contacts des entreprises de la mission ; aucun skill de doc, écrire à sa densité)
- Test: `src/server/missions/company-tools.integration.test.ts`, `src/server/missions/activity-reports.integration.test.ts`

**Interfaces:**
- Consumes : Task 3 (`activityReportInputSchema`, `recipientCandidateCompanyIds`), Task 2 (`coversMonth`), Task 7 (phases en base)
- Produces (`src/testing/prisma.ts`) : `seedActivityReportDocument(reportId: ActivityReportId, toolId: CompanyToolId | null, data?: Partial<Prisma.ActivityReportDocumentUncheckedCreateInput>): Promise<ActivityReportDocumentId>` (défauts : `toolName` « Timesheet », `fileKey` `freelance/missions/cra/<reportId>/<uuid>.png` avec `crypto.randomUUID()`, `fileName` `capture.png`, `contentType` `image/png`, `size` 1024)
- Produces (`company-tools.ts`) :
  - `setCompanyTools(companyId: CompanyId, input: CompanyToolsInput): Promise<DomainResult<true, { code: "company_not_found" } | { code: "tool_not_found" }>>` (un outil avec `id` est renommé et garde son id, un outil absent de la liste est supprimé, `position` = ordre de la liste)
- Produces (`activity-reports.ts`) :
  - `type ActivityReportError = { code: "not_found" } | { code: "opportunity_not_accepted" } | { code: "month_taken" } | { code: "phase_not_in_mission" } | { code: "phase_outside_month" } | { code: "recipient_not_candidate" } | StaleError`
  - `createActivityReport(opportunityId: OpportunityId, input: ActivityReportInput, recipientIds?: readonly PersonId[]): Promise<DomainResult<{ id: ActivityReportId }, ActivityReportError>>` (`lockRow` sur l'opportunité en premier ordre ; `recipientIds` absent : destinataires repris du CRA du mois le plus récent de la mission, personnes opposées exclues ; fourni : vérifié par `findRecipientCandidateIds` et écrit dans la même transaction)
  - `updateActivityReport(id: ActivityReportId, patch: Partial<ActivityReportInput>, expectedVersion?: string, recipientIds?: readonly PersonId[]): Promise<DomainResult<{ id: ActivityReportId }, ActivityReportError>>` (même règle de version que `updateMissionPhase` ; `recipientIds` absent : destinataires inchangés ; fourni : remplacés dans la même transaction, `recipient_not_candidate` n'écrit rien)
  - `setActivityReportRecipients(id: ActivityReportId, input: ActivityReportRecipientsInput): Promise<DomainResult<true, ActivityReportError>>` (même remplacement, pour un appel qui ne change que la liste ; l'écriture des destinataires est une fonction interne partagée avec les deux précédentes)
  - `deleteActivityReport(id: ActivityReportId): Promise<DomainResult<true, ActivityReportError>>` (documents supprimés par cascade, objets R2 supprimés après commit)
  - `findRecipientCandidateIds(tx: Prisma.TransactionClient, opportunityId: OpportunityId): Promise<PersonId[]>` (personnes à `optedOutAt` nul des entreprises de `recipientCandidateCompanyIds`)

- [ ] **Step 1 : écrire les tests**
`company-tools.integration.test.ts` : `it("renames a tool and keeps its id")`, `it("removes a tool and keeps deposited documents with their tool name")` (document posé par `seedActivityReportDocument`, `toolId` nul, `toolName` conservé)
`activity-reports.integration.test.ts` :
- `it("creates the January report on the phase covering it")`
- `it("refuses a second report for the same month")` → `month_taken`
- `it("refuses a phase of another mission")` → `phase_not_in_mission` ; `it("refuses a phase that does not cover the month")` → `phase_outside_month`
- `it("carries recipients over from the previous report")`
- `it("does not carry over a person who opted out since")` (Review Focus)
- `it("refuses a recipient outside the mission companies")` → `recipient_not_candidate`
- `it("saves the report with its recipients in one write")` : `updateActivityReport` avec `workedDays` et `recipientIds`
- `it("writes nothing when a listed recipient is not a candidate")` : `updateActivityReport` avec `workedDays` et un destinataire hors candidats → `recipient_not_candidate`, `workedDays` inchangé
- `it("deletes the report with its documents and their objects")`

- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/missions/company-tools.integration.test.ts src/server/missions/activity-reports.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** (`P2002` sur `opportunityId_month` → `month_taken` ; `lockRow` sur `ActivityReport` en premier ordre d'une modification), puis compléter le registre
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 9 : documents d'un CRA

**Files:**
- Create: `src/server/missions/activity-report-documents.ts`
- Test: `src/server/missions/activity-report-documents.integration.test.ts`

**Interfaces:**
- Consumes : Task 5, Task 3 (`expectedTools`), Task 8
- Produces :
  - `type ActivityReportDocumentError = { code: "report_not_found" } | { code: "tool_not_expected" } | { code: "not_found" } | MissionFileError`
  - `depositActivityReportDocument(reportId: ActivityReportId, toolId: CompanyToolId, file: File): Promise<DomainResult<{ id: ActivityReportDocumentId }, ActivityReportDocumentError>>` (remplace le document du même outil, ancien objet supprimé après commit)
  - `removeActivityReportDocument(id: ActivityReportDocumentId): Promise<DomainResult<true, ActivityReportDocumentError>>`

- [ ] **Step 1 : écrire les tests**
- `it("deposits a capture for a tool expected by the client")` : clé `freelance/missions/cra/<reportId>/…png`, `toolName` figé
- `it("accepts a tool expected by the phase contractor")`
- `it("refuses a tool expected by neither company")` → `tool_not_expected`, aucun objet déposé
- `it("replaces the document of the same tool")` : une seule ligne, ancien objet supprimé
- `it("removes the uploaded object when the report vanished")` (Review Focus)

- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/missions/activity-report-documents.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter**, même ordre d'effets que la Task 6
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 10 : lectures des missions

**Files:**
- Create: `src/server/queries/missions.ts`
- Test: `src/server/queries/missions.integration.test.ts`

**Interfaces:**
- Consumes : Task 2, Task 3
- Produces (sans `'use cache'`, `.claude/rules/nextjs/data-fetching.md`) :
  - `findActiveClientsForAdmin(now: Date): Promise<{ id: CompanyId; name: string; slug: string; logoFilename: string | null }[]>` (triés par nom)
  - `findClientMissionsForAdmin(companyId: CompanyId, now: Date): Promise<ClientMission[]>`
  - `ClientMission` : les champs de l'opportunité à plat à la racine (`id: OpportunityId`, `title`, `role`, `dailyRate`, `workMode`, `daysPerWeek`, `onSiteDays`, `startMonth`, `durationMonths`, `client` et `intermediary` en `{ id, name } | null`, `ongoing`), sans objet `opportunity` imbriqué, puis `phases: ClientMissionPhase[]`, `documents: ClientMissionDocument[]`, `activityReports: ClientMissionReport[]`
  - types d'élément exportés (le `03` consomme les deux premiers, le `05` le troisième) :
    - `ClientMissionPhase` : `id`, `label`, `startDate`, `endDate`, `dailyRate`, `soldDays`, `contractor: { id: CompanyId; name: string }`, `document: { id, kind, reference, signedAt, fileKey, fileName } | null`, `amount`, `consumedDays`, `status`, `version`
    - `ClientMissionDocument` : pièces des entreprises de la mission (client, intermédiaire, cocontractants de ses phases) : `id`, `companyId`, `companyName`, `kind`, `reference`, `signedAt`, `fileKey`, `fileName`, `createdAt`, `version`
    - `ClientMissionReport` : `id`, `month`, `phaseId`, `workedDays`, `sentAt`, `content`, `version`, `recipients: { id, name, companyName }[]`, `documents: { id, toolId, toolName, fileKey, fileName, contentType, size }[]`, `expectedTools: { id, name, companyId, companyName }[]` dans l'ordre d'`expectedTools` ; triés par mois décroissant
  - chaque `version` vaut `recordVersion([updatedAt])` de la ligne (`withVersion`)
  - `findRecipientCandidatesForAdmin(opportunityId: OpportunityId): Promise<{ id: PersonId; name: string; companyName: string }[]>`
  - `proposedContractorIdForAdmin(opportunityId: OpportunityId): Promise<CompanyId | null>`

- [ ] **Step 1 : écrire les tests**
- `it("lists clients with an ongoing mission")` : Initech (phase en cours) présent ; Acme (dernière phase finie hier) absent ; mission acceptée ce mois-ci sans phase présente ; opportunité non acceptée absente
- `it("ignores an accepted opportunity without client nor intermediary")` (Review Focus)
- `it("returns missions with derived phase values")` : `amount: 36000`, `consumedDays: 39.5`, `status: "EN_COURS"` au 2027-02-01, contrat-cadre de Globex visible depuis la mission d'Acme, accord de confidentialité d'Acme visible sans phase qui le pointe
- `it("lists expected and missing tools of a report")`
- `it("proposes the intermediary as contractor")`

- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/queries/missions.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** (`select` typés, `Prisma.<Model>GetPayload`, valeurs déduites par les fonctions des Tasks 2 et 3, `ClientMissionPhase`, `ClientMissionDocument` et `ClientMissionReport` exportés)
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 11 : gardes de l'opportunité et statut de relation

**Files:**
- Modify: `src/server/crm/opportunities.ts` (`OpportunityFieldsError` gagne `{ code: "has_mission_data" }` ; `updateOpportunity` le rend, sous son `lockRow`, quand le patch fixe un statut autre qu'`ACCEPTEE` et que `hasMissionData(tx, id)`)
- Modify: `src/server/actions/opportunities.ts` (précondition de `deleteOpportunity` ; cas `has_mission_data` de `mapDomainError`, que son `assertNever` exige : erreur sur le champ `status`) et `src/server/actions/opportunities.types.ts` (`OpportunityFormMessage` gagne `"has_mission_data"`, porté aussi par `OpportunityDeleteState`)
- Modify: `src/server/mcp/crm/entities/opportunity.ts` (cas `has_mission_data` de `opportunityWriteErrorMessage`, que son `assertNever` exige ; message : « This opportunity carries mission data (phases, activity reports or workstreams), so it must stay ACCEPTEE. Keep its status, then call the tool again. »)
- Create: `src/server/missions/mission-data.ts` (`hasMissionData(client: Prisma.TransactionClient | typeof prisma, opportunityId: OpportunityId): Promise<boolean>`)
- Modify: `src/lib/crm/company-relation-status.ts` (`InteractionSources.opportunities[]` gagne `phases: readonly PhasePeriod[]`)
- Modify: `src/server/queries/companies.ts` (`interactionOpportunitySelect` gagne `phases: { select: { startDate: true, endDate: true } }` ; `toOpportunitySummary` retire `phases` comme `durationMonths` et `interviews`, sinon la page de l'outil MCP les expose ; la liste admin garde, comme pour eux, la ligne brute)
- Test: `src/lib/crm/company-relation-status.test.ts`, `src/server/crm/opportunities.integration.test.ts`, `src/server/actions/opportunities.test.ts`

**Interfaces:**
- Consumes : Task 2 (`phasesSpan`)

- [ ] **Step 1 : écrire les tests**
- `company-relation-status.test.ts` : `it("dates a mission with phases at the end of its last phase")` ; `it("dates a running phase today")` ; le cas sans phase garde son test existant
- `opportunities.integration.test.ts` : `it("refuses leaving accepted while phases exist")` → `has_mission_data` ; changer le client d'une opportunité acceptée avec phases reste accepté
- `opportunities.test.ts` : `it("refuses deleting an opportunity carrying mission data")` sans appel à `prisma.opportunity.delete` ; ligne ajoutée au `it.each` des erreurs de domaine : `has_mission_data` rendu sur le champ `status`

- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/crm/company-relation-status.test.ts`, `--project integration src/server/crm/opportunities.integration.test.ts`, `--project server src/server/actions/opportunities.test.ts`, FAIL
- [ ] **Step 3 : implémenter**
- [ ] **Step 4 : lancer, constater le succès** : mêmes commandes, PASS

---

### Task 12 : Server Actions et écran Assets

**Files:**
- Modify: `src/lib/admin/routes.ts` (`ADMIN_MISSIONS_PATH = "/admin/missions"`)
- Create: `src/server/actions/contract-documents.ts` + `.types.ts`, `src/server/actions/mission-phases.ts` + `.types.ts` (suppression seule : le `03` ajoute l'enregistrement d'une phase avec sa pièce), `src/server/actions/activity-reports.ts` + `.types.ts`
- Modify: `src/server/queries/assets.ts` (`AssetReferences` gagne les clés des pièces et des documents de CRA ; `matchAssetUsage` les rend « utilisées »)
- Modify: `src/server/actions/assets.ts` (précondition de `deleteAsset` : clé référencée par `ContractDocument.fileKey` ou `ActivityReportDocument.fileKey` → `asset_in_use`)
- Test: `src/server/actions/activity-reports.test.ts`, `src/server/actions/assets.test.ts` (ajouts)

**Interfaces:**
- Consumes : Tasks 6 à 9 (fonctions de domaine et leurs erreurs)
- Produces : une action par écriture de domaine nommée ci-dessous, signature `(prevState: <Etat>, formData: FormData) => Promise<<Etat>>` pour les formulaires (`saveEntity` avec `onDomainError`, `src/server/actions/_support/shared.ts`) et `(id: string) => Promise<<EtatSuppression>>` pour les suppressions (`deleteEntity`) ; fichiers lus par `formData.get("file")` ; états et valeurs initiales exportés des `.types.ts`. Noms : `createContractDocumentAction`, `updateContractDocumentAction`, `deleteContractDocumentAction`, `deleteMissionPhaseAction`, `createActivityReportAction`, `updateActivityReportAction`, `setActivityReportRecipientsAction`, `deleteActivityReportAction`, `depositActivityReportDocumentAction`, `removeActivityReportDocumentAction`. `createActivityReportAction` et `updateActivityReportAction` lisent `formData.getAll("recipientIds")` et le passent à `createActivityReport` ou `updateActivityReport` : les destinataires s'écrivent avec le CRA. Ni `createMissionPhaseAction` ni `updateMissionPhaseAction` (`03`), ni action d'outils : l'action de la fiche entreprise (`05`) appelle `setCompanyTools`

- [ ] **Step 1 : écrire les tests**
- `activity-reports.test.ts` (project `server`, Prisma et R2 mockés) : `it("rejects an anonymous call before any read")` (`getCurrentUser` rejette, aucun appel Prisma ni R2) ; `it("rejects an xlsx deposit without touching R2")`
- `assets.test.ts` : `it("refuses deleting a key used by a mission document")` → `asset_in_use` (Review Focus), clé `.pdf` d'une pièce puis clé `.png` d'un document de CRA

- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project server src/server/actions/activity-reports.test.ts src/server/actions/assets.test.ts`, FAIL
- [ ] **Step 3 : implémenter** (`.claude/rules/nextjs/server-actions.md`, `.claude/rules/nextjs/server-actions-security.md`, événements `mission_phase:*`, `contract_document:*`, `activity_report:*`, `activity_report_document:*`)
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 13 : vérification d'ensemble

- [ ] **Step 1 : quality gate**

Run : `just lint`, `just typecheck`, `just test`
Expected : tout vert, couverture ≥ 80 % lignes et branches sur `server` et `lib`.

- [ ] **Step 2 : état livré**

Run : `pnpm vitest run --project integration src/server/missions src/server/queries/missions.integration.test.ts`
Expected : PASS ; les scénarios 1 à 9 du spec ont chacun au moins un test vert (correspondance relue à la main).
