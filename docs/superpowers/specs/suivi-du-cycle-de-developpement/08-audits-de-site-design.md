---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "audits-de-site"
goal: "Ajouter à l'audit du dépôt celui du site en ligne d'un projet (SEO, Core Web Vitals, accessibilité) : la commande qui l'exécute, le run d'agent-os qui la lance et son choix dans l'app."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-projets-fiche-journal-design.md", "03-ecran-kanban-design.md", "07-audits-depots-design.md"]
date: "2026-12-22"
---

# Audits d'un site en ligne

## Scope

Couvre :
- **Configuration globale de Claude Code** : la commande `audit-site`, qui visite un site public et écrit ses constats au format d'`audit-repo` ;
- **`agent-os`** : l'audit d'un site parmi les runs d'audit, trois catégories de constats et la page visée par un constat ;
- **Ce dépôt** : l'adresse du site d'un projet, le choix entre les deux audits, leurs constats dans les mêmes écrans.

Exclut : l'audit du dépôt (`audits-depots`), une page derrière une connexion, un site qui n'est pas celui d'un projet suivi, toute mesure planifiée, l'historique chiffré des Core Web Vitals (`docs/baselines/` reste tenu à part).

### État livré

À la fin de ce sub-project, on peut : renseigner le site du projet « Agent de veille », lancer « Audit du site », suivre son fil, puis lire ses constats SEO, vitesse et accessibilité à côté de ceux du dépôt et créer une carte depuis l'un d'eux.

## Dependencies

- `01-projets-fiche-journal-design.md` (statut: approved) : formulaire et page d'un projet, outils `dev_*`
- `03-ecran-kanban-design.md` (statut: approved) : projets proposés à un formulaire
- `07-audits-depots-design.md` (statut: approved) : audits, constats, écrans, carte d'un constat

## Références de design

- **Maquette** : `isAudits` (facette Type, titre d'un audit), `dlgAuditForm` (choix de l'audit), `isDevProjectForm`
- **Design system** : `DataTable`, `Select`, `Combobox`, `TitleCell`, `Input`, `RelatedLinksList`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`

## Files touched

**Configuration globale de Claude Code**
- **À créer** : `commands/audit-site.md`

**`agent-os`**
- **À modifier** : `src/agent_os/domain/runs.py` (`AuditRun.site`), `src/agent_os/domain/profiles.py` (`SITE_AUDIT_COMMAND`, message d'un audit de site), `src/agent_os/domain/findings.py` (`SEO`, `PERFORMANCE`, `ACCESSIBILITY`, `Finding.page`), `src/agent_os/wire/findings.py`, `src/agent_os/profiles/parsing.py`
- **À modifier** : `src/agent_os/worker/execution.py`, `src/agent_os/worker/scanners.py` (préparation commune aux deux audits, aucun scanner pour un site), `src/agent_os/store/models.py`, `src/agent_os/store/findings.py`, `src/agent_os/telegram/rendering.py`, `src/agent_os/settings.py`, `compose.yaml` et le fichier d'exemple des variables (clé PageSpeed Insights, worker dev seul), `docker/tools/package.json` et `package-lock.json` (`axe-core` épinglé)
- **À créer** : une migration sous `migrations/versions/` (trois valeurs de `finding_category`, colonne `page`)
- **À modifier** : `tests/domain/test_runs.py`, `tests/domain/test_profiles.py`, `tests/profiles/test_parsing.py`, `tests/worker/test_execution.py`, `tests/api/test_findings_wire.py`, `tests/store/test_findings.py`, `tests/migrations/test_findings.py`, `tests/telegram/test_rendering.py`, `tests/test_settings.py`, `tests/helpers/runs.py`, `tests/helpers/findings.py`
- **À modifier** : `docs/ARCHITECTURE_AUTOMATION.md`, `docs/ARCHITECTURE.md`, `docs/BRAINSTORM.md`, `docs/PRODUCTION.md`, `docs/VERSIONS.md`, `.claude/rules/playwright-mcp/configuration.md`

**Ce dépôt**
- **À modifier** : `prisma/schema.prisma` (`DevProject.siteUrl`, `DevAudit.site`, `DevFinding.page`, catégories `SEO`, `PERFORMANCE`, `ACCESSIBILITY`) ; **à créer** : ses migrations
- **À modifier** : `src/server/agent-os/openapi.json`, `docs/VERSIONS.md`
- **À modifier** : `src/lib/schemas/dev-project.ts`, `src/lib/dev/dev-projects.ts`, `src/server/dev/dev-projects.ts`, `src/server/queries/dev-projects.ts`, `src/server/mcp/dev/entities/dev-project.ts`, `src/server/mcp/dev/tools-list.snapshot.json`, `src/components/features/admin/dev/projects/DevProjectFields.tsx`, `DevProjectLinksCard.tsx`
- **À modifier** : `src/lib/dev/audits.ts`, `src/server/dev/audits.ts`, `src/server/dev/dev-runs.ts`, `src/server/queries/dev-audits.ts`, `src/server/actions/dev-audits.ts`, `src/components/features/admin/dev/audits/AuditsTable.tsx`, `FindingsTable.tsx`, `AuditPage.tsx`, `finding-detail.tsx`, `LaunchAuditDialog.tsx`
- **À modifier** : `src/lib/agent-jobs/active-runs.ts`, `src/lib/schemas/active-runs.ts`, `src/server/queries/active-runs.ts`, `src/components/features/admin/agents/ActiveRunsPanel.tsx`, `src/testing/agent-os-fixtures.ts`
- **À modifier** : les tests de ces modules, `prisma/seed.ts`, `docs/DESIGN.md`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`

## Architecture approach

- **Commande `audit-site <adresse> <fichier des constats>`** (skill `command-creator`), sœur d'`audit-repo` : lecture seule, aucune question, un constat par problème avec sa preuve, le même fichier en sortie. Un sous-agent par domaine :
  - **SEO** : pages du sitemap, vingt au plus ; titres, descriptions, canonical, langues, données structurées, `robots.txt`, liens cassés ;
  - **Vitesse** : PageSpeed Insights, mobile et ordinateur, sur cinq pages représentatives. C'est la mesure de référence du projet (`docs/PRODUCTION.md` § Benchmarks), une mesure depuis le VPS ne l'est pas ;
  - **Accessibilité** : axe-core, installé dans l'image du worker et injecté dans le navigateur de la session sans dépendre de la politique de sécurité du site, puis parcours au clavier, sur les mêmes cinq pages
- **Un seul navigateur par session** : seul le sous-agent accessibilité le pilote. SEO et vitesse passent par `curl`, en parallèle
- **Le site et son dépôt** : la session tourne dans la copie du dépôt, comme pour `audit-repo`. Un constat porte la page visitée, ainsi que le fichier à corriger quand la session le retrouve
- **Politesse et sécurité** : requêtes `GET` seulement, aucun formulaire envoyé, aucune connexion. Ce que le navigateur rend passe déjà par le criblage d'`agent-os`
- **Adresse visitée** : la session tourne sur le réseau du serveur. Forme, contrôlée par `agent-os` et par l'app : `https`, nom de domaine public dont le dernier label est alphabétique (ou `xn--`), sans point final, jamais une adresse IP ni un nom interne, sans identifiants ni port, chaîne brute validée par motif. Au lancement, l'app refuse aussi un nom qui résout vers une adresse interne (`guardedLookup` et `isBlockedAddress`, `src/server/company-logo/`)
- **Borne côté session** : une consigne, pas un contrôle par code. La commande sonde chaque adresse par `curl` sans suivre les redirections avant de la donner au navigateur et reste sur l'hôte fourni. Risque résiduel : rebinding DNS, redirection par script et sous-ressources, que le navigateur suit seul
- **`agent-os`** : une adresse facultative sur le run d'audit décide de la commande. La préparation de l'audit (refus des liens qui sortent du worktree, suppression d'un fichier de constats préexistant) vaut pour les deux audits ; ni gitleaks ni Dependabot pour un site
- **Clé PageSpeed Insights** : nécessaire à la mesure de vitesse, l'API refusant l'accès anonyme (`docs/PRODUCTION.md` § Benchmarks). Réglage facultatif dans le code : sans clé, le domaine Vitesse rend son constat « non mesurée ». La commande la référence sans jamais l'afficher
- **Site d'un projet** : champ « Site », facultatif, sur la fiche ; lien parmi ses fiches rattachées
- **Deux audits dans l'app** :
  - lancement : « Audit » (Dépôt ou Site) puis « Projet » ; un audit de site exige un dépôt et un site, l'aide du champ le dit. Passer à « Site » avec un projet sans site vide le champ Projet (décision du propriétaire du 2026-12-24, la maquette choisit le premier projet avec un site) ;
  - titres « Audit du dépôt » et « Audit du site », facette Type sur les deux listes ;
  - « un audit à la fois » et « dernier audit terminé » valent par projet et par type : un audit de site ne masque pas les constats du dépôt
- **Carte d'un constat de site** : ses notes donnent la page avant le fichier
- **Ordre des dépôts** (`domaine-freelance-missions/08` et `09`) : commande d'abord, puis `agent-os`, puis l'app sur le contrat de sa branche. `agent-os` se déploie avant l'app

## Acceptance criteria

### Scénario 1 : lancer un audit de site
**GIVEN** le projet « Agent de veille » avec le site `https://veille.example.com`
**WHEN** le propriétaire choisit « Site » et ce projet
**THEN** `agent-os` reçoit un run d'audit avec cette adresse et ouvre une session sur `audit-site`
**AND** aucun scanner de dépôt ne tourne

### Scénario 2 : constats des deux audits
**GIVEN** un audit du dépôt et un audit du site terminés sur le même projet
**WHEN** le propriétaire ouvre « Constats »
**THEN** il voit ceux des deux, avec leur catégorie
**AND** la facette Catégorie peut ne garder que « SEO »

### Scénario 3 : constat d'une page
**GIVEN** un constat « Image sans texte alternatif » sur `/fr/services`, rattaché à `src/app/services/page.tsx`
**WHEN** le propriétaire en crée une carte
**THEN** les notes donnent la page, puis le fichier

### Scénario 4 : projet sans site
**GIVEN** un projet sans adresse de site
**WHEN** le propriétaire choisit « Site » au lancement
**THEN** ce projet n'est pas proposé et l'aide du champ dit qu'un audit de site exige un dépôt et un site, à renseigner sur la fiche du projet

### Scénario 5 : adresse refusée
**GIVEN** l'adresse `http://localhost:3000`
**WHEN** le propriétaire l'enregistre sur la fiche du projet
**THEN** le formulaire la refuse sous le champ « Site »

### Scénario 6 : mesure de vitesse indisponible
**GIVEN** PageSpeed Insights qui refuse les requêtes
**WHEN** l'audit se termine
**THEN** les constats SEO et accessibilité sont là, un constat dit que la vitesse n'a pas été mesurée

## Tests à écrire

### Unit
- `agent-os` (pytest) :
  - `tests/domain/test_profiles.py` : `audit-site "<adresse>" .agent-os/findings.json` pour un site, message inchangé pour un dépôt
  - `tests/profiles/test_parsing.py` : adresses acceptées et refusées (`http`, port, identifiants, nom sans point, écriture numérique d'une IP, point final), le champ nommé sans sa valeur
  - `tests/worker/test_execution.py` : aucun scanner pour un site, les deux pour un dépôt, un fichier de constats préexistant supprimé aussi pour un site
  - `tests/api/test_findings_wire.py` : nouvelles catégories et page dans le contrat, un fichier d'`audit-repo` toujours accepté
  - `tests/migrations/test_findings.py` : les trois catégories s'insèrent
- `src/lib/dev/audits.test.ts` : dernier audit et audit en cours par projet et par type
- `src/lib/schemas/dev-project.test.ts` : mêmes adresses acceptées et refusées qu'`agent-os`

### Integration
- `src/server/dev/audits.integration.test.ts` : enregistre la page d'un constat ; un audit de site n'empêche pas un audit du dépôt ; un site retiré du projet laisse ses audits lisibles ; refuse un projet sans dépôt et une adresse qui résout vers une adresse interne ; un audit de site lancé hors de l'admin est rattaché comme audit de site

## Edge cases

- **Site sans sitemap** : pages suivies depuis l'accueil, vingt au plus
- **Site injoignable** : aucun constat inventé, le run échoue et la page de l'audit dit « Aucun constat rendu : voir le fil du run. »
- **Site protégé contre les robots** : les pages refusées sont dites dans un constat
- **Démo d'une application** : une seule page, auditée comme un site

## Architectural decisions

### Décision : un audit de site ou trois

**Options envisagées :**
- **A. Un seul, à trois domaines** : un run, un sous-agent par domaine, un bouton
- **B. SEO, vitesse et accessibilité à part** : on relance le seul domaine voulu, mais trois commandes, trois runs et trois lignes par projet

**Choix : A** (décision du propriétaire du 2026-12-22)

**Rationale :**
- Même forme qu'`audit-repo` : une commande par objet audité, un sous-agent par domaine
- Un domaine qui resterait trop superficiel pourra devenir une commande sans toucher aux constats déjà enregistrés

### Décision : champ du run d'audit ou type de run

**Options envisagées :**
- **A. Adresse facultative `site` sur le run d'audit** : même type, même profil, la commande se choisit au message
- **B. Un type de run pour l'audit de site** : la convention d'`agent-os` (ADR-003 : un type ajoute un profil et sa variante), au prix d'une branche de plus partout où l'audit est déjà traité (reprise, workspaces, fin de run)

**Choix : A**

**Rationale :**
- Un audit de site se comporte comme un audit de dépôt : même worktree, même fichier de constats, ni reprise ni marqueur de fin. Seuls la commande et les scanners changent

### Décision : adresse du site

**Options envisagées :**
- **A. Champ du projet de Dev** : l'adresse à auditer, saisie une fois
- **B. Adresse de la démo du projet public** : rien à saisir, mais un projet de Dev a plusieurs projets publics ou aucun. Une démo n'est pas toujours le site

**Choix : A**

**Rationale :**
- Un projet suivi peut être en ligne sans étude de cas publiée
