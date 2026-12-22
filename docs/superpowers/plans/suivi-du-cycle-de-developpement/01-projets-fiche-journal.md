# Projets de développement, fiche et journal : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** tenir dans l'espace admin une fiche par projet de développement du propriétaire (nom, description, statut, dépôt, projets publics) avec son journal privé, depuis le groupe Dev du menu et par les outils MCP d'un nouveau domaine `dev`.

**Architecture:**
- **Modèle** : `DevProject` et sa table de liens `DevProjectPublicProject`, dans un nouveau schéma PostgreSQL `dev_tracking` ; bilan en `details` à gabarit.
- **Écritures** dans `src/server/dev/dev-projects.ts`, sous verrou de la ligne, communes à l'admin et aux outils.
- **Composants partagés** sortis de l'Historique sans changer son rendu (`RecordPageHeader`, `GlyphTile`, `journal.ts`), puis écrans Dev sur ses gabarits.
- **Outils** : domaine MCP `dev`, entité `dev-project`, sur le socle commun.

**Tech Stack:** Next.js 16, React 19, Prisma 7, Zod 4, shadcn/ui, SDK MCP TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/01-projets-fiche-journal-design.md`. Maquette « Espace admin », copie locale `.design-sync/maquette/` du checkout principal (ignorée par git, donc absente d'un worktree) : écrans `isDevProjects`, `isDevProject`, `isDevProjectForm`, confirmation `delete-devproject`.

## Global Constraints

- **Gabarit du bilan** (`DEV_PROJECT_DETAILS_TEMPLATE`, exact) : `# 🛠️ Technique\n\n# 💬 Ressenti\n\n# 🎙️ Pitch\n`.
- **Libellés** (`DEV_PROJECT_FIELD_LABELS`, les mêmes en liste, page et formulaire) : « Projet », « Nom », « Description », « Statut », « Dépôt », « Projets publics », « Journal », « Bilan ». Statuts : « Conception », « Actif », « En pause », « Archivé ». Page : titre « Projets », sous-titre « Tous les projets, les actifs en premier. ».
- **Limites** : nom 60 caractères, description 160 ; dépôt pris dans `GET /repos` d'`agent-os`, enregistré sous son nom exact, jamais en texte libre.
- **Routes** : `/admin/dev/projets`, `/admin/dev/projets/nouveau`, `/admin/dev/projets/<id>`. `/admin/projets` reste la liste des projets publics.
- **Réemploi** : aucun composant d'écran nouveau hors de ceux que la spec nomme ; un écran se code après lecture de son écran dans la copie locale (`.claude/rules/design/claude-design.md`). Le rendu de l'Historique et de la page Mission ne change pas.
- **Dépôts** : chemins relatifs à la racine de chacun, `agent-os` étant le dossier voisin du checkout principal. `just agent-os-contract` y pointe par défaut (`../agent-os`) ; depuis un worktree sous `.claude/worktrees/`, lui passer `../../../../agent-os`. Commit et PR y sont un « point de reprise (propriétaire) », branche `feat/depots-de-l-app` depuis `develop`.
- **Hors périmètre** : Features, faits, Kanban, notes datées, contexte de l'assistant. Aucun emplacement réservé pour eux à l'écran.
- **Données fictives** : Acme, « Agent de veille », `acme/agent-veille`. Dépôt public.
- **Départ** : `develop` une fois le réalignement des missions fusionné (`FormBar`, `FormColumns`, `CompanyHeading`, `HeaderSubtitle`, `WorkstreamEpic`).
- **Aucun commit en cours de plan** (`.claude/CLAUDE.md` § Discipline commit) ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `prisma/schema-migrations.md`, `prisma/data-modeling.md`, `prisma/locking.md`, `zod/schemas.md`, `zod/validation.md`, `nextjs/data-fetching.md`, `nextjs/server-actions-security.md`, `shadcn-ui/admin.md`, `shadcn-ui/admin-textes.md`, `shadcn-ui/components.md`, `modelcontextprotocol-server/*.md`, `typescript/conventions.md`, `design/claude-design.md`.

## Review Focus

- **Liens modifiés seuls** : un enregistrement qui ne change que les projets publics doit changer la version, sinon un second onglet écrase en silence → test d'intégration (Task 3).
- **Date de modification d'un projet public** : lier, délier ou supprimer un projet de Dev ne la touche pas, le `sitemap.xml` la lit → test d'intégration (Task 3).
- **Page projet quittée par un lien avec des changements en cours** : même comportement que la fiche d'une expérience → contrôle joué (Task 7).
- **Rendu de l'Historique et de la page Mission après extraction** : identique → captures comparées (Task 5).
- **Deux projets actifs de même nom** : deux entrées distinctes dans le menu, sans avertissement React → clé par adresse et test (Task 6).
- **Nom long** : une ligne tronquée dans le sous-menu, sans élargir la barre latérale → contrôle visuel à 1280 et 390 px (Task 6).

---

### Task 1 : dépôts de la GitHub App dans `agent-os`

**Files (`agent-os`):**
- Modify: `src/agent_os/git/piloted.py`, `src/agent_os/wire/repos.py`, `src/agent_os/api/repos.py`
- Modify: `tests/git/test_piloted.py`, `tests/api/test_repos.py`, `tests/api/test_auth.py`
- Modify: `docs/ARCHITECTURE.md`

**Interfaces:**
- Consumes : `GithubInstallationDep`, `installation.listing_client()`, `ApiSettingsDep` (`unpiloted_repos`) ; le 503 est servi par le handler de `GithubUnavailableError`, rien à écrire.
- Produces :
  - `InstalledRepo(full_name: str, archived: bool)`, dataclass gelée ; `installed_repos(github, *, excluded: frozenset[str]) -> tuple[InstalledRepo, ...]` ; `piloted_repos` en devient les non archivés, signature et résultat inchangés ;
  - `GET /repos` → `list[RepoOut]`, `RepoOut { full_name: str, archived: bool }`, triée par `full_name.casefold()`, 503 quand GitHub est injoignable, déclaré dans `responses=` de la route.

- [ ] **Step 1 : branche** `feat/depots-de-l-app` depuis `develop` à jour
- [ ] **Step 2 : tests** : `test_piloted.py` : `test_installed_repos_keep_the_archived_ones`, `test_installed_repos_skip_the_excluded_ones` ; `test_repos.py` : `test_lists_the_repos_of_the_app_sorted_by_name` (`acme/Zeta`, `acme/alpha` archivé), `test_requires_the_service_token` et `test_github_down_is_unavailable` paramétrés sur l'URL ; `test_auth.py` : `("/repos", ["401", "503"])` dans `test_documents_http_errors_with_the_error_model`
- [ ] **Step 3 : constater l'échec** : Run: `just pytest tests/git/test_piloted.py tests/api/test_repos.py tests/api/test_auth.py`. Expected: FAIL.
- [ ] **Step 4 : implémenter**, puis même commande. Expected: PASS ; `just lint`, `just typecheck`, `just test` verts
- [ ] **Step 5 : docs** : la route dans `docs/ARCHITECTURE.md` § API, par `architecture-doc`
- [ ] **Step 6 : point de reprise (propriétaire)** : commit et PR vers `develop`, fusionnée dès sa revue

### Task 2 : modèle, règles pures et saisie

**Files:**
- Modify: `prisma/schema.prisma` ; Create: `prisma/migrations/<horodatage>_dev_projects/migration.sql`
- Create: `src/lib/dev/dev-projects.ts`, `src/lib/dev/dev-projects.test.ts`, `src/lib/schemas/dev-project.ts`, `src/lib/schemas/dev-project.test.ts`
- Modify: `prisma/seed.ts`, `src/lib/ids.ts`, `src/testing/prisma.ts`, `src/testing/test-tables.ts`

**Interfaces:**
- Produces :
  - `enum DevProjectStatus { CONCEPTION ACTIF EN_PAUSE ARCHIVE }` ; `DevProject { id uuid(7), name String, description String, status DevProjectStatus @default(CONCEPTION), repo String? @unique, details String?, publicProjects DevProjectPublicProject[], createdAt, updatedAt, @@index([status]) }` ; `DevProjectPublicProject { projectId String @id, project Project @relation(onDelete: Cascade), devProjectId String, devProject DevProject @relation(onDelete: Cascade), @@index([devProjectId]) }` ; tous `@@schema("dev_tracking")` ; `devProjectLink DevProjectPublicProject?` sur `Project` ; `"dev_tracking"` dans `datasource.schemas` ;
  - `devProjectIdSchema`, `DevProjectId` ;
  - `src/lib/dev/dev-projects.ts` : `DEV_PROJECTS_PAGE`, `DEV_PROJECT_FIELD_LABELS`, `DEV_PROJECT_STATUSES` (ordre de la liste : `ACTIF`, `CONCEPTION`, `EN_PAUSE`, `ARCHIVE`), `DEV_PROJECT_STATUS_LABELS`, `DEV_PROJECT_STATUS_ICONS` (`tintedIcons` : `CircleCheck` success, `CircleDashed` muted, `CirclePause` warning, `Archive` muted), `DEV_PROJECT_DETAILS_TEMPLATE`, `compareDevProjects(a, b: { status: DevProjectStatus; name: string }): number`, `githubRepoUrl(repo: string): string`, `githubDocsUrl(repo: string): string` (`https://github.com/<repo>/tree/HEAD/docs`) ;
  - `src/lib/schemas/dev-project.ts` : `DEV_PROJECT_NAME_MAX_LENGTH`, `DEV_PROJECT_DESCRIPTION_MAX_LENGTH`, `devProjectInputSchema`, `DevProjectInput = { name: string; description: string; status: DevProjectStatus; repo: string | null; publicProjectIds: ProjectId[]; details: string | null }` ;
  - `seedDevProject(data?: Partial<Prisma.DevProjectUncheckedCreateInput>)` (« Agent de veille », gabarit par défaut), rendu avec son `DevProjectId`.

- [ ] **Step 1 : tests** : `it("sorts active projects first, then by name")` (entrée Archivé « A », Actif « C », Conception « B », Actif « B » : sortie Actif B, Actif C, Conception B, Archivé A) ; `it("refuses the same public project twice")` ; `it("reads no repository from the none option")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev src/lib/schemas/dev-project.test.ts`. Expected: FAIL.
- [ ] **Step 3 : modèle** : `pnpm prisma migrate dev --create-only --name dev_projects` ; relire le SQL (`CREATE SCHEMA IF NOT EXISTS "dev_tracking"`, deux tables, `CASCADE` des deux côtés du lien, aucun `ALTER` sur `Project`) ; `just db-migrate dev_projects`. Ids, tables de test, fabrique. `seedDev()` dans `prisma/seed.ts`, après `seedCatalog()` : un projet « Actif » (dépôt `acme/…`, bilan écrit, lié au projet personnel du seed) et un « Conception » sans dépôt ; une base déjà semée ne les reçoit pas.
- [ ] **Step 4 : règles et schéma** : `details` par `optionalTextField` (`src/lib/schemas/fields.ts`) ; `repo` retraduit la sentinelle `NONE_VALUE` du combobox en `null` (`nullifyNoneValue`, `src/lib/schemas/none-value.ts`).
- [ ] **Step 5 : constater le succès** : même commande. Expected: PASS.

### Task 3 : écritures du domaine

**Files:**
- Create: `src/server/dev/dev-projects.ts`, `src/server/dev/dev-projects.integration.test.ts`, `src/server/dev/repos.ts`
- Modify: `src/server/agent-os/openapi.json` (`just agent-os-contract`), `src/server/agent-os/client.ts`, `src/server/agent-os/client.test.ts` ; `src/server/record-version.ts` (`DevProject: Prisma.raw('"dev_tracking"."DevProject"')`)

**Interfaces:**
- Consumes : Task 2 ; `lockRow`, `checkRowVersion` ; `resolveDetailsSection`, `DetailsSection`, `DetailsSectionError` ; `ok`, `fail`, `NotFound`, `StaleError`.
- Produces :
  - `listRepos(): Promise<AgentOsResult<{ full_name: string; archived: boolean }[]>>` (`client.ts`, `GET /repos`) ;
  - `src/server/dev/repos.ts` : `resolveRepo(repo: string): Promise<DomainResult<string, { code: "repo_not_in_app" } | { code: "repos_unavailable" }>>`, comparaison sans la casse, rend le nom exact ;
  - `type DevProjectWriteError = NotFound | StaleError | { code: "repo_not_in_app" } | { code: "repos_unavailable" } | { code: "repo_taken" } | { code: "public_project_not_found" } | { code: "public_project_client" } | { code: "public_project_taken" }` ;
  - `createDevProject(input: DevProjectInput): Promise<DomainResult<{ id: DevProjectId }, DevProjectWriteError>>` (`details` nul : gabarit) ;
  - `updateDevProject(id: DevProjectId, patch: Partial<DevProjectInput>, options?: { section?: DetailsSection; expectedVersion?: string }): Promise<DomainResult<{ id: DevProjectId }, DevProjectWriteError | DetailsSectionError>>` : champ absent inchangé, `publicProjectIds` présent remplace tous les liens, `section` l'emporte sur `patch.details` et repart du gabarit sur un bilan nul ;
  - `deleteDevProject(id: DevProjectId): Promise<DomainResult<{ id: DevProjectId }, NotFound>>`.

- [ ] **Step 1 : tests** (projets publics semés en `PERSONAL` par `seedProject`, `listRepos` mocké) : `it("saves the exact name of a repository sent in another case")` ; `it("refuses a repository missing from the GitHub App")` ; `it("keeps an unchanged repository without calling agent-os")` ; `it("refuses a new repository when agent-os is unreachable")` ; `it("creates a project with the template and its public projects")` ; `it("refuses a repository another project already has")` ; `it("refuses a public project linked to another project")` ; `it("refuses a client project")` ; `it("refuses an unknown public project")` ; `it("replaces the links and changes the version when nothing else changed")` ; `it("keeps the links when the patch leaves them out")` ; `it("refuses a stale version")` ; `it("fills a section of a null journal from the template")` ; `it("leaves the public projects and their updatedAt untouched when linking, unlinking and deleting")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/dev/dev-projects.integration.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : `resolveRepo` avant la transaction, seulement quand le dépôt envoyé diffère du dépôt enregistré ; transaction, `lockRow` en premier ; les projets publics demandés se relisent dans la transaction (`type`, `devProjectLink`) pour nommer le refus ; `updatedAt: new Date()` toujours écrit, liens seuls compris ; une violation d'unicité concurrente sur `repo` ou `projectId` se traduit par le même code (`violatedConstraint`, comme `src/server/portfolio/projects.ts`).
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.

### Task 4 : lectures et Server Actions

**Files:**
- Create: `src/server/queries/dev-projects.ts`, `src/server/queries/public-project-link.ts`, `src/server/actions/dev-projects.ts`, `src/server/actions/dev-projects.types.ts`, `src/server/actions/dev-projects.test.ts`
- Create: `src/lib/admin/journal.ts`, `src/lib/admin/journal.test.ts` ; Modify: `src/lib/crm/engagements.ts`, `src/lib/crm/engagements.test.ts`, `src/server/queries/engagements.ts` et les importeurs de `JournalState`, `journalState`, `JOURNAL_WRITTEN_BADGE`, `JOURNAL_EMPTY_LABEL`
- Modify: `src/lib/admin/routes.ts`, `src/lib/admin/toasts.ts`

**Interfaces:**
- Consumes : Tasks 2 et 3 ; `saveEntity`, `deleteEntity`, `domainFailure`, `parseIdOrNotFound`, `withFormVersion` (`src/server/actions/_support/`) ; `revalidateAdminPages`.
- Produces :
  - `src/lib/admin/journal.ts` : les quatre exports déplacés, sans réexport depuis `engagements.ts` ;
  - `ADMIN_DEV_PROJECTS_PATH`, `ADMIN_DEV_PROJECT_NEW_PATH`, `devProjectPagePath(id: DevProjectId): Route` ; `DEV_PROJECT_GONE_TOAST = "Ce projet n'existe plus"` ;
  - `public-project-link.ts` : `interface PublicProjectLink { id: ProjectId; title: string; status: ProjectStatus; href: Route }`, `toPublicProjectLink(project: { id: string; titleFr: string; status: ProjectStatus }): PublicProjectLink`, sortis de `queries/engagements.ts` (`EngagementProject`, `toProject`), qui les reprend ;
  - `interface DevProjectRow { id: DevProjectId; name: string; description: string; status: DevProjectStatus; repo: string | null; journal: JournalState; publicProjects: readonly PublicProjectLink[] }` ; `interface DevProjectPageData extends DevProjectRow { details: string | null; version: string }` ;
  - `findDevProjectsForAdmin(): Promise<DevProjectRow[]>` (triés par `compareDevProjects`), `findDevProjectForAdmin(id: DevProjectId): Promise<DevProjectPageData | null>`, `findActiveDevProjects(): Promise<{ id: DevProjectId; name: string }[]>` (par nom), `findPublicProjectOptions(id: DevProjectId | null): Promise<{ value: ProjectId; label: string }[]>` (type `PERSONAL` et libres, plus ceux liés à `id` quel que soit leur type, sans quoi le champ afficherait leur identifiant ; par titre) ;
  - `type RepoOptions = { status: "available"; repos: readonly { value: string; archived: boolean }[] } | { status: "unavailable" }`, `findRepoOptions(current: string | null): Promise<RepoOptions>` (dépôts sans projet, plus `current`, par nom) ;
  - `createDevProjectAction(prev, formData)`, `updateDevProjectAction(id: string, prev, formData): Promise<DevProjectFormState>`, `deleteDevProjectAction(id: string): Promise<DeleteState>`.

- [ ] **Step 1 : tests** (`dev-projects.test.ts`, domaine mocké) : `it("shows an unreachable agent-os under the repository field")` (« Liste des dépôts indisponible pour le moment. ») ; `it("leaves the repository unchanged when the form does not send it")` ; `it("removes every public project when none is sent")` ; `it("shows a taken repository under its field and keeps the input")` (« Ce dépôt a déjà un projet ») ; `it("shows a taken public project under its field")` (« Ce projet public est déjà rattaché à un autre projet ») ; `it("names a client project to remove under its field")` (« Un projet client ne se rattache pas : retirez-le ») ; `it("refuses an unauthenticated call before reading the form")` ; `it("refreshes the admin layout after a write")`. Déplacer les cas de `journalState` dans `journal.test.ts`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/actions/dev-projects.test.ts src/lib/admin/journal.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : `publicProjectIds` toujours lu par `stringValues` (vide : plus aucun lien, le combobox n'émettant alors aucun champ), `repo` par `optionalStringField` (absent : inchangé) ; événements de log `dev_project:created|updated|deleted` et leurs `_failed`, sans contenu du journal (`.claude/rules/pino/usage.md`).
- [ ] **Step 4 : constater le succès** : Run: `just vitest src/server/actions/dev-projects.test.ts src/lib/admin/journal.test.ts src/lib/crm/engagements.test.ts`. Expected: PASS.

### Task 5 : composants partagés, rendu existant inchangé

**Files:**
- Create: `src/components/features/admin/display/RecordPageHeader.tsx`, `GlyphTile.tsx`
- Modify: `src/components/features/admin/display/CompanyPageHeader.tsx`, `CompanyLogoTile.tsx`, `src/lib/admin/related-links.ts`, `src/components/features/admin/detail/RelatedLinkRow.tsx`

**Interfaces:**
- Consumes : `CompanyHeading`, `HeaderSubtitle`, `FormBar` (`form/FormBar.tsx`), `FormColumns` (`form/FormColumns.tsx`), livrés par le réalignement des missions. Absents de `develop` au moment de coder : s'arrêter et le signaler, ne pas les recréer.
- Produces :
  - `RecordHeading({ leading, title, badges, subtitle }: { leading: ReactNode; title: string; badges?: ReactNode; subtitle: ReactNode })` : le rendu de `CompanyHeading`, qui le compose (logo dans `leading`, badge « via » dans `badges`) ;
  - `RecordPageHeader({ actions, ...heading })` : le rendu de `CompanyPageHeader`, qui le compose ;
  - `GlyphTile({ icon, size }: { icon: IconComponent; size?: "md" | "lg" })` : boîte, bordure et rayon de `CompanyLogoTile` (tailles partagées par une constante), glyphe `muted-foreground` 16 px en `md`, 24 px en `lg` ;
  - `RelatedLink` : variante `{ externalUrl: string }`, rendue en `<a target="_blank" rel="noopener noreferrer">` au style des autres rangées, par `safeExternalUrl`.

- [ ] **Step 1 : captures avant** : `just dev`, données de `just db-seed` : fiche d'une expérience et page Mission, à 1280 et 390 px.
- [ ] **Step 2 : extraire** : aucune classe ni texte changés.
- [ ] **Step 3 : vérifier** : Run: `just typecheck` puis `just vitest src/components/features/admin`. Expected: aucune erreur, PASS ; captures identiques.

### Task 6 : menu, liste et suppression

**Files:**
- Modify: `src/config/admin-nav-items.ts`, `src/config/admin-nav-items.test.ts`, `src/lib/admin/page-title.test.ts`, `src/components/layout/admin/AdminSidebar.tsx`, `AdminNavLink.tsx`, `AdminNavSubLink.tsx`, `src/app/admin/(protected)/layout.tsx`
- Create: `src/app/admin/(protected)/dev/projets/page.tsx`, `loading.tsx`
- Create: `src/components/features/admin/dev/projects/DevProjectsViewPage.tsx`, `DevProjectsTable.tsx`, `dev-project-table-widths.ts`, `DeleteDevProjectDialog.tsx`

**Interfaces:**
- Consumes : Tasks 4 et 5 ; `AdminListPage`, `DataTable`, `TitleCell`, `actionsColumn`, `enumFacet`, `EditRowLink`, `RowActionButton`, `EnumBadge`, `RecordLink`, `ConfirmDeleteDialog`.
- Produces : `devProjectNavItems(projects: readonly { id: DevProjectId; name: string }[]): readonly AdminNavSubItem[]` (« Tous » puis les projets), sur le patron de `missionNavItems` ; dans `ADMIN_NAV_GROUPS`, l'entrée « Projets » du groupe Dev sans sous-entrées et marquée `devProjects: true`, qu'`AdminSidebar` remplit avec sa prop `devProjects`, à côté de `missionClients`.

- [ ] **Step 1 : tests** : `it("lists Tous then the active projects under the Dev projects entry")` ; `it("lists Tous alone without active project")` ; `it("keeps two active projects of the same name as two entries")` (deux adresses distinctes) ; dans `page-title.test.ts`, `/admin/dev/projets`, `/admin/dev/projets/<id>` et `/admin/projets` rendent « Projets ».
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/config/admin-nav-items.test.ts src/lib/admin/page-title.test.ts`. Expected: FAIL.
- [ ] **Step 3 : menu** : « Projets » (`FolderKanban`) en tête du groupe Dev ; sous-entrées à clé par adresse, libellé dans un `<span>` (la troncature du composant vise `span:last-child`) ; `findActiveDevProjects()` dans le `Promise.all` du layout.
- [ ] **Step 4 : liste** : colonnes, tri, facette et recherche de la spec ; liens « Projets publics » empilés ; le clic d'une ligne et son crayon mènent à la page ; état vide « Aucun projet pour le moment. Créez-en un via le bouton ci-dessus. » ; largeurs de départ de la maquette (224, 120, 144, 88, 64), ajustées aux données.
- [ ] **Step 5 : suppression** : `DeleteDevProjectDialog({ project }: { project: Pick<DevProjectRow, "id" | "name"> })`, corbeille de la ligne, « Son journal est supprimé avec lui. », toast « Projet supprimé ».
- [ ] **Step 6 : constater le succès** : Run: la commande du Step 2 puis `just typecheck`. Expected: PASS, aucune erreur ; liste comparée à la maquette à 1280 et 390 px, thèmes clair et sombre.

### Task 7 : page éditée sur place et création

**Files:**
- Create: `src/app/admin/(protected)/dev/projets/[id]/page.tsx`, `[id]/loading.tsx`, `nouveau/page.tsx`, `nouveau/loading.tsx`
- Create: `src/components/features/admin/dev/projects/DevProjectEditor.tsx`, `NewDevProjectForm.tsx`, `DevProjectFields.tsx`, `DevProjectLinksCard.tsx`

**Interfaces:**
- Consumes : Tasks 4 et 5 ; `RecordFormShell`, `FormBar`, `FormColumns`, `FormPage`, `DetailsCard`, `FormCard` (`columns={2}`), `FieldInput`, `ReadOnlyField`, `SelectField`, `EnumSelectItems`, `SingleSelectCombobox`, `MultiSelectCombobox`, `RecordVersionField`, `useFormActionSubmit`, `RelatedLinksCard`, `toLinkMarker`, `AdminFormPage`, `AdminFormContent`. Modèle à suivre : `src/components/features/admin/engagements/EngagementEditor.tsx`.
- Produces :
  - `DevProjectEditor({ project, repoOptions, publicProjectOptions, children }: { project: DevProjectPageData; repoOptions: RepoOptions; publicProjectOptions: readonly ComboboxOption<ProjectId>[]; children?: ReactNode })` : `children` se rend entre la barre et les deux colonnes, `projet-suivi-features` y mettra faits, features et Kanban ;
  - `DevProjectFields({ formId, project, repoOptions, publicProjectOptions, errors })` : card « Projet », commune à la page et à la création ;
  - `NewDevProjectForm({ repoOptions, publicProjectOptions })`.

- [ ] **Step 1 : champs** : ordre de la spec, placeholders « Agent de veille », « Ce que fait le projet, en une ligne » ; dépôt par `SingleSelectCombobox`, « archivé » en second texte ; liste indisponible : `ReadOnlyField` sans `name`, avec son aide.
- [ ] **Step 2 : page** : `FormBar` avec `RecordHeading` ; le journal seul dans la balise du formulaire, les champs reliés par `form` ; bilan prérempli par `details ?? DEV_PROJECT_DETAILS_TEMPLATE` ; `DevProjectLinksCard` : projets publics (« Projet public · <statut> »), dépôt (« Dépôt GitHub », logo GitHub), « Docs du dépôt » (« Dossier docs sur GitHub », `FileText`), vide « Aucune fiche rattachée. ». « Projet mis à jour » puis la liste ; fiche disparue : `DEV_PROJECT_GONE_TOAST` ; identifiant inconnu : `notFound()`.
- [ ] **Step 3 : création** : `FormPage`, fil d'Ariane « Projets > Nouveau projet », « Projet créé » puis la liste.
- [ ] **Step 4 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; créer, modifier, dépôt déjà pris (saisie conservée), second onglet périmé, `agent-os` arrêté, page à côté de la fiche d'une expérience : mêmes marges, barre et colonnes ; comparaison à la maquette à 1280 et 390 px, thèmes clair et sombre.

### Task 8 : domaine MCP `dev`

**Files:**
- Modify: `src/lib/mcp-domains.ts`, `src/lib/mcp-domains.test.ts`, `src/app/api/mcp/[domain]/route.ts` (`handlers`), `src/server/mcp/server.ts`, `src/lib/agent-jobs/tool-labels.ts`, `src/components/features/admin/agents/tool-icons.ts`
- Create: `src/server/mcp/dev/domain.ts`, `registry.ts`, `entities/dev-project.ts`, `delete-refusals.ts`, `tools.integration.test.ts`, `tools-list.snapshot.json`

**Interfaces:**
- Consumes : Tasks 3 et 4 ; `defineEntity`, `entityTable`, `updateSchemaOf`, `deleteSchemaOf`, `writeRecord`, `deleteRecord`, `pageOf`, `McpDomainConfig.detailsSectionDescription`, `details` et `detailsErrorMessage` (`src/server/mcp/crm/fields.ts`), `deleteTextOf`.
- Produces : `McpDomain` gagne `"dev"` (libellé « Dev », lieu « le suivi de développement », glyphe `Columns3`) ; `devDomain: McpDomainConfig<DevEntity>`, `DEV_ENTITY_NAMES` ; `devProjectRefusal(journal: JournalState): string | null` (`This project has a written journal: only the owner deletes it, from the admin.`).

- [ ] **Step 1 : tests** (`setupMcpSession("dev")`) : `it("creates then fetches a project with the template")` ; `it("fills one section and keeps the others")` ; `it("replaces the public projects with the list sent")` ; `it("names the other project's repository conflict")` ; `it("lists projects in the order of the admin, filtered by status")` ; `it("refuses to delete a project whose journal is written, deletes one at the template")` ; `it("matches the tools list snapshot, without upload")` ; dans `mcp-domains.test.ts`, `mcp__dev__dev_fetch` est un outil de l'app.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/mcp/dev src/lib/mcp-domains.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : descriptions en anglais ; `search` et `create` disent que `dev-project` est le projet de développement privé et renvoient à `portfolio_search` pour l'étude de cas publique ; `query` sans tri au choix, ordre de la liste ; `devDomain` pose `detailsSectionDescription` (propre à `dev-project`), sans quoi `dev_update` ne déclare pas `detailsSection`.
- [ ] **Step 4 : constater le succès** : Run: `just vitest src/server/mcp src/lib/mcp-domains.test.ts`. Expected: PASS, snapshots `crm`, `missions` et `portfolio` inchangés.

### Task 9 : docs et recette

**Files:**
- Modify: `docs/ARCHITECTURE.md`, `docs/VERSIONS.md`, `.claude/rules/prisma/schema-migrations.md`, `docs/DESIGN.md`, `.claude/rules/shadcn-ui/admin.md`, `docs/PRODUCTION.md` (smoke tests : `POST /api/mcp/dev` sans clé, `dev_query` et `dev_fetch` ; rotation « Clé d'API d'un client MCP » : `dev` parmi les domaines de la clé du poste)
- Create: `.claude/skills/verify/scripts/projets-dev.mjs`, `.claude/skills/verify/scripts/_agent-os.mjs` ; Modify: `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/SKILL.md`

- [ ] **Step 1 : docs** : par les skills `architecture-doc`, `versions-doc`, `design-doc`, `rules-doc` et `production-doc` : `dev_tracking` dans la liste des schémas du `datasource` (VERSIONS, rule Prisma et son exemple), dans § Base de Données Principale au présent et en « Domaine suivi de développement » de § Approche Modélisation, `lib/dev/`, `server/dev/` et `mcp/dev/` dans l'arborescence ; glyphes du statut d'un projet à côté de l'état du journal, lignes « En-tête d'une page de fiche » (remplace « En-tête d'une page de client »), « Vignette à glyphe », lien externe des fiches rattachées ; exception du sous-menu « Tous » dans `admin.md`, « Vues d'une liste ».
- [ ] **Step 2 : faux `agent-os`** : `_agent-os.mjs`, un seul pour toute la feature : serveur `node:http` sans dépendance, réponses au format du contrat (`openapi.json`), données fictives, panne et lenteur réglables par requête. Il ne sert ici que `GET /repos` ; chaque sub-project suivant y ajoute ses routes au lieu d'en écrire un autre. Dans le SKILL verify, la ligne du relais d'un run, qui décrit un script d'un dossier temporaire, renvoie à lui.
- [ ] **Step 3 : scénario** : sous un préfixe de passage : créer par l'écran sans dépôt, relire la page, passer en Actif et retrouver l'entrée du menu, écrire « Ressenti » par `dev_update` avec une clé du seul domaine `dev`, `dev_delete` refusé, supprimer par l'écran, projets publics intacts ; nettoyage par SQL même après un échec. Le choix du dépôt et son refus se jouent en direct contre le faux `agent-os`. Ligne dans « Flux par zone » (skill `verify-creator`).
- [ ] **Step 4 : jouer** : Run: `just verify projets-dev` puis `just verify historique-experiences`. Expected: PASS.
- [ ] **Step 5 : release d'`agent-os` (propriétaire)**, avant celle de l'app et selon son `docs/PRODUCTION.md` : PR `develop` vers `main` titrée `feat:`, PR release-please (tag), Deploy lancé à la main sans run en cours
- [ ] **Step 6 : contrat sur le tag** : `just agent-os-contract`, le clone d'`agent-os` sur ce tag ; diff vide contre la copie de la Task 3 ; ligne agent-os de `docs/VERSIONS.md` par `versions-doc`
