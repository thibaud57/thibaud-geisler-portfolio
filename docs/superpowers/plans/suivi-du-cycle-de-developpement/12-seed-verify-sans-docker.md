# Vérifier l'app sans Docker, sur un seed complet : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** permettre à une session du worker de dev de jouer `/verify` sur ce dépôt, sans Docker, sur sa propre base remplie de données fictives dans chaque domaine.

**Architecture:** le Justfile dérive du worktree le nom de la base, le port et les adresses de l'app quand l'isolation est demandée ; un script crée et retire cette base derrière une garde de nom ; le seed se découpe par domaine et un test vérifie qu'il couvre tout le schéma.

**Tech Stack:** just 1.58, Prisma 7, `pg`, `tsx`, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/12-seed-verify-sans-docker-design.md`.

## Global Constraints

- **Isolation** : `CHECKOUT_ISOLATION=true`, dans les variables du worker seulement. Absente ou autre : le comportement actuel, à l'identique.
- **Noms** : base `<base de dev>_run_<8 caractères hexadécimaux>`, le hash étant celui des bases de test (sha256 du chemin du checkout) ; port `3100 + hash % 500` (3100 à 3599, sans port refusé par les navigateurs) ; `NEXT_PUBLIC_SITE_URL` et `BETTER_AUTH_URL` à `http://localhost:<port>`. `PORT` déjà posé l'emporte. `PORT` est exporté, les scénarios le lisent.
- **Garde** : une base ne se crée, ne se vide ni ne se retire que si son nom finit par `_run_<8 hexadécimaux>`.
- **Aucun secret affiché** : ni l'URL de la base ni son mot de passe dans une sortie ou une erreur.
- **Seed** : Acme, Globex, Jane Doe, `example.com`, `acme/agent-veille` ; identifiants fixes ; dates relatives au jour du passage ; aucun fichier écrit dans le stockage ; aucun run actif. Dépôt public.
- **Hors périmètre** : base de dev du poste, purge des bases orphelines du serveur de test, construction de l'image.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate complet à la clôture par `/implement-subproject`, le Justfile et le seed étant des surfaces partagées.
- **Rules** : `prisma/schema-migrations.md`, `vitest/*.md`, `typescript/conventions.md`.

## Review Focus

- **Recette qui en lance une autre** (`dev` appelle `_start`) : l'URL déjà dérivée ne se dérive pas deux fois → test (Task 1).
- **Hors isolation** : `just` n'a pas d'export conditionnel et une chaîne vide écraserait la vraie valeur, la valeur d'origine se réexporte donc telle quelle → contrôle joué sur le poste et en CI (Task 1).
- **Mot de passe avec des caractères encodés dans l'URL** : gardé tel quel → test (Task 1).
- **`db-fresh` pendant que l'app du même worktree tourne** : refus clair plutôt qu'une base retirée sous l'app → contrôle joué (Task 1).
- **Seed joué le dernier jour du mois, un week-end ou en janvier** : mois des CRA et vendredis des revues justes → test (Task 2).

---

### Task 1 : base et port d'un worktree

**Files:**
- Modify: `Justfile`, `src/testing/test-database.ts`, `test-database.test.ts`, `.claude/skills/verify/scripts/_common.mjs`, le fichier d'exemple des variables
- Create: `scripts/run-database.ts`, `scripts/db-sql.ts`

**Interfaces:**
- Consumes : `deriveTestDatabases` (son hash, extrait et partagé), `pg`.
- Produces :
  - `src/testing/test-database.ts` : `runDatabaseUrl(devUrl: string, checkoutPath: string): string`, inchangée si elle porte déjà ce suffixe ; `runPort(checkoutPath: string): number` ; `assertRunDatabase(name: string): void` ;
  - `scripts/run-database.ts url|port|create|recreate|drop`, `scripts/db-sql.ts` (SQL sur l'entrée standard, lignes `a|b` comme `psql -A -t`, valeurs en texte brut, code de sortie non nul sur une erreur), seul exécuteur : `_common.sql` l'appelle ;
  - recettes `db-fresh`, `db-drop`, `db-sql` ; `db` sans Docker sous isolation.

- [ ] **Step 1 : tests** : `it("names one database per checkout")` ; `it("derives a database already derived only once")` ; `it("keeps the credentials and options of the URL as they are")` (mot de passe `p%40ss`) ; `it.each(["app_dev", "app_dev_test_0a1b2c3d_1", "app", "app_dev_run_xyz"])("refuses %s")` ; `it("refuses the database of another checkout")` ; `it("lists the test databases that come from a run database")` ; `it("gives each checkout a port between 3100 and 3599")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/testing/test-database.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : les variables du Justfile (`DATABASE_URL`, `PORT`, les deux adresses) s'évaluent dans une conditionnelle : sous isolation par `shell()` sur `run-database.ts url|port`, aucun calcul dans le Justfile ; sinon, la valeur d'origine. Le script tourne par `node` seul : `just install` passe sur un worktree neuf, base déjà dérivée. `run-database.ts` compare le suffixe reçu au hash du checkout et refuse s'il diffère. `just check` saute ses deux contrôles Docker sous isolation. `drop` retire aussi les bases de test dérivées, chacune sous `assertTestDatabase`. `recreate` refuse tant que le port du worktree répond. Même commande. Expected: PASS.
- [ ] **Step 4 : jouer** : sur le poste sans isolation, `just db`, `just dev`, `just lint` inchangés, `just db-fresh` et `just db-drop` en échec, base de dev intacte (comptes de lignes avant et après) ; dans un worktree jetable avec isolation, `just install`, `just db-fresh`, `just dev`, `just dev-login`, `just verify admin-acces`, `just db-drop` ; `echo 'select 1' | just db-sql` dans les deux.

### Task 2 : seed par domaine

**Files:**
- Modify: `prisma/seed.ts`
- Create: `prisma/seed/ids.ts`, `site.ts`, `crm.ts`, `missions.ts`, `agents.ts`, `dev.ts`, `index.ts`, `src/testing/seed.integration.test.ts`

**Interfaces:**
- Produces : `seedDevData(prisma: PrismaClient, options: { adminEmail: string; now: Date }): Promise<"seeded" | "already_seeded">`, qui lève sur une base non vide ; `prisma/seed.ts` ne fait plus que l'appeler, en important `./seed/index` explicitement (`./seed` se résoudrait sur le fichier) ; `SEED_EXEMPT_MODELS: Readonly<Record<string, string>>` (modèle, raison) dans le test.

- [ ] **Step 1 : tests** : `it("gives data to every model of the schema, or says why not")` (modèles lus dans `Prisma.ModelName`, échec nommant ceux qui manquent) ; `it("adds nothing the second time")` ; `it("refuses a database that already holds other projects")` ; `it("has a mission in progress and no active run")` ; `it.each(["2026-12-31", "2027-01-02", "2028-02-29"])("stays consistent when played on %s")` : un CRA envoyé pour le mois précédent, une revue un vendredi, une action du jour.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/testing/seed.integration.test.ts`. Expected: FAIL, modèles sans donnée nommés.
- [ ] **Step 3 : découper**, passer en dates relatives celles écrites en dur, puis compléter domaine par domaine selon la spec. Exemptions attendues : `Session`, `Account`, `Verification`, `Apikey` (connexion), `McpUploadTicket` (éphémère), `ActivityReportDocument` (fichier du stockage) ; une autre s'écrit avec sa raison.
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.
- [ ] **Step 5 : regarder** : base neuve semée, chaque entrée du menu admin et les pages publiques ouvertes : aucun écran vide sauf les exemptions, accueil et calendrier remplis, aucune erreur de console.

### Task 3 : recette et docs

**Files:**
- Modify: `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/setup-ops/SKILL.md`, `.claude/skills/infra-ops/SKILL.md`, `docs/PRODUCTION.md`

- [ ] **Step 1 : recette** (skill `verify-creator`) :
  - § Lancer, « Sans Docker » : `just db-fresh`, `just dev`, puis `just db-drop` en fin de passage, même après un échec ; puis partout, `allowed-tools` et script de cookies compris, l'adresse annoncée par `just dev` à la place de `http://localhost:3000` ;
  - § Base et logs, clé jetable du serveur MCP : `just db-sql` à la place de `docker exec` et de `psql` ; rejeu d'une migration de données : à jouer sur le poste ;
  - § Image de production : dans le worker, `just stop`, `just build`, copie de `public` et de `.next/static` sous `.next/standalone`, puis `node .next/standalone/server.js` (la sortie est `standalone`, `pnpm start` ne la sert pas) ; l'image reste à jouer sur le poste, à dire dans le rapport ;
  - § Effets et limites : deux passages à la fois permis sous isolation, `agents-portfolio-suppression-depot` écarté par `run_all.mjs` dans ce cas, à dire dans le rapport ;
  - § Pièges : retirer la ligne qui dit les scénarios liés au port 3000, `_common.mjs` lisant `PORT`.
- [ ] **Step 2 : scénarios** : Run: `just verify-all` dans un worktree isolé, `PLAYWRIGHT_BROWSERS_PATH` posé. Expected: tous PASS ; un scénario qui dépend du poste se corrige ici.
- [ ] **Step 3 : docs** : variable dans PRODUCTION (skill `production-doc`) ; recettes dans `setup-ops` ; `db-fresh`, `db-drop` et `db-sql` dans `infra-ops` (`db-sql` hors des `allowed-tools` : il écrit sans garde sur la base du poste).

### Task 4 : mise en service dans le worker

**Files (`agent-os`):**
- Modify: `docs/PRODUCTION.md`

- [ ] **Step 1 : variables du worker (propriétaire)** : ajouter `CHECKOUT_ISOLATION=true`, sans `PORT`, à la copie des variables destinée au worker, jamais à celle du poste (la créer, complète, si elle manque), puis `just sync-local-files <hôte>` depuis `agent-os`, `--dry-run` d'abord. Un worktree déjà créé ne reçoit pas la nouvelle valeur.
- [ ] **Step 2 : navigateur du worker (propriétaire)**, une fois ce sub-project sur `develop` : dans `worker-dev`, sur un worktree neuf de ce dépôt, `just install`, `just db-fresh`, `just dev`, `just verify admin-acces`, `just db-drop`. Deux issues : PASS, passer au Step 3 ; révision de Chromium absente, soit `agent-os` installe aussi celle du `playwright-core` du dépôt, soit les scénarios passent `executablePath` (`openBrowser` de `_common.mjs`), puis rejouer.
- [ ] **Step 3 : run réel (propriétaire)** : une fois la mémoire du worker réglée (ESLint demande 3 Go de tas et `tsc` 2 Go, relevé le 2026-12-26, pour 3 Go en tout sur `worker-dev`), lancer deux petites cartes de ce projet en même temps. Attendu : `/verify` joué jusqu'au verdict dans les deux, captures dans le fil, aucun rejet du criblage sur `localhost`, aucune base `_run_` restante, bases de test comprises.
- [ ] **Step 4 : Checklist Intégration des dépôts pilotés** d'`agent-os` (skill `production-doc`) : ses items couvrent tous les dépôts pilotés, les annoter pour ce dépôt sans les cocher ni les lever en entier (recette jouable, avec sa date ; « un seul `/verify` à la fois » levé pour lui) ; motif `_run_` ajouté aux bases orphelines à purger. Point de reprise (propriétaire) pour le commit et la PR.
