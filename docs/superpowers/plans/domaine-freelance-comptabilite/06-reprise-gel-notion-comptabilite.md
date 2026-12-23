# Reprise et gel de la comptabilité Notion : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** reprendre dans l'app les factures et les déclarations URSSAF et TVA tenues dans Notion avec leurs PDF du Drive, en contrôlant les montants calculés contre les formules Notion, les charger en production et geler les trois bases de comptabilité.

**Architecture:**
- Une session Claude lit Notion et le Drive, puis écrit hors de tout dépôt un `reprise.json` et un `releve.md`.
- Un script jetable `scripts/reprise-comptabilite/` valide le fichier par les schémas des formulaires, compare les montants, dépose les fichiers dans le bucket de dev et écrit les fiches en une transaction, dans une copie de la production.
- Seules les trois tables comptables et leurs objets partent en production.
- Exécution inline : chaque geste du propriétaire (admin, Notion, Drive, VPS, Wrangler, toolkit) est un point de reprise.

**Tech Stack:** TypeScript par `tsx`, Prisma 7, Zod 4, MCP Notion et connecteur Drive (session), PostgreSQL (`pg_dump`, `pg_restore`), Wrangler (R2), git.

**Spec:** `docs/superpowers/specs/domaine-freelance-comptabilite/06-reprise-gel-notion-comptabilite-design.md`. Précédent direct : `docs/superpowers/plans/domaine-freelance-missions/10-reprise-gel-notion-missions.md`. Il s'appuie sur les plans du même dossier :
- `01` : `invoiceCreateSchema`, `invoiceAmounts`, `rateAt`, `rateDateOf`, `checkInvoiceNumber`, `invoiceFileKey`, `INVOICE_FILE_EXTENSIONS` ;
- `03` : `urssafDeclarationInputSchema`, `vatDeclarationInputSchema`, `urssafAmounts`, `vatAmounts`, `urssafDefaultDueOn`, `declarationFileKey`.

## Global Constraints

- **Prérequis** : plans 01 à 05 implémentés et déployés, PR du toolkit du 05 ouverte et non fusionnée, reprise des missions chargée en production, tables `Invoice`, `UrssafDeclaration` et `VatDeclaration` de production vides (fiches d'essai du 05 supprimées).
- **Données hors du dépôt** : `reprise.json`, `releve.md`, `essai.json` et `fichiers/` sous `~/reprise-comptabilite/` ; dumps dans `dumps/` (ignoré par git). Aucun nom réel, identifiant Notion ou Drive, montant ni taux personnel dans un fichier du dépôt ou un message de commit.
- **Gardes du script** : il refuse toute `DATABASE_URL` dont l'hôte n'est pas `localhost` ou `127.0.0.1` ou dont la base n'est pas `portfolio_reprise`, avant toute lecture du fichier. `--write` refuse aussi un `R2_ADMIN_BUCKET` autre que `portfolio-admin-dev`.
- **Base à part** : tout se joue dans `portfolio_reprise`, créée pour la reprise et supprimée à la fin (Task 7), seule base locale à recevoir des données réelles. Aucune base de dev n'est vidée ni rechargée, ni `portfolio_dev`, partagée entre les checkouts, ni celle du worktree. `just db-restore` et `just db-dump` visent `portfolio_dev` en dur : ne pas les employer ici. Les commandes du plan nomment la base et le conteneur (`docker exec`), pas `docker compose`, qui vise un autre projet depuis un worktree. Une base se recrée par `dropdb` puis `createdb` à son nom, jamais par `migrate reset`, qui vide celle de la `DATABASE_URL` quelle qu'elle soit.
- **Fenêtre** : jusqu'au gel (Task 3), la comptabilité continue dans Notion par le skill, jamais dans l'app (ni admin, ni assistant), dont les lignes « À établir » s'affichent pourtant dès la mise en production du 02 : une seule facture enregistrée là bloque la reprise. De la copie de la production (Task 3) au chargement (Task 5), aucune écriture comptable nulle part et aucun CRA, phase, mission ni entreprise modifié ou supprimé en production, les factures s'y rattachant. La PR du toolkit se fusionne après le chargement. Le script s'écrit et s'essaie (Task 1) avant le gel.
- **Quota Notion** : le mode `sql` de `notion-query-data-sources` est partagé par tout l'espace de travail. Il ne sert qu'au relevé de gel (compte et plus récente « Dernière modification »), une requête par base. Deux relevés sont espacés d'une heure au moins. Quota atteint : arrêt, attente, reprise à la requête interrompue, jamais un relevé estimé. Les fiches se lisent en mode `view` ou `rows`.
- **Correspondances et règles** : tableau et règles de reprise du spec. Aucune date ni aucun montant inventé. Un point non tranché passe au relevé.
- **Commentaires** : le pourquoi seulement, en français.
- **tdd_scope none** : aucun test unitaire. Le script se vérifie sur un fichier d'essai fictif (Acme, Globex, Initech), puis par la simulation, le contrôle des montants et les comptes.

## Review Focus

- **Montant Notion et montant de l'app différents d'un centime** : signalé avec les deux valeurs, jamais arrondi pour tomber juste. Essai en Task 1.
- **Facture dont le mois n'a pas de CRA ou dont le cocontractant diffère de celui de la phase** : `Issue` en simulation, aucune écriture. Essai en Task 1.
- **Fichier du Drive tronqué ou interverti** : taille différente des métadonnées, ou numéro lu dans le PDF différent de celui de la fiche. Contrôle en Task 4.
- **Transaction en échec après le dépôt des fichiers** : chaque objet déposé est retiré, aucun orphelin. Revue de `index.ts` en Task 1.
- **Table comptable non vide en production au moment du chargement** : arrêt avant `pg_restore`. Contrôle en Task 5.

---

### Task 1 : script de reprise et simulation sur un fichier d'essai

**Files:**
- Create: `scripts/reprise-comptabilite/import-file.ts`, `check-amounts.ts`, `write.ts`, `index.ts`, `tsconfig.tsx.json` (bâtis sur `git show 01297f4^:scripts/reprise-notion/<fichier>`)
- Modify: `Justfile` (recette `reprise-comptabilite FILE *FLAGS`, sur le modèle de `git show 0fa3739^:Justfile` l.42-44)

**Interfaces:**
- Produces (`import-file.ts`) :
  - `importFileSchema` et `type ImportFile` : listes `invoices`, `urssafDeclarations`, `vatDeclarations`. Chaque entrée porte sa `key` et s'il y a lieu, un `filePath` relatif à `~/reprise-comptabilite/fichiers/`. Une facture passe par `invoiceCreateSchema` (`activityReportId` de l'app, taux de TVA en pourcentage) et porte `contractorName` et `notion: { status, htCents, vatCents, ttcCents, contributionsCents, netAfterContributionsCents, taxProvisionCents, netCents }` (`ttcCents` nul en franchise). Une déclaration passe par son schéma, étendu de sa période, de ses montants figés et d'un bloc `notion`, présent même « À déclarer » : `status`, `linkedInvoiceNumbers`, puis `revenueEuros` et `contributionsEuros` (URSSAF) ou `baseCents`, `collectedCents`, `payableCents` et `imputedDepositMonths` (TVA).
  - `type Issue = { key: string; message: string; accepted?: true }` ; le fichier porte `acceptedIssues: { key: string; message: string }[]`, les écarts que le propriétaire a acceptés.
  - `prepare(file: ImportFile, filesDir: string): Promise<{ prepared: Prepared; issues: Issue[] }>` : clés, numéros et périodes uniques, `checkInvoiceNumber`, fichiers présents, extension (`INVOICE_FILE_EXTENSIONS` ou `MISSION_DOCUMENT_EXTENSIONS`), plafond `MAX_FILE_BYTES`, taux de TVA strictement entre 0 et 1 refusé (fraction Notion non convertie).
- Produces (`check-amounts.ts`) : `checkAmounts(p: Prepared, tx: Prisma.TransactionClient): Promise<Issue[]>`, une `Issue` par valeur différente, message « <montant> : Notion <x>, app <y> ». Factures : `invoiceAmounts` au taux de `rateDateOf`. URSSAF : `urssafAmounts` et factures liées. TVA : `vatAmounts`, factures liées et acomptes imputés comparés à `imputedDepositMonths`. Statut déduit par l'app comparé à `notion.status` pour chaque fiche.
- Produces (`write.ts`) :
  - `checkReferences(p: Prepared): Promise<Issue[]>` : CRA présent, cocontractant de sa phase égal à `contractorName`, une facture par mission et par mois, TJM différent de celui de la phase signalé ;
  - `assertAccountingTablesEmpty(): Promise<void>` (lève en nommant la table) ;
  - `uploadFiles(p: Prepared): Promise<UploadedFiles>` (clés par `invoiceFileKey` et `declarationFileKey`) et `removeUploaded(files: UploadedFiles): Promise<void>` ;
  - `writeAll(p: Prepared, files: UploadedFiles | null, tx: Prisma.TransactionClient): Promise<Counts>` : une facture recopie `opportunityId`, `month`, `phaseId` et le cocontractant de son CRA ; `type Counts = Readonly<Record<"invoice" | "urssafDeclaration" | "vatDeclaration", number>>`.

- [ ] **Step 1 : reprendre l'ossature du `20`** (lecture du fichier, rapport, garde de base, tsconfig qui résout `server-only` vers `__mocks__/server-only.ts`) et la recette du `Justfile`
- [ ] **Step 2 : écrire `import-file.ts`, `check-amounts.ts` et `write.ts`** aux interfaces ci-dessus
- [ ] **Step 3 : écrire `index.ts`** :
  - **simulation par défaut** : `prepare`, `checkReferences`, puis `writeAll` et `checkAmounts` dans une transaction sans fichiers, comptes relus, puis annulation. Rapport : comptes par table, `Issue` ouvertes puis acceptées ;
  - **`--write`** : refus s'il reste une `Issue` ouverte, puis garde du bucket, `assertAccountingTablesEmpty`, `uploadFiles`, transaction, `removeUploaded` si elle échoue.
- [ ] **Step 4 : créer la base de reprise et la semer** : `docker exec -i thibaud-geisler-portfolio-postgres-1 sh -c 'createdb -U "$POSTGRES_USER" portfolio_reprise'` ; le propriétaire met `portfolio_reprise` comme nom de base dans la `DATABASE_URL` du `.env` du checkout, valeur d'origine notée ; `just --command pnpm prisma migrate status` nomme `portfolio_reprise`, sinon arrêt ; puis `just --command pnpm prisma migrate deploy` et `just db-seed` (le seed crée l'éditeur fictif, qu'aucun écran ne crée). M1 à M5 désignent les cinq derniers mois écoulés au jour de l'essai, du plus ancien au plus récent, pour que périodes et statuts ne dépendent pas de l'horloge. Puis dans l'admin : Acme, Globex, une mission Acme via Globex (phase de TJM 600, CRA de M1 à M5, 19,5 jours en M1 et 20 ensuite), l'entreprise rattachée à l'entité légale de l'éditeur (à rattacher si le seed ne le fait pas), un taux au 1er de M1 (25,8 %, provision 10 %)
- [ ] **Step 5 : fichier d'essai fictif** `~/reprise-comptabilite/essai.json` :
  - facture de M1 (`F<AAAAMM de M1>-1`, émise le dernier jour de M1, payée en M2), TVA 20 %, montants du scénario 1 du spec 01, avec un PDF ; facture de M2 (`F<AAAAMM de M2>-2`) en franchise, impayée ;
  - déclaration URSSAF de M2 déclarée, un acompte 3514 et la CA12 de l'exercice précédent ;
  - quatre fiches fautives, chacune sur son mois pour ne lever qu'une `Issue` : facture de M3 dont le HT Notion diffère d'un centime, facture de M4 au cocontractant Initech, facture de M5 au taux de TVA `0.2`, facture du mois précédant M1, sans CRA.
- [ ] **Step 6 : simuler**

Run: `just reprise-comptabilite ~/reprise-comptabilite/essai.json`
Expected: les quatre `Issue` ci-dessus, l'écart d'un centime montrant ses deux valeurs, comptes par table, aucune écriture.

- [ ] **Step 7 : écrire l'essai corrigé** (fiches fautives retirées), sous le bucket de dev ; `--write` affiche chaque clé déposée, copiée dans `releve.md` pour la suppression de la Task 7 (le bucket de dev est partagé, son préfixe `freelance/comptabilite/` ne se vide jamais en bloc)

Run: `just reprise-comptabilite ~/reprise-comptabilite/essai.json --write`
Expected: les deux factures dans le Journal aux montants du fichier, le PDF ouvrable, la déclaration de M2 « Déclarée » à ses montants figés, la CA12 qui impute l'acompte.

- [ ] **Step 8 : vérifier les gardes** :
  - `DATABASE_URL=postgresql://u:p@db.example.com:5432/portfolio just reprise-comptabilite ~/reprise-comptabilite/essai.json` : refus avant lecture ;
  - un second `--write` : refus nommant une table comptable non vide.

---

### Task 2 : taux et régime de TVA en production

**Files:** aucun

- [ ] **Step 1 : point de reprise (propriétaire)**, dans l'admin de production, sur la fiche de sa société :
  - une ligne de taux par période que la base Notion distingue ; provision d'une année non arrêtée : celle de la formule Notion ;
  - régime de TVA : date de début du régime en vigueur et périodicité des CA3.
- [ ] **Step 2 : contrôler (session)** : `comptabilite_query` sur `accounting-rate`, en lecture seule, rend une ligne en vigueur pour chaque date de paiement de la base Facturation.

---

### Task 3 : gel des bases Notion et copie de la production

**Files:** aucun dans le dépôt (`dumps/`, ignoré)

- [ ] **Step 1 : contrôle d'avant gel (session)** : chaque exercice de TVA antérieur au régime saisi en Task 2 a ses lignes dans la base Déclarations TVA (CA12 et acomptes, « À déclarer » compris) ; une ligne manquante se crée dans Notion avant le verrou, ces périodes n'entrant dans l'app que par la reprise. Puis point de reprise (propriétaire) : propriété « Dernière modification » ajoutée aux bases qui ne l'ont pas, bases Facturation, Déclarations URSSAF et Déclarations TVA verrouillées, date du gel notée dans `~/reprise-comptabilite/releve.md`.
- [ ] **Step 2 : relevé d'avant l'export** : compte et plus récente « Dernière modification » de chaque base (§ Quota Notion), notés dans `releve.md`.
- [ ] **Step 3 : dump de la production (propriétaire, guidé)** :
  - le checkout est à la version déployée : même dernière migration des deux côtés (`_prisma_migrations`), sinon arrêt ;
  - sur le VPS, `pg_dump -Fc --data-only --exclude-schema=auth --exclude-schema=dev` dans le conteneur de la base, puis `docker cp` et `scp` vers `dumps/prod-<AAAA-MM-JJ>.dump` ;
  - `count(*)` des trois tables comptables de production, tous nuls, notés dans `releve.md`.
- [ ] **Step 4 : charger dans `portfolio_reprise`**, app arrêtée, après le même contrôle du nom de la base qu'en Task 1, Step 4. Les migrations remplissent déjà `Address`, `LegalEntity` et `DataProcessing` : sans les vider, la restauration échoue sur leurs clés.

```bash
docker exec -i thibaud-geisler-portfolio-postgres-1 sh -c 'dropdb -U "$POSTGRES_USER" portfolio_reprise && createdb -U "$POSTGRES_USER" portfolio_reprise'
just --command pnpm prisma migrate deploy
docker exec -i thibaud-geisler-portfolio-postgres-1 sh -c 'psql -U "$POSTGRES_USER" -d portfolio_reprise -v ON_ERROR_STOP=1' <<'SQL'
truncate public."Address", public."LegalEntity", public."DataProcessing" cascade;
SQL
docker exec -i thibaud-geisler-portfolio-postgres-1 sh -c 'pg_restore -U "$POSTGRES_USER" -d portfolio_reprise --data-only --disable-triggers --single-transaction' < dumps/prod-<AAAA-MM-JJ>.dump
```

Expected: restauration sans erreur (une seule l'annule entière) ; les missions, leurs CRA et les taux de la Task 2 présents dans l'admin local, où le compte se recrée à la première connexion Google, le dump excluant `auth`.

---

### Task 4 : export de Notion et du Drive, reprise en dev

**Files:** aucun dans le dépôt (`~/reprise-comptabilite/`)

- [ ] **Step 1 : fichiers du Drive** :
  - la session dresse, par le connecteur, la liste des PDF de facture et des justificatifs (nom, taille, fiche visée) dans `releve.md` ;
  - point de reprise (propriétaire) : téléchargement dans `~/reprise-comptabilite/fichiers/` ;
  - la session compare chaque taille aux métadonnées et le numéro lu dans chaque PDF de facture à celui de sa fiche ; un fichier qui diffère est écarté.
- [ ] **Step 2 : export (session)** :
  - les trois bases, valeurs des formules comprises ; missions et CRA par `missions_query` et `missions_fetch` de production, en lecture seule ;
  - `reprise.json` au format d'`ImportFile`, selon le tableau et les règles du spec ; `releve.md` des points à trancher ;
  - relevé de la Task 3 refait, espacé d'une heure au moins : un écart renvoie à l'export.
- [ ] **Step 3 : simuler**

Run: `just reprise-comptabilite ~/reprise-comptabilite/reprise.json`
Expected: aucune erreur de validation ; `Issue` reportées au relevé, chaque écart de montant avec ses deux valeurs.

- [ ] **Step 4 : point de reprise (propriétaire)** : un écart de montant entre Notion et l'app se confronte d'abord au PDF Indy (HT, TVA, TTC imprimés) ; s'il contredit l'app, STOP, la décision « source des montants » du 01 se rouvre. Chaque écart se tranche ensuite au relevé (taux à corriger dans l'admin de production, puis retour à la Task 3, Step 3 ; saisie Notion erronée ; écart accepté, ajouté à `acceptedIssues`). Simulation rejouée sans `Issue` ouverte.
- [ ] **Step 5 : écrire**, le relevé de la Task 3 refait une dernière fois et inchangé

Run: `just reprise-comptabilite ~/reprise-comptabilite/reprise.json --write`
Expected: écriture faite, fichiers déposés dans `portfolio-admin-dev`, leurs clés copiées dans `releve.md`.

- [ ] **Step 6 : contrôler en dev**, résultats notés dans `releve.md` : comptes égaux à ceux du JSON ; total HT, TVA et net réel du Journal égaux aux sommes Notion, aux écarts acceptés près ; aucun rang manquant non expliqué ; chaque PDF et justificatif s'ouvre.

---

### Task 5 : chargement des tables comptables en production

**Files:** aucun dans le dépôt (`dumps/`)

- [ ] **Step 1 : contrôle (propriétaire, guidé)** : sauvegarde Dokploy de `portfolio-db` lancée à la main et réussie, datée du jour (`docs/PRODUCTION.md` § Backup & Recovery) ; `sudo docker ps --format '{{.Names}}' | grep portfolio-db` rend un seul conteneur ; `count(*)` nul sur les trois tables de production et préfixe `freelance/comptabilite/` de `portfolio-admin` vide, notés dans `releve.md` (ce relevé autorise le retour arrière de la Step 6) ; sinon arrêt.
- [ ] **Step 2 : dump des tables comptables de `portfolio_reprise`** (noms cités entre guillemets doubles, sans quoi `pg_dump` les plie en minuscules)

```bash
docker exec -i thibaud-geisler-portfolio-postgres-1 sh -c 'set --; for t in Invoice UrssafDeclaration VatDeclaration; do set -- "$@" -t "freelance.\"$t\""; done; pg_dump -U "$POSTGRES_USER" -d portfolio_reprise -Fc --data-only "$@"' > dumps/comptabilite-<AAAA-MM-JJ>.dump
```

Contrôle : `docker exec -i thibaud-geisler-portfolio-postgres-1 sh -c 'pg_restore -l' < dumps/comptabilite-<AAAA-MM-JJ>.dump | grep -c "TABLE DATA"` rend `3`.

- [ ] **Step 3 : chargement (propriétaire, guidé)**, avant les fichiers : `scp` vers le VPS, `docker cp` vers `/tmp/comptabilite.dump`, puis

```bash
sudo docker exec $(sudo docker ps --format '{{.Names}}' | grep portfolio-db) sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --data-only --single-transaction /tmp/comptabilite.dump'
```

Sans `--disable-triggers`, pour que les clés étrangères se vérifient. Une erreur annule tout. `count(*)` de chaque table égal à celui de dev, noté dans `releve.md`.

- [ ] **Step 4 : fichiers (propriétaire, guidé)** : chaque `fileKey` des trois tables copié de `portfolio-admin-dev` vers `portfolio-admin` (`wrangler r2 object get`, puis `put`), liste des clés dans `releve.md`, chaque objet relu en production et comparé par hash.
- [ ] **Step 5 : vérifier en production** : contrôles de la Task 4, Step 6 ; comptes du CRM et des missions égaux à ceux du dump de la Task 3. Un échec : Step 6. Sinon point de reprise (propriétaire) : fusion de la PR du toolkit du 05 et la comptabilité reprend dans l'app.
- [ ] **Step 6 : retour arrière (seulement si un contrôle échoue)**, si le relevé de la Step 1 porte des comptes nuls et que rien n'a été saisi depuis ; sinon arrêt et décision du propriétaire

```bash
sudo docker exec -i $(sudo docker ps --format '{{.Names}}' | grep portfolio-db) sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
BEGIN;
TRUNCATE freelance."Invoice", freelance."UrssafDeclaration", freelance."VatDeclaration";
COMMIT;
SQL
```

Puis chaque clé de la liste de la Step 4 supprimée (`wrangler r2 object delete`), comptes nuls et préfixe vide constatés, reprise à la Task 3, Step 3.

---

### Task 6 : toolkit, bases gelées

**Files (hors dépôt, toolkit):** `index.yaml`, `.claude/CLAUDE.md`, `.claude/skills/missions-doc/SKILL.md`

- [ ] **Step 1 : `index.yaml`** : les trois bases (`db-facturation`, `db-declarations-urssaf`, `db-declarations-tva`) reçoivent une `description` « Gelée le AAAA-MM-JJ, lecture seule », comme les bases des missions ; la page Comptabilité reste sans annotation (ses règles et ses échéances annuelles restent la référence) ; exception de création « pour la Comptabilité » retirée de la base Entreprises.
- [ ] **Step 2 : `.claude/CLAUDE.md` et `missions-doc`** : dernières mentions de Notion comme source de la comptabilité retirées ; la page Finance & Trésorerie reste la référence des règles et des seuils, les taux appliqués vivant dans l'app ; dans `missions-doc`, la ligne « Mission N » ne cite plus la comptabilité.
- [ ] **Step 3 : vérifier**

Run: `grep -n -A5 "db-facturation\|db-declarations" <toolkit>/index.yaml` puis `grep -n -i "comptabilit" <toolkit>/.claude/CLAUDE.md <toolkit>/.claude/skills/missions-doc/SKILL.md`
Expected: les trois bases gelées et datées, plus aucune écriture Notion permise pour la comptabilité.

- [ ] **Step 4 : point de reprise (propriétaire)** : commit et PR selon la convention du toolkit

---

### Task 7 : fin de la reprise

**Files:**
- Delete: `scripts/reprise-comptabilite/`
- Modify: `Justfile` (recette `reprise-comptabilite` retirée)

- [ ] **Step 1 : retirer**, une fois la production vérifiée (Task 5, Step 5), dans cet ordre :
  - du bucket `portfolio-admin-dev`, chaque clé notée dans `releve.md` (essai et vraies pièces, déposées là avant leur copie en production), une à une ;
  - du VPS, les dumps de la Task 3 et de la Task 5, sur l'hôte et dans `/tmp` du conteneur ;
  - en local, les dumps de `dumps/` ; le propriétaire remet la `DATABASE_URL` d'origine, puis `docker exec -i thibaud-geisler-portfolio-postgres-1 sh -c 'dropdb -U "$POSTGRES_USER" portfolio_reprise'` ;
  - le script, sa recette, puis `~/reprise-comptabilite/` en dernier, `releve.md` portant la liste des clés. Plus aucune donnée réelle hors de la production
- [ ] **Step 2 : vérifier**

Run: `git status --short && test ! -d scripts/reprise-comptabilite && ! grep -n "reprise-comptabilite" Justfile`
Expected: aucun fichier modifié par ce sub-project.

- [ ] **Step 3 : rien à commiter dans ce dépôt** : le script n'y est jamais commité. Le sub-project se clôt par la PR du toolkit (Task 6).
