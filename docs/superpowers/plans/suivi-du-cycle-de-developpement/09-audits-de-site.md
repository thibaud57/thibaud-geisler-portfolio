# Audits d'un site en ligne : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ajouter à l'audit du dépôt celui du site en ligne d'un projet (SEO, Core Web Vitals, accessibilité) : la commande qui l'exécute, le run d'`agent-os` qui la lance et son choix dans l'app.

**Architecture:**
- **Configuration globale** : commande `audit-site`, sœur d'`audit-repo`, un sous-agent par domaine.
- **`agent-os`** : une adresse facultative sur le run d'audit choisit la commande ; trois catégories et une page de plus sur un constat.
- **Ce dépôt** : l'adresse sur le projet, le type sur l'audit, les mêmes écrans.

**Tech Stack:** Claude Code (commande, Playwright, PageSpeed Insights) ; Python 3.14, pydantic, Alembic et pytest pour `agent-os` ; Next.js 16, Prisma 7, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/09-audits-de-site-design.md`. Maquette, copie locale `.design-sync/maquette/` du checkout principal : `isAudits`, `dlgAuditForm`, `isDevProjectForm`.

## Global Constraints

- **Dépôts** : chemins relatifs à la racine de chacun, `agent-os` étant le dossier voisin `../agent-os` et la configuration globale de Claude Code son propre dépôt. Commit, PR et release y sont des « points de reprise (propriétaire) ».
- **Valeurs** : commande `audit-site "<adresse>" .agent-os/findings.json` ; catégories `seo`, `performance`, `accessibility`, libellés « SEO », « Vitesse », « Accessibilité » ; types « Dépôt », « Site » ; titres « Audit du dépôt », « Audit du site ».
- **Adresse** : `https`, nom de domaine public dont le dernier label est alphabétique ou commence par `xn--`, sans point final (ni adresse IP v4 ou v6, ni `localhost`, ni suffixe réservé : `.local`, `.internal`, `.lan`, `.home.arpa`, `.test`, `.localhost`), sans port, identifiants, paramètres ni fragment, chemin en lettres, chiffres, `/`, `-`, `_`, `.` et `~`, 200 caractères au plus. La chaîne brute est validée par motif avant tout découpage (`urlsplit` efface tabulations et retours à la ligne). Même règle dans `agent-os` et dans l'app.
- **Texte d'échec d'un audit de site** : « Aucun constat rendu : voir le fil du run. »
- **Bornes de la commande** : 20 pages pour le SEO, 5 pour la vitesse et l'accessibilité, 100 constats.
- **Lecture seule** : requêtes `GET`, aucun formulaire envoyé, aucune connexion.
- **Clé PageSpeed Insights** (`PAGESPEED_API_KEY`) : nécessaire à la mesure de vitesse, posée par le propriétaire avant la mise en production ; réglage `SecretStr | None` dans le code, worker dev seul, jamais loguée ni affichée.
- **Données fictives** : `https://veille.example.com`, « Agent de veille ». Dépôt public.
- **Aucun commit en cours de plan** dans ce dépôt ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `prisma/schema-migrations.md`, `zod/schemas.md`, `modelcontextprotocol-server/*.md`, `shadcn-ui/admin.md`, `design/claude-design.md`.

## Review Focus

- **Adresse interne** (`https://localhost`, IP privée, nom sans point) : refusée des deux côtés, l'audit tournant sur le réseau du serveur → tests (Tasks 2 à 4).
- **Contrat d'`audit-repo`** : un fichier de constats sans page reste accepté → test (Task 2).
- **Audit de site qui masque ceux du dépôt** : jamais, la règle du dernier audit vaut par type → test (Task 4).
- **Site à politique de sécurité stricte** : axe-core injecté quand même, depuis l'image en lecture seule → prouvé dans l'image du worker (Task 2).
- **Adresse changée après un audit** : l'audit garde l'adresse qu'il a visitée → test (Task 4).

---

### Task 1 : commande `audit-site`

**Files (configuration globale):**
- Create: `commands/audit-site.md`

- [ ] **Step 1 : branche** `feat/commande-audit-site` dans le dépôt de configuration, depuis sa branche d'intégration à jour
- [ ] **Step 2 : écrire la commande** par `Skill[command-creator]`, sur la structure d'`audit-repo` : frontmatter `description`, `argument-hint: <adresse> <fichier des constats>`, `allowed-tools` (`Read`, `Write`, `Bash` et les outils `mcp__plugin_playwright_playwright__*` employés) ; fichier des constats absent des arguments : arrêt avec `Usage : audit-site <adresse> <fichier des constats>` ; règle « Aucune question » ; phases contexte (accueil, `robots.txt`, `sitemap.xml`, choix des pages), sous-agents, vérification de chaque constat, écriture puis relecture du fichier, message final (constats par gravité et par catégorie, trois plus sévères, domaines non mesurés) ; règles de preuve, de gravité, de confidentialité et de lecture seule reprises dans ses termes. Un constat porte `page` (chemin sur le site) et `path` seulement si le fichier est retrouvé dans le dépôt courant.
- [ ] **Step 3 : domaines** : un sous-agent par domaine, un seul pilote le navigateur : accessibilité en séquence ; SEO et vitesse par `curl`, en parallèle. Vitesse : API PageSpeed Insights avec `$PAGESPEED_API_KEY`, développée par le shell et jamais affichée, réponse filtrée par `jq`. Accessibilité : `browser_run_code_unsafe` avec `page.addInitScript({ path })`, que la politique de sécurité du site ne bloque pas, rechargement puis `axe.run()` ; chemin `/opt/tools/node_modules/axe-core/axe.min.js`, ou `AXE_CORE_PATH` quand il est posé (poste).
- [ ] **Step 4 : bornes de la visite** : avant de donner une adresse au navigateur, la résoudre et la sonder par `curl` sans `-L` (`%{redirect_url}`) ; une adresse privée ou locale arrête l'audit ; la visite reste sur l'hôte fourni, une redirection ou un lien du sitemap vers un autre hôte se note sans se suivre. Site injoignable : la commande n'écrit pas le fichier des constats, `agent-os` rend alors le run en échec.
- [ ] **Step 5 : gravités** : page importante non indexable ou inaccessible au clavier `critical` ; Core Web Vital « mauvais », contraste insuffisant sur un texte courant `high` ; métadonnée absente, Core Web Vital « à améliorer » `medium` ; optimisation `low`. Domaine non mesuré : un constat `low` qui dit pourquoi.
- [ ] **Step 6 : essai sur le poste**, clé PageSpeed Insights posée et `AXE_CORE_PATH` sur une copie d'`axe-core` : depuis un dépôt dont le site est en ligne, `claude -p "exécute audit-site <adresse> <fichier du scratchpad>"`. Expected: fichier valide, au moins un constat par domaine ou son constat « non mesuré », aucun `POST` déclenché par la session (hors requêtes que la page émet seule), clé absente de la sortie.
- [ ] **Step 7 : point de reprise (propriétaire)** : commit et PR du dépôt de configuration, fusionnée avant la Task 2.

### Task 2 : audit d'un site dans `agent-os`

**Files (`agent-os`):**
- Modify: `src/agent_os/domain/runs.py`, `src/agent_os/domain/profiles.py`, `src/agent_os/domain/findings.py`, `src/agent_os/wire/findings.py`, `src/agent_os/profiles/parsing.py`, `src/agent_os/worker/execution.py`, `src/agent_os/worker/scanners.py`, `src/agent_os/store/models.py`, `src/agent_os/store/findings.py`, `src/agent_os/telegram/rendering.py`, `src/agent_os/settings.py`, `compose.yaml`, fichier d'exemple des variables, `docker/tools/package.json`, `docker/tools/package-lock.json`
- Create: une migration par `just db-migrate site_audit_findings`
- Modify: `tests/helpers/runs.py`, `tests/helpers/findings.py`, `tests/domain/test_runs.py`, `tests/domain/test_profiles.py`, `tests/profiles/test_parsing.py`, `tests/worker/test_execution.py`, `tests/api/test_findings_wire.py`, `tests/store/test_findings.py`, `tests/migrations/test_findings.py`, `tests/telegram/test_rendering.py`, `tests/test_settings.py`
- Modify: `docs/ARCHITECTURE_AUTOMATION.md`, `docs/ARCHITECTURE.md`, `docs/BRAINSTORM.md`, `docs/PRODUCTION.md`, `docs/VERSIONS.md`, `.claude/rules/playwright-mcp/configuration.md`

**Interfaces:**
- Produces :
  - `AuditRun.site: str | None = None`, validé dans `__post_init__` (`RunFieldError("site")`) ;
  - `FindingCategory.SEO`, `PERFORMANCE`, `ACCESSIBILITY` ; `Finding.page: str | None`, `FindingIn.page` (commence par `/`, 500 caractères), `FindingSummaryOut.page` ;
  - `SITE_AUDIT_COMMAND: Final = "audit-site"` (`domain/profiles.py`) ; message d'un audit de site : `exécute audit-site "<adresse>" .agent-os/findings.json` ; `profile_for(RunType.AUDIT)` inchangé, la commande d'un site se choisit dans `_dev_command_message` ;
  - préparation d'un audit extraite de `prepare_audit_input` (refus des liens qui sortent du worktree, suppression d'un `FINDINGS_PATH` préexistant), jouée pour les deux audits ; gitleaks et Dependabot pour le seul dépôt ;
  - `run_label` : « <dépôt> (audit du site) ».

- [ ] **Step 1 : branche** `feat/audit-de-site` depuis `develop` à jour
- [ ] **Step 2 : tests** : `test_profiles.py` : message d'un site, message d'un dépôt inchangé ; `test_parsing.py` : `https://veille.example.com` et `https://veille.example.com/fr` acceptées ; `http://…`, `https://localhost`, `https://10.0.0.1`, `https://127.0.0.1`, `https://169.254.169.254`, `https://[::1]`, `https://veille.internal`, `https://127.1`, `https://0x7f.0.0.1`, `https://localhost.`, point final, tabulation, chemin avec guillemet ou retour à la ligne, port, identifiants, paramètres refusés, champ nommé sans sa valeur ; `test_execution.py` : `test_a_site_audit_runs_no_scanner`, `test_a_site_audit_clears_a_stale_findings_file`, `test_a_repo_audit_still_runs_both` ; `test_findings_wire.py` : `test_accepts_a_page_and_the_site_categories`, `test_accepts_a_file_without_page` ; `test_rendering.py` : libellé sans adresse ; `test_settings.py` : clé facultative ; migration : insertion des trois catégories, montée puis descente
- [ ] **Step 3 : constater l'échec** : Run: `just pytest tests/domain tests/profiles tests/worker/test_execution.py tests/api/test_findings_wire.py tests/store/test_findings.py tests/migrations/test_findings.py tests/telegram/test_rendering.py tests/test_settings.py -x -q`. Expected: FAIL.
- [ ] **Step 4 : implémenter** : l'autogenerate ne voit pas une valeur d'enum ajoutée, écrire à la main `ALTER TYPE dev.finding_category ADD VALUE IF NOT EXISTS` pour `seo`, `performance` et `accessibility` ; le downgrade supprime les findings de ces catégories (et leurs événements) puis la colonne `page`, les valeurs restent. Même commande. Expected: PASS ; `just db-check`, `just lint`, `just typecheck`, `just test` verts
- [ ] **Step 5 : prouver axe-core dans l'image** : `docker compose build worker-dev`, puis dans un container de cette image un script Node (`playwright-core` de `@playwright/mcp`) sur une page à `Content-Security-Policy` stricte : `addInitScript({ path: "/opt/tools/node_modules/axe-core/axe.min.js" })`, rechargement, `axe.run()`. Expected: les violations de la page sont rendues
- [ ] **Step 6 : docs** : contrat de `POST /runs` et des findings (`architecture-doc`), clé PageSpeed Insights et conduite quand la vitesse n'est pas mesurée (`production-doc`), audit de site (`brainstorm-doc`), version d'`axe-core` (`versions-doc`), Playwright aussi employé par l'audit de site (`rules-doc`)
- [ ] **Step 7 : point de reprise (propriétaire)** : commit et PR vers `develop`, fusionnée dès sa revue

### Task 3 : site d'un projet

**Files:**
- Modify: `prisma/schema.prisma`, `src/lib/schemas/dev-project.ts`, `dev-project.test.ts`, `src/lib/dev/dev-projects.ts`, `src/server/dev/dev-projects.ts`, `dev-projects.integration.test.ts`, `src/server/queries/dev-projects.ts`, `src/server/mcp/dev/entities/dev-project.ts`, `src/server/mcp/dev/tools-list.snapshot.json`, `src/components/features/admin/dev/projects/DevProjectFields.tsx`, `DevProjectLinksCard.tsx`
- Create: `prisma/migrations/<horodatage>_dev_project_site/migration.sql`

**Interfaces:**
- Produces : `DevProject.siteUrl String?` ; `siteUrlSchema` (règle de Global Constraints, vide en `null`), message « Adresse publique attendue, par exemple https://veille.example.com » ; `DevProjectInput.siteUrl`, champ `siteUrl` des outils `dev_*` ; les options de `findDevProjectOptions` gagnent `hasSite: boolean`.

- [ ] **Step 1 : tests** : les adresses acceptées et refusées de la Task 2 ; `it("clears the site of a project")`. Run: `just vitest src/lib/schemas/dev-project.test.ts src/server/dev/dev-projects.integration.test.ts src/server/mcp/dev`. Expected: FAIL.
- [ ] **Step 2 : implémenter** : champ « Site » après Dépôt ; « Site en ligne » dans les fiches rattachées, lien externe. Même commande. Expected: PASS.

### Task 4 : type d'audit dans l'app

**Files:**
- Modify: `prisma/schema.prisma`, `prisma/seed.ts`, `src/server/agent-os/openapi.json`, `src/lib/dev/audits.ts`, `audits.test.ts`, `src/server/dev/audits.ts`, `audits.integration.test.ts`, `src/server/dev/dev-runs.ts`, `src/server/queries/dev-audits.ts`, `src/server/actions/dev-audits.ts`, `dev-audits.test.ts`, `src/components/features/admin/dev/audits/AuditsTable.tsx`, `FindingsTable.tsx`, `AuditPage.tsx`, `finding-detail.tsx`, `LaunchAuditDialog.tsx`, `src/lib/agent-jobs/active-runs.ts`, `src/lib/schemas/active-runs.ts`, `src/server/queries/active-runs.ts`, `src/components/features/admin/agents/ActiveRunsPanel.tsx`, `src/testing/agent-os-fixtures.ts`, `.claude/skills/verify/scripts/_agent-os.mjs`
- Create: `prisma/migrations/<horodatage>_dev_finding_site_categories/migration.sql`, `prisma/migrations/<horodatage>_dev_audit_site/migration.sql`

**Interfaces:**
- Consumes : Tasks 2 et 3 ; `guardedLookup` (`src/server/company-logo/safe-fetch.ts`, qui applique `isBlockedAddress`), `installFakeAgentOs` et `src/testing/agent-os-fixtures.ts`.
- Produces : `DevAudit.site String?` (nul : dépôt), `DevFinding.page String?`, trois valeurs de `DevFindingCategory` ; `auditKindOf(audit: { site: string | null }): "DEPOT" | "SITE"`, `AUDIT_KIND_LABELS`, `AUDIT_KIND_ICONS` (dépôt `FolderGit2`, site `Globe`) ; la cible audit d'`ActiveRun` gagne `kind`, que « Relancer » reprend ; `launchAudit(projectId, kind, idempotencyKey)` (`kind` aussi dans le `formData` de la modale et dans `relaunchAuditAction`), refus `{ code: "no_site" }` et `{ code: "site_blocked" }` (« Adresse du site interne ou introuvable : vérifiez la fiche du projet. ») ; `openFindings` et `audit_active` par projet et par type ; un run rattaché à la lecture prend son type de `request.site` ; `cardNotesOf` écrit la page avant le fichier.

- [ ] **Step 1 : contrat** : `just agent-os-contract <chemin du clone d'agent-os>`, le clone sur la branche `feat/audit-de-site`
- [ ] **Step 2 : tests** : `it("keeps the last audit of each kind")` ; `it("lets a site audit start while the repository is audited")` ; `it("refuses a site audit on a project without site")` ; `it("refuses a site audit on a project without repository")` (`no_repo`) ; `it("refuses a site that resolves to an internal address")` (`guardedLookup` doublé) ; `it("attaches a site audit launched outside the admin as a site audit")` ; `it("keeps the address an audit visited when the project changes it")` ; `it("writes the page before the file in the notes of a card")` ; `it("stores the page of a finding")`. Run: `just vitest src/lib/dev/audits.test.ts src/server/dev/audits.integration.test.ts src/server/actions/dev-audits.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : lancement « Audit » puis « Projet », projets sans site absents quand « Site » est choisi, aide « Un audit de site exige un dépôt et un site, à renseigner sur la fiche du projet. » ; l'adresse se résout par `guardedLookup` avant la transaction de lancement ; titres, vignette et facette Type ; cible d'un constat : page, fichier dessous ; texte d'échec d'un audit de site. Même commande. Expected: PASS.
- [ ] **Step 4 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; le faux `agent-os` gagne l'adresse `site` d'un run d'audit, les catégories et la page d'un constat ; contre lui, les deux types sur un même projet ; comparaison à la maquette à 1280 et 390 px.

### Task 5 : docs, recette et déploiement

**Files:**
- Modify: `docs/DESIGN.md`, `.claude/skills/verify/SKILL.md`, `docs/VERSIONS.md`

- [ ] **Step 1 : docs** : glyphes de type et de catégorie (`design-doc`) ; flux des audits complété (`verify-creator`)
- [ ] **Step 2 : release d'`agent-os` (propriétaire)**, avant celle de l'app : clé PageSpeed Insights posée, PR `develop` vers `main` titrée `feat:`, PR release-please (tag), Deploy lancé à la main sans run en cours
- [ ] **Step 3 : contrat sur le tag** : `just agent-os-contract <chemin du clone d'agent-os>`, le clone sur ce tag, diff vide contre la copie de la Task 4, ligne agent-os de `docs/VERSIONS.md` par `versions-doc`
- [ ] **Step 4 : essai réel (propriétaire)** après la release de l'app : un audit du site d'un projet, constats lus dans l'app
