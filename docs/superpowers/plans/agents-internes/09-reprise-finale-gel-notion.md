# Reprise finale du CRM Notion et gel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reprendre un instantané complet du CRM Notion dans l'app, geler Notion puis retirer sa version du toolkit.

**Architecture:** Le script jetable de la reprise `domaine-freelance-crm/20` revient de l'historique git, remis au schéma du jour et passé d'un chargement dans une base vide à un remplacement du contenu CRM dans une copie de la production : entreprises mises à jour en place, personnes opposées gardées et exclues, candidats et conversations intacts. Notion est gelé avant l'export ; la base de dev, recopiée de la production, reçoit la reprise, puis la production la recharge par dump. Exécution inline : chaque geste du propriétaire (Notion, VPS, Dokploy, journal privé) est un point de reprise.

**Tech Stack:** TypeScript 6 par `tsx`, Prisma 7, Zod 4, MCP Notion (session Claude), PostgreSQL 18 (`pg_dump`, `pg_restore`), Wrangler (R2), git.

**Spec:** `docs/superpowers/specs/agents-internes/09-reprise-finale-gel-notion-design.md`

## Global Constraints

- **Prérequis** : plans `01` à `08` implémentés, release déployée en production, case de la reprise atteinte dans la checklist de bascule du `08`
- **Données hors du dépôt** : `reprise.json`, `releve.md` et liste des exclusions du journal privé dans `~/reprise-notion/`, hors de tout dépôt ; dumps dans `dumps/` (ignoré par git) ; aucun identifiant Notion, nom réel ni chiffre réel dans un fichier du dépôt ou un message de commit
- **Base locale seulement** : le script refuse toute `DATABASE_URL` dont l'hôte n'est pas `localhost` ou `127.0.0.1` ou dont la base n'est pas `portfolio_dev` ; la production ne se remplit que par dump
- **Règles du `20` reprises** : dates (création Notion, décalage Europe/Paris, `T00:00:00` pour une date sans heure, aucune date inventée), correspondances, dérivations (synthèses de mission, « Premier contact », « Dernier échange », clients finaux, signaux des corps de page) ; écarts : ceux du spec `09` § Écarts de mapping
- **Entreprises** : rapprochement par nom ou site web ; mise à jour en place (identifiant, `legalEntityId`, `logoFilename`, `ClientMeta` gardés) ; champs publics remplis s'ils sont vides, champs CRM écrasés ; « Dormante » repris `ACTIVE` ; fiche absente de Notion supprimée sauf rattachée à un `ClientMeta` ou typée `MA_SOCIETE`, son `LegalEntity` orphelin supprimé (jamais celui d'un `Publisher` ni d'un `DataProcessing`)
- **Personnes opposées** (`optedOutAt` non nul) : gardées avec leur rôle Lead, leurs actions et leur effacement des échanges ; une personne Notion au même email ou au même LinkedIn normalisé (`normalizeLinkedinProfileUrl`) n'est pas reprise ; une fiche Notion qui la cite est reprise sans ce lien ; les opposées sans clé sont exclues du JSON par la session d'après le journal privé
- **Tables** : `ProspectingAction`, `Signal`, `Interview` et ses correspondants, `Opportunity`, `WeeklyReview`, `Contact`, `Lead` et `Person` (hors opposées) vidés puis rechargés ; `CrmJobRun` vidé ; `SourcingCandidate`, `AssistantConversation`, `AssistantTurn`, `Project`, `ClientMeta`, `Tag`, `Publisher`, `DataProcessing` gardés
- **Commentaires** : le pourquoi seulement, en français
- **tdd_scope none** : aucun test unitaire ; le script se vérifie sur un fichier d'essai fictif puis par la simulation et les contrôles de comptes
- Docs en français sans tiret cadratin

## Review Focus

- **Personne opposée retrouvée dans Notion par son email ou son LinkedIn** : exclue et comptée au relevé, jamais recréée (Task 2, fichier d'essai)
- **Entreprise rattachée à un projet et absente de Notion** : gardée et listée au relevé, jamais supprimée (Task 2, fichier d'essai)
- **Script lancé sur une autre base que `portfolio_dev` local** : refus avant toute lecture du fichier (Task 2)
- **Production modifiée depuis sa copie** : le contrôle des comptes et de `max("updatedAt")` bloque le chargement (Task 6)
- **Logo d'une nouvelle entreprise resté dans le bucket de dev** : copie vers `portfolio-admin` relue par hash avant le redéploiement (Task 6)

---

### Task 1: Gel de Notion

**Files:** aucun

- [ ] **Step 1: Point de reprise (propriétaire)** : bases Entreprises, Leads & Opportunités, Actions Prospection, Reviews Hebdo, Contacts & Relations et Suivi Entretiens verrouillées dans Notion, automatisations coupées ; Entreprises n'accepte plus que la création d'un client ; date du gel notée dans `~/reprise-notion/releve.md`

- [ ] **Step 2: Vérifier l'accès Notion de la session** : `notion-fetch` d'une base gelée répond et `notion-query-data-sources` rend ses fiches, sinon arrêt, le propriétaire reconnecte le plugin (`/mcp`) ; les six bases portent la propriété « Dernière modification »

- [ ] **Step 3: Relevé d'avant l'export** : compte et plus récente « Dernière modification » de chaque base (`notion-query-data-sources`, mode `sql`, une requête par base), notés dans `~/reprise-notion/releve.md` ; le quota de ce mode, partagé par tout l'espace de travail, ne couvre pas deux relevés de suite : les espacer d'une heure

### Task 2: Script remis au schéma du jour et simulation

**Files:**
- Create: `scripts/reprise-notion/import-file.ts`, `scripts/reprise-notion/index.ts`, `scripts/reprise-notion/write.ts`, `scripts/reprise-notion/tsconfig.tsx.json` (repris par `git show 01297f4^:scripts/reprise-notion/<fichier>`)
- Delete: `scripts/reprise-notion/tsconfig.tsx.tsbuildinfo`
- Modify: `Justfile` (recette `reprise-notion FILE *FLAGS`, reprise de `git show 0fa3739^:Justfile`)

**Interfaces:**
- Produces:
  - `importFileSchema`, `type ImportFile`, `type Prepared`, `type Issue` (`import-file.ts`, noms du `20`) ; `ImportFile` gagne : `respondedAt` sur une action `REFUSE`, `refusalsReceived` sur une revue, `score` d'un lead hors du schéma du formulaire (entier de 0 à 10 ou nul), `excludedPersonKeys` (clés des fiches Notion exclues par la session)
  - `planReplacement(p: Prepared): Promise<{ plan: Replacement; issues: Issue[] }>` (`write.ts`), appelé par la simulation
  - `type Replacement = { companies: { update: ReadonlyMap<string, string>; create: readonly string[]; remove: readonly string[]; keep: readonly string[] }; excludedPersons: readonly { key: string; reason: "opted_out_email" | "opted_out_linkedin" | "journal" }[] }` (clé Notion vers identifiant de l'app pour `update`, identifiants de l'app pour `remove` et `keep`)

- [ ] **Step 1: Reprendre les fichiers** du `20` et la recette du `Justfile` ; supprimer le résidu de build

- [ ] **Step 2: Remettre `import-file.ts` au schéma du jour** : schémas des formulaires actuels (`leadSchema` sans `score`, statuts d'action du spec `22` avec leurs règles par canal, huit compteurs de revue) ; une action hors règle de canal devient un `Issue` au lieu d'un refus

- [ ] **Step 3: Garder la garde de base** de `index.ts` (hôte et nom de base) ; retirer le refus d'une table CRM non vide (`countCrmRows`, `checkDatabase`), remplacé par `planReplacement`, écrit dans `write.ts` (le reste du fichier du `20` attend la Task 3) : lecture des entreprises (nom, site web, `ClientMeta`, types) et des personnes opposées (email, LinkedIn normalisé), rapprochement ambigu (homonymes, même site sous deux noms) en `Issue`

- [ ] **Step 4: Écrire un fichier d'essai fictif** (`~/reprise-notion/essai.json`, Acme, Globex, Jane Doe) qui couvre : une entreprise rapprochée par nom, une par site web, une nouvelle, une entreprise de l'app rattachée à un projet absente du fichier, une personne au même email qu'une opposée de la base, une action `REFUSE` avec sa date, une action Call au statut Répondu (hors règle), un lead avec `score` 7

- [ ] **Step 5: Simuler** sur la base de dev semée des fiches correspondantes (`just db-reset` puis saisie dans l'admin)

Run: `just reprise-notion ~/reprise-notion/essai.json`
Expected: plan affiché (2 entreprises mises à jour, 1 créée, 1 gardée au relevé), personne exclue `opted_out_email`, action Call en `Issue`, aucune écriture

- [ ] **Step 6: Vérifier la garde**

Run: `DATABASE_URL=postgresql://u:p@db.example.com:5432/portfolio just reprise-notion ~/reprise-notion/essai.json`
Expected: refus avant lecture du fichier

### Task 3: Remplacement en une transaction

**Files:**
- Modify: `scripts/reprise-notion/write.ts`

**Interfaces:**
- Consumes: `Prepared`, `Issue` (Task 2), `retrieveCompanyLogo`, `normalizeLinkedinProfileUrl`, `prisma`
- Consumes aussi: `planReplacement`, `Replacement` (Task 2)
- Produces: `writeAll(p: Prepared, plan: Replacement): Promise<void>`, `fetchMissingLogos(p: Prepared): Promise<LogoFailure[]>` (entreprises créées seulement)

- [ ] **Step 1: Écrire `writeAll`** en une transaction Prisma, dans l'ordre des clés étrangères : `CrmJobRun` vidé ; actions, signaux, entretiens, opportunités, revues, contacts, leads et personnes supprimés hors personnes opposées et ce qui leur reste ; entreprises `remove` supprimées et leurs `LegalEntity` orphelines ; entreprises `update` mises à jour en place, `create` créées ; personnes et rôles, puis le reste, créés depuis le fichier, liens vers une personne exclue omis ; `SourcingCandidate`, `AssistantConversation` et `AssistantTurn` jamais lus ni écrits

- [ ] **Step 2: Écrire sur le fichier d'essai**

Run: `just reprise-notion ~/reprise-notion/essai.json --write`
Expected: écriture faite ; dans l'admin, Acme mise à jour garde son entité légale et son logo, le projet rattaché garde son client, la personne opposée reste réduite et n'est pas dupliquée, un candidat et une conversation semés avant sont intacts, `CrmJobRun` vide (`just db` puis `SELECT count(*) FROM freelance."CrmJobRun"` : `0`)

- [ ] **Step 3: Rejouer pour vérifier l'idempotence du plan** : `just db-reset`, base resemée, même écriture, même résultat

### Task 4: Production recopiée en dev

**Files:** aucun dans le dépôt (`dumps/`, ignoré)

- [ ] **Step 1: Point de reprise (propriétaire)** : `agent-os` arrêté en production (Dokploy), aucune écriture dans l'admin de production jusqu'à la Task 6

- [ ] **Step 2: Dump de la production (propriétaire, guidé par la session)** : sur le VPS, `pg_dump -Fc --data-only --exclude-schema=auth --exclude-schema=dev` dans le container de la base, puis `docker cp` et `scp` vers `dumps/prod-<AAAA-MM-JJ>.dump` ; relevé `count` et `max("updatedAt")` des tables de `public` et `freelance` noté dans `~/reprise-notion/releve.md`

- [ ] **Step 3: Charger en dev**

Run: `just db-reset && just db-restore dumps/prod-<AAAA-MM-JJ>.dump`
Expected: mêmes comptes que le relevé de la production

### Task 5: Export de Notion et reprise en dev

**Files:** aucun dans le dépôt (`~/reprise-notion/`)

- [ ] **Step 1: Export (session)** : six bases gelées lues par le MCP : propriétés par `notion-query-data-sources` en mode `view` sur une vue enregistrée sans filtre (100 fiches par page, suite par `next_cursor`, hors quota) ; `createdTime` de chaque fiche par le mode `sql` (une requête par base, sous quota) ; corps par `notion-fetch` ; `reprise.json` au format de `ImportFile`, `releve.md` des points à trancher ; relevé de la Task 1 refait après l'export, un écart renvoyant à l'export

- [ ] **Step 2: Point de reprise (propriétaire)** : noms des personnes opposées sans email ni LinkedIn lus dans le journal privé des demandes RGPD et donnés à la session, qui exclut leurs fiches (`excludedPersonKeys`, raison `journal`) ; aucune écriture de ces noms hors de `~/reprise-notion/`

- [ ] **Step 3: Simuler**

Run: `just reprise-notion ~/reprise-notion/reprise.json`
Expected: aucune erreur de validation ; `Issue` et exclusions reportées au relevé

- [ ] **Step 4: Point de reprise (propriétaire)** : réponses au relevé ligne à ligne, reportées dans le JSON par la session ; simulation rejouée sans point ouvert

- [ ] **Step 5: Écrire**, le relevé de la Task 1 relu une dernière fois et inchangé

Run: `just reprise-notion ~/reprise-notion/reprise.json --write`
Expected: écriture faite, logos des nouvelles entreprises récupérés ou listés en échec

- [ ] **Step 6: Contrôler** : comptes par modèle égaux à ceux du JSON (plus les personnes opposées gardées) ; dix fiches tirées au sort relues dans l'admin ; personnes opposées réduites, non dupliquées ; projets du site rattachés à leur entreprise ; entités légales et logos d'avant présents ; candidats et conversations aux comptes de la production ; résultats au relevé

### Task 6: Chargement en production

**Files:** aucun dans le dépôt (`dumps/`)

- [ ] **Step 1: Contrôle de non-modification (propriétaire, guidé)** : `count` et `max("updatedAt")` de la production égaux au relevé de la Task 4 ; un écart arrête le chargement et renvoie à la Task 4. Tables missions (Feature 5, sub-projects `01` et `02`, présentes dès que leurs migrations sont appliquées) : `count(*)` nul sur chacune, sinon arrêt, le `TRUNCATE` de la Step 4 effaçant des saisies de mission

- [ ] **Step 2: Dump de dev**

Run: `just db-dump`
Expected: fichier dans `dumps/`

- [ ] **Step 3: Logos (propriétaire, guidé)** : clés `freelance/crm/entreprises/%` absentes de `portfolio-admin` copiées depuis `portfolio-admin-dev` par `wrangler r2 object get` puis `put`, relues par hash

- [ ] **Step 4: Chargement (propriétaire, guidé)** : procédure de `git show 3de38e8^:docs/PRODUCTION.md` l.682-725 : `scp` et `docker cp` du dump, `BEGIN; TRUNCATE` des tables de `public` et `freelance` en une seule instruction, tables missions comprises (vides à ce moment, la reprise `10` de la Feature 5 n'étant pas jouée) : `freelance."ContractDocument"`, `"MissionPhase"`, `"CompanyTool"`, `"ActivityReport"`, `"_ActivityReportRecipients"`, `"ActivityReportDocument"`, `"Workstream"`, `"WorkstreamTask"`, `"WorkstreamDeliverable"`, `"WorkstreamOpenPoint"`, `"WorkstreamNote"` et `"WorkstreamLink"`, sans quoi les clés étrangères vers `Opportunity`, `Company` et `Person` font échouer l'instruction ; `pg_restore --data-only --disable-triggers -L <liste sans _prisma_migrations>` ; `COMMIT` par `psql -v ON_ERROR_STOP=1`

- [ ] **Step 5: Redéployer puis vérifier** : redéploiement dans Dokploy (cache en mémoire) ; admin de production aux comptes du contrôle de la Task 5, logos des nouvelles entreprises affichés, page Projets du site avec ses clients ; `agent-os` relancé, un enrichissement lancé sur une entreprise reprise aboutit

### Task 7: Toolkit sans version Notion

**Files (hors dépôt, toolkit):** `index.yaml`, `.claude/CLAUDE.md`

- [ ] **Step 1: Retirer le worktree et la branche** (après la Task 6)

Run: `git -C <toolkit> worktree remove ../freelance-toolkit-notion && git -C <toolkit> branch -D notion && git -C <toolkit> push origin --delete notion`
Expected: `git worktree list` et `git branch -a` sans `notion`

- [ ] **Step 2: Annoter `index.yaml`** : entrées des six bases gardées, marquées gelées et en lecture seule, le CRM vivant dans l'app ; Entreprises : création d'un client seulement, tant que la Comptabilité n'a pas basculé

- [ ] **Step 3: Retirer du `.claude/CLAUDE.md`** les dernières mentions de la version Notion du CRM (worktree, branche, double saisie)

- [ ] **Step 4: Point de reprise (propriétaire)** : commit et PR dans le toolkit selon sa propre convention

### Task 8: Fin de la reprise

**Files:**
- Delete: `scripts/reprise-notion/`
- Modify: `Justfile` (recette `reprise-notion` retirée), `docs/PRODUCTION.md` (case de la reprise cochée)

- [ ] **Step 1: Retirer** le script, sa recette et `~/reprise-notion/`, puis les dumps de `dumps/`

- [ ] **Step 2: `docs/PRODUCTION.md`** par `Skill[production-doc]` : case de la reprise cochée dans la checklist de bascule, avec sa date

- [ ] **Step 3: Faits pour le registre** : transmis à la session qui tient le registre (instantané de la bascule chargé à sa date ; bases CRM de Notion gelées et gardées, données des prospects et des personnes opposées comprises), sans écriture dans ce dépôt

- [ ] **Step 4: Vérifier**

Run: `git status --short && test ! -d scripts/reprise-notion && ! grep -n "reprise-notion" Justfile`
Expected: seuls `Justfile`, `docs/PRODUCTION.md` et la suppression du résidu de build modifiés

- [ ] **Step 5: Commit**

```bash
git add Justfile docs/PRODUCTION.md scripts
git commit -m "chore(crm): close the final Notion snapshot and the Notion freeze"
```
