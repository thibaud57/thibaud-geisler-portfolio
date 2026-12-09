# Reprise du suivi de mission Notion et gel : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** reprendre dans l'app le suivi de mission tenu dans Notion et le Drive, le charger en production sans toucher au CRM, geler les bases Notion du suivi et retirer leur version du toolkit.

**Architecture:**
- Une session Claude lit Notion et le Drive, puis écrit hors de tout dépôt un `reprise.json` et un `releve.md`.
- Un script jetable `scripts/reprise-missions/` valide le fichier par les schémas des formulaires, dépose les fichiers dans le bucket de dev et écrit les missions en une transaction, dans une copie de la production.
- Seules les tables missions et leurs objets partent en production.
- Exécution inline : chaque geste du propriétaire (Notion, admin, VPS, Wrangler, toolkit) est un point de reprise.

**Tech Stack:** TypeScript par `tsx`, Prisma 7, Zod 4, MCP Notion et connecteur Drive (session), PostgreSQL (`pg_dump`, `pg_restore`), Wrangler (R2), git.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/10-reprise-gel-notion-missions-design.md`. Précédent direct : `docs/superpowers/plans/agents-internes/09-reprise-finale-gel-notion.md`. Il s'appuie sur les plans du même dossier :
- `01` : schémas des phases, pièces, outils et CRA ; `contractDocumentKey`, `activityReportDocumentKey`, `putMissionFile`, `deleteMissionFile`, `MISSION_DOCUMENT_EXTENSIONS`, `MAX_ASSET_BYTES` ;
- `02` : schémas des chantiers et de leurs éléments ; `deliverableFileKey`, extensions et plafond des livrables ;
- `05` : `ACTIVITY_REPORT_TEMPLATE`, `weekHeading`, `monthWorkWeeks` ;
- `09` : `craWeeksToWrite`, le menu des semaines à écrire du CRA.

## Global Constraints

- **Prérequis** :
  - plans 01 à 09 implémentés et déployés ;
  - reprise finale du CRM (`agents-internes/09`) jouée, constat en Task 1 Step 1 ;
  - mission d'essai du 08 supprimée en production.
- **Données hors du dépôt** : `reprise.json`, `releve.md`, `essai.json` et `fichiers/` sous `~/reprise-missions/` ; dumps dans `dumps/` (ignoré par git). Aucun nom réel, identifiant Notion ou Drive, ni chiffre réel dans un fichier du dépôt ou un message de commit.
- **Gardes du script** : il refuse toute `DATABASE_URL` dont l'hôte n'est pas `localhost` ou `127.0.0.1` ou dont la base n'est pas `portfolio_dev`, avant toute lecture du fichier. `--write` refuse aussi un `R2_ADMIN_BUCKET` autre que `portfolio-admin-dev`.
- **Fenêtre** : du gel (Task 2) au chargement (Task 5), aucune écriture de mission dans l'admin de production, ni à la main ni par un job. Le script s'écrit et s'essaie (Task 1) avant le gel.
- **Quota Notion** : le mode `sql` de `notion-query-data-sources` est partagé par tout l'espace de travail et s'épuise vite (spec `agents-internes/09` § Lecture de Notion). Les propriétés se lisent en mode `view`, hors quota. Le mode `sql` ne sert qu'à :
  - un relevé de gel (compte et plus récente « Dernière modification »), une requête par base, trois par relevé ;
  - la date de création des pages Chantiers, une requête par base Chantiers, deux au total.

  Deux relevés sont espacés d'une heure au moins. Quota atteint : arrêt, attente de son rétablissement (environ une heure), reprise à la requête interrompue. Jamais un relevé estimé ou recopié d'un relevé précédent.
- **Correspondances et règles** : tableau et règles de reprise du spec. Aucune date n'est inventée. Un point non tranché passe au relevé, jamais à une valeur par défaut.
- **Commentaires** : le pourquoi seulement, en français.
- **tdd_scope none** : aucun test unitaire. Le script se vérifie sur un fichier d'essai fictif (Acme, Globex, Initech, Jane Doe), puis par la simulation et les contrôles de comptes.

## Review Focus

- **Fichier téléchargé tronqué ou mauvais fichier** : sa taille diffère des métadonnées du Drive, la session l'écarte avant d'écrire le JSON. Contrôle en Task 4.
- **Référence vers une opportunité non acceptée ou une personne absente de la base** : `Issue` en simulation, aucune écriture. Essai en Task 1.
- **Mois d'un CRA couvert par aucune phase, ou deux CRA pour le même mois** : `Issue` en simulation. Essai en Task 1.
- **Transaction en échec après le dépôt des fichiers** : chaque objet déposé est retiré, aucun orphelin dans le bucket. Revue du code de `index.ts` en Task 1.
- **Table missions non vide en production au moment du chargement** : arrêt avant `pg_restore`. Contrôle en Task 5.
- **Chargement faux ou fichiers non copiés** : retour arrière des seules tables missions et du préfixe `freelance/missions/`, sans orphelin dans le bucket. Task 5, Step 6.

---

### Task 1 : prérequis, script de reprise et simulation sur un fichier d'essai

**Files:**
- Create: `scripts/reprise-missions/import-file.ts`, `scripts/reprise-missions/write.ts`, `scripts/reprise-missions/index.ts`, `scripts/reprise-missions/tsconfig.tsx.json` (bâtis sur `git show 01297f4^:scripts/reprise-notion/<fichier>`)
- Modify: `Justfile` (recette `reprise-missions FILE *FLAGS`, sur le modèle de `git show 0fa3739^:Justfile` l.42-44)

**Interfaces:**
- Produces (`import-file.ts`) :
  - `importFileSchema` et `type ImportFile`. Listes `phases`, `contractDocuments`, `companyTools`, `activityReports`, `workstreams` (avec `tasks`, `deliverables`, `openPoints`, `notes`) et `workstreamLinks`. Chaque entrée porte sa `key`. Les fiches du CRM se désignent par leur identifiant de l'app (`opportunityId`, `companyId`, `personIds`), les fiches du fichier par leur clé (`phaseKey`, `documentKey`, `toolKey`, `workstreamKey`) et un fichier par `filePath` relatif à `~/reprise-missions/fichiers/`.
  - Chaque fiche passe par le schéma de son formulaire (liste du spec), étendu de `doneOn`, `statusChangedOn`, `resolvedOn` et `filePath`. Une pièce sans fichier porte sa nature et sa date de signature.
  - `type Issue = { key: string; message: string }`.
  - `prepare(file: ImportFile, filesDir: string): Promise<{ prepared: Prepared; issues: Issue[] }>` : clés uniques, références internes résolues, un CRA par opportunité et par mois, fichiers présents, extensions (`MISSION_DOCUMENT_EXTENSIONS` pour pièces et relevés, extensions des livrables), plafonds (`MAX_ASSET_BYTES` pour pièces et relevés, 32 Mio pour un livrable).
- Produces (`write.ts`) :
  - `checkReferences(p: Prepared): Promise<Issue[]>` : opportunités présentes et `ACCEPTEE`, entreprises et personnes présentes, chaque CRA couvert par sa phase ;
  - `assertMissionTablesEmpty(): Promise<void>` (lève en nommant la table) ;
  - `uploadFiles(p: Prepared): Promise<UploadedFiles>` (clés par `contractDocumentKey`, `activityReportDocumentKey`, `deliverableFileKey`, dépôt par `putMissionFile`) et `removeUploaded(files: UploadedFiles): Promise<void>` ;
  - `writeAll(p: Prepared, files: UploadedFiles | null, tx: Prisma.TransactionClient): Promise<Counts>`, dans l'ordre des clés étrangères ;
  - `type MissionModel`, union des modèles écrits (`contractDocument`, `missionPhase`, `companyTool`, `activityReport`, `activityReportDocument`, `workstream`, `workstreamTask`, `workstreamDeliverable`, `workstreamOpenPoint`, `workstreamNote`, `workstreamLink`) et `type Counts = Readonly<Record<MissionModel, number>>`.

- [ ] **Step 1 : constater que la reprise finale du CRM est jouée** (propriétaire, guidé), trois constats, un constat manquant arrêtant le plan (la reprise finale n'est pas terminée) :
  - la case de la reprise est cochée avec sa date (Task 8, Step 2 du plan `agents-internes/09`) ;
  - dans ce dépôt, `test ! -d scripts/reprise-notion && ! grep -n "reprise-notion" Justfile` ne rend rien ;
  - dans le toolkit, `grep -n -i "gelé" <toolkit>/index.yaml` rend les six bases CRM annotées gelées (Task 7, Step 2 du même plan).
- [ ] **Step 2 : reprendre l'ossature du `20`** (lecture du fichier, rapport, garde de base, tsconfig qui résout `server-only` vers `__mocks__/server-only.ts`) et la recette du `Justfile`
- [ ] **Step 3 : écrire `import-file.ts` et `write.ts`** aux interfaces ci-dessus
- [ ] **Step 4 : écrire `index.ts`** :
  - **simulation par défaut** : `prepare`, puis `checkReferences`, puis `writeAll` dans une transaction sans fichiers, comptes relus, puis annulation. Rapport : comptes par modèle et `Issue` par clé ;
  - **`--write`** : refus s'il reste une `Issue`, puis garde du bucket, `assertMissionTablesEmpty`, `uploadFiles`, transaction de `writeAll`, `removeUploaded` si la transaction échoue.
- [ ] **Step 5 : fichier d'essai fictif** `~/reprise-missions/essai.json`. Il couvre :
  - une mission Acme via Globex : phase à pièce signée, CRA de mars 2027 à deux relevés et aux semaines 9 et 10, chantier à tâches groupées et imbriquées, livrable à lien, livrable à fichier, point ouvert, point résolu, note, lien vers un second chantier ;
  - une mission Initech directe : une phase sans fichier à date d'accord, un CRA envoyé à la date de sa facture, contenu réduit au récap, un relevé de temps ;
  - trois fiches fautives : un chantier sans type, un CRA d'un mois hors phase, une personne absente.
- [ ] **Step 6 : semer la base de dev** : `just db-reset`, puis dans l'admin : Acme, Globex, Initech, une opportunité acceptée Acme via Globex, une opportunité acceptée Initech et la contact Jane Doe d'Acme
- [ ] **Step 7 : simuler**

Run: `just reprise-missions ~/reprise-missions/essai.json`
Expected: trois `Issue` (type absent, mois hors phase, personne absente), comptes par modèle, aucune écriture.

- [ ] **Step 8 : écrire l'essai corrigé** (fiches fautives retirées), sous le bucket de dev

Run: `just reprise-missions ~/reprise-missions/essai.json --write`
Expected : sur les pages des deux missions, phases, pièces, CRA, chantiers et éléments aux valeurs du fichier et le PDF du CRA de mars exporté avec ses deux relevés. Le menu du CRA (09) d'Initech ne propose aucune semaine.

- [ ] **Step 9 : vérifier les gardes** :
  - `DATABASE_URL=postgresql://u:p@db.example.com:5432/portfolio just reprise-missions ~/reprise-missions/essai.json` : refus avant lecture ;
  - un second `--write` sur la même base : refus nommant une table missions non vide.

---

### Task 2 : gel des bases Notion du suivi

**Files:** aucun

- [ ] **Step 1 : point de reprise (propriétaire)** :
  - fin du suivi dans le dossier `notion` du toolkit ;
  - propriété « Dernière modification » ajoutée aux deux bases Chantiers et à la base des CRA ;
  - ces trois bases et les deux pages Missions verrouillées ;
  - date du gel notée dans `~/reprise-missions/releve.md`.
- [ ] **Step 2 : accès de la session** : `notion-fetch` d'une base gelée répond et `notion-query-data-sources` rend ses fiches. Sinon arrêt : le propriétaire reconnecte le plugin (`/mcp`).
- [ ] **Step 3 : relevé d'avant l'export** : compte et plus récente « Dernière modification » de chaque base (`notion-query-data-sources` en mode `sql`, une requête par base, § Quota Notion), notés dans `releve.md`.

---

### Task 3 : CRM de production prêt, puis copie en dev

**Files:** aucun dans le dépôt (`dumps/`, ignoré)

- [ ] **Step 1 : références de la reprise** : la session cherche dans le CRM de production (`crm_search`, `crm_fetch`, lecture seule) les destinataires des CRA et les entreprises des phases et des outils. Elle liste les absents dans `releve.md`.
- [ ] **Step 2 : point de reprise (propriétaire)** :
  - absents créés dans l'admin de production ;
  - fusion des deux opportunités du client archivé : première revue (titre, période, rythme), seconde supprimée ;
  - plus aucune écriture de mission en production jusqu'à la Task 5.
- [ ] **Step 3 : dump de la production (propriétaire, guidé par la session)** :
  - sur le VPS, `pg_dump -Fc --data-only --exclude-schema=auth --exclude-schema=dev` dans le conteneur de la base, puis `docker cp` et `scp` vers `dumps/prod-<AAAA-MM-JJ>.dump` ;
  - comptes des tables missions de production notés dans `releve.md`, tous nuls.
- [ ] **Step 4 : charger en dev**

Run: `just db-reset && just db-restore dumps/prod-<AAAA-MM-JJ>.dump`
Expected: l'opportunité fusionnée et les absents créés à la Step 2 présents dans l'admin local.

---

### Task 4 : export de Notion et du Drive, reprise en dev

**Files:** aucun dans le dépôt (`~/reprise-missions/`)

- [ ] **Step 1 : fichiers du Drive** :
  - la session dresse, par le connecteur, la liste des fichiers à reprendre (nom, dossier, taille, fiche visée) dans `releve.md` ;
  - point de reprise (propriétaire) : téléchargement dans `~/reprise-missions/fichiers/`, Google Docs et `.docx` convertis en PDF ;
  - la session compare chaque taille aux métadonnées du Drive (hors fichiers convertis) et écarte un fichier qui diffère.
- [ ] **Step 2 : export (session)** :
  - pages Missions, bases Chantiers et CRA et base Facturation (jours et dates des mois du client archivé), par `notion-query-data-sources` en mode `view` et `notion-fetch` ;
  - date de création des pages de chaque base Chantiers (que `view` ne rend pas), par `notion-query-data-sources` en mode `sql`, une requête par base (§ Quota Notion) ;
  - `reprise.json` au format d'`ImportFile`, selon le tableau et les règles du spec ;
  - `releve.md` des points à trancher : jours vendus et libellés des phases, phases sans pièce, natures des pièces, `.docx` en double, entreprises des outils, mois partagés entre deux phases, arrondis d'heures, chantiers « Fait » non soldés, notes sans date, chantier des livrables du Drive ;
  - relevé de la Task 2 refait après l'export, espacé d'une heure au moins du précédent (§ Quota Notion) : un écart renvoie à l'export.
- [ ] **Step 3 : simuler**

Run: `just reprise-missions ~/reprise-missions/reprise.json`
Expected: aucune erreur de validation ; `Issue` reportées au relevé.

- [ ] **Step 4 : point de reprise (propriétaire)** : réponses au relevé ligne à ligne, reportées dans le JSON par la session, puis simulation rejouée sans point ouvert
- [ ] **Step 5 : écrire**, le relevé de la Task 2 refait une dernière fois (§ Quota Notion) et inchangé

Run: `just reprise-missions ~/reprise-missions/reprise.json --write`
Expected: écriture faite, fichiers déposés dans `portfolio-admin-dev`.

- [ ] **Step 6 : contrôler en dev**, résultats notés dans `releve.md` :
  - comptes par modèle égaux à ceux du JSON ;
  - pages des deux missions relues : phases, jours consommés égaux à la somme des CRA, pièces, chantiers ;
  - un PDF de CRA par mission exporté avec ses relevés ;
  - menu du CRA : aucune semaine pour la mission archivée, seulement les semaines non écrites de la mission active.

---

### Task 5 : chargement des tables missions en production

**Files:** aucun dans le dépôt (`dumps/`)

**Tables missions** (schéma `freelance`, noms Prisma à casse mixte) : `ContractDocument`, `MissionPhase`, `CompanyTool`, `ActivityReport`, `_ActivityReportRecipients`, `ActivityReportDocument`, `Workstream`, `WorkstreamTask`, `WorkstreamDeliverable`, `WorkstreamOpenPoint`, `WorkstreamNote`, `WorkstreamLink`.

- [ ] **Step 1 : contrôle (propriétaire, guidé)** :
  - `count(*)` de chaque table missions de production nul, noté dans `releve.md` : ce relevé autorise le retour arrière de la Step 6 ;
  - préfixe `freelance/missions/` de `portfolio-admin` constaté vide ;
  - sinon arrêt (fiche à retirer, ou reprise à refaire sur une nouvelle copie).
- [ ] **Step 2 : dump des tables missions de dev** :
  - recette `db-dump` du `Justfile`, en `-Fc --data-only`, avec un `-t` par table missions au lieu de `--exclude-schema=auth` ;
  - chaque `-t` cite le schéma et le nom entre guillemets doubles (`freelance."Workstream"`), sans quoi `pg_dump` plie le nom en minuscules et ne trouve aucune table. Le `sh -c '…'` de la recette étant entre apostrophes, la boucle compose les `-t` à l'intérieur :

```bash
docker compose exec -T postgres sh -c 'set --; for t in ContractDocument MissionPhase CompanyTool ActivityReport _ActivityReportRecipients ActivityReportDocument Workstream WorkstreamTask WorkstreamDeliverable WorkstreamOpenPoint WorkstreamNote WorkstreamLink; do set -- "$@" -t "freelance.\"$t\""; done; pg_dump -U "$POSTGRES_USER" -d portfolio_dev -Fc --data-only "$@"' > dumps/missions-<AAAA-MM-JJ>.dump
```

  - contrôle : `docker compose exec -T postgres sh -c 'pg_restore -l' < dumps/missions-<AAAA-MM-JJ>.dump | grep -c "TABLE DATA"` rend le nombre de tables missions ci-dessus, sans autre table.
- [ ] **Step 3 : chargement des tables (propriétaire, guidé)**, avant les fichiers :
  - `scp` du dump vers le VPS, puis `docker cp` vers `/tmp/missions.dump` dans le conteneur de la base de production ;
  - `pg_restore --data-only --single-transaction`, sans `--disable-triggers` pour que les clés étrangères se vérifient ; la transaction unique implique l'arrêt à la première erreur :

```bash
sudo docker exec $(sudo docker ps --format '{{.Names}}' | grep portfolio-db) sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --data-only --single-transaction /tmp/missions.dump'
```

  - une erreur annule tout et ne laisse aucun objet à retirer, puisque rien n'est encore copié ;
  - `count(*)` de chaque table missions de production égal à celui de dev, noté dans `releve.md`.
- [ ] **Step 4 : fichiers (propriétaire, guidé)**, seulement après un chargement réussi :
  - chaque `fileKey` des trois tables à fichier copié de `portfolio-admin-dev` vers `portfolio-admin` (`wrangler r2 object get`, puis `put`), la liste des clés gardée dans `releve.md` ;
  - chaque objet relu en production et comparé par hash ;
  - une copie en échec se rejoue (un `put` est idempotent) ; si elle reste impossible : Step 6.
- [ ] **Step 5 : vérifier en production** :
  - contrôles de la Task 4, Step 6, sur l'admin de production ;
  - une fiche du CRM modifiée après la copie de la Task 3 garde sa modification ;
  - un contrôle en échec : Step 6, avant que le suivi reprenne dans l'app ;
  - sinon, le suivi de mission reprend dans l'app.
- [ ] **Step 6 : retour arrière (seulement si un contrôle des Steps 3 à 5 échoue)** :
  - préalable : le relevé de la Step 1 porte des comptes nuls et les comptes de production sont encore ceux du dump (aucune saisie depuis le chargement). Sinon pas de `TRUNCATE` : arrêt, décision du propriétaire ;
  - tables : une seule instruction avec la liste complète, sans `CASCADE` (aucune table hors missions n'est touchée) :

```bash
sudo docker exec -i $(sudo docker ps --format '{{.Names}}' | grep portfolio-db) sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
BEGIN;
TRUNCATE freelance."ActivityReportDocument", freelance."_ActivityReportRecipients", freelance."ActivityReport", freelance."MissionPhase", freelance."ContractDocument", freelance."CompanyTool", freelance."WorkstreamTask", freelance."WorkstreamDeliverable", freelance."WorkstreamOpenPoint", freelance."WorkstreamNote", freelance."WorkstreamLink", freelance."Workstream";
COMMIT;
SQL
```

  - objets : chaque clé du préfixe `freelance/missions/` de `portfolio-admin` supprimée (`wrangler r2 object delete`), la liste de la Step 4 faisant foi puisque le préfixe était vide ;
  - contrôle : `count(*)` nul sur chaque table missions et préfixe vide, puis reprise à la Task 3, Step 4 (nouvelle copie de la production en dev).

---

### Task 6 : toolkit sans version Notion du suivi

**Files (hors dépôt, toolkit):** `index.yaml`, `.claude/CLAUDE.md`

- [ ] **Step 1 : retirer le dossier et la branche** (après la Task 5) : ceux que le 08 a recréés pour le suivi de mission (`git worktree list` montre `freelance-toolkit-notion` sur `notion`), ceux du CRM étant déjà retirés par `agents-internes/09`

Run: `git -C <toolkit> worktree remove ../freelance-toolkit-notion && git -C <toolkit> branch -D notion && git -C <toolkit> push origin --delete notion`
Expected: `git worktree list` et `git branch -a` sans `notion`.

- [ ] **Step 2 : `index.yaml`** :
  - pages Missions et bases Chantiers et CRA gardées, marquées gelées et en lecture seule, le suivi vivant dans l'app ;
  - entrée qui cite le skill de CRA propre au client actif (supprimé par le 08) retirée : référence morte ;
  - `grep -n -i "<client>-doc\|<client>-cra" <toolkit>/index.yaml` (nom réel du client substitué dans le terminal seulement) ne rend rien
- [ ] **Step 3 : retirer du `.claude/CLAUDE.md`** les dernières mentions de la version Notion du suivi (dossier, branche, double tenue)
- [ ] **Step 4 : point de reprise (propriétaire)** : commit et PR selon la convention du toolkit

---

### Task 7 : fin de la reprise

**Files:**
- Delete: `scripts/reprise-missions/`
- Modify: `Justfile` (recette `reprise-missions` retirée)

- [ ] **Step 1 : retirer** le script et sa recette, puis `~/reprise-missions/` et les dumps de `dumps/`, objets d'essai du bucket de dev compris
- [ ] **Step 2 : faits pour le registre** : transmis à la session qui le tient (Traitement 7), sans écriture dans ce dépôt. Les destinataires des CRA sont repris à leur date ; les bases Notion du suivi sont gelées et gardées.
- [ ] **Step 3 : vérifier**

Run: `git status --short && test ! -d scripts/reprise-missions && ! grep -n "reprise-missions" Justfile`
Expected: aucun fichier modifié par ce sub-project.

- [ ] **Step 4 : rien à commiter dans ce dépôt** : le script n'y a jamais été commité. Le sub-project se clôt par la PR du toolkit (Task 6).
