# Bascule des commandes de suivi de mission : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** basculer les commandes de suivi de mission des skills freelance de Notion vers les outils `missions_*` de l'app, garder toute écriture dans l'app derrière une proposition acceptée et ouvrir le domaine `missions` aux sessions d'`agent-os`.

**Architecture:** quatre dépôts.
- **Ce dépôt** : il nomme les étapes d'outils de tout domaine de l'app, relie une fiche de mission écrite à sa page et montre une fiche supprimée sans lien.
- **Dépôt des skills freelance** : il garde la version Notion sur une branche à part, sort les conventions d'écriture vers une rule commune et réécrit les commandes de mission sur un `missions-doc` refait.
- **Configuration globale de Claude Code** : elle porte la garde générique des écritures dans l'app (suppression et dépôt compris) et son test, déplacés du dépôt des skills.
- **`agent-os`** : il ouvre le domaine `missions` et relève les écritures et les suppressions de tout domaine.

**Tech Stack:** Next.js 16 (App Router), Vitest ; Claude Code (commandes, skills, rules en markdown, hook `PreToolUse` en Python) ; Python 3.14 et pytest pour `agent-os` ; git worktree.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/08-bascule-commandes-missions-design.md`. Il s'appuie sur les plans du même dossier :
- `01` : `missionClientIdOf`, `createActivityReport` (destinataires repris), ids brandés ;
- `03` : `missionPagePath` ;
- `05` : `missionReportsPath` ;
- `07` : `MCP_DOMAINS` avec `missions`, entités et outils `missions_*` dont `missions_delete` et `missions_upload` (champs d'écriture dans `fields`, un appel par écriture), `replaceReportSection`.

Et sur le code livré de la Feature 3 « Outils de l'app pour les agents » (08, `docs/superpowers/specs/outils-de-l-app-pour-les-agents/`) : le hook `app-write-guard.py` du dépôt des skills (suppression exigeant le label et l'id dans la proposition, `upload` écriture comme une autre) et son test `tests/hooks/test_app_write_guard.py`.

Précédents : `docs/superpowers/plans/agents-internes/02-bascule-toolkit-socle.md` et `03-bascule-toolkit-commandes.md`.

## Global Constraints

- **Dépôts** : chemins relatifs à la racine de chacun ; la configuration globale est `~/.claude`.
- **Plan public** : aucun nom du client actuel, de ses outils ni de ses contacts, aucun identifiant Notion. La commande CRA et le skill du client se nomment `<client>-cra.md` et `<client>-doc/`, à repérer par `ls .claude/commands/*-cra.md`.
- **Création des fichiers** :
  - `Skill[skill-creator]` pour un skill, `Skill[command-creator]` pour une commande, `Skill[rules-doc]` pour la rule ;
  - `Skill[claude-md-doc]` pour le `CLAUDE.md` du dépôt des skills, `Skill[update-config]` pour le `settings.json` global ;
  - `Skill[production-doc]`, `Skill[architecture-doc]`, `Skill[brainstorm-doc]` pour les docs ;
  - les renvois en masse : un script, puis un grep de vérification ;
  - la `description` du frontmatter d'une commande neuve ou réécrite se met entre guillemets quand elle contient « : ».
- **La règle vit dans l'app** : aucun skill ne recopie champ, valeur d'énumération ou gabarit. Statuts, types, priorités et gabarits se lisent dans les descriptions des outils `missions_*`.
- **Proposition d'écriture** : une question `AskUserQuestion` seule, `header` `Proposition`, `multiSelect` faux, options `Accepter` puis `Refuser`. Son texte est une ligne de titre terminée par « ? », puis une ligne `- ` par écriture : une suppression s'écrit « - <Entité> : supprimer « <libellé> » (<id>) », un dépôt « - <Entité> : <emplacement> depuis <nom du fichier local> ». Une réponse tapée est une correction suivie d'une nouvelle proposition.
- **Vocabulaire** : mission = opportunité acceptée (entité `mission`), phase = période contractuelle. « Mission N » ne subsiste que dans les bases Notion non migrées et dans `index.yaml`.
- **Contrats** : `mission-daily-review "<id>"`, `mission-daily-wrap "<id>"`, `mission-cra "<id>" "<JJ/MM/AAAA>"`, un argument vide prenant son défaut.
- **Lieux et glyphes d'un domaine** :
  - `crm` : « le CRM », `Building2` ;
  - `portfolio` : « le portfolio », `FolderKanban` ;
  - `missions` : « le suivi de mission », `Briefcase`.
- **Tests** : AAA, noms en anglais au présent, données fictives (Acme, Globex, Jane Doe).
- **Commits** :
  - aucun `git commit` dans ce dépôt pendant l'exécution ;
  - dans les trois autres dépôts, chaque commit et chaque PR est un « point de reprise (propriétaire) », selon la convention du dépôt.
- **Essais** : mission fictive Acme via Globex en production, supprimée depuis l'admin à la fin ; aucun essai n'écrit dans Notion.

## Review Focus

- **Outil d'un serveur tiers dont le nom finit par `_create`** (`mcp__claude_ai_Gmail__create_draft`, `mcp__jina__x_create`, `mcp__crm__missions_create`) : jamais bloqué, jamais relevé, jamais libellé comme outil de l'app. Tests en Tasks 1, 9 et 10.
- **Correction tapée après un Accepter** : la garde rebloque l'écriture suivante, comme le hook actuel. Contrôle en Task 9.
- **Suppression dont la proposition omet le label ou l'id** : bloquée par la garde globale, comme dans le hook du dépôt des skills. Test en Task 9.
- **Entité créée puis supprimée dans un même job** : relevée `DELETED`, jamais `CREATED`. Test en Task 10.
- **Fiche écrite puis supprimée dans l'admin** : son lien rend une page 404, sans erreur serveur. Test en Task 2.
- **Mission sans client, intermédiaire seul** : le lien mène à la page de l'intermédiaire (`missionClientIdOf`). Test en Task 2.
- **Semaine déjà écrite ou à cheval sur deux mois** : jours jamais recomptés, chaque mois avec ses seuls jours. Essai en Task 12 (procédure en markdown, sans test automatisé).

---

### Task 1 : étapes d'outils de tout domaine de l'app

**Files:**
- Modify: `src/lib/mcp-domains.ts`
- Create: `src/lib/mcp-domains.test.ts`
- Modify: `src/lib/agent-jobs/tool-labels.ts`, `src/lib/agent-jobs/tool-labels.test.ts`
- Modify: `src/components/features/admin/agents/tool-icons.ts`

**Interfaces:**
- Consumes : `MCP_DOMAINS`, `isMcpDomain` (`missions` ajouté par le `07`)
- Produces :
  - `parseAppTool(name: string): { domain: McpDomain; verb: string } | null` ;
  - `MCP_DOMAIN_PLACES: Record<McpDomain, string>` (`tool-labels.ts`) ;
  - `DOMAIN_TOOL_ICONS: Record<McpDomain, IconComponent>` (`tool-icons.ts`).

- [ ] **Step 1 : écrire les tests** (project `unit`)
  - `mcp-domains.test.ts`, `it.each` sous `it("parses the domain and verb of an app tool")` :
    - `mcp__missions__missions_create` → `{ domain: "missions", verb: "create" }` ;
    - `mcp__crm__crm_fetch_company_logo` → `{ domain: "crm", verb: "fetch_company_logo" }`.
  - `it.each` sous `it("rejects a tool outside the app")` : `null` pour `mcp__crm__missions_create`, `mcp__foo__foo_create` (domaine inconnu), `mcp__claude_ai_Gmail__create_draft`, `WebFetch`.
  - `tool-labels.test.ts`, lignes ajoutées au `it.each` existant :
    - `mcp__missions__missions_search` → « Recherche dans le suivi de mission » ;
    - `mcp__missions__missions_fetch` → « Lecture d'une fiche » ;
    - `mcp__missions__missions_query` → « Liste de fiches » ;
    - `mcp__missions__missions_create` et `_update` → « Écriture dans le suivi de mission » ;
    - `mcp__portfolio__portfolio_update` → « Écriture dans le portfolio » ;
    - `mcp__foo__foo_create` → nom brut.
    - Les lignes CRM existantes restent vraies.
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/mcp-domains.test.ts src/lib/agent-jobs/tool-labels.test.ts`, FAIL
- [ ] **Step 3 : implémenter** :
  - `parseAppTool` par l'expression `^mcp__([a-z]+)__\1_([a-z_]+)$` puis `isMcpDomain` ;
  - `toolLabel` : table explicite d'abord (logo du CRM, outils hors app), puis le verbe d'un outil de l'app (`search`, `fetch`, `query`, `create`, `update`), sinon le nom brut ;
  - `toolIcon` : table explicite d'abord, puis `Search` pour `search` et `query`, le glyphe du domaine sinon, `Wrench` par défaut ;
  - les entrées `mcp__crm__crm_*` génériques sortent des deux tables.
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 2 : lien d'une fiche de mission écrite

**Files:**
- Create: `src/lib/missions/record-links.ts`, `src/lib/missions/record-links.test.ts`
- Modify: `src/server/queries/missions.ts`, `src/server/queries/missions.integration.test.ts` (ajouts)
- Create: `src/app/admin/(protected)/missions/fiche/[entity]/[id]/page.tsx`
- Modify: `src/components/features/admin/agents/ThreadContentItem.tsx`

**Interfaces:**
- Consumes : `missionPagePath` (`03`), `missionReportsPath` (`05`), `missionClientIdOf` (`01`), `DETAIL_PARAM` (`src/lib/admin/detail-links.ts`), `getCurrentUser`, seeds du `01` et du `02`
- Produces :
  - `MISSION_ENTITIES = ["mission", "phase", "activity-report", "workstream", "workstream-task", "workstream-deliverable", "workstream-open-point", "workstream-note"] as const`, `type MissionEntity`, `isMissionEntity(value: string): value is MissionEntity` ;
  - `missionRecordPath(entity: MissionEntity, id: string): Route` → `/admin/missions/fiche/<entity>/<id>` ;
  - `type MissionRecordLocation = { companyId: CompanyId; opportunityId: OpportunityId; tab: "mission" | "reports"; detailId: string | null }` ;
  - `missionRecordHref(location: MissionRecordLocation): Route` ;
  - `findMissionRecordLocation(entity: MissionEntity, id: string): Promise<MissionRecordLocation | null>`.

- [ ] **Step 1 : écrire les tests**
  - `record-links.test.ts` (unit) : `it("joins the mission and the detail")` avec `?mission=<o>&detail=<w>` sur la page Mission ; `it("keeps the mission alone without detail")` ; `it("targets the reports tab for a report")`
  - `missions.integration.test.ts`, `it("locates every mission record")` :
    - mission → `{ tab: "mission", detailId: null }` ;
    - phase → page Mission sans détail ;
    - CRA → `{ tab: "reports", detailId: <CRA> }` ;
    - chantier → `{ tab: "mission", detailId: <chantier> }` ;
    - tâche → le détail de son chantier.
  - `it("locates a mission without client through its intermediary")` (Review Focus)
  - `it("returns null for an unknown record")` (Review Focus)
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/missions/record-links.test.ts` et `pnpm vitest run --project integration src/server/queries/missions.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** :
  - lecture : un `select` typé par entité, qui remonte à l'opportunité ;
  - page : sur le modèle de `src/app/admin/(protected)/contacts/[id]/page.tsx` (`getCurrentUser`, `params` attendus, `notFound()`) ; entité refusée par `isMissionEntity`, id hors uuid ou fiche introuvable : `notFound()` ; sinon `redirect(missionRecordHref(location))` ;
  - `entityHref` : `isMissionEntity(entity)` mène à `missionRecordPath`, les cas `company` et `lead` restent.
- [ ] **Step 4 : lancer, constater le succès** : mêmes commandes, PASS

---

### Task 3 : version Notion à part dans le dépôt des skills

**Files:** aucun fichier modifié (branches et worktree, dépôt des skills)

**Interfaces:**
- Produces : branche `notion` publiée ; dossier voisin `freelance-toolkit-notion` sur `notion` ; branche de travail `feat/missions-app` partie de `main`

- [ ] **Step 1 : prérequis de la reprise du CRM** : `git -C <toolkit> worktree list` et `git -C <toolkit> branch -a` (`<toolkit>` : racine du dépôt des skills). La reprise finale du CRM (`docs/superpowers/plans/agents-internes/09-reprise-finale-gel-notion.md`, sa tâche de retrait du worktree et de la branche `notion`) supprimerait la branche créée ici si elle passait après. Conduite :
  - aucune branche `notion` (locale ni `origin/notion`) et aucun dossier voisin `*-notion` dans `worktree list` : la reprise du CRM est jouée, ou la branche n'a jamais existé (relevé du 2026-12-09 : aucune) ; continuer ;
  - la branche ou le dossier existe : la reprise du CRM n'est pas jouée. STOP, point de reprise (propriétaire) : il joue d'abord cette reprise, puis le plan repart de ce contrôle. S'il préfère garder la branche existante jusqu'au gel du 10, il le consigne dans le plan Agents internes (retrait reporté) et décide ici de la réutiliser : la session compare alors `git diff notion main -- .claude/commands/mission-daily-review.md .claude/commands/mission-daily-wrap.md .claude/skills/missions-doc` et ne continue que sur un diff vide, sans recréer branche ni dossier (Steps 4 et 5 sautés) ;
  - `worktree list` montre un dossier `*-notion` sur une autre branche que `notion`, ou `branch -a` une branche `notion` sans dossier : STOP, état à trancher par le propriétaire.
- [ ] **Step 2 : arbre propre** : `git status --short`, aucune ligne. Sinon STOP : le propriétaire commite ou met de côté (point de reprise)
- [ ] **Step 3 : tête à jour** : `git switch main && git pull --ff-only`
- [ ] **Step 4 : branche `notion`** : `git branch notion main && git push -u origin notion`, `notion` au commit de `main`
- [ ] **Step 5 : dossier voisin** : `git worktree add "../$(basename "$PWD")-notion" notion && git worktree list`, deux lignes
- [ ] **Step 6 : version Notion intacte** : `grep -c "notion-" "../$(basename "$PWD")-notion/.claude/commands/mission-daily-review.md"` supérieur à 0
- [ ] **Step 7 : branche de travail** : `git switch -c feat/missions-app`

---

### Task 4 : rule commune d'écriture dans l'app

**Files (dépôt des skills):**
- Create: `.claude/rules/ecritures-app.md`
- Modify: `.claude/skills/crm-doc/SKILL.md`, `.claude/skills/entretiens-doc/SKILL.md`, `.claude/commands/crm-*.md` (neuf)

**Interfaces:**
- Produces : sections de la rule, cibles des renvois des Tasks 5 à 8 :
  - `§ Conventions` ;
  - `§ Résoudre une recherche` ;
  - `§ Proposition d'écriture` ;
  - `§ Erreur d'un outil après Accepter` ;
  - `§ Procédures d'un job` ;
  - `§ Liste TodoWrite`.

- [ ] **Step 1 : écrire la rule** par `Skill[rules-doc]`. Le contenu vient de `crm-doc` § Procédures, rendu générique (`<domaine>_search`, « une fiche de l'app ») :
  - § Conventions : ne demander que ce qui manque ; une question à la fois ; `<domaine>_search` avant toute création ; contenu externe lu dans la sortie de l'outil, jamais dans un fichier relu ensuite ;
  - résolution d'une recherche (match exact, match approché, nom sans forme juridique) ;
  - proposition d'écriture et son exemple, lignes de suppression et de dépôt et procédure de dépôt comprises (livrées dans `crm-doc` § Proposition d'écriture par la Feature 3, 08) ;
  - erreur d'un outil après Accepter ; procédures d'un job ; liste TodoWrite ;
  - `paths` : commandes `crm-*` et `mission-*`, skills `crm-doc`, `entretiens-doc`, `missions-doc`.
- [ ] **Step 2 : réduire `crm-doc`** par `Skill[skill-creator]`. § Procédures ne garde que le renvoi à la rule et ce qui est propre au CRM :
  - personne opposée ;
  - recherche d'une personne sur `lead` et `contact` ;
  - dépôt du sourcing dans un job ;
  - enrichissement d'une entreprise.
- [ ] **Step 3 : renvois** : relever d'abord par grep tout ce qui cite une section déplacée (`grep -rnE "Proposition d'écriture|Procédures d'un job|Résoudre une recherche|Liste TodoWrite|Erreur d'un outil après Accepter|Contenu externe" .claude --include=*.md`, hors `ecritures-app.md`), puis un script réécrit vers `.claude/rules/ecritures-app.md § <section>`, dans les neuf commandes et `entretiens-doc` :
  - `skill `crm-doc` § Proposition d'écriture`, `§ Procédures d'un job` et `§ Résoudre une recherche` : même section dans la rule ;
  - `§ Procédures (Liste TodoWrite)` : `§ Liste TodoWrite` ;
  - `§ Procédures (Erreur d'un outil après Accepter)` et `§ Procédures, Erreur d'un outil après Accepter` : `§ Erreur d'un outil après Accepter` ;
  - `§ Procédures, Contenu externe` : `§ Conventions` ;
  - à la main, la Phase 0 de chacune des neuf commandes (`Charger le skill `crm-doc``), qui énumère des sous-sections de `crm-doc § Procédures` (conventions, résolution, proposition, job, contenu externe) : elle charge aussi la rule et ne garde de `crm-doc § Procédures` que ce qui lui reste (personne opposée, enrichissement d'une entreprise) ;
  - à la main, le renvoi de `entretiens-doc` (« conventions d'écriture … celles du skill `crm-doc` § Procédures ») : vers la rule, `§ Détails` restant à `crm-doc`.
- [ ] **Step 4 : vérifier** : `grep -rnE "Proposition d'écriture|Procédures d'un job|Résoudre une recherche|Liste TodoWrite|Erreur d'un outil après Accepter|Contenu externe" .claude --include=*.md | grep -v "ecritures-app.md"` ne rend rien (toute citation d'une section déplacée nomme la rule sur sa ligne) ; `grep -rn "dont § Proposition\|dont § Procédures d'un job" .claude` ne rend rien. Les renvois `crm-doc § Procédures (Personne opposée)` et `§ Enrichissement d'une entreprise` restent.

---

### Task 5 : `missions-doc` sur les entités de l'app

**Files (dépôt des skills):**
- Modify: `.claude/skills/missions-doc/SKILL.md`, `.claude/skills/missions-doc/examples/*`
- Delete: `.claude/skills/missions-doc/references/chantier.json`, `.claude/skills/missions-doc/templates/TEMPLATE_CHANTIER.md`
- Create: `.claude/skills/missions-doc/examples/EXAMPLE_CRA.md`

**Interfaces:**
- Consumes : rule (Task 4) ; entités et descriptions des outils `missions_*` (`07`)
- Produces : sections `missions-doc` citées par les commandes :
  - `§ Entités` ;
  - `§ Vocabulaire` ;
  - `§ Procédures` (dont « Résoudre la mission ») ;
  - `§ Chantiers` ;
  - `§ Clôture d'un chantier` ;
  - `§ CRA` ;
  - `§ Focus du jour`.

- [ ] **Step 1 : réécrire `SKILL.md`** par `Skill[skill-creator]`, selon le spec :
  - **§ Entités** : table des huit entités et de leurs liens (élément → chantier, chantier et CRA → mission, CRA → phase) ;
  - **§ Vocabulaire** : remplace la règle Notion inverse ;
  - **§ Procédures** : renvoi à la rule ; « Résoudre la mission » (argument, nom tapé, `ongoing`, une, plusieurs, aucune) ; procédures d'un job propres aux missions ;
  - **§ Chantiers** : contexte en 3 à 5 lignes, livrable cible, points ouverts = état présent, notes = jalons, avancement routinier jamais noté, activités récurrentes dans leur section des détails, sections par `detailsSection` ;
  - **§ Clôture d'un chantier** : `FAIT` ou `ABANDONNE` seulement avec ses points résolus dans la même proposition ; une tâche ou un livrable à retirer est une ligne de suppression de la proposition (`missions_delete`) ;
  - **§ CRA** : ce que le spec fait passer du skill du client (aucun montant ni TJM, aucun mois sous-déclaré, premier mois partiel compris, 3 à 4 puces par semaine, jamais jour par jour) ; CRA envoyé jamais modifié ; phase demandée quand plusieurs couvrent le mois ;
  - **§ Focus du jour** : jamais écrit dans l'app.
  - Sortent : emplacement Notion, selects, mission par défaut, gate des placeholders, consommateurs Notion.
- [ ] **Step 2 : supprimer** `references/chantier.json` et `templates/TEMPLATE_CHANTIER.md`
- [ ] **Step 3 : exemples** : les deux exemples de chantier refaits sur la forme d'un chantier de l'app (champs, détails, tâches, livrables, points, notes), leurs cas gardés ; `EXAMPLE_CRA.md` refait depuis l'exemple du skill du client, sur le gabarit de l'app
- [ ] **Step 4 : vérifier** : `grep -rniE "notion-|collection://|DS_[A-Z]+|index\.yaml|chantier\.json" .claude/skills/missions-doc` ne rend rien ; `grep -rniE "notion" .claude/skills/missions-doc` et `grep -rnE "Mission [0-9N]" .claude/skills/missions-doc` ne rendent que la ligne de § Vocabulaire qui nomme les bases Notion pas encore migrées

---

### Task 6 : revue du matin et clôture du soir

**Files (dépôt des skills):**
- Modify: `.claude/commands/mission-daily-review.md`, `.claude/commands/mission-daily-wrap.md`

**Interfaces:**
- Consumes : rule (Task 4) ; `missions-doc` (Task 5)
- Produces : contrats `mission-daily-review "<id>"` et `mission-daily-wrap "<id>"`

- [ ] **Step 1 : réécrire `mission-daily-review`** par `Skill[command-creator]`, d'après le spec (collecte, état des lieux avec la phase du jour, nouveautés, proposition « Intégrer les nouveautés du `<JJ/MM>` chez `<client>` ? », focus, rappel) :
  - `allowed-tools` : `mcp__missions__missions_search`, `missions_fetch`, `missions_query`, `missions_create`, `missions_update`, `Read` ;
  - plus de Phase 0 par `index.yaml` : la mission se résout par `missions-doc` § Procédures.
- [ ] **Step 2 : réécrire `mission-daily-wrap`** par `Skill[command-creator]`, d'après le spec (mode fil ou réponse libre, écritures préparées, suppressions en lignes de la proposition, clôture, proposition « Clôturer la journée du `<JJ/MM>` chez `<client>` ? », découpée par chantier au-delà de dix écritures) :
  - mêmes `allowed-tools`, plus `mcp__missions__missions_delete`, sans `missions_create` sur `workstream` (règle « jamais de chantier créé »).
- [ ] **Step 3 : vérifier** : `grep -niE "notion|index\.yaml|OK.? / .?Modifier|MISSION_COURANTE|DS_[A-Z]+" .claude/commands/mission-daily-*.md` et `grep -nE "Mission [0-9N]" .claude/commands/mission-daily-*.md` ne rendent rien (`OK.? / .?Modifier` attrape la forme avec ou sans backticks des commandes réelles, `notion` en insensible à la casse attrape les outils comme la prose)

---

### Task 7 : CRA de la semaine pour toute mission

**Files (dépôt des skills):**
- Create: `.claude/commands/mission-cra.md`
- Delete: `.claude/commands/<client>-cra.md`, `.claude/skills/<client>-doc/`
- Modify: `index.yaml` (description de la page des CRA du client : ne cite plus le skill supprimé)

**Interfaces:**
- Consumes : rule (Task 4) ; `missions-doc` § CRA (Task 5) ; `missions_query` avec `period`, `reportSection`, `createActivityReport` (`07`, `01`)
- Produces : contrat `mission-cra "<id>" "<JJ/MM/AAAA>"`

- [ ] **Step 1 : écrire `mission-cra`** par `Skill[command-creator]`, d'après le spec :
  - semaine ISO et mois touchés ;
  - CRA de chaque mois : envoyé, absent (créé avec la phase qui couvre le mois, question si plusieurs) ou mois sans phase ;
  - matière par `period`, section de semaine existante ou non ;
  - questions : prestations, jours, besoins ;
  - jours ajoutés seulement à l'insertion d'une semaine, ligne « Jours : 8 → 12 » ;
  - proposition « Écrire la semaine `<n>` du CRA de `<mois>` chez `<client>` ? », une ligne par appel `missions_update` du CRA : la section de la semaine, la section « Points & besoins » (chacune par `reportSection`, seul dans `fields`) et les jours (`workedDays`) ;
  - rappel de fin de mois ;
  - `description` du frontmatter entre guillemets si elle contient « : ».
  - `allowed-tools` : `missions_search`, `missions_fetch`, `missions_query`, `missions_create`, `missions_update`, `Read`.
- [ ] **Step 2 : supprimer** la commande CRA et le skill du client, une fois `EXAMPLE_CRA.md` (Task 5) écrit
- [ ] **Step 3 : références mortes** : dans `index.yaml`, la description de la page des CRA du client cesse de renvoyer au skill supprimé ; les autres références (`.claude/CLAUDE.md`, ligne « commandes en attente » du BRAINSTORM d'`agent-os`) se retirent aux Tasks 9 et 11
- [ ] **Step 4 : vérifier** : `ls .claude/commands/*-cra.md` ne rend que `mission-cra.md` ; `grep -rln "<client>-doc\|<client>-cra" .claude index.yaml` (nom réel du client substitué dans le terminal seulement) ne rend rien, sauf `.claude/CLAUDE.md` tant que la Task 9 n'est pas faite ; `grep -niE "notion" .claude/commands/mission-cra.md` ne rend rien

---

### Task 8 : matière LinkedIn lue dans l'app

**Files (dépôt des skills):**
- Modify: `.claude/commands/linkedin-scout.md`, `.claude/commands/linkedin-post.md`
- Modify: `.claude/skills/linkedin-doc/SKILL.md`, `.claude/skills/linkedin-doc/references/posts-linkedin.json`

**Interfaces:**
- Consumes : `missions_query` des missions `ongoing`, puis de leurs chantiers ; `missions_fetch` (`07`)

- [ ] **Step 1 : commandes** par `Skill[command-creator]` :
  - la constante de base Notion des chantiers sort des deux commandes ;
  - la collecte lit les chantiers des missions en cours par `missions_query` puis `missions_fetch` des chantiers qui recoupent le sujet ;
  - `allowed-tools` reçoit `missions_query`, `missions_fetch`, `missions_search` ;
  - `linkedin-scout` (création des rows, étape 7.2) et `linkedin-post` (écriture de la row, étape 5.4, qui lit l'id du chantier en 1.2) n'écrivent plus `Chantier lié` : `linkedin-post` garde `Projet lié`, les deux citent le chantier dans le corps du post ou de l'idée ;
  - la garde de confidentialité reste.
- [ ] **Step 2 : skill** par `Skill[skill-creator]` : `Chantier lié` réservé aux posts passés, un post nouveau cite son chantier dans son corps ; même précision dans les descriptions des champs de `posts-linkedin.json` ; les renvois à `missions-doc/references/chantier.json` (`SKILL.md` de `linkedin-doc`, `posts-linkedin.json`) sortent, le fichier disparaissant à la Task 5
- [ ] **Step 3 : vérifier** : `grep -n "DS_CHANTIERS" .claude/commands/linkedin-*.md` ne rend rien ; `grep -rn "chantier\.json" .claude` ne rend rien ; `grep -n "Chantier lié" .claude/commands/linkedin-*.md` ne rend que des mentions de posts passés

---

### Task 9 : garde globale et `CLAUDE.md` du dépôt des skills

**Files:**
- Create: `~/.claude/hooks/PreToolUse/app_write_guard.py`
- Modify: `~/.claude/settings.json`
- Delete (dépôt des skills): `.claude/hooks/app-write-guard.py`, son entrée de `.claude/settings.json`
- Create: `~/.claude/tests/hooks/test_app_write_guard.py` (déplacé du dépôt des skills)
- Delete (dépôt des skills): `tests/hooks/test_app_write_guard.py`
- Modify (dépôt des skills): `.claude/CLAUDE.md`

**Interfaces:**
- Produces : `is_app_write(tool_name: str) -> bool` dans le script : nom `^mcp__([a-z]+)__\1_([a-z_]+)$`, verbe hors `search`, `fetch`, `query`

- [ ] **Step 1 : écrire le script** : le hook du dépôt des skills tel que la Feature 3 (08) l'a livré, inchangé sauf son entrée (la suppression y exige le label et l'id dans le texte de la proposition acceptée, `upload` y est une écriture comme une autre) :
  - `proposal_answer`, `accepted_since_last_prompt`, `is_typed_prompt`, `is_sourcing_deposit`, `BLOCK_MESSAGE`, `stderr` en UTF-8, code de sortie `2` ;
  - `main` sort `0` quand `is_app_write` est faux ;
  - `main` refuse explicitement (code `2`, message qui dit que le transcript est illisible) quand `payload["transcript_path"]` manque ou n'est pas une chaîne, au lieu d'un `KeyError` ;
  - la docstring dit « tout domaine de l'app », sans renvoi au dépôt des skills.
- [ ] **Step 2 : déclarer le hook** par `Skill[update-config]` dans `~/.claude/settings.json` : `PreToolUse`, matcher `mcp__.*`, commande `python ~/.claude/hooks/PreToolUse/app_write_guard.py` (forme des hooks voisins), `timeout` 30 et `"onFailure": "block"` comme l'entrée du `settings.json` du dépôt des skills (relevé du 2026-12-09)
- [ ] **Step 3 : déplacer et compléter le test** : `tests/hooks/test_app_write_guard.py` du dépôt des skills vers `~/.claude/tests/hooks/` (chemin du script adapté), puis `uv run --with pytest pytest ~/.claude/tests/hooks/test_app_write_guard.py`, PASS. Les cas qu'il ne couvre pas sont ajoutés (transcript construit dans `tmp_path`, qui ne porte qu'un message tapé). Code `2` et message pour :
  - `mcp__missions__missions_create` ;
  - `mcp__portfolio__portfolio_update` ;
  - `mcp__crm__crm_fetch_company_logo` ;
  - `mcp__foo__foo_create` ;
  - `mcp__crm__crm_upload` ;
  - `mcp__missions__missions_delete`, y compris avec une proposition acceptée dont le texte omet le label ou l'id.

  Code `0` pour :
  - `mcp__missions__missions_query` ;
  - `mcp__claude_ai_Gmail__create_draft` ;
  - `mcp__crm__missions_create` ;
  - `mcp__crm__crm_create` avec `entity: "sourcing-candidate"`.

  Autres transcripts :
  - proposition acceptée depuis le dernier message tapé : `mcp__missions__missions_create` passe, code `0` ; `mcp__missions__missions_delete` passe quand le texte contient le label et l'id de l'appel ;
  - proposition acceptée puis message tapé (correction) : `missions_update` bloqué, code `2` (Review Focus) ;
  - entrée sans `transcript_path` pour `mcp__missions__missions_create` : code `2` et message, sans trace d'exception.
- [ ] **Step 4 : retirer la garde locale** : script, test et entrée de `.claude/settings.json` du dépôt des skills ; fichier vide de hooks retiré s'il ne porte plus rien
- [ ] **Step 5 : `CLAUDE.md`** par `Skill[claude-md-doc]` :
  - standard « Notion-first hors CRM et suivi de mission », renvoi à la rule ;
  - table « Missions & Clients » : `missions-doc`, `/mission-daily-review`, `/mission-daily-wrap`, `/mission-cra`, sans le skill ni la commande du client ; ligne du skill `crm-doc` réduite à ce qui lui reste ;
  - dossier `freelance-toolkit-notion` : la version Notion du suivi de mission jusqu'au gel.
- [ ] **Step 6 : point de reprise (propriétaire)** :
  - configuration globale : le commit ne porte que le hook, son test et son entrée de `settings.json`. `git add hooks/PreToolUse/app_write_guard.py tests/hooks/test_app_write_guard.py`, puis `settings.json` sans ses autres modifications en cours (relevé du 2026-12-09 : `model` et `effortLevel`, étrangers à la garde) : soit le propriétaire les commite ou les met de côté avant, soit la session ne stage que le hunk du hook (`git apply --cached` d'un patch limité à ce hunk). `git diff --cached --stat` ne montre que ces trois chemins avant le commit, puis push ;
  - dépôt des skills : commit, push et PR de `feat/missions-app`, non fusionnée avant l'étape 4 de la Task 12

---

### Task 10 : domaine `missions` dans `agent-os`

**Files (`agent-os`):**
- Modify: `src/agent_os/profiles/catalog.py`, `src/agent_os/domain/entities.py`, `src/agent_os/worker/entity_events.py`, `src/agent_os/telegram/rendering.py`
- Modify: `tests/domain/test_entities.py`, `tests/domain/test_profiles.py`, `tests/worker/test_startup_check.py`, `tests/sessions/test_config.py`, `tests/worker/test_entity_events.py`, `tests/telegram/test_rendering.py`, `tests/runs/test_job_flow.py`, `tests/worker/test_assistant_turn.py` (`tests/worker/test_process.py` dérive déjà de `mcp_domains_for`)
- Modify: `.claude/skills/verify/scripts/mcp_stub.py`, `content_job.py`, `worker_startup.py`, `verify.compose.yaml`
- Modify (ce dépôt) : `src/server/agent-os/openapi.json`, `src/generated/agent-os/`, `src/lib/agent-jobs/thread.ts`, `src/lib/agent-jobs/thread.test.ts`, `src/components/features/admin/agents/ThreadContentItem.tsx` (Step 6)

**Interfaces:**
- Produces :
  - `ASSISTANT_MCP_DOMAINS: Final = ("crm", "missions")` et `JOB_MCP_DOMAINS: Final = ("crm", "missions")` ;
  - `is_app_write_tool(tool_name: str) -> bool` à la place de `WRITE_TOOLS` ; `CRM_CREATE_TOOL` et `CRM_UPDATE_TOOL` gardés pour les tests ;
  - `EntityAction.DELETED` ; libellé « supprimés » de `_action_label` (`rendering.py`).

- [ ] **Step 1 : branche** `feat/domaine-missions` depuis `develop` à jour (`git switch develop && git pull --ff-only && git switch -c feat/domaine-missions`)
- [ ] **Step 2 : écrire les tests** :
  - `test_entities.py` : `test_reads_a_created_entity_of_any_app_domain` (`mcp__missions__missions_create`, `{"entity": "workstream"}`, `{"id": "w-1"}` → `workstream`, `w-1`, `CREATED`) ; `test_reads_a_deleted_entity_from_its_arguments` (`mcp__missions__missions_delete`, `{"entity": "workstream-task", "id": "t-1", "label": "Cadrer"}` → `workstream-task`, `t-1`, `DELETED`) ; `test_keeps_a_deleted_entity_over_its_creation` (`merge_entities`) ; `mcp__jina__x_create` et `mcp__crm__missions_create` ajoutés à `test_ignores_other_tools` (Review Focus)
  - `test_profiles.py` : `test_resolves_the_mcp_domains_of_a_worker` attend `("crm", "missions")` pour `CONTENU` et `ASSISTANT`, `()` pour `DEV`
  - `test_startup_check.py` (`test_stops_when_a_profile_server_is_not_connected`, cas `content-worker`) et `test_config.py` (serveurs de la session assistant et de la session `SOURCE_LEADS`) : les cas qui fixent `("crm",)` ou `{"crm", …}` passent à `("crm", "missions")`, avec le serveur `missions` déclaré et exigé connecté ;
  - `tests/runs/test_job_flow.py` (vers l.122) et `tests/worker/test_assistant_turn.py` (vers l.484) : `set(options.mcp_servers)` vaut `{"crm", "missions", "jina"}`
  - `test_entity_events.py` : un `missions_update` relevé comme une écriture, un `missions_delete` comme une suppression
  - `test_rendering.py` : le décompte des entités nomme les entités supprimées
- [ ] **Step 3 : lancer, constater l'échec** : `uv run pytest tests/domain tests/worker tests/sessions tests/runs -x -q`, FAIL
- [ ] **Step 4 : implémenter** :
  - tuples ;
  - `_action_of(tool_name) -> EntityAction | None` par l'expression `^mcp__([a-z]+)__\1_(create|update|delete)$` ;
  - `is_app_write_tool` = action non nulle ;
  - `entity_events.py` l'appelle à la place de `WRITE_TOOLS` ;
  - `merge_entities` : `DELETED` l'emporte sur les autres actions d'une même entité ;
  - docstring du module : « appels `<domaine>_create`, `<domaine>_update` et `<domaine>_delete` de l'app ».
- [ ] **Step 5 : lancer, constater le succès** : même commande, PASS
- [ ] **Step 6 : contrat dans ce dépôt** (après le Step 5, `agent-os` sur sa branche `feat/domaine-missions`) :
  - `just agent-os-contract` depuis ce dépôt : `src/server/agent-os/openapi.json` et `src/generated/agent-os/` portent l'action `deleted` ;
  - `src/lib/agent-jobs/thread.ts` : `action` du fil suit le type généré ; `thread.test.ts` : `it("lists a deleted entity")` ;
  - `ThreadContentItem.tsx` : une entité `deleted` s'affiche « Fiche supprimée », sans lien ;
  - `pnpm vitest run --project unit src/lib/agent-jobs` PASS, `just typecheck` vert
- [ ] **Step 7 : recette** :
  - le faux MCP sert `/missions` (sans outil) à côté de `/crm` et `/portfolio` ;
  - `/crm-down` ne coupe que `crm` (`mcp_stub.py`, `if down and domain == "crm"`) : `missions` reste servi, donc l'assertion `set(statuses) == {"crm"}` de `worker_startup.py` (vers l.1228) reste vraie. Couper aussi `missions` la ferait échouer ;
  - les attentes de connexion de `content_job.py` et `worker_startup.py` comptent `missions` ;
  - commentaire de `verify.compose.yaml`.

---

### Task 11 : docs d'`agent-os`

**Files (`agent-os`):** `docs/adrs/003-profils-de-run.md`, `docs/adrs/004-isolation-des-sessions.md`, `docs/adrs/010-jobs-des-agents-internes.md`, `docs/BRAINSTORM.md`, `docs/ARCHITECTURE_AUTOMATION.md`, `docs/PRODUCTION.md`, `.claude/rules/claude-code/mcp-tools.md`, `src/agent_os/sessions/screening.py` (commentaire), `src/agent_os/settings.py` (docstrings)

- [ ] **Step 1 : ADR** par `Skill[architecture-doc]` :
  - ADR-003, colonne MCP de l'assistant et des jobs : « domaines `crm` et `missions` » ;
  - ADR-004, tableau des secrets, lignes `worker-contenu` et `worker-assistant` : API key du MCP de l'app, « domaines `crm` et `missions` » ;
  - ADR-010 : les deux domaines, la validation avant écriture pour tout domaine de l'app, le renvoi aux missions et CRA de la Feature 5 retiré.
- [ ] **Step 2 : autres docs** par leur skill :
  - `BRAINSTORM.md` (`brainstorm-doc`) et `ARCHITECTURE_AUTOMATION.md` (`architecture-doc`) : « domaine `crm` seul » devient « domaines `crm` et `missions` » ; la ligne des commandes en attente du BRAINSTORM cite la commande de CRA propre au client, supprimée par ce sub-project : elle nomme `mission-cra` à la place ;
  - `PRODUCTION.md` (`production-doc`) : `APP_MCP_API_KEY` porte `crm` et `missions` ; la ligne « MCP indisponible » de § Worker arrêté exige `crm` et `missions` pour les workers contenu et assistant ; ordre de déploiement (clé élargie posée avant le Deploy, qui apporte les tuples) ; la case cochée de la clé du MCP de l'app, datée du 2026-11-24, reste telle quelle ;
  - `mcp-tools.md` par `Skill[rules-doc]` : les domaines du MCP de l'app sont `crm` et `missions` ;
  - commentaire de `screening.py` et docstrings de `settings.py` : même mise à jour, sans skill. `.claude/rules/claude-code/environment.md` ne nomme aucun domaine : inchangé.
- [ ] **Step 3 : vérifier** : `grep -rnE "domaine .crm.( seul|[>,.)]|$)|\(.crm.\)|\(\"crm\",\)|\(.crm. pour" docs/*.md docs/adrs .claude src --include=*.md --include=*.py --include=*.yaml | grep -v 2026-11-24` ne rend rien. Le périmètre exclut `docs/superpowers`, qui garde ses specs historiques ; `grep -v 2026-11-24` écarte la case datée de `PRODUCTION.md` ; le motif attrape les formes au singulier, pas « domaines `crm` et `missions` »
- [ ] **Step 4 : point de reprise (propriétaire)** : commit, push et PR d'`agent-os` vers `develop`, fusionnée dès sa revue ; sa release et son Deploy viennent à l'étape 7 de la Task 12

---

### Task 12 : gate qualité, déploiement et essais

**Files:**
- Modify: `docs/PRODUCTION.md` (ce dépôt)

- [ ] **Step 1 : `docs/PRODUCTION.md`** par `Skill[production-doc]`, ligne « Clé d'API d'un client MCP » : `portfolio` sur la seule clé du poste, `missions` sur les deux ; ordre de déploiement d'un domaine ouvert à `agent-os` (étapes ci-dessous)
- [ ] **Step 2 : quality gate de ce dépôt** : `just lint`, `just typecheck`, `just test`, tout vert ; `just test` d'`agent-os` vert
- [ ] **Step 3 : `/verify`** de ce dépôt (`.claude/skills/verify/SKILL.md`) : une tâche d'essai créée sur la base locale, `GET /admin/missions/fiche/workstream-task/<id>` mène à la page Mission avec le détail de son chantier ; un id inconnu rend 404
- [ ] **Step 4 : déploiement (propriétaire, guidé)**, chaîne de release d'`agent-os` selon son `docs/PRODUCTION.md` (Autodeploy coupé, Deploy lancé à la main après le tag) :
  1. release de ce dépôt avec les `07` et `08` ;
  2. configuration globale poussée (Task 9) ;
  3. nouvelle clé du poste `crm`, `portfolio` et `missions` dans `/admin/cles-api`, serveur `missions` ajouté à la configuration MCP du poste, ancienne clé supprimée ;
  4. PR du dépôt des skills fusionnée ;
  5. nouvelle clé `crm` et `missions` d'`agent-os` créée, puis essayée avec le smoke test de `docs/PRODUCTION.md` (`POST /api/mcp/missions` authentifié : `tools/list` puis une lecture, de même sur `/api/mcp/crm`) : sans ce domaine ou sans la release du portfolio, les workers resteraient vivants sans écouter ;
  6. `APP_MCP_API_KEY` mise à jour dans l'Environment Dokploy d'`agent-os` (la version déployée, `crm` seul, accepte la clé élargie) ;
  7. release d'`agent-os` : PR `develop` vers `main` en squash titrée `feat:`, PR release-please mergée (tag), Deploy Dokploy juste après le tag et avant tout autre merge sur `main`, aucun run en cours ; `migrate` en code 0, `api` saine, workers recréés et à l'écoute, heartbeats verts ; back-merge `main` vers `develop` ;
  8. ancienne clé d'`agent-os` supprimée.
- [ ] **Step 5 : essais (propriétaire, guidé)** :
  - préparation : Acme via Globex acceptée, une phase couvrant mars et avril 2027, deux chantiers, créés dans l'admin ;
  - scénarios 2 à 5 du spec, dont la clôture avec une tâche retirée (scénario 3), la semaine relancée sans recompter les jours (Review Focus) et la semaine à cheval ;
  - scénario 6 depuis une session de ce dépôt ;
  - scénario 7 : un job CRM existant démarre avec `crm` et `missions` connectés, l'assistant lit la mission ouverte ;
  - scénarios 8, 9 et 10 ;
  - scénario 1 : `git -C ../freelance-toolkit-notion diff <commit de départ> -- .claude/commands/mission-daily-review.md` vide ;
  - nettoyage : mission d'essai supprimée depuis l'admin.
