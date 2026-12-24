---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "audits-depots"
goal: "Lancer un audit sur un projet, suivre son run, garder ses constats dans l'app et transformer en carte ceux que le propriétaire retient."
status: "implemented"
complexity: "L"
tdd_scope: "full"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-projets-fiche-journal-design.md", "02-cartes-donnees-mcp-design.md", "03-ecran-kanban-design.md", "04-runs-de-carte-design.md", "05-fil-run-dev-design.md"]
date: "2026-12-22"
---

# Audits des projets

## Scope

Couvre le lancement d'un audit, la liste des audits, la page d'un audit, la liste des constats, l'état d'un constat et sa carte. L'audit est celui du dépôt, par la commande `audit-repo` qu'`agent-os` exécute déjà : six catégories (sécurité, dépendances, qualité, tests, docs, features), sans réglage. Exclus : l'audit d'un site en ligne (SEO, Core Web Vitals, accessibilité : `audits-de-site`) ; la portée et les mots clés de la maquette ; tout lancement planifié ; la correction elle-même, qui passe par la carte.

### État livré

À la fin de ce sub-project, on peut : lancer un audit sur le projet « Agent de veille », le suivre depuis sa page, y lire ses constats du plus grave au moins grave une fois terminé, créer une carte depuis l'un, en accepter un autre et retrouver dans « Constats » ce qui reste à traiter, par projet.

## Dependencies

- `01-projets-fiche-journal-design.md` (statut: approved) : projets et leur dépôt
- `02-cartes-donnees-mcp-design.md` (statut: approved) : création d'une carte, suppression d'un projet
- `03-ecran-kanban-design.md` (statut: approved) : projets proposés à un formulaire, libellé de l'origine d'une carte
- `04-runs-de-carte-design.md` (statut: approved) : lecture groupée des runs, refus traduits, raisons d'échec
- `05-fil-run-dev-design.md` (statut: approved) : fil d'un run de dev, liste de tâches, panneau des runs actifs

`DataTable` à `sections` et `FactCard` à `icon` viennent de `domaine-freelance-comptabilite/02`. S'il n'est pas livré, ce sub-project les livre au même contrat, écrit dans son plan.

## Références de design

- **Maquette** : écrans `isAudits` (vues Audits et Constats) et `isAuditRun`, formulaire `dlgAuditForm`, fiche d'un constat, `dlgFindingForm`, confirmations `delete-run` et `delete-finding`
- **Design system** : `DataTable`, `FactCard`, `TitleCell`, `Trace`, `DetailDialog`, `Badge`, `Breadcrumb`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`

## Files touched

**Données et domaine**
- **À modifier** : `prisma/schema.prisma` (modèles `DevAudit`, `DevFinding`, `DevIgnoredRun`, enums `DevFindingSeverity`, `DevFindingCategory`, `DevFindingState`, valeur `AUDIT` de `DevCardOrigin`) ; **à créer** : ses migrations
- **À modifier** : `prisma/seed.ts` (un audit terminé et ses constats)
- **À modifier** : `src/lib/ids.ts`, `src/server/record-version.ts` (`DevAudit`, `DevFinding`), `src/server/agent-os/client.ts`, `client.test.ts` (`listFindings`), `src/lib/dev/dev-cards.ts` (libellé de l'origine Audit)
- **À modifier** : `src/server/crm/agent-jobs.ts` (export du délai de la transaction de lancement), `src/server/crm/job-runs.ts` (portée de verrou d'un audit)
- **À créer** : `src/lib/dev/audits.ts`, `audits.test.ts` (libellés, glyphes, état affiché d'un constat, constats à traiter)
- **À créer** : `src/lib/schemas/dev-finding.ts`
- **À créer** : `src/server/dev/audits.ts`, `audits.integration.test.ts`
- **À modifier** : `src/server/dev/dev-runs.ts` (les audits dans la lecture des runs), `src/server/dev/dev-projects.ts` et ses tests (refus `has_audits`), `src/server/actions/dev-projects.ts`, `dev-projects.types.ts`, `src/server/mcp/dev/delete-refusals.ts`, `src/server/mcp/dev/entities/dev-project.ts`, `src/server/queries/active-runs.ts`, `src/lib/agent-jobs/active-runs.ts`, `active-runs.test.ts`, `src/lib/schemas/active-runs.ts`
- **À créer** : `src/server/queries/dev-audits.ts`

**Écrans**
- **À modifier** : `src/config/admin-nav-items.ts`, `src/lib/admin/routes.ts`, `src/lib/admin/toasts.ts` et leurs tests
- **À créer** : `src/server/actions/dev-audits.ts`, `dev-audits.types.ts`, `dev-audits.test.ts`
- **À créer** : `src/app/admin/(protected)/dev/audits/page.tsx`, `loading.tsx`, `constats/page.tsx`, `constats/loading.tsx`, `[id]/page.tsx`, `[id]/loading.tsx`
- **À créer** : `src/components/features/admin/dev/audits/` : `AuditsTable.tsx`, `FindingsTable.tsx`, `audit-table-widths.ts`, `AuditIndicators.tsx`, `AuditPage.tsx`, `finding-detail.tsx`, `LaunchAuditDialog.tsx`, `FindingFormDialog.tsx`, `DeleteAuditDialog.tsx`, `DeleteFindingDialog.tsx`
- **À modifier** : `src/components/features/admin/agents/ActiveRunsPanel.tsx`, `src/components/features/admin/dev/projects/DeleteDevProjectDialog.tsx`

**Recette et docs**
- **À modifier** : `src/testing/prisma.ts`, `src/testing/test-tables.ts`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`

## Architecture approach

- **`DevAudit`** : projet (`Restrict`), `runId` unique, état et raison d'échec du run, date de création du run chez `agent-os`, début et fin. Le « dernier audit » se décide sur cette date, jamais sur celle de l'enregistrement local. **`DevFinding`** : audit (`Cascade`), catégorie, gravité, titre, détail, chemin, ligne, état (`OUVERT`, `CORRIGE`, `ACCEPTE`), carte facultative (`SetNull`)
- **Constats gardés dans l'app** : `agent-os` les purge au bout de 30 jours et ne connaît pas leur état. Ils s'enregistrent d'un bloc à la première lecture du run terminé, dans la transaction qui le solde ; sans eux, l'audit reste à relire
- **Lecture des runs** : la page de 100 runs du 04 sert les cartes et les audits. Un audit lancé hors de l'admin sur un dépôt suivi est rattaché à son projet
- **Gravité** : les quatre niveaux d'`agent-os`, avec les mots de la priorité : Critique, Haute, Moyenne, Basse. La maquette n'en montre que trois (Bloquant, Majeur, Mineur), qui perdraient un niveau. Même règle de glyphe : barres de signal teintées
- **État affiché** : « Carte créée » tant que sa carte est ouverte, « Corrigé » quand elle est faite, sinon l'état enregistré. Carte supprimée : le constat redevient « Ouvert »
- **« Constats » montre ce qui reste à traiter** : chaque audit relit tout le dépôt, donc les constats du dernier audit terminé de chaque projet, plus les constats plus anciens dont la carte est encore ouverte. Les autres restent sur la page de leur audit. Sans cette règle, un même problème s'ajouterait à chaque audit
- **Carte d'un constat** : type Audit, origine Audit, titre du constat, gravité reportée (Critique et Haute : Haute), notes avec le détail, le chemin et la ligne, sans la borne des notes saisies à la main (un détail d'audit est bien plus long), titre ramené à une ligne. Une seule carte par constat, sous verrou
- **Écrans** :
  - **Audits** et **Constats** : deux sous-entrées, listes groupées par projet (`sections`), quatre indicateurs de la maquette au-dessus
  - **Audits** : Audit (« Audit du dépôt », date, heure et durée dessous), État, Constats (compte, puis la gravité la plus haute), Actions (supprimer). Aucune colonne Type : il n'y en a qu'un
  - **Constats** : Constat (titre, chemin dessous), Catégorie, Audit, Gravité, État, Carte, Actions. Facettes Gravité, État, Catégorie, sans la facette Projet de la maquette (décision du propriétaire du 2026-12-24)
  - **Page d'un audit** : fil d'Ariane, en-tête `RecordPageHeader` (badge du run qui ouvre le fil, projet en sous-titre), constats au centre, « Avancement » et « Résultat » à droite. « Avancement » montre les tâches de la session, celles du fil, pas des étapes inventées : celles de la lecture des runs tant que le run est ouvert, puis la liste que le run garde chez `agent-os`. Run purgé : section absente
- **Fil d'un audit** : le fil commun (`agents-internes/10`), ouvert par `useDevRunThread` : étapes d'outils en `StepGroup`, avancement en `RunProgressStrip`, textes d'état passés par `statusTexts`
- **Lancer** : une modale, un champ Projet (projets non archivés qui ont un dépôt). Un dépôt archivé sur GitHub est refusé par `agent-os`, message traduit. Un audit à la fois par projet, contrôlé par l'app sous verrou : `agent-os` ne garde que les branches. L'état enregistré pouvant dater, le dernier audit non soldé est relu chez `agent-os` avant de refuser
- **Actions d'un audit** : pendant le run, « Arrêter le run » ; sinon « Relancer », qui en lance un nouveau dans tous les cas : `agent-os` ne reprend pas un audit, sa copie du dépôt est déjà supprimée. Les textes du fil et de l'arrêt le disent : jamais « abandonnez ». Un échec quitte le panneau des runs dès qu'un audit plus récent existe sur le projet ou à sa suppression. Suppression refusée pendant le run, sinon l'audit part avec ses constats, les cartes restent. Son run reste 30 jours chez `agent-os` : l'app retient qu'il est écarté (`DevIgnoredRun`), sans quoi la lecture suivante recréerait l'audit
- **Modifier un constat** : état et gravité seulement, le reste vient de l'audit. L'état se choisit entre Ouvert, Corrigé et Accepté ; un constat qui a une carte tire son état d'elle, le champ passe en lecture seule
- **Suppression d'un projet** : refusée avec des audits, « Ce projet a des audits : archivez-le. »

## Acceptance criteria

### Scénario 1 : lancer et suivre
**GIVEN** le projet « Agent de veille », sans audit
**WHEN** le propriétaire lance un audit dessus
**THEN** la page de l'audit s'ouvre, badge « En file » ou « En cours », « Les constats arrivent d'un bloc à la fin de l'audit. »
**AND** le panneau des runs actifs montre « Audit », « Agent de veille »

### Scénario 2 : constats enregistrés
**GIVEN** le run terminé avec un constat critique et deux moyens
**WHEN** le propriétaire ouvre la page de l'audit
**THEN** les trois constats sont listés, le critique en premier
**AND** « Résultat » les compte par gravité
**AND** ils y sont encore après la purge du run chez `agent-os`

### Scénario 3 : créer une carte
**GIVEN** un constat ouvert de gravité Haute sur `src/feed.ts`, ligne 42
**WHEN** le propriétaire clique « Créer une carte »
**THEN** une carte Audit de priorité Haute est en Backlog, ses notes portent le détail et `src/feed.ts:42`
**AND** le constat affiche « Carte créée » et son numéro, sans plus proposer d'en créer une

### Scénario 4 : carte faite
**GIVEN** la carte de ce constat
**WHEN** elle passe « Fait »
**THEN** le constat affiche « Corrigé »

### Scénario 5 : second audit
**GIVEN** un premier audit à deux constats, l'un avec une carte ouverte, puis un second audit terminé à un constat
**WHEN** le propriétaire ouvre « Constats »
**THEN** il voit le constat du second audit et celui qui a une carte, pas le troisième
**AND** la page du premier audit montre toujours ses deux constats

### Scénario 6 : audit déjà en cours
**GIVEN** un audit en cours sur le projet
**WHEN** le propriétaire en lance un autre dessus
**THEN** la modale dit qu'un audit est déjà en cours sur ce projet, rien n'est lancé

### Scénario 7 : audit vide
**GIVEN** un run terminé sans constat
**WHEN** le propriétaire ouvre l'audit
**THEN** la page dit « L'audit n'a rien relevé. »

## Tests à écrire

### Unit
- `src/lib/dev/audits.test.ts` :
  - état affiché d'un constat selon son état et sa carte
  - constats à traiter : dernier audit terminé par projet (date de création du run), plus ceux à carte ouverte ; un audit échoué ne remplace pas le précédent
  - gravité vers priorité
  - notes et titre d'une carte : chemin et ligne, titre sur une ligne
- `src/server/actions/dev-audits.test.ts` : audit déjà en cours et refus d'`agent-os` rendent leur message

### Integration
- `src/server/dev/audits.integration.test.ts` (`agent-os` simulé) :
  - enregistre les constats une seule fois, même sous deux lectures simultanées
  - laisse l'audit à relire quand la lecture des constats échoue
  - rattache un audit lancé hors de l'admin, ignore un dépôt non suivi
  - lance quand le dernier audit a fini sans avoir été relu
  - relancer un audit échoué crée un nouveau run
  - crée une seule carte pour un constat, même sous deux clics
  - supprime un audit et ses constats, laisse les cartes, refuse pendant le run
  - refuse de supprimer un projet qui a un audit

## Edge cases

- **Constat accepté puis relevé de nouveau** : il revient « Ouvert » au nouvel audit, l'app ne sait pas reconnaître un même problème d'un audit à l'autre
- **Cent constats** (plafond d'`agent-os`) : pagination de la liste
- **Run purgé avant d'avoir été lu** : audit marqué échoué, « Constats perdus : relancez l'audit. »
- **Constat sans chemin** : sa catégorie en sous-titre
- **Dépôt archivé** : projet absent de la modale, ses anciens audits restent lisibles
- **Dépôt sans branche `develop`** : `agent-os` audite cette branche, le run échoue et sa raison s'affiche

## Architectural decisions

### Décision : types d'audit

**Options envisagées :**
- **A. Deux audits, dépôt et site** : un par objet audité, chacun avec un sous-agent par domaine ; le second a sa propre spec
- **B. Les six types de la maquette** : une commande par type, dont trois (dépendances, documentation, écarts doc/code) refont une partie d'`audit-repo`, un run et une copie du dépôt à chaque fois

**Choix : A** (décision du propriétaire du 2026-12-22)

**Rationale :**
- La spécialisation existe déjà dans la commande, par sous-agent. Chaque constat porte sa catégorie
- Le dépôt se lit, le site se visite : ni les mêmes outils ni les mêmes droits
