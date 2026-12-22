---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "audits-de-site"
goal: "Ajouter à l'audit du dépôt celui du site en ligne d'un projet (SEO, Core Web Vitals, accessibilité) : la commande qui l'exécute, le run d'agent-os qui la lance et son choix dans l'app."
status: "approved"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-projets-fiche-journal-design.md", "08-audits-depots-design.md"]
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
- `08-audits-depots-design.md` (statut: approved) : audits, constats, écrans, carte d'un constat

## Références de design

- **Maquette** : `isAudits` (facette Type, titre d'un audit), `dlgAuditForm` (choix de l'audit), `isDevProjectForm`
- **Design system** : `DataTable`, `Select`, `Combobox`, `TitleCell`, `Input`, `RelatedLinksList`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`

## Files touched

**Configuration globale de Claude Code**
- **À créer** : `commands/audit-site.md`

**`agent-os`**
- **À modifier** : `src/agent_os/domain/runs.py` (`AuditRun.site`), `src/agent_os/domain/profiles.py` (commande de l'audit), `src/agent_os/domain/findings.py` (`SEO`, `PERFORMANCE`, `ACCESSIBILITY`, `Finding.page`), `src/agent_os/wire/findings.py`, `src/agent_os/profiles/parsing.py`
- **À modifier** : `src/agent_os/worker/execution.py` (aucun scanner pour un site), `src/agent_os/store/models.py`, `src/agent_os/store/findings.py`, `src/agent_os/telegram/rendering.py`, `src/agent_os/settings.py`, `compose.yaml` et le fichier d'exemple des variables (clé PageSpeed Insights, facultative, worker dev seul)
- **À créer** : une migration sous `migrations/versions/` (trois valeurs de `finding_category`, colonne `page`)
- **À modifier** : `tests/domain/test_runs.py`, `tests/domain/test_profiles.py`, `tests/profiles/test_parsing.py`, `tests/worker/test_execution.py`, `tests/api/test_findings_wire.py`, `tests/store/test_findings.py`, `tests/migrations/test_findings.py`, `tests/telegram/test_rendering.py`, `tests/helpers/runs.py`
- **À modifier** : `docs/ARCHITECTURE_AUTOMATION.md`, `docs/PRODUCTION.md`

**Ce dépôt**
- **À modifier** : `prisma/schema.prisma` (`DevProject.siteUrl`, `DevAudit.site`, `DevFinding.page`, catégories `SEO`, `PERFORMANCE`, `ACCESSIBILITY`) ; **à créer** : ses migrations
- **À modifier** : `src/server/agent-os/openapi.json`, `docs/VERSIONS.md`
- **À modifier** : `src/lib/schemas/dev-project.ts`, `src/lib/dev/dev-projects.ts`, `src/server/dev/dev-projects.ts`, `src/server/queries/dev-projects.ts`, `src/server/mcp/dev/entities/dev-project.ts`, `src/server/mcp/dev/tools-list.snapshot.json`, `src/components/features/admin/dev/projects/DevProjectFields.tsx`, `DevProjectLinksCard.tsx`
- **À modifier** : `src/lib/dev/audits.ts`, `src/server/dev/audits.ts`, `src/server/dev/dev-runs.ts`, `src/server/queries/dev-audits.ts`, `src/server/actions/dev-audits.ts`, `src/components/features/admin/dev/audits/AuditsTable.tsx`, `FindingsTable.tsx`, `AuditPage.tsx`, `finding-detail.tsx`, `LaunchAuditDialog.tsx`
- **À modifier** : les tests de ces modules, `prisma/seed.ts`, `docs/DESIGN.md`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`

## Architecture approach

- **Commande `audit-site <adresse> <fichier des constats>`** (skill `command-creator`), sœur d'`audit-repo` : lecture seule, aucune question, un constat par problème avec sa preuve, le même fichier en sortie. Un sous-agent par domaine :
  - **SEO** : pages du sitemap, vingt au plus ; titres, descriptions, canonical, langues, données structurées, `robots.txt`, liens cassés ;
  - **Vitesse** : PageSpeed Insights, mobile et ordinateur, sur cinq pages représentatives. C'est la mesure de référence du projet (`docs/PRODUCTION.md` § Benchmarks), une mesure depuis le VPS ne l'est pas ;
  - **Accessibilité** : axe-core dans le navigateur de la session, puis parcours au clavier, sur les mêmes cinq pages
- **Le site et son dépôt** : la session tourne dans la copie du dépôt, comme pour `audit-repo`. Un constat porte la page visitée, ainsi que le fichier à corriger quand la session le retrouve
- **Politesse et sécurité** : requêtes `GET` seulement, aucun formulaire envoyé, aucune connexion. Ce que le navigateur rend passe déjà par le criblage d'`agent-os`
- **`agent-os`** : une adresse facultative sur le run d'audit décide de la commande. Adresse `https`, nom de domaine public, jamais une adresse IP ni un nom interne, sans identifiants ni port : la session tourne sur le réseau du serveur. La commande vérifie aussi l'adresse résolue et ne suit rien hors de l'hôte fourni. Ni gitleaks ni Dependabot pour un site. Clé PageSpeed Insights facultative : sans elle, le quota partagé de Google peut manquer et le domaine Vitesse le dit dans un constat au lieu d'inventer
- **Site d'un projet** : champ « Site », facultatif, sur la fiche ; lien parmi ses fiches rattachées
- **Deux audits dans l'app** :
  - lancement : « Audit » (Dépôt ou Site) puis « Projet » ; Site n'accepte qu'un projet qui en a un ;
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
**THEN** ce projet n'est pas proposé et l'aide du champ dit de renseigner le site sur sa fiche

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
  - `tests/profiles/test_parsing.py` : adresses acceptées et refusées (`http`, port, identifiants, nom sans point), le champ nommé sans sa valeur
  - `tests/worker/test_execution.py` : aucun scanner pour un site, les deux pour un dépôt
  - `tests/api/test_findings_wire.py` : nouvelles catégories et page dans le contrat, un fichier d'`audit-repo` toujours accepté
- `src/lib/dev/audits.test.ts` : dernier audit et audit en cours par projet et par type
- `src/lib/schemas/dev-project.test.ts` : mêmes adresses acceptées et refusées qu'`agent-os`

### Integration
- `src/server/dev/audits.integration.test.ts` : enregistre la page d'un constat ; un audit de site n'empêche pas un audit du dépôt ; un site retiré du projet laisse ses audits lisibles

## Edge cases

- **Site sans sitemap** : pages suivies depuis l'accueil, vingt au plus
- **Site injoignable** : aucun constat inventé, le run échoue et sa raison s'affiche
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

### Décision : adresse du site

**Options envisagées :**
- **A. Champ du projet de Dev** : l'adresse à auditer, saisie une fois
- **B. Adresse de la démo du projet public** : rien à saisir, mais un projet de Dev a plusieurs projets publics ou aucun. Une démo n'est pas toujours le site

**Choix : A**

**Rationale :**
- Un projet suivi peut être en ligne sans étude de cas publiée
