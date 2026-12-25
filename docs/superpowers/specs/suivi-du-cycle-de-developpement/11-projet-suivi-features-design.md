---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "projet-suivi-features"
goal: "Montrer sur la page d'un projet où en sont ses features, lues dans son dépôt, avec ses cartes et son dernier audit, puis résumer cette avancée dans la liste des projets."
status: "implemented"
complexity: "L"
tdd_scope: "full"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-projets-fiche-journal-design.md", "02-cartes-donnees-mcp-design.md", "03-ecran-kanban-design.md", "04-runs-de-carte-design.md", "06-webhook-pull-request-design.md", "07-audits-depots-design.md", "09-createur-specs-lancement-design.md", "10-createur-specs-session-design.md"]
date: "2026-12-22"
---

# Suivi des features d'un projet

## Scope

Dans `agent-os` : la route qui liste les specs d'un dépôt avec leur statut. Dans ce dépôt : les features d'un projet et leur avancement, le Kanban du projet, les quatre faits en tête de sa page, « Découper une feature » et « Nouvelle carte » déjà remplies, les liens vers ses sessions et ses audits, puis les colonnes Features, En cours et Cartes de la liste. Exclus : toute saisie d'une feature ou d'un statut dans l'app, qui se lisent dans le dépôt ; toute écriture vers le dépôt ; un outil MCP qui rendrait les features.

### État livré

À la fin de ce sub-project, on peut : ouvrir « Agent de veille », voir son MVP à « 2 sur 3 livrées », ouvrir la feature « Alertes » avec ses sub-projects, leurs specs et leurs cartes, lancer son découpage sans rien ressaisir, puis retrouver la même avancée en deux anneaux dans la liste des projets.

## Dependencies

- `01-projets-fiche-journal-design.md` (statut: approved) : liste et page d'un projet, dépôt, fiches rattachées
- `02-cartes-donnees-mcp-design.md` (statut: approved) : cartes, leur statut et leur référence
- `03-ecran-kanban-design.md` (statut: approved) : board, fiche et formulaire d'une carte
- `04-runs-de-carte-design.md` (statut: approved) : état du run d'une carte
- `06-webhook-pull-request-design.md` (statut: approved) : merge d'une pull request
- `07-audits-depots-design.md` (statut: approved) : dernier audit, constats ouverts
- `09-createur-specs-lancement-design.md` (statut: approved) : formulaire « Nouvelle session »
- `10-createur-specs-session-design.md` (statut: approved) : page d'une session, lien vers une spec

## Références de design

- **Maquette** : liste `isDevProjects` (colonnes Features, En cours, Cartes), page `isDevProject` (faits, cards Features et Kanban, fiches rattachées), détail d'une feature (`featureDetail`)
- **Design system** : `DataTable`, `FactCard`, `StackedValue`, `ProgressCircle`, `CardTable`, `ListToolbar`, `Kanban`, `DetailDialog`, `RelatedLinksList`, `EmptyState`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`

## Files touched

**`agent-os`**
- **À créer** : `src/agent_os/domain/repo_specs.py` (statut, titre et chemins d'une spec), `src/agent_os/git/specs.py` (lecture du dossier de specs sur `develop`)
- **À modifier** : `src/agent_os/domain/produced_specs.py` (lecture d'une spec rendue publique), `src/agent_os/git/installation.py` (erreurs GraphQL), `src/agent_os/wire/repos.py` (`RepoSpecOut`), `src/agent_os/api/repos.py` (`GET /repos/{owner}/{name}/specs`)
- **À créer** : `tests/domain/test_repo_specs.py`, `tests/git/test_specs.py` ; **à modifier** : `tests/api/test_repos.py`, `tests/api/test_auth.py` (409 et 503 documentés), `tests/git/test_installation.py`, `tests/helpers/github.py` (`POST /graphql`)
- **À modifier** : `docs/ARCHITECTURE.md` (route), `docs/knowledges/githubkit.md`, `.claude/rules/githubkit/errors.md` (GraphQL)

**Lecture et règles**
- **À modifier** : `src/server/agent-os/openapi.json` (contrat resynchronisé), `src/server/agent-os/client.ts`, `client.test.ts` (`listRepoSpecs`)
- **À créer** : `src/lib/dev/features.ts`, `features.test.ts` (état d'une feature et d'un sub-project, phases, comptes, prochain sub-project)
- **À créer** : `src/server/dev/repo-features.ts`, `repo-features.test.ts` (lecture en cache)
- **À modifier** : `src/app/api/webhooks/github/route.ts`, `route.test.ts` (un merge rafraîchit les features du dépôt)
- **À modifier** : `src/server/queries/dev-projects.ts`, `src/server/queries/dev-audits.ts` (comptes d'un projet)

**Écrans**
- **À créer** : `src/components/features/admin/dev/projects/` : `ProjectFacts.tsx`, `FeaturesCard.tsx`, `feature-columns.tsx`, `feature-detail.tsx`, `ProjectCardsCard.tsx`, `PhaseRings.tsx`
- **À modifier** : `DevProjectLinksCard.tsx`, `DevProjectsTable.tsx`, `dev-project-table-widths.ts` (même dossier)
- **À modifier** : `src/components/features/admin/dev/cards/DevCardFormDialog.tsx`, `src/components/features/admin/dev/specs/NewSpecSessionDialog.tsx` (projet et feature déjà choisis)
- **À modifier** : `src/components/features/admin/dev/specs/SpecSessionsTable.tsx`, `src/components/features/admin/dev/audits/AuditsTable.tsx` (liste ouverte sur un projet)
- **À modifier** : `src/app/admin/(protected)/dev/projets/page.tsx`, `[id]/page.tsx`, `[id]/loading.tsx`, `src/app/admin/(protected)/dev/specs/page.tsx`, `src/app/admin/(protected)/dev/audits/page.tsx`, `src/lib/admin/routes.ts`

**Recette et docs**
- **À modifier** : `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/VERSIONS.md`, `.claude/rules/nextjs/rendering-caching.md` (ce que `revalidatePath` périme)

## Architecture approach

- **`GET /repos/{owner}/{name}/specs` d'`agent-os`** : les specs de `docs/superpowers/specs/` sur `develop`, chacune avec sa feature (nom du dossier), son numéro, son slug, son titre, son statut, le chemin de sa spec et celui de son plan s'il existe. Une seule requête GraphQL à GitHub pour tout le dossier, dont les erreurs rendent 503 comme celles de l'API REST. La lecture d'une spec est celle des specs produites par une session, plus le statut. Une spec illisible est rendue avec son statut vide, jamais perdue. Sans dossier de specs, liste vide
- **Contrat et déploiement** comme au 01 : `agent-os` d'abord, copie du contrat refaite sur le tag de sa release, `agent-os` déployé avant l'app
- **Rien n'est stocké** : le dépôt fait foi. L'app garde la lecture une heure en mémoire, hors de `'use cache'` que chaque écriture de l'admin viderait (`.claude/rules/nextjs/rendering-caching.md`), un merge reçu par le webhook l'oublie tout de suite. Un échec ne se met jamais en cache
- **État d'un sub-project** :

| Dans le dépôt | Sa carte | État |
|---|---|---|
| spec `implemented` | peu importe | Livré |
| autre statut | « En cours » ou « En revue » | En cours |
| autre statut | autre, ou aucune | À faire |
| spec `archived` | peu importe | non compté |

- **État d'une feature** : « À cadrer » sans sub-project, « Livrée » quand tous le sont, « En cours » dès qu'un sub-project est livré ou en cours, « Cadrée » sinon
- **Découpage en attente de merge** : tant que la pull request de specs d'une feature « À cadrer » est ouverte, sa fiche dit « Découpage en attente de merge. » et ne propose pas « Découper ». La première feature « À cadrer » que choisit le bouton est alors la suivante (décision du 2026-12-25)
- **Rattachement** par le slug de la feature, qui nomme son dossier de specs. Un dossier sans feature à son nom rejoint le groupe « Specs sans feature », pour que rien ne disparaisse
- **Page d'un projet**, entre sa barre et ses deux colonnes (`children` de `DevProjectEditor`), dans cet ordre :
  - **Faits** : Features (« MVP · 2 sur 3 livrées », Post-MVP dessous), En cours (feature et ses sub-projects livrés), Kanban (cartes ouvertes, puis runs qui attendent une réponse), Dernier audit (date, constats ouverts) ;
  - **Features** : groupées par phase, chacune avec son compteur, colonnes de la maquette. Le détail d'une feature liste ses sub-projects : état, carte, spec, plan. Il reste hors de l'adresse et n'est pas publié à l'assistant, une feature n'étant pas une fiche de la base ;
  - **Kanban** : sur le modèle de la card Chantiers, avec sa barre et sa bascule Table et Board. Il réemploie les colonnes de la table et du board du Kanban général, sans le nom du projet sur les cartes, avec la période de 30 jours sur « Fait ». La fiche d'une carte s'ouvre hors de l'adresse ;
  - **Journal** et champs, inchangés, puis **Fiches rattachées**, où s'ajoutent « Specs & docs » et « Audits » avec leurs comptes. Ils ouvrent la liste filtrée sur le projet. Rien de ces cards n'entre dans le formulaire de la page : déplacer une carte n'enregistre pas le journal, ni l'inverse
- **Projet sans dépôt** : ni Features ni faits, son Kanban et son journal seulement
- **« Découper une feature »** ouvre « Nouvelle session » sur place, projet et feature déjà choisis : la feature ouverte, sinon la première « À cadrer ». Après le lancement, la page de la session s'ouvre, comme depuis « Specs & docs » ; lancée depuis une carte, une session laisse sur la carte (décision du 2026-12-25)
- **Projet archivé** : ni « Découper une feature » ni « Nouvelle carte », que les formulaires ne lui proposent déjà pas
- **Liste des projets** : colonnes Features (deux anneaux, MVP puis Post-MVP), En cours et Cartes (ouvertes). Une phase sans feature n'a pas d'anneau, un projet sans aucune phase une cellule vide. Tri par défaut inchangé. La liste s'affiche sans attendre GitHub, chaque ligne se remplit quand son dépôt répond
- **`agent-os` injoignable** : la page et la liste s'affichent sans les features (« Features indisponibles pour le moment. »), tout le reste est là

## Acceptance criteria

### Scénario 1 : avancement d'un projet
**GIVEN** un dépôt au MVP de trois features : une aux specs toutes `implemented`, une à moitié, une sans spec
**WHEN** le propriétaire ouvre la page du projet
**THEN** le MVP est à « 1 sur 3 livrées », les features sont « Livrée », « En cours » et « À cadrer »
**AND** la liste des projets montre la même part dans l'anneau du MVP

### Scénario 2 : détail d'une feature
**GIVEN** la feature « Alertes », un sub-project livré et un second dont la carte C-22 est « En cours »
**WHEN** le propriétaire l'ouvre
**THEN** « 1 sur 2 », le second est « En cours » avec « C-22 · En cours », chaque ligne ouvre sa spec et son plan sur GitHub

### Scénario 3 : découper depuis le projet
**GIVEN** la feature « Tendances » « À cadrer »
**WHEN** le propriétaire l'ouvre et choisit « Découper »
**THEN** le formulaire s'ouvre sur « Découper une feature », projet et feature remplis
**AND** après le lancement, la page de la session s'ouvre

### Scénario 4 : merge
**GIVEN** la page du projet déjà consultée, un sub-project « En cours »
**WHEN** la pull request qui le passe `implemented` est mergée, puis la page rouverte
**THEN** il est « Livré » et le compteur avance

### Scénario 5 : `agent-os` arrêté
**GIVEN** `agent-os` injoignable, aucune lecture en cache
**WHEN** le propriétaire ouvre la page puis la liste
**THEN** les features sont dites indisponibles, le Kanban, le journal et les liens s'affichent

### Scénario 6 : dossier sans feature
**GIVEN** un dossier de specs `correctifs-divers` qu'aucune feature de la BRAINSTORM ne nomme
**WHEN** la page s'ouvre
**THEN** il apparaît sous « Specs sans feature », hors des compteurs du MVP et du Post-MVP

## Tests à écrire

### Unit
- `tests/domain/test_repo_specs.py` (`agent-os`) :
  - statut lu avec ou sans guillemets, inconnu ou absent rendu vide
  - plan rattaché quand il existe
- `tests/git/test_specs.py`, `tests/api/test_repos.py` (`agent-os`) :
  - dossier absent : liste vide ; GitHub injoignable ou erreur GraphQL : 503 ; dépôt non piloté : 409
- `tests/git/test_installation.py`, `tests/api/test_auth.py` (`agent-os`) :
  - une erreur GraphQL se traduit comme une indisponibilité de GitHub ; 409 et 503 de la route documentés au contrat
- `src/lib/dev/features.test.ts` :
  - les tableaux d'état d'un sub-project et d'une feature
  - specs archivées non comptées, feature aux specs toutes archivées « À cadrer »
  - dossier sans feature mis à part
  - prochain sub-project : celui en cours, sinon le premier à faire
  - une phase sans feature n'est pas comptée
- `src/server/dev/repo-features.test.ts` :
  - dépôt sans BRAINSTORM : specs seules
  - dépôt archivé ou injoignable rendu comme indisponible
- `src/app/api/webhooks/github/route.test.ts` : un merge sans carte rafraîchit quand même le dépôt

## Edge cases

- **Dépôt sans BRAINSTORM ni specs** : « Aucune feature », avec « Rédigez la BRAINSTORM depuis Specs & docs. »
- **BRAINSTORM hors format** : aucune feature lue, les specs restent visibles sous « Specs sans feature »
- **Dépôt archivé** : `agent-os` ne le pilote pas, ses features sont dites indisponibles
- **Carte « Fait », spec pas encore `implemented`** : le dépôt fait foi, le sub-project reste « À faire »
- **Feature renommée après son découpage** : son dossier garde l'ancien nom et passe sous « Specs sans feature », à renommer dans le dépôt

## Architectural decisions

### Décision : d'où vient l'avancement

**Options envisagées :**
- **A. Lu dans le dépôt, gardé en cache** : toujours juste, rien à synchroniser, absent quand `agent-os` est arrêté
- **B. Copié en base à chaque merge** : lisible sans `agent-os`, mais une copie à tenir à jour et à réparer

**Choix : A**

**Rationale :**
- Une donnée a un seul endroit, ici le dépôt
- L'indisponibilité ne touche que ces blocs, le reste de la page vient de la base
