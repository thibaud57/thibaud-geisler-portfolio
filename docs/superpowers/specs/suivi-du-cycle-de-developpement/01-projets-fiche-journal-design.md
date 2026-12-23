---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "projets-fiche-journal"
goal: "Tenir dans l'espace admin une fiche par projet de développement du propriétaire (nom, description, statut, dépôt, projets publics) avec son journal privé, depuis le groupe Dev du menu et par les outils MCP d'un nouveau domaine dev."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: []
date: "2026-12-22"
---

# Projets de développement : fiche et journal

## Scope

Dans `agent-os` : la route qui liste les dépôts de sa GitHub App. Dans ce dépôt, ajoute l'entité « projet » du groupe Dev : son modèle dans un nouveau schéma PostgreSQL `dev_tracking`, la liste, la page d'un projet, éditée sur place (journal, champs, fiches rattachées), sa création, sa suppression, l'entrée « Projets » du menu avec les projets actifs et le domaine MCP `dev` (entité `dev-project`). Exclus : les features lues dans le dépôt, les cartes et les faits chiffrés de la page (sub-project `projet-suivi-features`), la reprise de la base Notion (`reprise-gel-notion-projets`), des notes datées, le contexte de l'assistant et les liens du fil d'un run (`agent-os` n'ouvre que les domaines `crm` et `missions` à ses sessions), tout dépôt de client.

### État livré

À la fin de ce sub-project, on peut :
- sur une base semée par `just db-seed`, ouvrir « Projets » en tête du groupe Dev et voir deux projets fictifs, l'actif d'abord ;
- créer « Agent de veille » (Conception, dépôt `acme/agent-veille`, deux projets publics), écrire son bilan sous les trois titres du gabarit puis relire le tout sur sa page ;
- le passer en « Actif » et le voir apparaître dans le sous-menu ;
- par `dev_update` avec `detailsSection`, remplir la seule section « Ressenti » et la relire sur la page ;
- supprimer le projet, dont les projets publics restent.

## Dependencies

Aucune : ce sub-project est autoporté.

## Références de design

- **Maquette** : liste `isDevProjects`, page `isDevProject` (en-tête, card Journal, card Fiches rattachées), création `isDevProjectForm`, confirmation `delete-devproject`, sous-menu du groupe Dev
- **Design system** : `DataTable`, `TitleCell`, `Badge`, `Breadcrumb`, `AdminPageShell`, `Card`, `RelatedLinksList`, `EmptyState`, `EmptyNote`, `Select`, `Input`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`

## Files touched

**`agent-os`**
- **À modifier** : `src/agent_os/git/piloted.py` (dépôts de l'App, archivés compris), `src/agent_os/wire/repos.py` (`RepoOut`), `src/agent_os/api/repos.py` (`GET /repos`)
- **À modifier** : `tests/git/test_piloted.py`, `tests/api/test_repos.py`, `tests/api/test_auth.py` (503 documenté)
- **À modifier** : `docs/ARCHITECTURE.md` (route)

**Données et domaine**
- **À modifier** : `prisma/schema.prisma` (schéma `dev_tracking` du `datasource`, enum `DevProjectStatus`, modèles `DevProject` et `DevProjectPublicProject`, relation `devProjectLink` de `Project`)
- **À créer** : `prisma/migrations/<horodatage>_dev_projects/migration.sql` (généré par `prisma migrate dev`)
- **À modifier** : `prisma/seed.ts` (deux projets fictifs, un « Actif » lié au projet personnel du seed, un « Conception » sans dépôt)
- **À créer** : `src/lib/dev/dev-projects.ts` (libellés, glyphes de statut, ordre de la liste, adresses GitHub), `src/lib/dev/details-template.ts` (gabarit du bilan, chargé aussi par le seed)
- **À créer** : `src/lib/schemas/dev-project.ts` (saisie du formulaire)
- **À modifier** : `src/lib/ids.ts` (`devProjectIdSchema`, `DevProjectId`)
- **À créer** : `src/server/dev/dev-projects.ts` (création, modification, remplacement d'une section, suppression), `src/server/dev/repos.ts` (dépôts de la GitHub App, dépôt choisi ramené à son nom exact)
- **À modifier** : `src/server/agent-os/openapi.json` (contrat resynchronisé), `src/server/agent-os/client.ts`, `src/server/agent-os/client.test.ts` (`listRepos`)
- **À modifier** : `src/server/record-version.ts` (`DevProject` parmi les tables verrouillables)
- **À créer** : `src/server/queries/dev-projects.ts` (liste, fiche, projets actifs du menu, projets publics proposés, lectures de l'outil), `src/server/queries/public-project-link.ts` (projet public lié, partagé avec l'Historique)
- **À créer** : `src/server/actions/dev-projects.ts`, `src/server/actions/dev-projects.types.ts`

**Composants partagés**, rendu des écrans existants inchangé
- **À créer** : `src/lib/admin/journal.ts` (`JournalState`, `journalState`, `JOURNAL_WRITTEN_BADGE`, sortis de `src/lib/crm/engagements.ts`), `src/lib/admin/journal.test.ts` (leurs cas, sortis de `engagements.test.ts`)
- **À créer** : `src/components/features/admin/display/RecordPageHeader.tsx` (`RecordHeading` : vignette, `h1`, badges, sous-titre ; `RecordPageHeader` : le même avec des actions)
- **À créer** : `src/components/features/admin/display/GlyphTile.tsx` (vignette à glyphe, aux tailles et bordures de `CompanyLogoTile`)
- **À modifier** : `src/components/features/admin/display/CompanyLogoTile.tsx` (tailles partagées avec `GlyphTile`), `src/components/features/admin/display/CompanyPageHeader.tsx` (`CompanyHeading` et `CompanyPageHeader` les composent)
- **À modifier** : `src/lib/admin/related-links.ts`, `src/components/features/admin/detail/RelatedLinkRow.tsx` (lien externe, ouvert dans un nouvel onglet)
- **À modifier** : `src/lib/crm/engagements.ts`, `src/lib/crm/engagements.test.ts`, `src/components/features/admin/engagements/EngagementsTable.tsx`, `src/server/queries/engagements.ts` (imports de `journal.ts` et de `public-project-link.ts`)
- **À créer** : `src/components/features/admin/display/tile-sizes.ts` (tailles de vignette lisibles côté serveur)
- **À modifier** : `src/components/features/admin/display/record-links.tsx` (pile de liens d'une cellule, commune à l'Historique), `src/components/features/admin/form/FormPage.tsx`, `OptionSelect.tsx`, `SingleSelectCombobox.tsx`, `MultiSelectCombobox.tsx` (champs reliés au formulaire par `form`), `ReadOnlyField.tsx` (aide)
- **À modifier** : `src/components/features/admin/form/RecordFormShell.tsx`, `src/hooks/use-save-feedback.ts` (page rouverte à neuf après un enregistrement, retour annoncé une seule fois), `src/components/features/admin/interviews/InterviewForm.tsx` (page de retour remise à neuf avec le formulaire)

**Écrans**
- **À modifier** : `src/lib/admin/routes.ts` (`ADMIN_DEV_PROJECTS_PATH`, `ADMIN_DEV_PROJECT_NEW_PATH`, `devProjectPagePath`), `src/lib/admin/toasts.ts` (`DEV_PROJECT_GONE_TOAST`)
- **À modifier** : `src/config/admin-nav-items.ts` (entrée « Projets » du groupe Dev, sous-entrées des projets actifs), `src/components/layout/admin/AdminSidebar.tsx`, `src/components/layout/admin/AdminNavLink.tsx` (sous-entrées à clé par adresse, deux projets pouvant porter le même nom), `src/components/layout/admin/AdminNavSubLink.tsx` (libellé long tronqué), `src/app/admin/(protected)/layout.tsx` (lecture des projets actifs)
- **À créer** : `src/app/admin/(protected)/dev/projets/page.tsx`, `loading.tsx`, `nouveau/page.tsx`, `nouveau/loading.tsx`, `[id]/page.tsx`, `[id]/loading.tsx`
- **À créer** : `src/components/features/admin/dev/projects/DevProjectsViewPage.tsx`, `DevProjectsTable.tsx`, `dev-project-table-widths.ts`, `DevProjectEditor.tsx`, `NewDevProjectForm.tsx`, `DevProjectFields.tsx`, `DevProjectLinksCard.tsx`, `DeleteDevProjectDialog.tsx`

**Outils MCP**
- **À modifier** : `src/lib/mcp-domains.ts` (`dev`, libellé « Dev »), `src/app/api/mcp/[domain]/route.ts` (handler du domaine), `src/server/mcp/server.ts`, `src/lib/agent-jobs/tool-labels.ts` (« le suivi de développement »), `src/components/features/admin/agents/tool-icons.ts` (`Columns3`)
- **À créer** : `src/server/mcp/dev/domain.ts`, `src/server/mcp/dev/registry.ts`, `src/server/mcp/dev/entities/dev-project.ts`, `src/server/mcp/dev/delete-refusals.ts`, `src/server/mcp/dev/tools-list.snapshot.json`

**Tests et recette**
- **À modifier** : `src/testing/prisma.ts` (fabrique `seedDevProject`), `src/testing/test-tables.ts` (`DevProject`, `DevProjectPublicProject`)
- **À créer** : `src/lib/dev/dev-projects.test.ts`, `src/lib/schemas/dev-project.test.ts`, `src/server/dev/dev-projects.integration.test.ts`, `src/server/actions/dev-projects.test.ts`, `src/server/mcp/dev/tools.integration.test.ts`
- **À modifier** : `src/config/admin-nav-items.test.ts`, `src/lib/admin/page-title.test.ts`, `src/lib/mcp-domains.test.ts`
- **À créer** : `.claude/skills/verify/scripts/projets-dev.mjs`, `.claude/skills/verify/scripts/_agent-os.mjs` (faux `agent-os`, commun aux sub-projects suivants) ; **à modifier** : `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/SKILL.md`

**Docs**
- **À modifier** : `docs/ARCHITECTURE.md` (schéma `dev_tracking`, propriété du portfolio), `docs/VERSIONS.md`, `.claude/rules/prisma/schema-migrations.md` (liste des schémas du `datasource`)
- **À modifier** : `docs/DESIGN.md` (glyphes du statut d'un projet, `RecordPageHeader`, `GlyphTile`, lien externe d'une fiche rattachée), `.claude/rules/shadcn-ui/admin.md` (sous-menu : « Tous » en tête quand les autres sous-entrées sont des fiches)
- **À modifier** : `docs/PRODUCTION.md` (domaine `dev` dans les smoke tests et dans la rotation des clés d'API)

## Architecture approach

- **`GET /repos` d'`agent-os`** : dépôts de l'installation de la GitHub App, nom exact et archivé ou non, triés par nom, sans ses deux dépôts de configuration. La règle de lancement ne change pas : un dépôt archivé se suit, il ne se pilote pas
- **Contrat et déploiement**, comme pour les jobs de mission (`domaine-freelance-missions/09`) : PR d'`agent-os` d'abord, ce dépôt se développe sur le contrat de sa branche (`just agent-os-contract`), la copie se refait sur le tag de sa release et `agent-os` se déploie avant l'app
- **Schéma** (`.claude/rules/prisma/schema-migrations.md`, ADR-018) : `dev_tracking`, propriété du portfolio, à côté de `dev` qui appartient à `agent-os` et que Prisma ne déclare pas. Il recevra les cartes, sessions et audits des sub-projects suivants
- **Modèle** (`.claude/rules/prisma/data-modeling.md`) :
  - `DevProject` : `name`, `description`, `status` (`CONCEPTION` par défaut, `ACTIF`, `EN_PAUSE`, `ARCHIVE`), `repo` (`propriétaire/nom`, facultatif, unique), `details` (bilan markdown, facultatif), horodatages, index sur `status`
  - `DevProjectPublicProject` : lien vers un projet du portfolio, `projectId` en clé primaire (un projet public n'a qu'un projet de développement), `devProjectId` indexé, `onDelete: Cascade` des deux côtés. Une table à part et non une colonne de `Project` : écrire le lien changerait `Project.updatedAt`, donc la date du `sitemap.xml` et la version du formulaire du projet public
- **Saisie** (`.claude/rules/zod/schemas.md`) : `name` obligatoire, 60 caractères au plus (il s'affiche dans le menu) ; `description` obligatoire, une ligne de 160 caractères au plus ; `repo` vidé en `null`, l'option « Aucun dépôt » du combobox comprise (il envoie sa sentinelle, pas une chaîne vide) ; `publicProjectIds` sans doublon
- **Écritures** (`src/server/dev/dev-projects.ts`, `DomainResult`, `.claude/rules/prisma/locking.md`) : transaction qui verrouille la ligne, contrôle de version du formulaire (`checkRowVersion`), liens remplacés en bloc. Toute modification écrit la ligne du projet, liens seuls compris, pour que sa version change. Un dépôt nouveau ou changé doit figurer dans la liste de la GitHub App, comparée sans la casse. Il s'enregistre sous son nom exact ; un dépôt inchangé ne la relit pas. Refus : `not_found`, `stale`, `repo_not_in_app`, `repos_unavailable`, `repo_taken`, `public_project_not_found`, `public_project_client` (projet public de type `CLIENT`), `public_project_taken` (déjà rattaché à un autre projet)
- **Bilan** : champ `details` à gabarit, même mécanisme que le journal d'une expérience (`resolveDetailsSection`, `DetailsCard`). Titres « 🛠️ Technique », « 💬 Ressenti », « 🎙️ Pitch ». Un projet naît avec le gabarit ; un bilan vidé est stocké nul et rouvre sur lui. État « Rempli » par `journalState`
- **Écrans** (`.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/server-actions-security.md`) : chaque page et chaque action gardées par `getCurrentUser()`. Les écrans du groupe Dev vivent sous `/admin/dev/` : `/admin/projets` est déjà la liste des projets publics
  - **Liste** (`DataTable`, une seule vue) : Projet (`TitleCell`, `GlyphTile` GitHub ou `folder-kanban` sans dépôt, description en sous-titre), Statut, Projets publics (un `RecordLink` par projet, l'un sous l'autre, vers sa vue détail), Journal (badge « Rempli »), Actions (modifier, supprimer). Tri par défaut : statut (Actif, Conception, En pause, Archivé) puis nom ; tri sur le nom, facette Statut, recherche sur le nom, la description et le dépôt. Le clic d'une ligne ouvre la page. Largeurs en multiples de 8
  - **Page**, éditée sur place comme la fiche d'une expérience (`EngagementEditor`) : fil d'Ariane « Projets > nom » ; barre collante `FormBar` avec le titre (vignette 48 px, nom, badge de statut, description), « Annuler » et « Enregistrer », qui ramènent tous deux à la liste ; puis deux colonnes (`FormColumns`) :
    - **Journal** à gauche (`DetailsCard`), seul dans la balise du formulaire ;
    - à droite, card **Projet** sur deux colonnes, reliée au formulaire par `form` : Nom, Statut (`EnumSelectItems`), Description en pleine largeur, Dépôt (`SingleSelectCombobox` : « Aucun dépôt », puis les dépôts de la GitHub App sans projet et celui du projet, « archivé » en second texte), Projets publics (`MultiSelectCombobox`, projets de type `PERSONAL` libres, plus ceux déjà liés à celui-ci quel que soit leur type) ;
    - **Fiches rattachées** dessous (`RelatedLinksCard`) : chaque projet public avec son statut de publication, puis, avec un dépôt, le dépôt et son dossier `docs` sur GitHub (`/tree/HEAD/docs`, la branche par défaut variant d'un dépôt à l'autre)
  - **Création** (`FormPage`) : les mêmes cards Journal et Projet, sans fiches rattachées
  - **Liste des dépôts indisponible** : le dépôt se lit sans se changer (`ReadOnlyField`) et ne part pas avec le formulaire. Un dépôt absent reste inchangé. Les projets publics, eux, se lisent toujours : une sélection vide n'envoie rien et retire tous les liens
  - **Suppression** : `ConfirmDeleteDialog` depuis la liste, « Son journal est supprimé avec lui. »
- **Menu** : « Projets » en tête du groupe Dev. Sous-entrées « Tous » puis un projet par projet actif, par nom, lues par le layout comme les clients actifs du groupe « Suivi mission » ; libellé sur une ligne, tronqué. Une écriture revalide le layout (`revalidateAdminPages`)
- **Libellés** (« un même mot pour une même donnée ») : `DEV_PROJECT_FIELD_LABELS` sert la liste, la page et le formulaire
- **MCP** (`.claude/rules/modelcontextprotocol-server/tools.md`, `input-schema.md`, ADR-025) : domaine `dev`, entité `dev-project` sur le socle commun (`defineEntity`, `updateSchemaOf`, `writeRecord`, `deleteRecord`), distincte de l'entité `project` du domaine `portfolio`, ce que disent les descriptions. `search` (nom, dépôt), `fetch` (champs, bilan, projets publics), `query` (filtre `status`, ordre de la liste), `create`, `update` (`fields`, dont `publicProjectIds` qui remplace la liste, ou `detailsSection`), `delete` nommé par le nom exact. Aucun dépôt de fichier : pas de `dev_upload`
- **Suppression par un agent** : refusée tant que le journal est rempli, seul le propriétaire supprime alors, depuis l'admin. Même règle que le journal d'une expérience
- **Journal lisible par les agents** : toute clé portant `dev` lit et écrit le journal, comme une clé `crm` celui d'une expérience. Aucune donnée d'un tiers n'y est attendue

## Acceptance criteria

### Scénario 1 : créer un projet
**GIVEN** deux projets publics fictifs de type Perso, aucun projet de développement
**WHEN** le propriétaire ouvre « Nouveau projet », saisit « Agent de veille », une description, le dépôt `acme/agent-veille`, choisit les deux projets publics, écrit sous « Ressenti » et enregistre
**THEN** la liste montre le projet, « Conception », avec le badge « Rempli »
**AND** sa page s'ouvre sur son nom en `h1`, son bilan dans l'éditeur, ses champs à droite. « Fiches rattachées » liste les deux projets publics, le dépôt et ses docs, ces deux derniers dans un nouvel onglet

### Scénario 2 : projet actif dans le menu
**GIVEN** le projet « Agent de veille » en Conception, absent du sous-menu
**WHEN** le propriétaire le passe en « Actif »
**THEN** le sous-menu de « Projets » montre « Tous » puis « Agent de veille », qui ouvre sa page
**AND** le projet passe en tête de la liste

### Scénario 3 : dépôt déjà suivi
**GIVEN** un projet rattaché au dépôt `acme/agent-veille`
**WHEN** le propriétaire ouvre « Nouveau projet »
**THEN** ce dépôt n'est pas proposé, les autres dépôts de la GitHub App le sont
**AND** une soumission qui l'envoie quand même garde la saisie, affiche « Ce dépôt a déjà un projet » sous le champ et n'écrit rien

### Scénario 4 : `agent-os` injoignable
**GIVEN** un projet rattaché à `acme/agent-veille` et `agent-os` arrêté
**WHEN** le propriétaire ouvre sa page, change la description et enregistre
**THEN** le champ Dépôt se lit sans se changer, avec « Liste des dépôts indisponible pour le moment. »
**AND** la description est enregistrée, le dépôt inchangé

### Scénario 5 : projet public déjà pris
**GIVEN** un projet public rattaché à « Agent de veille »
**WHEN** le propriétaire ouvre la page d'un autre projet
**THEN** ce projet public n'est pas proposé
**AND** une soumission qui l'envoie quand même est refusée sous le champ Projets publics

### Scénario 6 : formulaire dépassé
**GIVEN** la page du projet ouverte, puis une écriture du même projet par `dev_update`
**WHEN** le propriétaire enregistre sans recharger
**THEN** l'enregistrement est refusé par « La fiche a changé depuis son ouverture : rechargez la page »

### Scénario 7 : supprimer un projet
**GIVEN** le projet « Agent de veille », son bilan et ses deux projets publics
**WHEN** le propriétaire confirme sa suppression depuis la liste
**THEN** le projet quitte la liste et le menu
**AND** les deux projets publics restent, publiés et inchangés, leur `updatedAt` compris

### Scénario 8 : écrire par les outils
**GIVEN** une clé du domaine `dev`
**WHEN** un agent appelle `dev_create` (nom, description), puis `dev_update` avec `detailsSection` « Ressenti »
**THEN** `dev_fetch` rend un bilan dont seule la section « Ressenti » est remplie. La page montre le même
**AND** une clé sans le domaine `dev` reçoit un refus sur `/api/mcp/dev`

### Scénario 9 : suppression par un agent
**GIVEN** un projet au journal rempli et un autre au gabarit seul
**WHEN** un agent appelle `dev_delete` sur chacun, avec le nom exact
**THEN** le premier est refusé en renvoyant au propriétaire, le second supprimé

## Tests à écrire

### Unit
- `src/lib/dev/dev-projects.test.ts` : la liste range par statut (Actif, Conception, En pause, Archivé) puis par nom
- `src/lib/schemas/dev-project.test.ts` : un projet public en double est refusé, l'option « Aucun dépôt » se lit comme aucun dépôt
- `src/config/admin-nav-items.test.ts` : « Projets » du groupe Dev liste « Tous » puis les projets actifs ; sans projet actif, « Tous » seul
- `src/lib/admin/page-title.test.ts` : la liste et la page d'un projet de Dev rendent « Projets »
- `src/server/actions/dev-projects.test.ts` :
  - `repo_taken` et `public_project_taken` rendent l'erreur de leur champ sans perdre la saisie
  - un formulaire sans projet public retire tous les liens

### Integration
- `agent-os` (pytest) :
  - `tests/git/test_piloted.py` : un dépôt archivé est listé sans être piloté, les dépôts de configuration n'y sont pas
  - `tests/api/test_repos.py` : la route rend les dépôts triés, 401 sans token de service, 503 quand GitHub ne répond pas
  - `tests/api/test_auth.py` : le 503 de la route est documenté au contrat
- `src/server/dev/dev-projects.integration.test.ts` :
  - crée un projet au gabarit et ses liens
  - refuse un dépôt absent de la GitHub App, enregistre un dépôt sous son nom exact quelle que soit la casse reçue
  - garde le dépôt inchangé sans lire `agent-os`
  - refuse un dépôt déjà pris, un projet public d'un autre projet, un projet public de type `CLIENT`
  - remplace les liens et change la version, même sans autre champ modifié
  - refuse une version périmée
  - remplir une section d'un bilan nul repart du gabarit
  - supprimer le projet laisse ses projets publics et leur `updatedAt`
- `src/server/mcp/dev/tools.integration.test.ts` :
  - `dev_create` puis `dev_fetch` rendent la fiche, `detailsSection` ne change que sa section
  - `dev_delete` refuse un journal rempli, supprime un journal au gabarit
  - la liste des outils correspond au snapshot, sans `dev_upload`

## Edge cases

- **Projet sans dépôt** : vignette `folder-kanban`, pas de lien GitHub ; sans projet public non plus, « Aucune fiche rattachée. »
- **Dépôt sans dossier `docs`** : le lien mène à la page 404 de GitHub, l'app ne lit pas le dépôt dans ce sub-project
- **Projet public supprimé, ou passé en type Client** : supprimé, son lien part avec lui ; passé en Client, le lien reste, la page le montre par son titre et l'enregistrement est refusé sous le champ tant qu'il n'est pas retiré
- **Dépôt retiré de la GitHub App** : le projet le garde et reste modifiable, la liste ne le propose plus à un autre
- **Projet actif renommé** : le menu suit à la même navigation
- **Identifiant inconnu** : la page rend « introuvable »
- **Page quittée sans enregistrer** : la saisie est encore là au retour, comme sur la fiche d'une expérience. Après un enregistrement, la page rouvre à neuf

## Architectural decisions

### Décision : où vit la donnée

**Options envisagées :**
- **A. Nouveau schéma `dev_tracking`** : un domaine, un propriétaire, jointures permises avec `public`
- **B. Schéma `dev`** : le nom attendu, mais il appartient à `agent-os`, qui le migre par Alembic
- **C. Schéma `public`** : rien à créer, mais un journal privé rangé avec les modèles de la vitrine

**Choix : A**

**Rationale :**
- ADR-018 pose un seul propriétaire par schéma et Prisma ne touche pas à `dev`
- Le chatbot public lira `public` : le journal n'a pas à s'y trouver

### Décision : suppression d'un projet qui a des cartes

**Options envisagées :**
- **A. Refusée, l'archivage à la place** : règle du reste de l'app pour une fiche encore utilisée
- **B. Cascade** : l'historique du travail part avec le projet
- **C. Cartes gardées sans projet**, comme la maquette : un groupe « Sans projet » dans chaque liste

**Choix : A** (décision du propriétaire du 2026-12-22)

**Rationale :**
- Une carte appartient à un projet et les listes de Dev sont groupées par projet
- Le statut « Archivé » dit déjà ce que veut une suppression
- Chaque sub-project qui rattache une entité au projet (cartes, sessions, audits) livre son refus ; ici aucun projet n'en a

### Décision : journal, champ ou fiche

**Options envisagées :**
- **A. Champ `details` du projet** : une fiche, un formulaire, une version
- **B. Table à part, avec notes datées**, comme le journal d'une expérience : une entité et une carte de plus

**Choix : A** (décisions du propriétaire du 2026-12-22)

**Rationale :**
- L'opportunité préexiste au journal d'une expérience, un projet non : rien à séparer
- Les cartes et les PR datent déjà le travail

### Décision : page d'un projet

**Options envisagées :**
- **A. Une page éditée sur place**, comme la fiche d'une expérience : tout se lit et se change au même endroit
- **B. Page en lecture et formulaire à part** : ce serait la seule fiche de l'app à avoir les deux

**Choix : A** (décision du propriétaire du 2026-12-22)

**Rationale :**
- Un seul modèle pour les deux fiches à journal
- Une page de moins à écrire et à tenir

### Décision : source des dépôts

**Options envisagées :**
- **A. Dépôts de la GitHub App d'`agent-os`** : une seule liste, réglée sur GitHub, la même pour suivre et pour piloter ; `agent-os` doit l'exposer d'abord
- **B. Texte libre** : rien à attendre, mais un dépôt hors de l'App y passe et ses cartes ne pourront lancer aucun run
- **C. GitHub App propre au portfolio** : une seconde clé et une seconde installation à tenir pour la même liste

**Choix : A** (décision du propriétaire du 2026-12-22)

**Rationale :**
- Le propriétaire choisit ce qu'il suit en un seul endroit, l'installation de l'App
- Le statut du projet dit, plutôt que sa présence dans l'App, s'il est actif ou dormant
