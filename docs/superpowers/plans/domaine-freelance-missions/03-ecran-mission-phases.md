# Écran mission, phases et pièces : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** livrer l'écran de suivi d'un client actif, entrée du menu « Suivi mission » comprise, avec ses faits, sa card Phases contractuelles et sa card Pièces contractuelles.

**Architecture:**
- **Règles d'affichage** : pures, dans `src/lib/missions/mission-view.ts`.
- **Menu** : construit par le layout protégé depuis `findActiveClientsForAdmin`.
- **Page** : `/admin/missions/[companyId]?mission=`, en Server Component sur `loadMissionPage` (chargement partagé avec la page CRA du 05) et `missionHeaderProps`, avec des cards client bâties sur deux composants partagés neufs (`TableCard`, `FileDropZone`).
- **Enregistrement** : une phase et sa pièce passent par une fonction de domaine qui compense le dépôt d'une pièce neuve quand la phase est refusée.

**Tech Stack:** Next.js 16 (App Router, Server Actions, `typedRoutes`), React 19, shadcn/ui, Prisma 7, Zod 4, Vitest, lucide-react.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/03-ecran-mission-phases-design.md`. Il s'appuie sur les interfaces du `01` (`docs/superpowers/plans/domaine-freelance-missions/01-phases-cra-donnees.md`) :
- `ClientMission`, `ClientMissionPhase`, `ClientMissionDocument` (`src/server/queries/missions.ts`) ;
- `findActiveClientsForAdmin`, `findClientMissionsForAdmin` ;
- `phaseStatus`, `PhasePeriod`, `phasesSpan`, `PHASE_STATUS_LABELS`, `CONTRACT_DOCUMENT_KIND_LABELS`, `CONTRACT_DOCUMENT_KINDS` ;
- `missionPhaseInputSchema`, `contractDocumentInputSchema` ;
- `createContractDocument`, `updateContractDocument`, `deleteContractDocument`, `createMissionPhase`, `updateMissionPhase` ;
- `deleteMissionPhaseAction` (`src/server/actions/mission-phases.ts`) et les actions de `contract-documents.ts`.

## Global Constraints

- **Maquette et design system** : la maquette (`.design-sync/maquette/Espace admin.dc.html`) fait foi sur l'apparence, le design system (`.design-sync/design-system/components/<Nom>/README.md`) sur les composants. Lecture selon `.claude/rules/design/claude-design.md`.
  - Écrans de la maquette : `isMissions` (onglet Mission), `dlgPhaseForm`, détail des `phaseRows`, `delete-phase`, groupe `mission` de la sidebar.
  - `docs/DESIGN.md` : lignes « Card à tableau (admin) » et « Zone de dépôt », arbitrages « Badge via ESN », « Pièces contractuelles d'une régie » et « Contrat d'une phase ».
- **Écarts à la maquette tranchés** :
  - pas de colonnes Chantiers ni Factures ;
  - pas de champ Statut ;
  - « Signé le » et la référence vivent sur la pièce ;
  - les sous-entrées de menu n'ont pas de glyphe.
- **Libellés** :
  - groupe « Suivi mission », sous-entrées « Mission » et « CRA », menu vide « Aucun client actif » ;
  - card « Phases contractuelles » avec le bouton « Nouvelle phase », card « Pièces contractuelles » avec le bouton « Nouvelle pièce » ;
  - entrée « Déposer une nouvelle pièce », lien « Suivi de mission ».
- **Glyphes** :
  - statuts : `A_SIGNER` `PenLine`, `A_VENIR` `CalendarClock`, `EN_COURS` `CirclePlay`, `TERMINEE` `CircleCheck` ;
  - pièces : `CONTRAT_CADRE` `FileStack`, `CONTRAT` `FileText`, `BON_DE_COMMANDE` `Receipt`, `AVENANT` `FilePlus2`, `FEUILLE_DE_MISSION` `ClipboardList`, `ACCORD_CONFIDENTIALITE` `Lock`.
- **Textes** : « mission » ne désigne que l'opportunité acceptée suivie (`.claude/rules/shadcn-ui/admin-textes.md`) ; apostrophe droite.
- **« Aujourd'hui »** = `isoDayToDate(zonedIsoDay(now))`.
- **Server Action** : `await getCurrentUser()` en première ligne, hors de `createActionLogger`.
- **Logs** : des ids et des tailles, jamais un texte saisi.
- **Tests** : AAA, noms en anglais au présent, données fictives (Acme, Globex, Initech), helpers dans `src/testing/`.
- **Commit** : aucun `git commit` pendant l'exécution.

## Review Focus

- **`?mission=` mal formé ou d'un autre client** : `notFound()`, jamais une erreur 500. Test en Task 1 (`selectMission`), contrôle en Task 9.
- **Pièce existante d'un autre cocontractant envoyée avec la phase** (cocontractant changé sans vider la pièce) : `document_other_contractor`, pièce intacte. Test en Task 3.
- **Fichier `.xlsx` déposé comme nouvelle pièce** : `file_type_not_allowed` sur la pièce, aucune phase créée, aucun objet déposé. Test en Task 3.
- **Pièce signée depuis une phase dont la modification est ensuite refusée** : la signature reste enregistrée (edge case du spec). Test en Task 3.
- **Dernière phase en cours supprimée** : le client quitte le menu sans rechargement manuel. Contrôle en Task 9.

---

### Task 1 : règles d'affichage, glyphes et formats

**Files:**
- Create: `src/lib/missions/mission-view.ts`
- Create: `src/lib/currency.ts`
- Modify: `src/lib/missions/phases.ts`
- Modify: `src/lib/missions/contract-documents.ts`
- Modify: `src/lib/crm/opportunities.ts`
- Test: `src/lib/missions/mission-view.test.ts`, `src/lib/crm/opportunities.test.ts`

**Interfaces:**
- Consumes : `PhasePeriod`, `PhaseStatus`, `phasesSpan` (Task 2 du `01`), `ContractDocumentKind` (`@/generated/prisma/browser`), `CONTRACT_DOCUMENT_KIND_LABELS`, `CONTRACT_DOCUMENT_KINDS` (`01`), `isoDayToDate`, `zonedIsoDay`
- Produces :
  - `PHASE_STATUS_ICONS: Record<PhaseStatus, IconComponent | null>` (`phases.ts`)
  - `CONTRACT_DOCUMENT_KIND_ICONS: Record<ContractDocumentKind, IconComponent | null>` (`contract-documents.ts`)
  - `formatEuros(amount: number): string` (`currency.ts`) : `Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 })`
  - `formatDayCount(days: number): string` (`opportunities.ts`) : le nombre sans unité, par `Intl.NumberFormat("fr-FR")` (« 39,5 », « 60 ») ; consommé par la colonne Jours et par le 06
  - `formatDays` : mêmes signatures, `${formatDayCount(days)} j` (« 39,5 j »)
  - `mission-view.ts` :
    - `missionStartOf(m: { phases: readonly PhasePeriod[]; startMonth: Date | null }): Date | null`
    - `defaultMissionOf<T extends MissionLike>(missions: readonly [T, ...T[]]): T`, avec `type MissionLike = { id: string; ongoing: boolean; phases: readonly PhasePeriod[]; startMonth: Date | null }`
    - `selectMission<T extends MissionLike>(missions: readonly [T, ...T[]], param: string | undefined): T | null` (sans paramètre, `defaultMissionOf` ; paramètre inconnu, `null`)
    - `phaseOfDay<T extends PhasePeriod>(phases: readonly T[], today: Date): T | null` (bornes incluses)
    - `referencePhaseOf<T extends PhasePeriod>(phases: readonly T[], today: Date): T | null` (phase du jour, à défaut celle qui finit le plus tard)
    - `displayedDailyRate(phases: readonly (PhasePeriod & { dailyRate: number })[], opportunityDailyRate: number | null, today: Date): number | null`
    - `contractDocumentLabel(d: { kind: ContractDocumentKind; reference: string | null }): string`
    - `contractFactLabel(phase: { contractor: { id: string }; document: { kind: ContractDocumentKind; reference: string | null } | null } | null, documents: readonly MissionDocumentLike[]): string | null`, avec `type MissionDocumentLike = { companyId: string; kind: ContractDocumentKind; reference: string | null; signedAt: Date | null; createdAt: Date }`
    - `viaLabel(o: { client: { name: string } | null; intermediary: { name: string } | null }): string | null`
    - `sortMissionDocuments<T extends MissionDocumentLike>(documents: readonly T[]): T[]` (ordre `CONTRACT_DOCUMENT_KINDS`, puis `signedAt ?? createdAt` décroissant)
    - `interface MissionOption { id: OpportunityId; title: string; meta: string; href: Route }` : `meta` vaut « en cours », l'année de fin de la dernière phase (`phasesSpan`) ou « sans phase » ; `href` est calculé par la page
    - `interface MissionHeaderProps { client: { name: string; logoFilename: string | null }; missions: readonly MissionOption[]; selectedId: OpportunityId; dayPhaseLabel: string | null; ongoing: boolean; via: string | null }`
    - `missionHeaderProps(page: { client: { name: string; logoFilename: string | null }; missions: readonly HeaderMission[]; mission: HeaderMission }, hrefOf: (opportunityId: OpportunityId) => Route, today: Date): MissionHeaderProps`, avec `type HeaderMission = MissionLike & { title: string; client: { name: string } | null; intermediary: { name: string } | null; phases: readonly (PhasePeriod & { label: string })[] }` ; la phase du jour vient de `phaseOfDay`, le badge de `viaLabel`

- [ ] **Step 1 : écrire les tests** (`mission-view.test.ts`, project `unit`)
  - `it("picks the ongoing mission")` : une mission finie en 2025, une en cours, retourne la seconde
  - `it("picks the latest started of two ongoing missions")`
  - `it("picks the most recent mission when none is ongoing")`
  - `it("starts a mission without phase at its start month")` : `missionStartOf({ phases: [], startMonth: 2027-01-01 })` vaut 2027-01-01
  - `it("rejects a mission parameter that belongs to no mission")` : `selectMission(missions, "0193c0de-0000-7000-8000-0000000000ff")` vaut `null` ; `selectMission(missions, undefined)` vaut la mission en cours
  - `it("shows the daily rate of the phase of the day, else of the last phase, else of the opportunity")` :
    - phases T1 (2027-01-04 → 2027-03-31, 600) et T2 (2027-04-01 → 2027-06-30, 620) ;
    - 2027-02-10 donne 600, 2027-07-15 donne 620 ;
    - sans phase, l'opportunité à 550 donne 550 ; sans phase ni TJM d'opportunité, `null`
  - `it("labels a document with its reference")` : `BON_DE_COMMANDE` « BC-0001 » donne « Bon de commande BC-0001 », `CONTRAT_CADRE` sans référence donne « Contrat-cadre »
  - `it("puts the latest signed framework contract before the phase document")` :
    - Globex porte un contrat-cadre « CC-2025 » signé le 2025-12-01, un « CC-2026 » signé le 2026-12-15 et un « CC-2027 » non signé ;
    - la phase de Globex pointe « BC-0001 » ;
    - résultat : « Contrat-cadre CC-2026 · Bon de commande BC-0001 »
  - `it("shows a via label only with both a client and an intermediary")` : Acme et Globex donnent « via Globex » ; Acme seule donne `null` ; Globex seule donne `null`
  - `it("orders documents by kind then most recent first")`
  - `it("builds one option per mission with the href given by the page")` : `hrefOf` rend `/admin/missions/<client>?mission=<id>` ; l'option de la mission en cours porte « en cours », celle de 2025 « 2025 », une mission sans phase « sans phase »
  - `it("shows the day phase and the via badge in the header")` : phase du jour « BDC T1 » ; badge « via Globex » avec Acme et Globex, `null` en direct
  - `opportunities.test.ts` : `it("formats half days with a French comma")` : `formatDayCount(39.5)` vaut « 39,5 », `formatDays(39.5)` « 39,5 j », `formatDays(60)` « 60 j »
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/missions/mission-view.test.ts src/lib/crm/opportunities.test.ts`, FAIL
- [ ] **Step 3 : implémenter** les tables de glyphes (valeurs des Global Constraints), `formatEuros`, `formatDayCount`, `formatDays` et les fonctions de `mission-view.ts`
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS ; `pnpm vitest run --project unit src/lib/crm` reste vert (`formatDays`)

---

### Task 2 : menu « Suivi mission » et titre de page

**Files:**
- Modify: `src/config/admin-nav-items.ts`
- Modify: `src/lib/admin/routes.ts`
- Modify: `src/components/layout/admin/AdminSidebar.tsx`
- Modify: `src/app/admin/(protected)/layout.tsx`
- Modify: `src/lib/admin/page-title.ts`
- Test: `src/config/admin-nav-items.test.ts`, `src/lib/admin/page-title.test.ts`

**Interfaces:**
- Consumes : `findActiveClientsForAdmin(now: Date): Promise<{ id: CompanyId; name: string; slug: string; logoFilename: string | null }[]>` (Task 10 du `01`), `ADMIN_MISSIONS_PATH` (Task 12 du `01`)
- Produces :
  - `type AdminNavGroup = { label?: string; items: readonly AdminNavItem[] } | { label: string; missionClients: true }`. Le groupe « Suivi mission » devient `{ label: "Suivi mission", missionClients: true }`, avec retrait de l'item `Missions` et de son commentaire. Le reste du code distingue les deux formes par `"items" in group`.
  - `interface MissionNavItem { label: string; logoFilename: string | null; href: Route; subItems: readonly AdminNavSubItem[] }`
  - `missionNavItems(clients: readonly { id: CompanyId; name: string; logoFilename: string | null }[]): MissionNavItem[]`
  - `NO_ACTIVE_CLIENT_LABEL = "Aucun client actif"`
  - `missionPagePath(companyId: CompanyId, opportunityId?: OpportunityId): Route` (`routes.ts`) : `/admin/missions/<companyId>`, suivi de `?mission=<opportunityId>` si l'id est fourni
  - `type ActiveClient = Awaited<ReturnType<typeof findActiveClientsForAdmin>>[number]` ; `AdminSidebar({ missionClients }: { missionClients: readonly ActiveClient[] })` : chaque item du groupe passe par `AdminNavLink`, avec en `children` `CompanyLogoTile` (`size="sm"`) puis le nom ; sans client, `AdminNavDisabledItem` « Aucun client actif » (`Briefcase`)
  - `adminPageTitleOf` : « Suivi mission » pour tout chemin sous `ADMIN_MISSIONS_PATH`

- [ ] **Step 1 : écrire les tests**
  - `admin-nav-items.test.ts` :
    - `it("builds one entry per active client with its mission and report sub-entries")` : Acme, id `0193c0de-0000-7000-8000-000000000001`, donne `{ label: "Acme", logoFilename: null, href: "/admin/missions/0193c0de-0000-7000-8000-000000000001", subItems: [{ label: "Mission", href: "/admin/missions/0193c0de-0000-7000-8000-000000000001" }, { label: "CRA" }] }`
    - `it("returns no entry without active client")`
  - `page-title.test.ts` :
    - `it("titles the mission pages Suivi mission")` : `/admin/missions/<id>` et `/admin/missions/<id>/cra`
    - `it("keeps the title of a static entry")` : `/admin/opportunites/en-cours` donne « Opportunités »
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/config/admin-nav-items.test.ts src/lib/admin/page-title.test.ts`, FAIL
- [ ] **Step 3 : implémenter** :
  - le type, `missionNavItems` et `missionPagePath` ;
  - `adminPageTitleOf` et son `flatMap` filtré sur les groupes à `items` ;
  - le layout lit `findActiveClientsForAdmin(new Date())` dans `Shell`, déjà sous `<Suspense>` et dynamique par `cookies()`, puis le passe à `AdminSidebar`.
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS ; `just typecheck` vert

---

### Task 3 : enregistrement d'une phase avec sa pièce

**Files:**
- Modify: `src/lib/schemas/mission-phase.ts`
- Modify: `src/lib/schemas/mission-phase.test.ts`
- Create: `src/server/missions/phase-with-document.ts`
- Create: `src/server/missions/phase-with-document.integration.test.ts`
- Modify: `src/server/actions/mission-phases.ts`, `src/server/actions/mission-phases.types.ts`
- Modify: `src/server/actions/opportunities.ts` (`invalidateOpportunityCaches`)
- Modify: `src/server/queries/missions.ts`

**Interfaces:**
- Consumes :
  - `missionPhaseInputSchema`, `contractDocumentInputSchema`, `MissionPhaseInput`, `ContractDocumentInput` (Task 4 du `01`) ;
  - `createContractDocument`, `updateContractDocument`, `deleteContractDocument`, `ContractDocumentError` (Task 6 du `01`) ;
  - `createMissionPhase`, `updateMissionPhase`, `MissionPhaseError` (Task 7 du `01`) ;
  - `seedAcceptedOpportunity`, `seedContractDocument`, `seedMissionPhase`, `seedActivityReport` (Task 1 du `01`).
- Produces :
  - **Schémas** (`mission-phase.ts`) :
    - `phaseDocumentSchema` : `z.discriminatedUnion("mode", [{ mode: "none" }, { mode: "existing", id: contractDocumentIdSchema, version: z.string().min(1), fields: contractDocumentInputSchema }, { mode: "new", fields: contractDocumentInputSchema }])` ;
    - `phaseFormSchema = z.object({ phase: missionPhaseInputSchema, document: phaseDocumentSchema })` ;
    - types `PhaseDocumentInput`, `PhaseFormInput`.
  - **Domaine** (`phase-with-document.ts`) :
    - `type PhaseTarget = { kind: "create"; opportunityId: OpportunityId } | { kind: "update"; id: MissionPhaseId; expectedVersion: string }` ;
    - `type PhaseWithDocumentError = MissionPhaseError | ContractDocumentError` ;
    - `savePhaseWithDocument(target: PhaseTarget, input: PhaseFormInput, file: File | null): Promise<DomainResult<{ id: MissionPhaseId }, PhaseWithDocumentError>>`.
  - **Lectures** (`queries/missions.ts`) :
    - `interface ContractDocumentOption { id: ContractDocumentId; companyId: CompanyId; kind: ContractDocumentKind; reference: string | null; signedAt: Date | null; fileKey: string | null; fileName: string | null; createdAt: Date; version: string }` ;
    - `findContractDocumentOptionsForAdmin(): Promise<ContractDocumentOption[]>` ;
    - `findMissionClientForAdmin(companyId: CompanyId): Promise<{ id: CompanyId; name: string; logoFilename: string | null } | null>`.
  - **Actions** : `createMissionPhaseAction` et `updateMissionPhaseAction` sont ajoutées à `mission-phases.ts` (le 01 n'y garde que la suppression) ; elles lisent les champs suivants, puis appellent `savePhaseWithDocument` :
    - phase : `label`, `contractorId`, `startDate`, `endDate`, `dailyRate`, `soldDays` ;
    - pièce : `documentMode`, `documentId`, `documentVersion`, `documentKind`, `documentReference`, `documentSignedAt` ;
    - `file` et `RECORD_VERSION_FIELD`.
    Erreurs d'état :
    - `phase_overlap` et `invalid_period` sur `startDate` et `endDate` ;
    - `activity_reports_outside_period` sur `endDate` ;
    - `document_other_contractor`, `document_not_found` et les `MissionFileError` sur `document` ;
    - `stale` par `STALE_RECORD_TOAST`.
  - **Revalidation** : après succès, les deux actions ajoutées, `deleteMissionPhaseAction` (01) et `invalidateOpportunityCaches` appellent aussi `revalidatePath(ADMIN_ROOT, "layout")`.

- [ ] **Step 1 : écrire les tests du schéma** (`mission-phase.test.ts`) :
  - `it("rejects a new document without kind")`
  - `it("rejects an existing document without version")`
  - `it("accepts a phase without document")`
- [ ] **Step 2 : écrire les tests d'intégration** (`phase-with-document.integration.test.ts`, base réelle, `vi.mock("@/lib/r2")`). Contexte : Acme cliente, Globex intermédiaire et cocontractant.
  - `it("creates the document then the phase that points to it")` : bon de commande « BC-0002 » non signé avec un PDF ; la phase pointe la pièce, la pièce appartient à Globex, un `PutObjectCommand` a été envoyé
  - `it("removes the new document and its object when the phase is refused")` : phase existante du 2027-01-04 au 2027-03-31, nouvelle phase qui la chevauche ; résultat `phase_overlap`, `contractDocument.count()` vaut 0, un `DeleteObjectCommand` vise la clé déposée
  - `it("signs an existing document from the phase form")` : `signedAt` renseigné en `existing`, puis `phaseStatus` de la phase relue n'est plus `A_SIGNER`
  - `it("refuses a stale document and leaves the phase untouched")` : version périmée, `stale`, phase inchangée
  - `it("leaves an unchanged document untouched")` : `updatedAt` de la pièce identique
  - `it("refuses an existing document of another contractor without touching it")` : pièce d'Acme pointée par une phase de Globex, `document_other_contractor`, pièce identique (Review Focus)
  - `it("refuses a spreadsheet as a new document without creating the phase")` : `.xlsx`, `file_type_not_allowed`, aucune phase, aucun `PutObjectCommand` (Review Focus)
  - `it("keeps the signed document when the phase update is refused")` : signature et période qui exclut un CRA ; `activity_reports_outside_period`, mais `signedAt` enregistré (Review Focus)
- [ ] **Step 3 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/schemas/mission-phase.test.ts` puis `pnpm vitest run --project integration src/server/missions/phase-with-document.integration.test.ts`, FAIL
- [ ] **Step 4 : implémenter** :
  - **`savePhaseWithDocument`**, selon le mode de la pièce :
    - `new` : `createContractDocument(input.phase.contractorId, fields, file)`, puis la phase avec cet id, puis `deleteContractDocument` si la phase échoue ;
    - `existing` : la pièce est relue ; si un champ diffère ou si un fichier est joint, `updateContractDocument(id, fields, file, version)` et un échec arrête avant la phase ; une pièce d'un autre cocontractant rend `document_other_contractor` avant toute écriture ;
    - `none` : la phase seule, `documentId` nul.
  - **Lectures** : `select` typés, puis `recordVersion([updatedAt])`.
  - **Actions et revalidation** : écriture des deux actions de création et de modification, revalidations (dont celle de la suppression du 01).
- [ ] **Step 5 : lancer, constater le succès** : mêmes commandes, PASS

---

### Task 4 : composants partagés `TableCard` et `FileDropZone`

**Files:**
- Create: `src/components/features/admin/detail/TableCard.tsx`
- Create: `src/components/features/admin/form/FileDropZone.tsx`
- Modify: `src/components/features/admin/assets/AssetUploadDialog.tsx`
- Modify: `src/components/features/admin/form/NumberField.tsx`

**Interfaces:**
- Consumes : `EmptyState` et `EmptyStateContent` (`table/EmptyState.tsx`), `PaginationFooter`, `DEFAULT_PAGE_SIZE`, `ui/table`, `ui/card`
- Produces :
  - **`TableCard`** : `TableCard<T>(props: { title: string; description?: string; action?: ReactNode; columns: readonly TableCardColumn<T>[]; rows: readonly T[]; getRowId: (row: T) => string; onRowClick?: (row: T) => void; rowLabel?: (row: T) => string; empty: EmptyStateContent })`.
    - Colonne : `interface TableCardColumn<T> { key: string; header: string; align?: "start" | "end"; cell: (row: T) => ReactNode; rowActions?: true }`.
    - Une ligne cliquable est focusable et s'ouvre aussi au clavier, comme dans `DataTable`, hors de la colonne `rowActions`.
    - Le corps (table, état vide, pagination) est exporté seul : `CardTable<T>(props: Omit<TableCardProps<T>, "title" | "description" | "action">)`, repris par la card Chantiers du 04 ; `TableCard` = en-tête de card + `CardTable`.
  - **`FileDropZone`** : `FileDropZone(props: { id: string; accept: string; hint: string; file: File | null; onSelect: (file: File) => void; errors?: readonly string[] })`.
    - L'input file n'a pas de `name` : le formulaire parent pose le fichier dans son `FormData` sous `file` au submit, comme `AssetUploadDialog` aujourd'hui.
  - **`NumberField`** : prop `decimal?: true` (`inputMode="decimal"`, `step` transmis).

- [ ] **Step 1 : extraire la zone de dépôt d'`AssetUploadDialog`** dans `FileDropZone` (glisser-déposer, sélecteur natif, contour `border-primary` au survol, `Upload` 24px), puis aligner `AssetUploadDialog` dessus sans changer son rendu
- [ ] **Step 2 : écrire `TableCard`** selon la ligne « Card à tableau (admin) » de `docs/DESIGN.md` et la card Phases de `isMissions` :
  - en-tête : titre, description, action à droite ;
  - table bord à bord, cellules de bord à 16px ;
  - défilement horizontal ;
  - `PaginationFooter` au-delà de `DEFAULT_PAGE_SIZE` lignes.
- [ ] **Step 3 : vérifier** : `just typecheck`, `just lint` et `pnpm vitest run --project unit` verts ; l'écran Assets dépose toujours un fichier par glisser-déposer et par le sélecteur (`just dev`, `/admin/assets`)

---

### Task 5 : page Mission, en-tête et faits

**Files:**
- Create: `src/server/missions/mission-page.ts`
- Create: `src/app/admin/(protected)/missions/[companyId]/page.tsx`
- Create: `src/app/admin/(protected)/missions/[companyId]/loading.tsx`
- Create: `src/components/features/admin/missions/MissionHeader.tsx`
- Create: `src/components/features/admin/missions/MissionSelect.tsx`
- Create: `src/components/features/admin/missions/MissionFacts.tsx`
- Modify: `src/components/layout/admin/AdminPageShell.tsx`
- Modify: `src/components/features/admin/form/FormPage.tsx`

**Interfaces:**
- Consumes :
  - `findClientMissionsForAdmin`, `ClientMission` (01) ;
  - `findMissionClientForAdmin` (Task 3) ;
  - `selectMission`, `phaseOfDay`, `referencePhaseOf`, `displayedDailyRate`, `contractFactLabel`, `missionHeaderProps`, `MissionHeaderProps`, `MissionOption` (Task 1) ;
  - `rhythmLines`, `StackedLines`, `WORK_MODE_LABELS`, `CompanyLogoTile`, `StatusDot`, `AdminFormPage`, `StackedSkeleton`.
- Produces :
  - **`loadMissionPage(companyId: string, missionParam: string | undefined, now: Date): Promise<MissionPageData>`** (`mission-page.ts`, `import "server-only"`), avec `MissionPageData = { client: { id: CompanyId; name: string; logoFilename: string | null }; missions: readonly ClientMission[]; mission: ClientMission }`. Il valide `companyId` (`companyIdSchema`) et `missionParam` (`opportunityIdSchema`), lit `findMissionClientForAdmin` et `findClientMissionsForAdmin`, choisit par `selectMission` puis appelle `notFound()` pour un paramètre mal formé, un client absent ou sans mission, ou une mission qui n'est pas la sienne. La page CRA du 05 le consomme.
  - **`ADMIN_SCREEN_TITLE_CLASS`** (`AdminPageShell.tsx`) : `"font-sans text-2xl font-semibold tracking-tight"`, lu par `AdminPageShell`, `FormPage` et `MissionHeader` (ligne « Titre d'écran (admin) » de `docs/DESIGN.md`).
  - **Page** : `MissionPage({ params, searchParams }: PageProps<"/admin/missions/[companyId]">)`. Elle appelle `getCurrentUser()`, puis rend `AdminFormPage` (marge de page et `<Suspense>` à squelette `StackedSkeleton` : en-tête, tuiles, card) autour d'une section async. Le nom du client, connu après la lecture, est le `h1` de `MissionHeader` : la page n'emploie pas `AdminPageShell`, dont le `title` est synchrone, comme les pages de fiche. La section appelle `loadMissionPage`, rend `MissionHeader` (props de `missionHeaderProps(page, (id) => missionPagePath(page.client.id, id), today)`, `today = isoDayToDate(zonedIsoDay(now))`) puis `MissionFacts`. Les cards arrivent aux Tasks 6 et 7, la card Chantiers du 04 viendra entre Phases et Pièces.
  - **`MissionHeader`** : props `MissionHeaderProps` (Task 1), nom du client en `h1` (`ADMIN_SCREEN_TITLE_CLASS`), seul titre de la page. La page CRA du 05 le rend de même.
  - **`MissionSelect`** : composant client, `Select` des `MissionOption` qui pousse le `href` de l'option choisie par `router.push`. Rendu par `MissionHeader` seulement si `missions.length > 1`, sinon le titre en sous-titre.
  - **`MissionFacts`** : props `{ role: string | null; dailyRate: number | null; rhythm: StackedLines | null; workMode: WorkMode | null; contract: string | null }`. Quatre `Card` `size="sm"` : « Rôle », « TJM » (« `formatEuros` / jour HT »), « Rythme » (les lignes de `rhythm`, puis le libellé de `workMode`), « Contrat ». Une valeur nulle est rendue par `EmptyValue`.

- [ ] **Step 1 : écrire `loadMissionPage`, la page, sa section et `loading.tsx`** (réexport de celui de `(protected)/`) ; poser `ADMIN_SCREEN_TITLE_CLASS` et le faire lire par `AdminPageShell` et `FormPage`, sans changer leur rendu
- [ ] **Step 2 : écrire `MissionHeader`, `MissionSelect`, `MissionFacts`** fidèles à l'en-tête et aux faits de `isMissions` (logo 48px, titre au palier titre d'écran, pastille `success` et libellé à droite, badge `secondary` du `viaLabel`)
- [ ] **Step 3 : vérifier** :
  - `just typecheck` et `just lint` verts ;
  - sur `just dev`, la page d'un client de démonstration (Acme via Globex, une phase en cours) rend l'en-tête et les faits comme la maquette à 1280px et à la largeur minimale, avec un seul `h1` ;
  - un client à deux missions : le sélecteur garde la page Mission et écrit `?mission=` ;
  - `?mission=abc` rend la 404.

---

### Task 6 : card Phases contractuelles

**Files:**
- Create: `src/components/features/admin/missions/PhasesCard.tsx`
- Create: `src/components/features/admin/missions/phase-detail.tsx`
- Create: `src/components/features/admin/missions/PhaseFormDialog.tsx`
- Create: `src/components/features/admin/missions/ContractDocumentFields.tsx`
- Create: `src/components/features/admin/missions/DeletePhaseDialog.tsx`
- Modify: `src/app/admin/(protected)/missions/[companyId]/page.tsx`

**Interfaces:**
- Consumes :
  - `TableCard`, `FileDropZone`, `NumberField` décimal (Task 4) ;
  - `createMissionPhaseAction`, `updateMissionPhaseAction` et leurs états (Task 3), `deleteMissionPhaseAction` (Task 12 du `01`) ;
  - `ContractDocumentOption`, `findContractDocumentOptionsForAdmin` (Task 3), `ClientMissionPhase` (`01`), `findCompanyOptions` ;
  - `PHASE_STATUS_LABELS`, `PHASE_STATUS_ICONS`, `CONTRACT_DOCUMENT_KIND_LABELS`, `CONTRACT_DOCUMENT_KIND_ICONS`, `contractDocumentLabel`, `formatEuros`, `formatDayCount` (Task 1) ;
  - `FormDialog`, `FormDialogForm`, `useFormActionSubmit`, `useSaveFeedback`, `RecordVersionField`, `CompanyCombobox`, `SingleSelectCombobox`, `DateField`, `OptionalDateField`, `SelectField`, `FieldInput`, `DetailDialog`, `useRowDetail` (`inUrl: false`), `headerBadge`, `EnumBadge`, `StackedCell`, `EditRowButton`, `ConfirmDeleteDialog`, `CompanyLink`, `buildGuardedAssetUrl`.
- Produces :
  - **`PhasesCard`** : props `{ clientName: string; opportunityId: OpportunityId; proposedContractorId: CompanyId | null; phases: readonly ClientMissionPhase[]; documents: readonly ContractDocumentOption[]; companies: readonly CompanyOption[] }`. `ClientMissionPhase` est le type de phase de `ClientMission` exporté par `src/server/queries/missions.ts` ; `proposedContractorId` vient de `proposedContractorIdOf`.
  - **Page** : la section de la Task 5 lit en plus `findContractDocumentOptionsForAdmin()` et `findCompanyOptions()` puis rend `PhasesCard` sous `MissionFacts`.
  - **`buildPhaseDetail(phase, clientName): DetailContent`**.
  - **`ContractDocumentFields`** : props `{ idPrefix: string; value: { kind: ContractDocumentKind | null; reference: string; signedAt: Date | undefined }; file: File | null; currentFileName: string | null; onChange; onFileSelect; errors }`. Ses champs portent les noms `documentKind`, `documentReference`, `documentSignedAt`.

- [ ] **Step 1 : écrire le tableau** de la card « Phases contractuelles » :
  - phases triées par début ;
  - colonnes Phase, Période (mono, `formatDateOnly`), TJM, Jours (« `formatDayCount(consumedDays)` / `formatDayCount(soldDays)` j »), Montant, Contrat (`StackedCell` : `contractDocumentLabel` puis « signé le … » ou « à signer », cocontractant dessous par `contractor.name`), Statut (`EnumBadge`), Actions ;
  - état vide avec le bouton « Nouvelle phase » ;
  - description sans les chantiers.
- [ ] **Step 2 : écrire le détail** d'après le `rowClick` des `phaseRows` :
  - bloc « Phase » : TJM « … / jour HT », jours vendus, jours consommés (« … (somme des CRA) »), reste à consommer, montant vendu ;
  - bloc « Contrat » : cocontractant, pièce, signée le, fichier ouvrable ;
  - sans ligne Factures.
- [ ] **Step 3 : écrire `PhaseFormDialog` et `ContractDocumentFields`** d'après `dlgPhaseForm` :
  - champs et ordre du spec ;
  - Pièce en `SingleSelectCombobox` des pièces du cocontractant choisi, puis « Déposer une nouvelle pièce » et une option « Aucune pièce » ;
  - changer de cocontractant vide la pièce ;
  - bloc prérempli pour une pièce existante ;
  - `documentMode` déduit du choix ;
  - `file` posé au submit ;
  - titre « Nouvelle phase contractuelle » ou « Modifier `<libellé>` », description « Créer une phase contractuelle pour `<client>`. » ou « Modifier les informations de cette phase. ».
- [ ] **Step 4 : écrire `DeletePhaseDialog`** :
  - description : « Une phase terminée se garde : c'est l'historique du contrat. Sa pièce reste chez le cocontractant. » ;
  - `denials` : `has_activity_reports` → « Des CRA sont rattachés à cette phase. ».
- [ ] **Step 5 : brancher la card dans la page** : la section lit les options de pièces et d'entreprises, puis rend `PhasesCard` avec les phases de la mission choisie
- [ ] **Step 6 : vérifier** : `just typecheck` et `just lint` verts ; sur `just dev`, les scénarios 4, 5 et 6 du spec se déroulent dans l'écran.

---

### Task 7 : card Pièces contractuelles

**Files:**
- Create: `src/components/features/admin/missions/ContractDocumentsCard.tsx`
- Create: `src/components/features/admin/missions/ContractDocumentFormDialog.tsx`
- Create: `src/components/features/admin/missions/DeleteContractDocumentDialog.tsx`
- Modify: `src/app/admin/(protected)/missions/[companyId]/page.tsx`

**Interfaces:**
- Consumes :
  - `createContractDocumentAction`, `updateContractDocumentAction`, `deleteContractDocumentAction` (Task 12 du `01`) ;
  - `ContractDocumentFields`, `FileDropZone`, `sortMissionDocuments`, `contractDocumentLabel`, `CONTRACT_DOCUMENT_KIND_ICONS` ;
  - `RelatedLinkRow`, `toLinkMarker`, `CompanyCombobox`, `ConfirmDeleteDialog`, `buildGuardedAssetUrl`.
- Produces :
  - **`ContractDocumentsCard`** : props `{ documents: readonly ClientMissionDocument[]; phases: readonly ClientMissionPhase[]; companies: readonly CompanyOption[] }`. `ClientMissionDocument` est le type de pièce de `ClientMission` exporté par `src/server/queries/missions.ts`, déjà limité aux entreprises de la mission. `companies` sont les options de ces entreprises (client, intermédiaire, cocontractants des phases).
  - **Page** : la section rend `ContractDocumentsCard` sous `PhasesCard`.

- [ ] **Step 1 : écrire la card** :
  - en-tête « Pièces contractuelles » et bouton `outline` « Nouvelle pièce » (`Upload`) ;
  - une ligne `RelatedLinkRow` par pièce : marqueur du type, libellé, méta « entreprise · signée le … » ou « à signer », puis les libellés des phases qui la pointent ;
  - en fin de ligne : fichier ouvrable par `buildGuardedAssetUrl`, Modifier, Supprimer ;
  - ordre `sortMissionDocuments` ; état vide.
- [ ] **Step 2 : écrire le dialog** : entreprise (`CompanyCombobox` restreint aux entreprises de la mission, désactivé en modification), puis `ContractDocumentFields` ; titres « Nouvelle pièce » ou « Modifier `<libellé>` » ; bouton d'enregistrement en `Upload`
- [ ] **Step 3 : écrire la suppression** : `denials` `document_in_use` → « Une phase pointe cette pièce. »
- [ ] **Step 4 : brancher la card dans la page**, sous la card Phases
- [ ] **Step 5 : vérifier** :
  - `just typecheck` et `just lint` verts ;
  - sur `just dev`, un accord de confidentialité d'Acme sans phase s'ajoute, s'ouvre et se supprime ;
  - le bon de commande pointé refuse la suppression (scénario 7).

---

### Task 8 : lien depuis l'opportunité acceptée

**Files:**
- Modify: `src/app/admin/(protected)/opportunites/[id]/page.tsx`
- Modify: `src/components/features/admin/opportunities/OpportunityForm.tsx`
- Modify: `src/components/features/admin/opportunities/opportunity-detail.tsx`

**Interfaces:**
- Consumes : `missionPagePath` (Task 2), `missionClientIdOf` (Task 2 du `01`), la prop `actions?: ReactNode` de `FormPage`
- Produces :
  - `OpportunityForm` gagne `actions?: React.ReactNode` dans ses `Props`, déstructurée par `OpportunityFormBody` et passée à `FormPage` (rendue avant « Annuler ») ;
  - sur la fiche, la page passe à `OpportunityForm` un bouton `outline` « Suivi de mission » (`Link` vers `missionPagePath(clientId, opportunityId)`) ;
  - dans la vue détail, une ligne « Suivi de mission » ;
  - les deux seulement si `status === "ACCEPTEE"` et `missionClientIdOf(opportunity)` non nul.

- [ ] **Step 1 : ajouter la prop `actions` à `OpportunityForm`, puis le bouton et la ligne**
- [ ] **Step 2 : vérifier** : `just typecheck` vert ; sur `just dev`, scénario 8 du spec (bouton sur l'acceptée, absent sur l'opportunité en process, lien vers la bonne mission choisie)

---

### Task 9 : gate qualité et état livré

- [ ] **Step 1 : quality gate** : `just lint`, `just typecheck`, `just test`, tout vert
- [ ] **Step 2 : `/verify` de l'état livré**, selon la recette `.claude/skills/verify/SKILL.md` :
  1. Depuis le menu « Suivi mission », ouvrir Acme et voir sa mission.
  2. Créer une phase en déposant un bon de commande non signé et la voir « À signer ».
  3. Renseigner « Signé le » depuis la modification et la voir « En cours ».
  4. Rouvrir le fichier depuis la card Pièces.
  5. Supprimer la phase et constater qu'Acme quitte le menu si c'était sa seule phase en cours (Review Focus).
  6. Contrôler que `?mission=<id d'une mission d'Initech>` sur la page d'Acme rend la 404.
  7. Capturer les rendus à 1280px et à la largeur minimale, en clair et en sombre.
