---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "bascule-commandes-missions"
goal: "Basculer les commandes de suivi de mission des skills freelance de Notion vers les outils missions_* de l'app, garder toute écriture dans l'app derrière une proposition acceptée et ouvrir le domaine missions aux sessions d'agent-os."
status: "draft"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["04-ecran-chantiers-design.md", "05-onglet-cra-design.md", "07-outils-mcp-missions-design.md"]
date: "2026-12-11"
---

# Bascule des commandes de suivi de mission

## Scope

Couvre :
- **Dépôt des skills freelance** :
  - la version Notion du suivi de mission gardée sur une branche à part ;
  - la revue du matin, la clôture du soir et le CRA de la semaine réécrits sur les outils `missions_*`, avec leurs procédures dans `missions-doc` ;
  - les conventions d'écriture dans l'app sorties de `crm-doc` vers une rule commune ;
  - la lecture des chantiers par les commandes LinkedIn.
- **Configuration globale de Claude Code** : la garde qui bloque toute écriture dans l'app sans proposition acceptée, suppression et dépôt de fichier compris, pour tous ses domaines, et son test.
- **`agent-os`** : le domaine `missions` donné aux jobs et à l'assistant, les écritures et les suppressions de tout domaine de l'app relevées.
- **Ce dépôt** : les étapes d'outils et les fiches écrites ou supprimées des domaines de l'app dans le fil.

Exclut :
- les jobs de mission et leur lancement depuis la page mission (09) ;
- la reprise des données Notion et le gel de ses bases (10) ;
- les bases Notion de la comptabilité et des projets, qui gardent leurs valeurs.

### État livré

À la fin de ce sub-project, on peut :
- sur le poste, lancer `/mission-daily-review`, `/mission-daily-wrap` et `/mission-cra` sur une mission d'essai Acme, accepter leurs propositions et retrouver dans l'admin le chantier, la tâche cochée et la semaine du CRA, sans aucun appel Notion ;
- dans une session ouverte hors du dépôt des skills, voir un `missions_create` sans proposition bloqué ;
- voir l'assistant de l'admin lire la mission ouverte par `missions_fetch`.

## Dependencies

- `04-ecran-chantiers-design.md` (statut: draft) : détail d'un chantier ouvert par `?detail=` sur la page Mission, cible du lien d'une fiche écrite.
- `05-onglet-cra-design.md` (statut: draft) : gabarit du contenu d'un CRA, semaines d'un mois, détail d'un CRA par `?detail=` sur l'onglet CRA.
- `07-outils-mcp-missions-design.md` (statut: draft) : outils `missions_*` dont `missions_delete` et `missions_upload`, sections d'un CRA par `reportSection`, éléments d'une période, domaine `missions` cochable sur une clé.

**Prérequis hors feature** (il ne figure pas dans `depends_on`, qui ne cite que des specs de cette feature) : la reprise finale du CRM de la feature Agents internes (`docs/superpowers/plans/agents-internes/09-reprise-finale-gel-notion.md`, pas encore jouée) retire du dépôt des skills la branche `notion` et son dossier voisin. Ce sub-project recrée cette branche pour le suivi de mission : une reprise du CRM jouée après lui supprimerait la branche du suivi de mission. La reprise du CRM se joue donc avant la création de la branche ; le plan contrôle l'état des branches avant de la créer.

**Prérequis livré d'une autre feature** (même raison : absent de `depends_on`) :

- `docs/superpowers/specs/outils-de-l-app-pour-les-agents/08-suppression-et-depot-portfolio-design.md` (statut: implemented) : logique du hook du dépôt des skills qui reconnaît un outil de l'app à son nom, exige une Proposition acceptée pour toute écriture, y ajoute le libellé et l'identifiant pour une suppression, et son test `tests/hooks/test_app_write_guard.py`. Ce sub-project les déplace tels quels vers la configuration globale.

## Files touched

Ce dépôt :

- **À modifier** : `src/lib/mcp-domains.ts` (`parseAppTool` : domaine et verbe d'un nom d'outil de l'app)
- **À créer** : `src/lib/mcp-domains.test.ts`
- **À modifier** : `src/lib/agent-jobs/tool-labels.ts` et `src/lib/agent-jobs/tool-labels.test.ts` (libellés par domaine et par verbe)
- **À modifier** : `src/components/features/admin/agents/tool-icons.ts` (glyphe par domaine)
- **À modifier** : `src/components/features/admin/agents/ThreadContentItem.tsx` (`entityHref` des entités du domaine `missions` ; fiche supprimée sans lien)
- **À modifier** : `src/lib/agent-jobs/thread.ts` et `src/lib/agent-jobs/thread.test.ts` (action `deleted` d'une entité du fil)
- **À modifier** : `src/server/agent-os/openapi.json` et `src/generated/agent-os/` (contrat d'`agent-os` recopié par `just agent-os-contract`, action `deleted`)
- **À créer** : `src/app/admin/(protected)/missions/fiche/[entity]/[id]/page.tsx` (redirection vers la fiche dans la page mission)
- **À modifier** : `src/server/queries/missions.ts` (`findMissionRecordLocation`)
- **À modifier** : `src/server/queries/missions.integration.test.ts` (ajouts)
- **À créer** : `src/lib/missions/record-links.ts` et `src/lib/missions/record-links.test.ts` (entités du domaine, `missionRecordPath`, `missionRecordHref`)
- **À modifier** : `docs/PRODUCTION.md` (domaines de chaque clé, ordre de déploiement d'un domaine ouvert à `agent-os`, via le skill `production-doc`)

Dépôt des skills freelance (chemins relatifs à sa racine) :

- **Branche `notion` et dossier voisin `freelance-toolkit-notion`** : recréés depuis la branche principale avant toute modification
- **À créer** : `.claude/rules/ecritures-app.md` (conventions communes d'écriture dans l'app, lignes de suppression et de dépôt de la Proposition et procédure de dépôt comprises)
- **À modifier** : `.claude/skills/crm-doc/SKILL.md` (procédures communes retirées, renvoi à la rule, règles propres au CRM gardées)
- **À modifier** : `.claude/commands/crm-*.md` (neuf commandes, renvois et Phase 0) et `.claude/skills/entretiens-doc/SKILL.md` (renvois vers la rule)
- **À modifier** : `.claude/skills/missions-doc/SKILL.md` (réécrit sur les entités de l'app : vocabulaire, procédures, règles des chantiers, conventions du CRA)
- **À supprimer** : `.claude/skills/missions-doc/references/chantier.json`, `.claude/skills/missions-doc/templates/TEMPLATE_CHANTIER.md`
- **À modifier** : `.claude/skills/missions-doc/examples/*` (refaits sur la forme d'un chantier de l'app, plus un exemple de contenu de CRA)
- **À modifier** : `.claude/commands/mission-daily-review.md`, `.claude/commands/mission-daily-wrap.md`
- **À créer** : `.claude/commands/mission-cra.md`
- **À supprimer** : `.claude/commands/<client>-cra.md` et `.claude/skills/<client>-doc/` (commande CRA et skill propres au client actuel, au nom du client)
- **À modifier** : `.claude/commands/linkedin-scout.md`, `.claude/commands/linkedin-post.md` (chantiers lus par `missions_*`, plus de constante de base ni de relation `Chantier lié` écrite)
- **À modifier** : `.claude/skills/linkedin-doc/SKILL.md`, `.claude/skills/linkedin-doc/references/posts-linkedin.json` (`Chantier lié` réservé aux posts passés, plus de renvoi à `missions-doc/references/chantier.json`)
- **À modifier** : `index.yaml` (la description de la page des CRA du client ne cite plus le skill supprimé)
- **À supprimer** : `.claude/hooks/app-write-guard.py`, `tests/hooks/test_app_write_guard.py` et l'entrée du hook dans `.claude/settings.json` (garde et test déplacés dans la configuration globale)
- **À modifier** : `.claude/CLAUDE.md` (source du suivi de mission, table « Missions & Clients », dossier Notion, renvoi à la rule)

Configuration globale de Claude Code (`~/.claude`) :

- **À créer** : `hooks/PreToolUse/app_write_guard.py` (garde générique des écritures dans l'app)
- **À créer** : `tests/hooks/test_app_write_guard.py` (test du script, déplacé du dépôt des skills)
- **À modifier** : `settings.json` (hook `PreToolUse` de matcher `mcp__.*`, via le skill `update-config`)

`agent-os` :

- **À modifier** : `src/agent_os/profiles/catalog.py` (`ASSISTANT_MCP_DOMAINS` et `JOB_MCP_DOMAINS` valent `("crm", "missions")`)
- **À modifier** : `src/agent_os/domain/entities.py` (écritures et suppressions reconnues pour tout domaine de l'app, `is_app_write_tool` à la place de `WRITE_TOOLS`, `EntityAction.DELETED`) et `src/agent_os/worker/entity_events.py` (son seul appelant)
- **À modifier** : `src/agent_os/telegram/rendering.py` (libellé de l'action `DELETED` dans le décompte des entités)
- **À modifier** : `src/agent_os/sessions/screening.py` (commentaire sur le MCP de l'app) et `src/agent_os/settings.py` (docstrings des settings du worker contenu et du worker assistant)
- **À modifier** : `tests/domain/test_entities.py`, `tests/domain/test_profiles.py`, `tests/worker/test_startup_check.py`, `tests/sessions/test_config.py`, `tests/worker/test_entity_events.py`, `tests/telegram/test_rendering.py`, `tests/runs/test_job_flow.py`, `tests/worker/test_assistant_turn.py` (`tests/worker/test_process.py` dérive déjà de `mcp_domains_for`)
- **À modifier** : `.claude/skills/verify/scripts/mcp_stub.py`, `.claude/skills/verify/scripts/content_job.py`, `.claude/skills/verify/scripts/worker_startup.py`, `.claude/skills/verify/scripts/verify.compose.yaml` (domaine `missions` du faux MCP de la recette)
- **À modifier** : `docs/adrs/003-profils-de-run.md`, `docs/adrs/004-isolation-des-sessions.md` (secrets des workers contenu et assistant), `docs/adrs/010-jobs-des-agents-internes.md`, `docs/BRAINSTORM.md` (domaines ; ligne des commandes en attente qui cite la commande de CRA propre au client, supprimée ici), `docs/ARCHITECTURE_AUTOMATION.md`, `docs/PRODUCTION.md`, `.claude/rules/claude-code/mcp-tools.md` (domaines `crm` et `missions`)

## Architecture approach

- **Deux versions dans le dépôt des skills** (décision du propriétaire du 2026-12-08), mécanisme du sub-project 02 de la Feature 4 :
  - la branche `notion` part de la tête à jour de la branche principale, avant toute modification et s'ouvre dans le dossier voisin `freelance-toolkit-notion` (worktree git) ;
  - le propriétaire y tient son suivi de mission Notion jusqu'au gel (10), qui retire branche et dossier. La branche garde son hook local : dans ce dossier, la garde globale le double jusqu'au gel, sans effet puisque les deux appliquent la même règle ;
  - la branche principale porte la version de l'app sous les noms standard, servie par `agent-os` dès la fusion ;
  - une PR du dépôt des skills par sub-project ; les modifications non commitées du dépôt, étrangères au suivi de mission, sont commitées ou mises de côté par le propriétaire avant la création de la branche.
- **Création des fichiers** : chaque skill par `Skill[skill-creator]`, chaque commande par `Skill[command-creator]`, la rule par `Skill[rules-doc]`, le `CLAUDE.md` du dépôt des skills par `Skill[claude-md-doc]`, le `settings.json` global par `Skill[update-config]`, les docs de ce dépôt et d'`agent-os` par leur skill. Le remplacement des renvois dans les neuf commandes du CRM et dans `entretiens-doc` est mécanique : un script pour tous les libellés de section déplacés (relevés par grep dans le dépôt, pas par la seule liste du plan), la reprise à la main des Phase 0 qui chargent `crm-doc § Procédures`, puis un grep de vérification. La `description` du frontmatter d'une commande neuve se met entre guillemets quand elle contient « : ».
- **Données réelles** : le dépôt des skills est privé et garde ses exemples réels ; ce spec et son plan, publiés, ne citent ni le client actuel ni ses outils ni ses contacts. La commande CRA et le skill propres au client se désignent par leur rôle (`<client>-cra.md`, `<client>-doc/`).
- **La règle vit dans l'app** (règle du sub-project 02 de la Feature 4) : aucun skill ne recopie champ, valeur d'énumération ni gabarit. Ce que l'app porte sort du dépôt des skills : statuts et types des chantiers, gabarit des détails, gabarit du CRA, destinataires et outils du client, jours consommés. Ce que seuls les guides portent reste dans `missions-doc` : contexte en 3 à 5 lignes, notes réservées aux jalons, focus du jour jamais écrit, prestations de 3 à 4 puces par semaine, aucun mois sous-déclaré.
- **Conventions communes d'écriture** (décision du propriétaire du 2026-12-08) : `.claude/rules/ecritures-app.md` reprend de `crm-doc` § Procédures ce qui vaut pour tout domaine de l'app :
  - ne demander que ce qui manque ; une question à la fois, de 2 à 4 options ;
  - `<domaine>_search` avant toute création et résolution d'une recherche (match exact, match approché, trois candidats plus une option de sortie) ;
  - aucune écriture sans proposition acceptée ; § Proposition d'écriture entier, lignes de suppression (« - <Entité> : supprimer « <libellé> » (<id>) ») et de dépôt (« - <Entité> : <emplacement> depuis <nom du fichier local> ») et procédure de dépôt comprises (appeler `_upload` après Accepter, lancer la commande rendue, rapporter la réponse du PUT) ;
  - erreur d'un outil après Accepter ; contenu externe passé par la sortie de l'outil ; liste TodoWrite ;
  - procédures d'un job : arguments du contrat, fiche désignée par identifiant, questions relayées, homonymes.

  `crm-doc` garde ce qui est propre au CRM : personne opposée, recherche d'une personne sur `lead` et `contact`, dépôt du sourcing, enrichissement d'une entreprise. `crm-doc`, `entretiens-doc`, `missions-doc` et les commandes y renvoient (`cf. .claude/rules/ecritures-app.md § <section>`).
- **Garde des écritures** (décision du propriétaire du 2026-12-08 : toute écriture dans l'app, tous domaines présents et futurs) :
  - `app_write_guard.py` rejoint les hooks `PreToolUse` de la configuration globale, que le poste charge dans toute session et qu'`agent-os` sert à ses workers (archive du dépôt `.claude`, ADR-009 d'`agent-os`) ;
  - matcher `mcp__.*` : le script sort aussitôt sur tout autre outil. Un outil de l'app se reconnaît à son nom `mcp__<domaine>__<domaine>_<verbe>`, le serveur portant le nom de son domaine (configuration du poste, `mcp_servers_of` d'`agent-os`). Tout verbe autre que `search`, `fetch` et `query` est une écriture : `create`, `update`, `delete`, `upload`, `fetch_company_logo` et tout outil d'écriture à venir sont gardés sans retouche ;
  - logique reprise du hook actuel du dépôt des skills, livrée par la Feature 3 (08) : proposition d'en-tête `Proposition` acceptée depuis le dernier message tapé, entrées `isMeta` ignorées, refus ou correction après un accord qui rebloque, exception du dépôt d'un `sourcing-candidate` par `crm_create` ; le verbe `delete` exige en plus que le texte de la proposition acceptée contienne le label et l'id de l'appel ; `upload` est une écriture comme une autre ;
  - le message de blocage dit la forme de la proposition : une session hors du dépôt des skills sait quoi faire sans charger la rule ;
  - une entrée sans `transcript_path` est refusée explicitement (code `2`) : une garde qui ne peut pas lire le transcript ne laisse rien passer ;
  - l'entrée de `settings.json` garde le `timeout` de 30 et le `"onFailure": "block"` de celle du dépôt des skills : un script en échec bloque l'écriture ;
  - l'entrée du `settings.json` du dépôt des skills, son script et son test disparaissent du dépôt, le test rejoignant la configuration globale avec le script : sinon la garde tournerait deux fois.
- **Résoudre la mission** (`missions-doc` § Procédures) :
  - argument `"<id>"` : `missions_fetch` de l'entité `mission` (id de l'opportunité acceptée) ;
  - sur le poste, un nom tapé à la place se résout par `missions_search`, selon la rule ;
  - argument vide : `missions_query` des missions `ongoing`. Une seule : elle est retenue. Plusieurs : une question d'au plus trois missions (client, intermédiaire, titre) plus « Annuler ». Aucune : arrêt « Aucune mission en cours ».
- **Contrats des commandes**, repris par les jobs du 09, chaque argument vide prenant son défaut :

| Commande | Contrat |
|---|---|
| Revue du matin | `mission-daily-review "<id>"` |
| Clôture du soir | `mission-daily-wrap "<id>"` |
| CRA de la semaine | `mission-cra "<id>" "<JJ/MM/AAAA>"` (date d'un jour de la semaine, aujourd'hui par défaut) |

- **`mission-daily-review`** :
  - **collecte** : `missions_fetch` de la mission (phases, chantiers) ; chantiers `BACKLOG`, `EN_COURS` et `EN_PAUSE` par `missions_query` ; `missions_fetch` de chacun en parallèle (tâches ouvertes, livrables non faits, points ouverts, section « Activités récurrentes » des détails) ;
  - **état des lieux** : format de la commande Notion. Son en-tête nomme la phase du jour, en remplacement du « Mission N » détecté sur les chantiers. Les points ouverts passent en tête et un chantier sans tâche mais avec sa section récurrente est marqué « récurrent » ;
  - **nouveautés** : question Oui/Non. Chacune se rattache à un chantier existant, qui reçoit une tâche, un point ouvert, une note ou sa section Contexte par `detailsSection`. À défaut, un chantier neuf est créé après `missions_search` sur son titre, avec statut, priorité, types, `takenOn` du jour, Contexte et livrable cible `PREVU` ;
  - **écriture** : une proposition « Intégrer les nouveautés du `<JJ/MM>` chez `<client>` ? », une ligne par écriture ;
  - **focus du jour** : 3 à 5 items, jamais écrit dans l'app ; rappel de la clôture du soir.
- **`mission-daily-wrap`** :
  - **mode fil** sur le poste, quand la revue du jour est dans la conversation : ses chantiers du focus. Sinon et toujours dans un job, la commande montre les chantiers `EN_COURS` avec leurs tâches ouvertes et leurs points, puis demande ce qui a avancé (réponse libre) ;
  - **écritures préparées** :
    - tâche faite par `done: true` ;
    - livrable `PREVU` → `EN_COURS` → `FAIT` ou `EN_PAUSE` ;
    - point ouvert créé, ou résolu par `resolved: true` avec sa résolution, sans note en double puisque l'app garde la résolution ;
    - jalon en note du jour ;
    - transition du statut du chantier ;
  - **suppressions** : une tâche ou un livrable à retirer est une ligne de la proposition (`missions_delete`, « - <Entité> : supprimer « <libellé> » (<id>) »), son libellé relu par `missions_fetch` du chantier ;
  - **clôture** : un chantier ne passe `FAIT` ou `ABANDONNE` qu'une fois ses points ouverts résolus dans la même proposition (règle de `missions-doc`, l'app ne l'impose pas) ; l'avancement routinier ne crée pas de note ;
  - jamais de chantier créé ;
  - **une proposition** « Clôturer la journée du `<JJ/MM>` chez `<client>` ? », groupée par chantier, découpée par chantier au-delà d'une dizaine d'écritures.
- **`mission-cra`** :
  - **semaine** : semaine ISO de la date, jours ouvrés du lundi au vendredi, un ou deux mois touchés (règle des semaines d'un mois du 05) ;
  - **CRA du mois** par `missions_query` de la mission :
    - envoyé : il ne change plus, la commande le dit et passe au mois suivant ;
    - absent : créé dans la proposition avec les jours de la semaine et la phase qui couvre le mois, lue dans les phases de `missions_fetch`. Si plusieurs phases couvrent le mois, une question les propose, puisque la phase fixe le TJM de la facture. L'app reprend les destinataires du dernier CRA de la mission (`createActivityReport`, 01) et pose le gabarit à la première section écrite (`replaceReportSection` sur un contenu vide, 07) ;
    - aucune phase ne couvre le mois : arrêt pour ce mois, dit tel quel ;
  - **matière** : `missions_query` des chantiers avec `filters.period` sur les jours de la semaine dans le mois (notes, livrables avancés, points ouverts), puis `missions_fetch` du CRA pour savoir si la section `## Semaine <n>` existe ;
  - **questions** : prestations proposées en 3 à 4 puces factuelles tirées de la matière, à confirmer ou compléter ; jours travaillés de la semaine dans le mois ; besoins ou « RAS » ;
  - **jours** (décision du propriétaire du 2026-12-08) : ajoutés aux jours du CRA quand la semaine s'écrit pour la première fois, ligne « Jours : 8 → 12 » dans la proposition. Une semaine déjà écrite se complète sans changer les jours. La ligne « Récap » se finalise en fin de mois ;
  - **écriture** : une proposition « Écrire la semaine `<n>` du CRA de `<mois>` chez `<client>` ? », dont chaque ligne est un appel `missions_update` du CRA (une écriture par appel, règle du 07) : la section de la semaine, la section « Points & besoins » complétée (chacune par `reportSection`) et les jours (`workedDays`) ;
  - **rappel de fin de mois** dans le résumé : relevés des outils du client à déposer, ligne Récap, PDF téléchargé depuis l'admin, date d'envoi.
- **Ce que porte le skill propre au client** :
  - passe dans `missions-doc` § CRA : aucun montant ni TJM dans un CRA ; aucun mois sous-déclaré, premier mois partiel et onboarding compris ; 3 à 4 puces par semaine, jamais jour par jour ;
  - tombe avec l'app :
    - dossiers Drive et nommage des captures et du PDF (relevés déposés dans l'app, PDF nommé par l'app, ADR-028) ;
    - contacts destinataires (destinataires du CRA) ;
    - constantes Notion ;
    - circuit de la facture vers l'intermédiaire (Feature 6) ;
  - son exemple devient un exemple de contenu de CRA dans `missions-doc/examples/`, sur le gabarit de l'app.
- **Vocabulaire** : la mission est l'opportunité acceptée (entité `mission`), la phase une période contractuelle (contrat, avenant, bon de commande). `missions-doc` § Vocabulaire remplace la règle Notion inverse. « Mission N » ne subsiste que dans les valeurs des bases Notion pas encore migrées (comptabilité, projets) et dans `index.yaml` jusqu'au gel.
- **Commandes LinkedIn** (décision du propriétaire du 2026-12-08) : `linkedin-scout` et `linkedin-post` perdent leur constante de base Notion des chantiers. Ils lisent les chantiers des missions en cours par `missions_query` et `missions_fetch` (lecture seule, ajoutés à leurs `allowed-tools`). La relation Notion `Chantier lié` ne vise plus que les posts passés : un post nouveau cite son chantier dans son corps. La garde de confidentialité d'un chantier client reste inchangée.
- **`agent-os`** :
  - les deux tuples de domaines valent `("crm", "missions")`. La parité de démarrage exige alors le serveur `missions` connecté (`domain/parity.py`) : une clé sans ce domaine (`403`) bloque le worker ;
  - `written_entity` reconnaît une écriture de tout domaine de l'app par le nom `mcp__<domaine>__<domaine>_create`, `_update` ou `_delete` (même règle que la garde), au lieu de deux constantes du CRM. `EntityAction` gagne `DELETED` pour que les suppressions d'un job soient relevées, l'identifiant se lisant dans les arguments de l'appel (la réponse de `_delete` ne le porte pas à la racine) ; `merge_entities` garde une entité supprimée sur ses autres actions, sa fiche n'existant plus ;
  - le décompte des entités du message Telegram nomme les entités supprimées (`rendering.py`) ;
  - ADR-003, ADR-004 (secrets des deux workers), ADR-010, la rule `mcp-tools.md`, le commentaire de `sessions/screening.py` et les docstrings de `settings.py` disent les deux domaines. La validation avant écriture vaut pour tout domaine de l'app et le renvoi de l'ADR-010 aux missions et CRA de la Feature 5 est retiré ;
  - le faux MCP de la recette sert `/missions` à côté de `/crm`, sans outil. Sa route de panne ne coupe que `crm` : l'assertion `set(statuses) == {"crm"}` de `worker_startup.py` (« le seul serveur `crm`, statut non connecté ») reste vraie. Couper aussi `missions` la ferait échouer.
- **Fil de l'admin** :
  - **libellés et glyphes génériques** : `parseAppTool(name)` (`src/lib/mcp-domains.ts`, pur) rend `{ domain, verb }` pour un outil d'un domaine de `MCP_DOMAINS`, `null` sinon. `toolLabel` en tire :
    - `search` → « Recherche dans `<lieu>` » ;
    - `fetch` → « Lecture d'une fiche » ;
    - `query` → « Liste de fiches » ;
    - `create` et `update` → « Écriture dans `<lieu>` » ;
    - lieux : « le CRM », « le portfolio », « le suivi de mission ».
  - `crm_fetch_company_logo` garde son libellé propre. `toolIcon` prend `Search` pour `search` et `query`, sinon le glyphe du domaine : `Building2` (CRM, inchangé), `FolderKanban` (portfolio, glyphe de son entrée de menu), `Briefcase` (missions, glyphe de l'ancienne entrée « Missions »). Un domaine futur n'ajoute que son lieu et son glyphe ;
  - **lien d'une fiche écrite** :
    - `entityHref` mène toute entité du domaine `missions` (`isMissionEntity`, `src/lib/missions/record-links.ts`, lisible côté client) à `missionRecordPath(entity, id)`, soit `/admin/missions/fiche/<entité>/<id>` ;
    - cette page serveur résout l'emplacement par `findMissionRecordLocation` et redirige : mission et phase vers la page Mission (le détail d'une phase n'a pas d'adresse) ; chantier et ses éléments vers la page Mission avec `?detail=<chantier>` ; CRA vers l'onglet CRA avec `?detail=<CRA>` ;
    - `missionRecordHref` joint `mission` et `detail` dans la même requête ;
    - fiche introuvable : `notFound()` ;
  - **fiche supprimée** : l'action `deleted` du fil, que le contrat d'`agent-os` porte après `just agent-os-contract`, s'affiche « Fiche supprimée » sans lien, la page de la fiche n'existant plus.
- **Clés et ordre de déploiement** (recette de bout en bout du sub-project 08 de la Feature 4). La session livre le code, les tests verts et les PR des quatre dépôts. La PR d'`agent-os` est fusionnée dans `develop` dès sa revue : sa release et son Deploy viennent à l'étape 7, selon son `docs/PRODUCTION.md` (Deploy lancé à la main dans Dokploy après le tag, Autodeploy coupé). Les étapes marquées « propriétaire » se font par lui, guidé par la session, comme les « points de reprise » des plans de la Feature 4 :
  1. release de ce dépôt avec les 07 et 08 (propriétaire) ;
  2. garde globale commitée et poussée dans la configuration globale (le script et son entrée de `settings.json` seulement, la configuration globale portant d'autres modifications en cours), selon sa convention (propriétaire) ;
  3. poste : nouvelle clé `crm`, `portfolio` et `missions` créée dans l'admin, serveur `missions` ajouté à la configuration MCP du poste, ancienne clé supprimée (propriétaire) ;
  4. fusion de la PR du dépôt des skills, branche `notion` déjà ouverte (propriétaire) ;
  5. `agent-os` : nouvelle clé `crm` et `missions` créée dans l'admin, puis essayée sur la route de la production avec le smoke test de `docs/PRODUCTION.md` du 07 (`POST /api/mcp/missions` authentifié : `tools/list` puis une lecture, de même sur `/api/mcp/crm`). Une clé sans le domaine `missions` (`403`) ou une release du portfolio sans la route laisserait deux workers vivants sans écouter (contrôle de parité au démarrage, `src/agent_os/domain/parity.py` et `worker/startup_check.py`) : la clé ne se pose qu'après ce test (propriétaire) ;
  6. `APP_MCP_API_KEY` mise à jour dans l'Environment Dokploy d'`agent-os` (propriétaire). La version déployée, qui ne déclare que `crm`, accepte la clé élargie : cette pose ne dépend pas du Deploy ;
  7. release d'`agent-os` (propriétaire) : PR `develop` vers `main` en squash, titrée `feat:` (sinon release-please saute), merge de la PR release-please (tag), puis Deploy lancé dans Dokploy juste après le tag, avant tout autre merge sur `main`, sans run en cours (le Deploy arrête les workers). Contrôles de sa checklist : `migrate` en code 0, `api` saine, workers recréés et à l'écoute de leur queue, heartbeats verts ; back-merge `main` vers `develop` ;
  8. ancienne clé d'`agent-os` supprimée une fois les workers à l'écoute (propriétaire).

  `docs/PRODUCTION.md` de ce dépôt dit les domaines de chaque clé : `portfolio` sur la seule clé du poste, `missions` sur les deux.
- **Essais** : après l'étape 3, sur l'app de production que visent les outils du poste, avec une mission d'essai fictive (Acme via Globex, une phase couvrant le mois, deux chantiers), supprimée depuis l'admin à la fin. Le propriétaire répond aux questions et aux propositions. Aucun essai n'écrit dans Notion.
- **Tests** (`.claude/rules/nextjs/tests.md`, `.claude/rules/vitest/setup.md`) : règles pures et lecture d'emplacement dans ce dépôt, profils et relevé des écritures dans `agent-os`. La garde se prouve par `tests/hooks/test_app_write_guard.py` (Scénario 6), déplacé avec le script : pytest par `uv run --with pytest`, le script lancé en sous-processus sur une entrée JSON et un transcript construits dans `tmp_path`.

## Acceptance criteria

### Scénario 1 : version Notion intacte
**GIVEN** le dossier voisin `freelance-toolkit-notion`, sur la branche `notion`
**WHEN** on compare ses commandes et skills de mission au commit de départ
**THEN** ils sont identiques et n'appellent aucun outil `missions_*`
**AND** la branche principale n'a plus aucun outil ni identifiant Notion dans `missions-doc`, `mission-daily-review`, `mission-daily-wrap` et `mission-cra` et ni `<client>-cra.md` ni `<client>-doc/`

### Scénario 2 : revue du matin
**GIVEN** la mission d'essai Acme, un chantier `EN_COURS` avec un point ouvert
**WHEN** le propriétaire lance `/mission-daily-review` sans argument, signale une demande neuve et accepte
**THEN** l'état des lieux met le point ouvert en tête et nomme la phase du jour
**AND** le chantier neuf existe dans l'admin, avec Contexte et livrable cible `PREVU` et le focus du jour n'est écrit nulle part

### Scénario 3 : clôture du soir
**GIVEN** une tâche ouverte, une tâche à retirer et un point ouvert sur un chantier `EN_COURS`
**WHEN** le propriétaire lance `/mission-daily-wrap`, déclare la première tâche faite, la seconde à retirer et le chantier terminé
**THEN** la proposition coche la tâche, porte la ligne « - Tâche : supprimer « <libellé> » (<id>) » pour la seconde et ne passe le chantier `FAIT` qu'avec la résolution du point
**AND** après Accepter, l'admin montre la tâche faite du jour, le point résolu et le chantier `FAIT`, et la tâche retirée n'y figure plus

### Scénario 4 : CRA de la semaine
**GIVEN** le CRA de mars à 8 jours, sans section « Semaine 11 »
**WHEN** le propriétaire lance `/mission-cra "" "17/03/2027"`, confirme les prestations, 4 jours et « RAS », puis accepte
**THEN** la section « Semaine 11 : 15 au 19/03 » s'écrit seule à sa place et les jours passent à 12
**AND** un second lancement sur la même semaine complète la section sans changer les jours

### Scénario 5 : semaine à cheval sur deux mois
**GIVEN** un CRA de mars et aucun CRA d'avril, une phase couvrant les deux mois
**WHEN** le propriétaire lance `/mission-cra` sur la semaine du 29/03 au 02/04
**THEN** la proposition écrit la semaine dans le CRA de mars avec ses jours de mars et crée le CRA d'avril avec ses jours d'avril et les destinataires de mars

### Scénario 6 : garde de tout le MCP de l'app
**GIVEN** une session ouverte hors du dépôt des skills, sans proposition acceptée
**WHEN** elle appelle `missions_create`, `portfolio_update`, `crm_upload`, `missions_delete` ou un futur `foo_create` du serveur `foo`
**THEN** chaque appel est bloqué avec le message qui dit la forme de la proposition
**AND** `missions_query`, un outil hors de l'app (`mcp__jina__search_web`) et le dépôt d'un `sourcing-candidate` passent
**AND** après une proposition acceptée depuis le dernier message tapé, `missions_create` passe, et `missions_delete` ne passe que si le texte de la proposition contient le label et l'id de l'appel

### Scénario 7 : sessions d'agent-os
**GIVEN** `agent-os` déployé avec la clé `crm` et `missions`
**WHEN** un worker de contenu démarre puis l'admin écrit à l'assistant depuis la page Mission d'Acme
**THEN** le worker démarre avec les serveurs `crm` et `missions` connectés
**AND** l'assistant lit la mission par `missions_fetch` et ne l'écrit qu'après une proposition acceptée

### Scénario 8 : fil de l'admin
**GIVEN** un fil où l'agent a mis à jour un chantier d'Acme
**WHEN** l'admin lit le fil
**THEN** l'étape porte « Écriture dans le suivi de mission » avec le glyphe `Briefcase`
**AND** la ligne « Fiche écrite » ouvre la page Mission d'Acme avec le détail du chantier

### Scénario 9 : matière LinkedIn
**GIVEN** un chantier créé dans l'app pour la mission en cours
**WHEN** le propriétaire lance `/linkedin-scout`
**THEN** le chantier figure dans la matière croisée, lu par `missions_*`, sans relation `Chantier lié` écrite

### Scénario 10 : suppression par un job
**GIVEN** un fil où l'agent a supprimé une tâche d'Acme
**WHEN** l'admin lit le fil, puis le message Telegram de fin de run
**THEN** l'étape porte « Fiche supprimée » sans lien
**AND** le décompte des entités du message nomme la tâche supprimée

## Tests à écrire

### Unit
- `src/lib/mcp-domains.test.ts` :
  - `mcp__missions__missions_create` donne `{ domain: "missions", verb: "create" }`, `mcp__crm__crm_fetch_company_logo` le verbe `fetch_company_logo`
  - serveur et préfixe différents (`mcp__crm__missions_create`), domaine inconnu ou outil hors MCP : `null`
- `src/lib/agent-jobs/tool-labels.test.ts` (ajouts) :
  - libellés des cinq verbes du domaine `missions`, logo du CRM inchangé, nom brut pour un outil inconnu
- `src/lib/agent-jobs/thread.test.ts` (ajout) :
  - une entité supprimée du flux entre dans le fil avec l'action `deleted`

- `src/lib/missions/record-links.test.ts` :
  - `missionRecordHref` joint `mission` et `detail` ; sans détail, `mission` seul ; onglet CRA sur le chemin des CRA

- `tests/hooks/test_app_write_guard.py` (configuration globale, déplacé du dépôt des skills) :
  - lecture de l'app et outil MCP étranger passent sans proposition ; `mcp__crm__missions_create`, `mcp__claude_ai_Gmail__create_draft` et `mcp__crm__crm_create` d'un `sourcing-candidate` passent
  - `missions_create`, `portfolio_update`, `crm_fetch_company_logo`, `crm_upload` et `foo_create` refusés sans proposition ; acceptée depuis le dernier message tapé, ils passent ; refusés après un message tapé ou un `Refuser` qui suit l'accord
  - suppression refusée quand la proposition acceptée omet le label ou l'id, acceptée quand elle contient les deux
  - entrée sans `transcript_path` refusée (code `2`) sans trace d'exception

### Integration
- `src/server/queries/missions.integration.test.ts` (ajouts) :
  - emplacement d'une mission, d'une phase, d'un CRA, d'un chantier et d'une tâche (son chantier) ; id inconnu : `null`

`agent-os` (pytest) :
- `tests/domain/test_entities.py` : `missions_create` relevé avec son entité et son id ; `missions_delete` relevé `DELETED` avec l'id de ses arguments ; `mcp__jina__x_create` et `mcp__crm__missions_create` ignorés ; une entité créée puis supprimée reste `DELETED` après `merge_entities`
- `tests/telegram/test_rendering.py` : le décompte des entités nomme les entités supprimées
- `tests/domain/test_profiles.py` : domaines `crm` et `missions` pour les jobs et l'assistant, aucun pour le dev
- `tests/worker/test_startup_check.py`, `tests/sessions/test_config.py` : serveurs `crm` et `missions` déclarés et exigés
- `tests/runs/test_job_flow.py`, `tests/worker/test_assistant_turn.py` : serveurs déclarés à la session `crm`, `missions` et `jina` (ils figent aujourd'hui `{"crm", "jina"}`)

## Edge cases

- **Plusieurs missions en cours** : une question d'au plus trois missions plus « Annuler », jamais une liste numérotée.
- **Mission désignée par une opportunité non acceptée** : `missions_fetch` la refuse, la commande rend le message tel quel et s'arrête.
- **CRA déjà envoyé** : aucune écriture sur ce mois, la commande le dit.
- **Mois sans phase qui le couvre** : aucun CRA créé, la commande le dit.
- **Tâche ou livrable à retirer** : une ligne de suppression de la proposition, son libellé relu par `missions_fetch` ; un refus de l'app est rendu tel quel dans le résumé.
- **Chantier homonyme** : `missions_search` le trouve, la nouveauté s'y rattache au lieu de créer un doublon.
- **Clé du poste sans le domaine `missions`** : `403` rendu tel quel, la commande s'arrête et nomme la clé à refaire.
- **Correction tapée à la place d'Accepter** : appliquée aux brouillons, puis nouvelle proposition complète (rule).
- **Script de garde absent de la configuration globale servie** : `agent-os` refuse le démarrage du worker (hook déclaré sans script), comme pour tout hook global.

## Architectural decisions

### Décision : version Notion pendant la transition

**Options envisagées :**
- **A. Branche `notion` dans un dossier voisin** : mécanisme du CRM, branche principale servie aussitôt par `agent-os`
- **B. PR du dépôt des skills gardée ouverte jusqu'au gel** : un seul dossier, mais jobs et essais attendent la fusion

**Choix : A** (propriétaire)

**Rationale :**
- Mécanisme déjà éprouvé par la bascule du CRM, retiré par le gel
- Le suivi quotidien continue sans interruption pendant que l'app se rode

### Décision : place des conventions communes d'écriture

**Options envisagées :**
- **A. Rule commune du dépôt des skills** : un endroit pour tous les domaines de l'app
- **B. Restent dans `crm-doc`** : le skill des missions dépend de celui du CRM

**Choix : A** (propriétaire)

**Rationale :**
- Un fait, un fichier propriétaire : la proposition vaut pour tout domaine de l'app
- Le modèle existe déjà (`sourcing-stack.md`, qui fait foi pour toute commande)

### Décision : portée de la garde des écritures

**Options envisagées :**
- **A. Hook global générique** : tout outil d'un serveur de l'app hors lecture, dans toute session du poste et d'`agent-os`
- **B. Matcher du dépôt des skills étendu à `missions_*`** : liste à tenir à chaque domaine, sessions hors du dépôt non gardées

**Choix : A** (propriétaire : toute écriture dans l'app, tous domaines)

**Rationale :**
- Un domaine futur et un outil d'écriture nouveau sont gardés sans retouche
- La configuration globale est la seule chargée par toutes les sessions, workers d'`agent-os` compris

### Décision : chantiers des commandes LinkedIn

**Options envisagées :**
- **A. Lecture par les outils de l'app** : matière à jour, plus de constante propre au client
- **B. Base Notion gelée** : les chantiers créés dans l'app restent invisibles jusqu'à la migration du domaine LinkedIn

**Choix : A** (propriétaire)

**Rationale :**
- Après le gel, la base Notion ne reçoit plus aucun chantier
- La lecture seule ne touche ni la base des posts ni sa garde de confidentialité

### Décision : jours de la semaine dans le CRA

**Options envisagées :**
- **A. Cumulés à l'écriture d'une semaine neuve** : jours consommés de l'accueil à jour en cours de mois
- **B. Saisis en fin de mois dans l'admin**

**Choix : A** (propriétaire)

**Rationale :**
- Reprend le récap hebdomadaire tenu dans Notion
- Une semaine déjà écrite ne recompte jamais ses jours
