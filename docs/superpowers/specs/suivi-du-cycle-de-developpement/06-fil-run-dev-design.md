---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "fil-run-dev"
goal: "Suivre un run de dev dans la fenêtre des fils de l'admin : ses tâches, ses sous-agents, son dernier message, ses images et sa question en attente, à laquelle le propriétaire répond, avec un accès depuis la carte et le panneau des runs actifs."
status: "approved"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["04-ecran-kanban-design.md", "05-runs-de-carte-design.md"]
date: "2026-12-22"
---

# Fil d'un run de dev

## Scope

Couvre dans `ai-kit` le rattachement d'un appel d'outil à son sous-agent, dans `agent-os` les événements de tâches et de sous-agents d'un run de dev, puis dans ce dépôt le fil d'un run de dev dans la fenêtre partagée avec les jobs et l'assistant, la réponse à une question ou à un accord depuis ce fil, l'avancement sur la carte et dans sa fiche, l'entrée des runs de dev dans le panneau des runs actifs. Exclus : tout échange libre avec la session (seules ses questions attendent une réponse), la suite demandée à un run terminé, l'entrée des audits (`audits-depots`) et des sessions de specs (`createur-specs-session`), qui brancheront leur propre origine sur ce fil.

### État livré

À la fin de ce sub-project, on peut : ouvrir depuis la carte C-22 le fil de son run en cours, y voir la liste des tâches avancer et les sous-agents démarrer puis finir, répondre à la question de la session et voir le run reprendre, retrouver ce run dans le panneau de la barre du haut depuis n'importe quel écran.

## Dependencies

- `04-ecran-kanban-design.md` (statut: approved) : board et fiche d'une carte
- `05-runs-de-carte-design.md` (statut: approved) : run d'une carte, sa lecture groupée, arrêt, relance

## Références de design

- **Maquette** : fil `devThreadPanel`, section « Avancement » de la fiche `kbDetail`, anneau au pied d'une carte (`kbColumnsOf`), panneau des runs actifs
- **Design system** : `FloatingPanel`, `Marker`, `Trace`, `Card`, `Questionnaire`, `ActiveRunsPanel`, `ProgressCircle`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`

## Files touched

**`ai-kit`**
- **À modifier** : `src/ai_kit/llm/types.py` (`parent_tool_call_id` sur `ToolCall` et `ToolResult`), `src/ai_kit/llm/claude_code/events.py`
- **À modifier** : `tests/unit/test_claude_code_events.py`, `README.md`

**`agent-os`**
- **À modifier** : `pyproject.toml`, `uv.lock` (version d'`ai-kit`)
- **À modifier** : `src/agent_os/domain/run_events.py` (`TodoEvent`, `AgentEvent`), `src/agent_os/domain/run_state.py` (`Run.todo`), `src/agent_os/store/models.py`, `src/agent_os/store/events.py`, `src/agent_os/store/runs.py`
- **À créer** : une migration sous `migrations/versions/` (genres `todo` et `agent`, leurs colonnes, `dev.runs.todo`, contrainte `payload_matches_kind` recréée)
- **À créer** : `src/agent_os/worker/dev_events.py` (relevé d'un run de dev) ; **à modifier** : `src/agent_os/worker/tasks.py` (`_sink_of`), `src/agent_os/worker/process.py` et `tests/worker/test_process.py` (outil de tâches demandé au CLI)
- **À modifier** : `src/agent_os/wire/events.py`, `src/agent_os/wire/runs.py` (`RunOut.todo`)
- **À créer** : `tests/worker/test_dev_events.py`, `tests/migrations/test_todo_and_agent_events.py` ; **à modifier** : `tests/api/test_events.py`, `tests/api/test_runs.py`, `tests/api/test_wire.py`, `tests/store/test_events.py`
- **À modifier** : `docs/ARCHITECTURE.md`, `docs/ARCHITECTURE_AUTOMATION.md`, `docs/PRODUCTION.md`, `docs/VERSIONS.md`, `.claude/rules/claude-code/environment.md`

**Événements et lectures**
- **À modifier** : `src/server/agent-os/openapi.json` (contrat resynchronisé), `src/server/agent-os/events.ts`, `events.test.ts`, `src/lib/agent-os/run-events.ts`, `run-events.test.ts` (événements `todo`, `agent`, `image`), `src/lib/agent-jobs/thread.ts`, `thread.test.ts` (le fil d'un job les ignore)
- **À créer** : `src/lib/dev/run-thread.ts`, `run-thread.test.ts` (fil réduit des événements), `src/lib/dev/run-progress.ts` (compte des tâches)
- **À modifier** : `src/server/dev/dev-runs.ts`, `src/server/queries/dev-cards.ts` (tâches du run non terminé d'une carte)
- **À modifier** : `src/lib/agent-jobs/active-runs.ts`, `active-runs.test.ts`, `src/lib/schemas/active-runs.ts`, `src/app/admin/(protected)/api/runs/active/route.ts` ; **à créer** : `src/server/queries/active-runs.ts` (jobs et runs de dev réunis)
- **À créer** : `src/app/admin/(protected)/api/runs/[id]/attachments/[attachmentId]/route.ts` (relais d'une image de la session)

**Composants**
- **À créer** : `src/components/features/admin/agents/DevRunThread.tsx`, `RunProgressList.tsx`
- **À modifier** : `src/components/features/admin/agents/AgentPanelProvider.tsx` (fil d'un run de dev), `use-job-chain.ts` (chaîne de runs commune, réducteur fourni), `JobThread.tsx`, `ThreadContentItem.tsx` (toasts d'un run de dev), `ActiveRunsPanel.tsx`, `ActiveRunsButton.tsx`, `ActiveRunsProvider.tsx`
- **À modifier** : `src/components/features/admin/dev/cards/DevCardsBoard.tsx`, `dev-card-detail.tsx`, `use-dev-card-run.tsx`

**Docs et recette**
- **À modifier** : `docs/DESIGN.md`, `docs/ARCHITECTURE.md`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`

## Architecture approach

- **`ai-kit`** : `ToolCall` et `ToolResult` portent `parent_tool_call_id`, nul pour la session principale. Sans lui, la liste de tâches d'un sous-agent écraserait celle de la session. Champ facultatif, donc version mineure
- **`agent-os`** : un run de dev relève deux outils de sa session principale, sur le modèle du relevé d'un job. Aucun autre appel ni argument n'est gardé :
  - outil de tâches : un événement `todo` porte la liste entière, gardée aussi sur le run pour `GET /runs`. Claude Code ne donne plus `TodoWrite` d'office : le worker dev pose `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` (outils de tâches sur tous les modèles, les plus récents n'en ayant plus) et `CLAUDE_CODE_ENABLE_TASKS=0` (`TodoWrite` à la place des outils `Task…`, qui n'envoient que des changements) ;
  - outil de sous-agent : un événement `agent` au départ avec sa description, un autre à la fin. Les sous-agents en arrière-plan sont déjà coupés, la fin de l'appel est donc la fin du sous-agent
- **Ordre des dépôts** (`domaine-freelance-missions/09`) : `ai-kit` est publié en premier, `agent-os` épingle sa version, ce dépôt se développe sur le contrat de la branche d'`agent-os` puis le recopie sur son tag. `agent-os` se déploie avant l'app
- **Une seule fenêtre** : `AgentPanelProvider` gagne un troisième contenu, le fil d'un run de dev. Lecture de la chaîne, flux relayé, reprise par `Last-Event-ID`, défilement et cadre sont ceux du fil d'un job
- **Contenu du fil**, dans l'ordre de la maquette :
  - marqueur d'origine, lien vers la carte (`?detail=<id>`) ;
  - lien vers la spec quand elle existe ; le 07 y ajoute la pull request ;
  - card « Avancement » : tâches de la session, « x sur y » ;
  - sous-agents, avec leur durée une fois finis ;
  - dernier message seulement : une session de plusieurs heures en écrit des centaines ;
  - images montrées par la session, entre ce message et la question qui s'y réfère ;
  - question, questionnaire ou accord en attente, par les composants des jobs ; « Aussi envoyé sur Telegram » dessous ;
  - ligne d'état pour un run en file, échoué ou arrêté
- **Pas d'appel d'outil listé** : la liste des tâches dit où en est la session (choix du propriétaire)
- **Liste rangée** : la session écrit ses phases et ses tâches dans une liste sans niveau. L'app range les lignes « Task … » sous « Phase 1 », l'implémentation (puis viennent revue, validation et clôture, `/implement-subproject`) ; une liste nommée autrement reste à plat. Les étapes à l'intérieur d'une tâche n'y sont pas, la session ne les écrit pas
- **Durée d'une tâche** : `agent-os` note quand chacune commence et finit, au changement d'état qu'il lit ; le fil et la carte montrent « 14 min » une fois la tâche faite. Chaque événement `todo` remplace la liste entière
- **Répondre** : saisie ouverte seulement pendant une question. Une réponse arrivée d'abord par Telegram ferme la question ici, le conflit recharge le fil comme pour un job
- **Arrêter** : bouton de l'en-tête, avec la confirmation du 05. « Relancer » et « Abandonner » restent sur la carte, où mène l'origine
- **Images** : la route relaie les octets d'`agent-os` derrière `getCurrentUser()`, images seules, type repris de la réponse, `nosniff`. Vignette avec sa légende, ouverte en grand dans un nouvel onglet
- **Carte** : pendant un run, échoué ou arrêté compris, anneau `ProgressCircle` devant le badge et section « Avancement » dans la fiche, même liste que dans le fil. Le badge de la ligne « Run » ouvre le fil
- **Panneau des runs actifs** : jobs et runs de dev dans la même liste, « Implémentation » au-dessus de « C-22 · Agent de veille ». Un clic ouvre le fil. Un échec y reste tant qu'il n'est ni relancé ni abandonné ; « Relancer » reprend sa session. Hauteur bornée à 520 px, la liste défile dedans
- **Rafraîchissement** : la lecture périodique de l'admin (15 s) relit aussi les runs de dev, en un appel. Un changement d'état ou d'avancement rafraîchit l'écran ouvert : le board suit sans rechargement
- **Contrat en retard** : sans événement `todo` ni `agent`, le fil et la carte s'affichent sans avancement, rien d'autre ne change

## Acceptance criteria

### Scénario 1 : suivre un run
**GIVEN** le run en cours de la carte C-22, deux tâches faites sur cinq et un sous-agent au travail
**WHEN** le propriétaire clique le badge « En cours » de sa fiche
**THEN** la fenêtre montre l'origine, la spec, « 2 sur 5 », le sous-agent en cours et le dernier message
**AND** une tâche terminée par la session passe à « 3 sur 5 » sans rechargement

### Scénario 2 : répondre
**GIVEN** une question de la session à deux options
**WHEN** le propriétaire en choisit une dans le fil
**THEN** la réponse part, le run repasse « En cours » et la question n'attend plus

### Scénario 3 : réponse déjà donnée sur Telegram
**GIVEN** la même question, tranchée sur Telegram pendant que le fil est ouvert
**WHEN** le propriétaire répond depuis le fil
**THEN** un toast dit que le run a changé et le fil se recharge

### Scénario 4 : question sur une image
**GIVEN** une session qui montre une capture puis demande laquelle garder
**WHEN** le propriétaire ouvre le fil
**THEN** la capture et sa légende précèdent la question
**AND** sans session admin, l'adresse de l'image répond 401 ou une redirection vers la connexion

### Scénario 5 : depuis un autre écran
**GIVEN** un run en attente de réponse et le propriétaire sur la page Leads
**WHEN** il ouvre le panneau de la barre du haut
**THEN** « Implémentation », « C-22 · Agent de veille » et « En attente » sont en tête de liste, un clic ouvre le fil

### Scénario 6 : échec
**GIVEN** un run échoué
**WHEN** le propriétaire ouvre son fil depuis la carte
**THEN** la tâche en cours est marquée en échec, la ligne d'état donne la raison et renvoie à la carte

### Scénario 7 : fil d'un job inchangé
**GIVEN** un enrichissement en cours
**WHEN** le propriétaire ouvre son fil
**THEN** étapes, proposition et suite s'affichent comme avant

## Tests à écrire

### Unit
- `ai-kit` (pytest), `tests/unit/test_claude_code_events.py` : un appel et son résultat dans un sous-agent portent l'identifiant de l'appel parent, ceux de la session principale aucun
- `agent-os` (pytest) :
  - `tests/worker/test_dev_events.py` : la liste entière est écrite à chaque changement, celle d'un sous-agent est ignorée, des arguments illisibles n'arrêtent pas le run ; départ et fin d'un sous-agent, en erreur compris ; aucun autre outil relevé
  - `tests/api/test_runs.py`, `tests/api/test_events.py` : tâches rendues par `GET /runs`, événements rejoués par le flux
- `src/lib/dev/run-thread.test.ts` :
  - le dernier événement `todo` remplace la liste, les tâches d'un run arrêté ou échoué n'ont plus d'étape en cours
  - seul le dernier message est gardé, une image reste avec la question qui la suit
  - un sous-agent fini porte sa durée, un sous-agent d'un run fini n'est plus en cours
  - une question répondue, ici ou ailleurs, n'attend plus
- `src/lib/agent-jobs/active-runs.test.ts` :
  - un run de dev en attente passe devant un job en cours, un échec abandonné disparaît
  - l'avancement change la signature qui rafraîchit l'écran
- `src/lib/agent-os/run-events.test.ts` : les trois événements sont traduits, un type inconnu est ignoré

## Edge cases

- **Run purgé** (30 jours) : « Ce run n'existe plus », comme pour un job
- **Session sans liste de tâches** (petite correction) : ni card « Avancement », ni anneau
- **Liste vidée par la session** : la dernière liste non vide reste affichée
- **Flux coupé** : marqueur et reprise existants
- **Deux runs de dev en cours et un en file** : les trois sont au panneau, la file dit pourquoi elle attend

## Architectural decisions

### Décision : fil d'un run de dev

**Options envisagées :**
- **A. Composant à part, sur le socle du fil d'un job** : chacun garde son contenu, la lecture et le cadre sont communs
- **B. Un seul composant à options** : moins de fichiers, mais proposition, entités et suite d'un côté, tâches, sous-agents et images de l'autre, à démêler dans chaque branche

**Choix : A**

**Rationale :**
- Les deux fils n'ont en commun que la chaîne, le flux et les réponses, déjà isolés
- Audits et sessions de specs réemploieront ce fil avec leur origine
