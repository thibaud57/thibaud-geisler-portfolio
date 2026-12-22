# Suivi des features d'un projet : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** montrer sur la page d'un projet l'avancée de ses features, lues dans son dépôt, avec ses cartes et son dernier audit, puis la résumer dans la liste des projets.

**Architecture:** `agent-os` rend les specs d'un dépôt avec leur statut ; l'app les croise avec la BRAINSTORM et les cartes par des règles pures, garde la lecture en cache et la périme au merge ; les écrans composent les cards et les formulaires existants.

**Tech Stack:** `agent-os` : Python, FastAPI, githubkit (GraphQL). Portfolio : Next.js 16 (`'use cache'`), Prisma 7, client généré du contrat OpenAPI, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/12-projet-suivi-features-design.md`. Maquette, copie locale `.design-sync/maquette/` du checkout principal : `isDevProjects`, `isDevProject`, `featureDetail`.

## Global Constraints

- **Dépôts** : chemins relatifs à la racine de chacun, `agent-os` étant le dossier voisin `../agent-os`. Commit et PR y sont un « point de reprise (propriétaire) », branche `feat/specs-d-un-depot` depuis `develop`.
- **États** : sub-project « À faire » (`CircleDashed`), « En cours » (`CircleDashed` des chantiers, comme une carte), « Livré » (`CircleCheck`) ; feature « À cadrer » (`CircleDashed`), « Cadrée » (`ClipboardList`), « En cours », « Livrée » (`CircleCheck`).
- **Compteurs** : « 2 sur 3 livrées », au singulier pour un total de 1 ; « 1 sur 2 sub-projects livrés » ; « Cadrée, 4 sub-projects à lancer ».
- **Textes** : card « Features », « Lues dans la BRAINSTORM et les specs du dépôt. » ; card « Kanban », « Les cartes de ce projet. » ; « Specs sans feature » ; « Aucune feature », « Rédigez la BRAINSTORM depuis Specs & docs. » ; « Features indisponibles pour le moment. »
- **Cache** : `cacheLife("hours")`, tag `dev-repo:<propriétaire/nom en minuscules>`. Une lecture en échec lève dans la fonction en cache, pour ne jamais y entrer.
- **Filtre d'une liste par projet** : `?projet=<id>`, par `defaultFacetSelections`.
- **Hors périmètre** : écriture dans le dépôt, features par MCP, ordre par défaut de la liste.
- **Données fictives** : `acme/agent-veille`, « Agent de veille », « Alertes », « Tendances ». Dépôt public.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `nextjs/rendering-caching.md`, `nextjs/data-fetching.md`, `nextjs/api-routes.md`, `shadcn-ui/admin.md`, `shadcn-ui/admin-textes.md`, `design/claude-design.md`.

## Review Focus

- **Plus de cent specs dans un dépôt** : une seule requête GitHub, sous 5 s → mesure jouée (Task 1).
- **`agent-os` arrêté puis relancé** : les features reviennent à l'affichage suivant, sans attendre une heure → test (Task 2) et contrôle joué (Task 4).
- **Deux projets lus en même temps** : chacun garde ses features → test (Task 2).
- **Deux features au même slug, MVP et Post-MVP** : les specs vont à la première, jamais comptées deux fois → test (Task 2).
- **Formulaire « Nouvelle session » ouvert sur un projet, puis projet changé** : la feature imposée ne part pas avec l'autre projet → contrôle joué (Task 4).

---

### Task 1 : specs d'un dépôt dans `agent-os`

**Files (`agent-os`):**
- Create: `src/agent_os/domain/repo_specs.py`, `src/agent_os/git/specs.py`, `tests/domain/test_repo_specs.py`, `tests/git/test_specs.py`
- Modify: `src/agent_os/domain/produced_specs.py`, `src/agent_os/wire/repos.py`, `src/agent_os/api/repos.py`, `tests/api/test_repos.py`, `docs/ARCHITECTURE.md`

**Interfaces:**
- Consumes : `GithubInstallation.repo_client`, `github_unavailable`, `require_piloted`, `frontmatter_lines`, `SPECS_DIRECTORY`, `PLANS_DIRECTORY`.
- Produces :
  - `SpecStatus` (`draft`, `approved`, `implemented`, `archived`) ; `RepoSpec(feature_slug: str, subproject: str, slug: str, title: str | None, status: SpecStatus | None, spec_path: str, plan_path: str | None)`, dataclass gelée ; `repo_specs_of(files: Mapping[PurePosixPath, str], plans: frozenset[PurePosixPath]) -> tuple[RepoSpec, ...]`, triées par feature puis numéro ;
  - `read_specs(installation: GithubInstallation, repo: str) -> tuple[RepoSpec, ...]` ;
  - `GET /repos/{owner}/{name}/specs` → `list[RepoSpecOut]`, mêmes champs ; 409 `repo_not_piloted`, 503 GitHub injoignable, liste vide sans dossier.

- [ ] **Step 1 : branche** `feat/specs-d-un-depot` depuis `develop` à jour
- [ ] **Step 2 : tests** : `test_reads_the_status_quoted_or_not` ; `test_an_unknown_or_missing_status_is_empty` ; `test_a_spec_without_frontmatter_is_kept` ; `test_attaches_the_plan_when_it_exists` ; `test_ignores_a_file_that_is_not_a_subproject_spec` ; `test_a_repo_without_specs_directory_gives_none` ; `test_a_truncated_or_binary_blob_is_kept_without_status` ; API : `test_lists_the_specs_of_a_repo`, `test_specs_of_an_unpiloted_repo_are_a_409`, `test_unreachable_github_is_a_503`
- [ ] **Step 3 : constater l'échec** : Run: `uv run pytest tests/domain/test_repo_specs.py tests/git/test_specs.py tests/api/test_repos.py -x -q`. Expected: FAIL.
- [ ] **Step 4 : implémenter** : une requête GraphQL (`async_graphql`) sur `develop:docs/superpowers/specs` (noms et textes) et `develop:docs/superpowers/plans` (noms seuls), réponse parsée par des modèles Pydantic ; titre et chemins partagés avec `produced_specs.py`. Même commande. Expected: PASS ; `just lint`, `just typecheck`, `just test` verts
- [ ] **Step 5 : mesurer** sur le dépôt piloté qui a le plus de specs : durée et taille de la réponse. Au-delà de 5 s ou sur une erreur de GitHub, une requête par lot de dix dossiers, en parallèle
- [ ] **Step 6 : docs** : la route dans `docs/ARCHITECTURE.md` § API, par `architecture-doc`
- [ ] **Step 7 : point de reprise (propriétaire)** : commit et PR vers `develop`, fusionnée dès sa revue

### Task 2 : règles, lecture en cache et rafraîchissement

**Files:**
- Create: `src/lib/dev/features.ts`, `features.test.ts`, `src/server/dev/repo-features.ts`, `repo-features.test.ts`
- Modify: `src/server/agent-os/openapi.json`, `src/server/agent-os/client.ts`, `client.test.ts`, `src/app/api/webhooks/github/route.ts`, `route.test.ts`

**Interfaces:**
- Consumes : Task 1 ; `listFeatures` (10), `readPullRequestEvent` (07).
- Produces :
  - `listRepoSpecs(repo: string): Promise<AgentOsResult<AgentOsRepoSpec[]>>` ;
  - `src/lib/dev/features.ts` : `type SubprojectState = "A_FAIRE" | "EN_COURS" | "LIVRE"`, `type FeatureState = "A_CADRER" | "CADREE" | "EN_COURS" | "LIVREE"`, `type Phase = "MVP" | "POST_MVP" | "SANS_FEATURE"` ; `interface RepoFeature { phase: Phase; number: number | null; title: string; slug: string; specs: readonly { subproject: string; number: string; title: string; delivered: boolean; specPath: string; planPath: string | null }[] }` (`subproject` au format d'une carte, `<feature>/<NN>-<slug>`) ; `repoFeaturesOf(features, specs): RepoFeature[]` ; `featureProgress(feature: RepoFeature, cards: readonly { id; number; status: DevCardStatus; subproject: string | null }[]): { state: FeatureState; done: number; total: number; next: string | null; openCards: number; subprojects: readonly { …; state: SubprojectState; card: { id; number; status } | null }[] }` ; `phaseProgress(features): readonly { phase: Phase; done: number; total: number }[]` ; `currentFeature(features)` ; libellés et glyphes ;
  - `readRepoFeatures(repo: string): Promise<{ kind: "read"; features: readonly RepoFeature[] } | { kind: "unavailable" }>`, `repoFeaturesTag(repo: string): string`.

- [ ] **Step 1 : tests** : `features.test.ts` : `it.each` des deux tableaux de la spec ; `it("does not count an archived spec")` ; `it("keeps a feature whose specs are all archived to frame")` ; `it("sets aside a folder no feature names")` ; `it("gives the specs to the first of two features with the same slug")` ; `it("names the sub-project in progress, then the first to do")` ; `it("names none once delivered")` ; `it("counts each phase apart, the folders without feature in neither")` ; `it("picks the feature in progress before a framed one")`. `repo-features.test.ts` : `it("reads the specs alone without brainstorm")` ; `it("reports an archived or unreachable repository as unavailable")` ; `it("reads again after a failure")` ; `it("keeps two repositories apart")`. `route.test.ts` : `it("refreshes the features of the repository at a merge, card or not")` ; `it("refreshes nothing for a pull request closed without merge")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev/features.test.ts src/server/dev/repo-features.test.ts src/app/api/webhooks`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : `just agent-os-contract` sur la branche d'`agent-os` ; la BRAINSTORM et les specs lues en parallèle dans une même fonction en cache ; `revalidateTag(tag, { expire: 0 })` dans la route, le premier affichage après le merge devant être à jour (`max` servirait encore l'ancien).
- [ ] **Step 4 : constater le succès** : même commande puis `just vitest src/server/agent-os`. Expected: PASS.

### Task 3 : faits et features sur la page d'un projet

**Files:**
- Create: `src/components/features/admin/dev/projects/ProjectFacts.tsx`, `FeaturesCard.tsx`, `feature-columns.tsx`, `feature-detail.tsx`, `PhaseRings.tsx`
- Modify: `src/app/admin/(protected)/dev/projets/[id]/page.tsx`, `[id]/loading.tsx`, `src/server/queries/dev-projects.ts`, `src/server/queries/dev-audits.ts`

**Interfaces:**
- Consumes : Task 2 ; `openFindings` (08), `FactGrid`, `FactCard`, `StackedValue`, `CardHeading`, `CardTable`, `ListToolbar`, `FacetFilter`, `useFacetedSearch`, `useRowDetail`, `RelatedLinksList`, `ProgressCircle`, `githubFileUrl`.
- Produces :
  - `findProjectActivity(id: DevProjectId): Promise<{ cards: readonly DevCardRow[]; waitingRuns: number; activeRuns: number; lastAudit: { at: Date; status: DevRunStatus } | null; openFindings: number; auditCount: number; sessionCount: number }>` ;
  - `PhaseRings({ phases })` : un anneau par phase, MVP puis Post-MVP, infobulle « MVP : 2 sur 3 livrées » ;
  - `FeaturesCard({ project, features, onSplit }: { project: { id; name; repo: string }; features: readonly (RepoFeature & { progress })[] | null; onSplit: (feature: string | null) => void })`, `null` valant indisponible.

- [ ] **Step 1 : faits** : passés à `DevProjectEditor` par `children` ; quatre cartes de la spec, valeur absente rendue par `EmptyValue` ; la page lit la base, puis les features sous leur propre `<Suspense>` : le journal et le Kanban n'attendent pas GitHub.
- [ ] **Step 2 : card Features** : groupes par phase avec leur compteur en méta, tri En cours, Cadrée, À cadrer, Livrée puis numéro ; colonnes Feature, État (128), Sub-projects (112), Prochain sub-project (296), Cartes (80) ; facette État, recherche sur le titre.
- [ ] **Step 3 : détail** : Liens (BRAINSTORM, dossier des specs), Sub-projects (« 1 sur 2 ») ; « Découper » sur une feature « À cadrer ».
- [ ] **Step 4 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; contre le faux `agent-os` : dépôt complet, sans BRAINSTORM, hors format, archivé, serveur arrêté puis relancé ; comparaison à la maquette à 1280 et 390 px.

### Task 4 : Kanban du projet, formulaires et liens

**Files:**
- Create: `src/components/features/admin/dev/projects/ProjectCardsCard.tsx`
- Modify: `src/app/admin/(protected)/dev/projets/[id]/page.tsx`, `DevProjectLinksCard.tsx`, `src/components/features/admin/dev/cards/DevCardsBoard.tsx`, `DevCardFormDialog.tsx`, `src/components/features/admin/dev/specs/NewSpecSessionDialog.tsx`, `SpecSessionsTable.tsx`, `src/components/features/admin/dev/audits/AuditsTable.tsx`, `src/app/admin/(protected)/dev/specs/page.tsx`, `src/app/admin/(protected)/dev/audits/page.tsx`, `src/lib/admin/routes.ts`

**Interfaces:**
- Produces :
  - `DevCardsBoard` accepte `project: { id: DevProjectId; name: string } | null` : non nul, ni facette Projet ni nom du projet sur les cartes, hauteur du contenu et non de l'écran ;
  - `DevCardFormDialog` accepte `defaultProjectId: DevProjectId | null` ;
  - `preset` de `NewSpecSessionDialog` devient `{ kind: "quick_spec"; projectId; title; instructions; cardId } | { kind: "split"; projectId: DevProjectId; feature: string | null } | null`, l'appel du 10 suit ;
  - `devSpecSessionsPath(projectId?: DevProjectId): Route`, `devAuditsPath(projectId?: DevProjectId): Route`.

- [ ] **Step 1 : card Kanban** : barre et bascule de `WorkstreamsCard` ; table Carte, Type, Priorité, Statut, PR ; board à cinq colonnes, `PeriodSelect` compris ; fiche et actions du 04 par `useDevCardDetail`. Sans carte : « Un découpage de feature en pose une par sub-project. »
- [ ] **Step 2 : formulaires** : « Nouvelle carte » avec le projet choisi ; « Découper une feature » sur la première « À cadrer », la page de la session s'ouvrant après le lancement.
- [ ] **Step 3 : liens** : « Specs & docs » (« 3 sessions ») et « Audits » (« 2 audits · 5 constats ouverts ») dans les fiches rattachées d'un projet avec dépôt ; un `projet` inconnu dans l'adresse est ignoré.
- [ ] **Step 4 : vérifier** : Run: `just typecheck` puis `just vitest src/components/features/admin src/server/actions`. Expected: aucune erreur, PASS ; carte créée, déplacée puis ouverte depuis la page, journal en cours de saisie conservé ; découpage lancé, projet changé dans le formulaire ; projet sans dépôt ; Kanban général inchangé, captures comparées à 1280 et 390 px.

### Task 5 : liste des projets

**Files:**
- Modify: `src/components/features/admin/dev/projects/DevProjectsTable.tsx`, `dev-project-table-widths.ts`, `src/app/admin/(protected)/dev/projets/page.tsx`, `src/server/queries/dev-projects.ts`

- [ ] **Step 1 : colonnes** : Features (104, à droite, triable par part livrée), En cours (208, `StackedCell`), puis Cartes (80, à droite, cartes ouvertes) avant Actions ; lectures des dépôts en parallèle, un échec ne vide que sa ligne.
- [ ] **Step 2 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; neuf projets contre le faux `agent-os`, dont un en erreur, un sans dépôt et un lent ; comparaison à la maquette à 1280 et 390 px.

### Task 6 : docs, recette et release

**Files:**
- Modify: `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/VERSIONS.md`, `.claude/rules/nextjs/rendering-caching.md`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`

- [ ] **Step 1 : docs** : ARCHITECTURE (skill `architecture-doc`) : features lues dans le dépôt, cache et rafraîchissement au merge ; DESIGN (skill `design-doc`) : anneaux par phase, glyphes d'état d'une feature et d'un sub-project ; rule de cache (skill `rules-doc`) : un Route Handler passe par `{ expire: 0 }` quand le premier affichage suivant doit être à jour, `max` sinon.
- [ ] **Step 2 : recette** (skill `verify-creator`) : parcours des Tasks 3 à 5 contre le faux `agent-os`, merge par `_github-event.mjs` (07), dans « Flux par zone ».
- [ ] **Step 3 : release d'`agent-os` (propriétaire)**, avant celle de l'app : PR `develop` vers `main` titrée `feat:`, PR release-please (tag), Deploy lancé à la main sans run en cours.
- [ ] **Step 4 : contrat sur le tag** : `just agent-os-contract` sur ce tag, diff vide contre la copie de la Task 2, ligne agent-os de `docs/VERSIONS.md` par `versions-doc`.
