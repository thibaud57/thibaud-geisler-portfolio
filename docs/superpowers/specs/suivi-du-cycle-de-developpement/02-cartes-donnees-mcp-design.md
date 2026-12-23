---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "cartes-donnees-mcp"
goal: "Poser le modèle et la logique des cartes du Kanban de Dev, rattachées à un projet et à ce qu'elles font avancer (sub-project ou issue Sentry) et les ouvrir aux outils MCP du domaine dev."
status: "implemented"
complexity: "M"
tdd_scope: "full"
execution: "inline"
model: "sonnet"
effort: "high"
depends_on: ["01-projets-fiche-journal-design.md"]
date: "2026-12-22"
---

# Cartes du Kanban de Dev : données et outils

## Scope

Couvre le modèle d'une carte (projet, titre, type, priorité, statut, sub-project, issue Sentry, origine, notes), ses écritures et ses lectures, l'entité MCP `dev-card` et le refus de supprimer un projet qui a des cartes. Exclus : les écrans et les Server Actions (`ecran-kanban`), le run d'une carte (`runs-de-carte`), sa pull request (`webhook-pull-request`), les cartes nées d'un constat d'audit (`audits-depots`) ou d'une session de specs (`createur-specs-session`).

### État livré

À la fin de ce sub-project, on peut : avec une clé du domaine `dev`, créer une carte sur le projet « Agent de veille », la retrouver par son numéro, la passer en « Prêt », lister les cartes ouvertes du projet dans l'ordre des priorités, puis constater que la suppression du projet est refusée tant qu'il a une carte.

## Dependencies

- `01-projets-fiche-journal-design.md` (statut: approved) : `DevProject`, schéma `dev_tracking`, domaine MCP `dev`, suppression d'un projet

## Files touched

- **À modifier** : `prisma/schema.prisma` (enums `DevCardType`, `DevCardPriority`, `DevCardStatus`, `DevCardOrigin` ; modèle `DevCard` ; relation `DevProject.cards`)
- **À créer** : `prisma/migrations/<horodatage>_dev_cards/migration.sql`
- **À modifier** : `prisma/seed.ts` (cartes fictives des deux projets du seed, un statut chacune)
- **À modifier** : `src/lib/ids.ts` (`devCardIdSchema`, `DevCardId`)
- **À créer** : `src/lib/dev/dev-cards.ts` (numéro affiché, ordre des cartes), `src/lib/dev/subproject-ref.ts` (référence d'un sub-project, chemins de sa spec et de son plan)
- **À créer** : `src/lib/schemas/dev-card.ts` (saisie commune à l'admin et aux outils)
- **À créer** : `src/server/dev/dev-cards.ts` (création, modification, statut seul, suppression)
- **À modifier** : `src/server/dev/dev-projects.ts` (refus `has_cards`), `src/server/actions/dev-projects.ts`, `src/server/actions/dev-projects.types.ts` (son code), `src/components/features/admin/dev/projects/DeleteDevProjectDialog.tsx` (son message)
- **À modifier** : `src/server/record-version.ts` (`DevCard` parmi les tables verrouillables)
- **À créer** : `src/server/queries/dev-cards.ts` (liste filtrée, une carte, recherche)
- **À créer** : `src/server/mcp/dev/entities/dev-card.ts` ; **à modifier** : `src/server/mcp/dev/registry.ts`, `domain.ts`, `delete-refusals.ts`, `entities/dev-project.ts`, `tools-list.snapshot.json`, `src/server/mcp/domain-tools.ts`, `entity-definition.ts` (classement d'une correspondance exacte)
- **À modifier** : `src/testing/prisma.ts` (fabrique `seedDevCard`), `src/testing/test-tables.ts` (`DevCard`)
- **À créer** : `src/lib/dev/dev-cards.test.ts`, `src/lib/dev/subproject-ref.test.ts`, `src/lib/schemas/dev-card.test.ts`, `src/server/dev/dev-cards.integration.test.ts` ; **à modifier** : `src/server/dev/dev-projects.integration.test.ts`, `src/server/actions/dev-projects.test.ts`, `src/server/mcp/dev/tools.integration.test.ts`
- **À modifier** : `docs/ARCHITECTURE.md` (`DevCard` dans le domaine suivi de développement)

## Architecture approach

- **Modèle** (`.claude/rules/prisma/data-modeling.md`), `DevCard` :
  - `number` : entier auto-incrémenté, unique, affiché « C-22 ». Un numéro supprimé ne resert pas ;
  - `projectId` obligatoire, `onDelete: Restrict` : une carte appartient à un projet ;
  - `title`, `type` (`FEATURE`, `BUG`, `AUDIT`, `DETTE`, `DOCS`), `priority` (`HAUTE`, `MOYENNE`, `BASSE`, les valeurs de la priorité d'un chantier), `status` (`BACKLOG` par défaut, `PRET`, `EN_COURS`, `EN_REVUE`, `FAIT`) ;
  - `subproject` facultatif, unique dans son projet : `<feature>/<NN>-<slug>`, le nom des fichiers de `docs/superpowers/` ;
  - `sentryIssue` facultatif : identifiant court, sans appel à l'API Sentry ;
  - `origin` : `ADMIN` ou `CLAUDE_CODE`, posée par l'adaptateur et jamais modifiable. `AUDIT` arrive avec `audits-depots`. Les origines Telegram et Sentry de la maquette attendent qu'une source les écrive ;
  - `notes` facultatives, horodatages
- **Aucun état de run ni de pull request sur la carte** : chaque sub-project qui les produit ajoute ce qu'il écrit
- **Référence d'un sub-project** : une seule valeur stockée, découpée par une fonction pure. Elle donne la feature et le numéro qu'attend un run d'`agent-os`, ainsi que les chemins de la spec et du plan dans le dépôt. L'existence des fichiers n'est pas vérifiée : une carte peut précéder le merge de sa spec
- **Saisie** (`.claude/rules/zod/schemas.md`) : titre obligatoire, ramené à une ligne, 200 caractères au plus, la longueur du titre d'un constat d'audit ; `notes` sans la limite des notes courtes, un constat d'audit y entrant en entier ; `subproject` et `sentryIssue` vidés en nul, sinon au format, celui d'`agent-os` pour l'issue ; un projet archivé reste acceptable, c'est l'écran qui ne le propose plus
- **Écritures** (`.claude/rules/prisma/locking.md`, `DomainResult`) : mêmes règles que les chantiers (ligne verrouillée, version du formulaire, statut seul pour le glisser du board). Refus : `not_found`, `stale`, `project_not_found`, `subproject_taken` (avec le numéro de la carte qui le porte)
- **Ordre** : priorité, puis dernière modification d'abord
- **Suppression d'un projet** : refusée avec des cartes, quel que soit leur statut. L'admin répond « Ce projet a des cartes : archivez-le. », les outils la même chose avec leur nombre
- **MCP** (`.claude/rules/modelcontextprotocol-server/tools.md`) : entité `dev-card` à côté de `dev-project`
  - `dev_search` : titre ou numéro (« C-22 », « 22 ») ;
  - `dev_query` : filtres `projectId`, `status`, `type` et `open` (tout sauf `FAIT`) ;
  - `dev_create` : `projectId`, `title`, `type`, `priority` obligatoires ;
  - `dev_update` : champs, statut compris, le projet aussi. Pas de `detailsSection`, une carte n'a pas de Détails ;
  - `dev_delete` : nommé par le titre exact, refusé dès que la carte n'est plus en `BACKLOG` ou `PRET`. Le propriétaire garde la suppression dans tous les cas

## Acceptance criteria

### Scénario 1 : carte créée par un agent
**GIVEN** le projet « Agent de veille » et une clé du domaine `dev`
**WHEN** un agent appelle `dev_create` avec un titre, le type `FEATURE`, la priorité `HAUTE` et le sub-project `alertes/01-schema`
**THEN** la carte est en `BACKLOG`, d'origine `CLAUDE_CODE`, avec un numéro
**AND** `dev_search` la retrouve par « C-<numéro> »

### Scénario 2 : sub-project déjà porté
**GIVEN** une carte du projet sur `alertes/01-schema`
**WHEN** une seconde carte du même projet reçoit cette référence
**THEN** l'écriture est refusée et nomme le numéro de la première
**AND** la même référence passe sur un autre projet

### Scénario 3 : cartes ouvertes d'un projet
**GIVEN** trois cartes de priorité basse, haute et moyenne, plus une carte faite
**WHEN** un agent appelle `dev_query` avec `projectId` et `open`
**THEN** les trois premières sortent dans l'ordre haute, moyenne, basse
**AND** la carte faite est absente

### Scénario 4 : supprimer un projet qui a des cartes
**GIVEN** le projet « Agent de veille » avec une seule carte, faite
**WHEN** le propriétaire confirme sa suppression, ou qu'un agent appelle `dev_delete`
**THEN** la suppression est refusée, le projet et la carte restent
**AND** l'écran propose l'archivage

### Scénario 5 : suppression d'une carte par un agent
**GIVEN** une carte en `BACKLOG` et une en `EN_REVUE`
**WHEN** un agent appelle `dev_delete` sur chacune avec son titre exact
**THEN** la première est supprimée, la seconde refusée

## Tests à écrire

### Unit
- `src/lib/dev/dev-cards.test.ts` :
  - l'ordre suit la priorité, puis la modification la plus récente
  - « C-22 », « c-22 » et « 22 » désignent le numéro 22, « C-22a » ne désigne rien
- `src/lib/dev/subproject-ref.test.ts` :
  - `alertes/01-schema` donne la feature `alertes`, le numéro `01` et les deux chemins
- `src/lib/schemas/dev-card.test.ts` :
  - ramène un titre à une ligne, accepte des notes de plus de 200 caractères
  - refuse `alertes`, `alertes/schema`, `Alertes/01-schema`, un chemin complet
  - accepte `ACME-WEB-16`, refuse une URL Sentry et un identifiant en minuscules

### Integration
- `src/server/dev/dev-cards.integration.test.ts` :
  - crée une carte en `BACKLOG` avec un numéro jamais réutilisé après suppression
  - refuse un projet inconnu, un sub-project déjà porté dans le projet, l'accepte dans un autre
  - refuse une version périmée
  - change le statut seul sans toucher aux autres champs
- `src/server/dev/dev-projects.integration.test.ts` :
  - refuse de supprimer un projet qui a une carte, même faite
- `src/server/actions/dev-projects.test.ts` :
  - rend `has_cards` pour un projet qui a des cartes
- `src/server/mcp/dev/tools.integration.test.ts` :
  - crée, retrouve par numéro, liste les cartes ouvertes d'un projet
  - refuse la suppression d'une carte commencée et celle d'un projet qui a des cartes
  - la liste des outils correspond au snapshot

## Edge cases

- **Carte déplacée vers un autre projet** : permise, refusée si ce projet porte déjà son sub-project
- **Projet sans dépôt** : la carte garde sa référence, sans lien tant que le projet n'a pas de dépôt
- **Deux créations simultanées du même sub-project** : la contrainte d'unicité tranche, la seconde reçoit le même refus
- **Issue Sentry citée par deux cartes** : permise, une régression rouvre le même identifiant

## Architectural decisions

### Décision : référence d'un sub-project

**Options envisagées :**
- **A. Une valeur `<feature>/<NN>-<slug>`** : ce que le propriétaire lit dans le dépôt et saisit, découpée par une fonction
- **B. Feature, numéro et slug en trois colonnes** : aucun découpage, mais trois champs à tenir ensemble et une contrainte de plus
- **C. Chemin du plan, comme les données de la maquette** : lien direct, mais la spec et le numéro se déduisent d'un chemin

**Choix : A**

**Rationale :**
- La maquette saisit déjà cette forme (« feature/01-sub-project »)
- Une seule valeur porte l'unicité et le filtre par feature
