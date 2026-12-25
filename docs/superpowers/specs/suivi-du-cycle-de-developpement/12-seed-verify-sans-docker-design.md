---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "seed-verify-sans-docker"
goal: "Permettre à une session lancée sur ce dépôt de vérifier l'app dans le worker de dev d'agent-os, sans Docker, sur sa propre base remplie de données fictives dans chaque domaine."
status: "implemented"
complexity: "M"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "medium"
depends_on: ["01-projets-fiche-journal-design.md", "02-cartes-donnees-mcp-design.md", "04-runs-de-carte-design.md", "05-fil-run-dev-design.md", "06-webhook-pull-request-design.md", "07-audits-depots-design.md", "09-createur-specs-lancement-design.md", "10-createur-specs-session-design.md"]
date: "2026-12-22"
---

# Vérifier l'app sans Docker, sur un seed complet

## Scope

Couvre une base et un port propres à chaque worktree quand l'app tourne dans le worker, les commandes qui créent, remplissent et retirent cette base sans Docker, un seed qui donne des données fictives à chaque domaine, puis la recette `/verify` adaptée. Exclus : la base de dev du poste et ses données réelles, qui ne changent pas ; les fichiers du stockage, que le seed n'écrit pas ; l'image de production, qui se construit sur le poste.

### État livré

À la fin de ce sub-project, on peut : lancer depuis l'admin une carte de ce projet, voir la session créer sa base, démarrer l'app, jouer `/verify` et montrer ses captures dans le fil, pendant qu'une seconde session en fait autant sur une autre branche.

## Dependencies

- `01-projets-fiche-journal-design.md` (statut: approved) : projets de Dev
- `02-cartes-donnees-mcp-design.md` (statut: approved) : cartes
- `04-runs-de-carte-design.md` (statut: approved) : runs d'une carte
- `05-fil-run-dev-design.md` (statut: approved) : captures montrées dans le fil
- `06-webhook-pull-request-design.md` (statut: approved) : pull requests
- `07-audits-depots-design.md` (statut: approved) : audits et constats
- `09-createur-specs-lancement-design.md` (statut: approved) : sessions de specs
- `10-createur-specs-session-design.md` (statut: approved) : tours d'une session

Hors de cette feature : epics d'un chantier (`WorkstreamEpic`), livrés par le réalignement des missions.

## Files touched

**Base et port par worktree**
- **À modifier** : `Justfile` (isolation ; `db`, `dev`, `dev-login`, `verify` ; nouvelles recettes `db-fresh`, `db-drop`, `db-sql`)
- **À créer** : `scripts/run-database.ts` (rend l'adresse de la base et le port d'un worktree, crée ou retire la base), `scripts/db-sql.ts` (exécute le SQL reçu sur l'entrée standard), `scripts/failure-reason.mjs` (raison d'un échec sans l'adresse de la base)
- **À modifier** : `src/testing/test-database.ts`, `test-database.test.ts` (base et port d'un worktree, garde)
- **À modifier** : le fichier d'exemple des variables (`CHECKOUT_ISOLATION`)

**Seed**
- **À modifier** : `prisma/seed.ts` (point d'entrée seul), `src/lib/prisma.ts`
- **À créer** : `src/lib/prisma-client.ts` (création du client hors de `server-only` : le seed réemploie les calculs de l'app)
- **À créer** : `prisma/seed/ids.ts`, `dates.ts`, `site.ts`, `crm.ts`, `missions.ts`, `accounting.ts`, `agents.ts`, `dev.ts`, `index.ts` (un fichier par domaine)
- **À créer** : `src/testing/seed.integration.test.ts`

**Recette et docs**
- **À modifier** : `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_common.mjs`, `run_all.mjs`, `.claude/skills/setup-ops/SKILL.md`, `.claude/skills/infra-ops/SKILL.md`, `docs/PRODUCTION.md` (variable)
- **À modifier** (`agent-os`) : `docs/PRODUCTION.md` (§ Checklist Intégration des dépôts pilotés)

## Architecture approach

- **Pourquoi une base par worktree** : le worker mène deux sessions à la fois. Sur une base commune, la migration d'une branche casserait l'app de l'autre et leurs données de test se mêleraient. Les tests ont déjà une base par checkout, sur le même serveur : même mécanisme, même nom dérivé du chemin
- **`CHECKOUT_ISOLATION=true`**, posée dans les seules variables du worker : le nom de la base, le port et les adresses de l'app se dérivent du worktree, par les mêmes fonctions TypeScript pour le Justfile et les scripts. Sans elle, donc sur le poste et en CI, rien ne change
- **Commandes**, toutes sans Docker sous isolation :

| Recette | Effet |
|---|---|
| `just db-fresh` | recrée la base du worktree, applique les migrations, la remplit |
| `just db` | crée la base si elle manque, applique les migrations |
| `just db-drop` | retire la base du worktree et les bases de test qui en dérivent, en fin de passage |
| `just db-sql` | exécute du SQL, sur le poste comme dans le worker |

- **Garde** : `db-fresh` et `db-drop` refusent toute base dont le nom n'a pas la forme d'une base de worktree. Hors isolation, ils échouent sans rien toucher : la base de dev du poste porte des données réelles
- **Seed par domaine** : le fichier actuel se découpe, puis se complète des domaines sans données :
  - **Missions** : une mission en cours via une ESN et une terminée, phases, pièce, chantiers avec leurs epics (dont un vide) et leurs tâches, points ouverts et notes, CRA envoyé et brouillon ;
  - **Historique** : un CDI passé et son journal ;
  - **Agents** : jobs du CRM terminés, une conversation ;
  - **Dev** : ce que les sub-projects précédents ont semé, plus un run terminé et sa pull request ;
  - **tout autre modèle présent à ce moment-là**, Comptabilité, audits et sessions compris
- **Toujours crédible** : les dates suivent le jour du passage, celles aujourd'hui écrites en dur comprises. La mission en cours l'est vraiment, l'accueil a des actions du jour
- **Aucun run actif dans le seed** : `agent-os` ne les connaît pas, l'app les chercherait en vain
- **Seed tenu à jour** : un test le joue sur une base vide et échoue si un modèle du schéma reste sans donnée, sauf exemption écrite avec sa raison (fichiers du stockage, sessions de connexion, etc.)
- **Stockage partagé** : le bucket de dev n'est pas isolé. Le scénario qui remplace le CV sur sa clé fixe ne se joue donc pas sous isolation, les autres écrivent sous le préfixe de leur passage
- **Recette `/verify`** : une section « Sans Docker » dit quoi lancer dans le worker. `just db-sql` remplace `docker exec` et `psql`, l'adresse annoncée par `just dev` remplace `localhost:3000`. L'image de production ne se construit pas dans le worker : une montée de dépendance s'y vérifie sur `just build` et le serveur qu'il produit, le rapport dit que l'image reste à jouer sur le poste
- **Navigateur du worker** : son image installe le Chromium d'une autre version de `playwright-core` que celle du dépôt. Même révision des deux côtés le 2026-12-25. Un scénario joué dans `worker-dev` avant le run réel tranche : il passe, ou bien `agent-os` installe aussi la révision du dépôt, ou bien les scénarios passent `executablePath`

## Acceptance criteria

### Scénario 1 : base neuve dans le worker
**GIVEN** un worktree sans Docker, `CHECKOUT_ISOLATION=true`
**WHEN** la session lance `just db-fresh`, `just dev` puis `just dev-login`
**THEN** l'app répond sur le port du worktree, avec une session admin ouverte
**AND** chaque écran du menu admin montre des données

### Scénario 2 : deux sessions à la fois
**GIVEN** deux worktrees de branches différentes, l'une avec une migration de plus
**WHEN** elles jouent la recette en même temps
**THEN** chacune a sa base et son port, aucune n'échoue à cause de l'autre

### Scénario 3 : poste protégé
**GIVEN** le poste, sans isolation, sa base de dev remplie
**WHEN** `just db-fresh` ou `just db-drop` est lancé par erreur
**THEN** la commande échoue avec sa raison, la base est intacte

### Scénario 4 : modèle oublié
**GIVEN** un nouveau modèle ajouté au schéma sans donnée de seed
**WHEN** les tests d'intégration tournent
**THEN** celui du seed échoue en le nommant

### Scénario 5 : run réel
**GIVEN** une carte de ce projet, lancée depuis l'admin
**WHEN** sa session atteint `/verify`
**THEN** elle le joue jusqu'au verdict, sans Docker ni appel à `localhost` bloqué par le criblage

## Tests à écrire

### Unit
- `src/testing/test-database.test.ts` :
  - nom stable pour un worktree, distinct pour deux
  - déjà dérivé, il ne se dérive pas deux fois
  - garde : base de dev, base de test et base de production refusées
  - port propre au worktree, entre 3100 et 3599

### Integration
- `src/testing/seed.integration.test.ts` :
  - chaque modèle a au moins une ligne ou une exemption
  - joué deux fois, il n'ajoute rien
  - une mission est en cours et aucun run n'est actif

## Edge cases

- **Session tuée avant `just db-drop`** : sa base reste sur le serveur de test, sous un nom reconnaissable, à purger à la main (item ouvert de la Checklist d'`agent-os`)
- **Port dérivé déjà pris** : `just dev` échoue en le nommant, `PORT` posé à la main l'emporte
- **Seed joué un 31 ou en fin d'année** : dates calculées, jamais écrites en dur

## Architectural decisions

### Décision : isoler ou faire attendre

**Options envisagées :**
- **A. Une base et un port par worktree** : deux sessions en parallèle, migrations isolées, une variable à poser une fois
- **B. Base commune, un seul `/verify` à la fois** : rien à dériver, mais une session bloquée par l'autre et une base salie par chaque branche

**Choix : A**

**Rationale :**
- Le Kanban lance deux cartes à la fois, le cas arrivera
- Le mécanisme existe déjà pour les tests
