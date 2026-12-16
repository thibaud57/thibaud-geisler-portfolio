---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "jobs-missions"
goal: "Lancer depuis l'en-tête de mission les jobs de revue du matin, de clôture du soir et de CRA de la semaine, exécutés par agent-os sur les commandes des skills freelance, un seul run à la fois par mission."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-phases-cra-donnees-design.md", "03-ecran-mission-phases-design.md", "05-onglet-cra-design.md", "08-bascule-commandes-missions-design.md"]
date: "2026-12-09"
---

# Jobs de mission

## Scope

Couvre :
- **`agent-os`** : trois types de run, `mission_daily_review`, `mission_daily_wrap` et `mission_cra`, qui exécutent les commandes du 08 avec leurs arguments ;
- **Ce dépôt** :
  - la cible de run « mission » (l'opportunité acceptée) ;
  - les trois jobs et leur lancement depuis l'en-tête de mission, sur les onglets Mission et CRA ;
  - le menu des semaines à écrire du CRA ;
  - la relance depuis le panneau des runs ;
  - au téléphone, des boutons d'en-tête réduits à leur glyphe et carrés dans toute l'admin ;
- **Design system et maquette** : la même règle des boutons carrés et les trois jobs dans l'en-tête de mission de la maquette.

Exclut :
- les commandes elles-mêmes, leur garde d'écriture et le domaine `missions` des sessions (08) ;
- tout lancement planifié ou sur événement (ADR-026) ;
- la reprise des données Notion (10).

### État livré

À la fin de ce sub-project, on peut :
- sur la page d'une mission d'essai Acme via Globex, lancer la revue du matin, suivre son fil jusqu'à sa proposition et voir la clôture du soir refusée tant qu'elle tourne ;
- ouvrir le menu « CRA de la semaine », choisir une semaine manquante et voir agent-os recevoir `exécute mission-cra "<id>" "<JJ/MM/AAAA>"` ;
- à 360 px, voir les boutons de job carrés de 32 px sur la ligne de la phase et du badge, comme toutes les actions d'en-tête de l'admin.

## Dependencies

- `01-phases-cra-donnees-design.md` (statut: draft) : `ClientMission` (phases, CRA avec mois, envoi et contenu), `missionClientIdOf`, `phasesSpan`, `ADMIN_MISSIONS_PATH`.
- `03-ecran-mission-phases-design.md` (statut: draft) : `loadMissionPage`, `missionHeaderProps`, `MissionHeader` (props `{ client; missions; selectedId; dayPhaseLabel; ongoing; via }`), page Mission.
- `05-onglet-cra-design.md` (statut: draft) : page CRA (qui rend `MissionHeader`), `monthWorkWeeks`, titres de semaine `## Semaine <n> : …` d'un CRA.
- `08-bascule-commandes-missions-design.md` (statut: draft) : commandes `mission-daily-review "<id>"`, `mission-daily-wrap "<id>"`, `mission-cra "<id>" "<JJ/MM/AAAA>"`, domaine `missions` des jobs d'`agent-os`.

## Références de design

- **Maquette** : écran `isMissions` (en-tête de mission), qui ne dessine aucune action ; boutons de job `jobButton` des en-têtes des Actions et des Revues hebdo. L'emplacement, les glyphes et la taille au téléphone viennent de l'arbitrage visuel du propriétaire du 2026-12-09.
- **Design system** : AdminPageShell (boutons réduits au glyphe), Button, DropdownMenu, Tooltip, RunGlyph, StatusDot, Badge.
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

Ce dépôt :

- **À modifier** : `prisma/schema.prisma` (`CrmJob` : `MISSION_DAILY_REVIEW`, `MISSION_DAILY_WRAP`, `MISSION_CRA` ; `CrmJobRun.opportunityId` et sa relation ; index `[opportunityId, createdAt]`)
- **À créer** : `prisma/migrations/<horodatage>_crm_job_runs_mission/migration.sql` (par `just db-migrate`)
- **À modifier** : `src/server/crm/job-runs.ts` (cible `mission`)
- **À modifier** : `src/server/crm/agent-jobs.ts` (lancements de mission, refus `mission_gone`, suite d'un run de mission)
- **À créer** : `src/server/missions/mission-jobs.ts` (`findMissionJobFacts`)
- **À modifier** : `src/server/crm/agent-jobs.integration.test.ts`, `src/server/crm/job-runs.integration.test.ts` (ajouts)
- **À modifier** : `src/server/actions/agent-jobs.ts` (`launchMissionJob`, chemins revalidés, messages), `src/server/actions/agent-jobs.types.ts` (`MissionJobInput`) et `src/server/actions/agent-jobs.test.ts` (ajouts)
- **À modifier** : `src/lib/schemas/agent-job.ts` (`missionJobSchema`)
- **À modifier** : `src/lib/agent-jobs/jobs.ts` (libellés, toasts, origines)
- **À modifier** : `src/lib/agent-jobs/active-runs.ts` et `src/lib/agent-jobs/active-runs.test.ts` (cible et relance d'une mission)
- **À modifier** : `src/lib/schemas/active-runs.ts` (cible `mission`)
- **À modifier** : `src/server/queries/job-runs.ts` (cible et nom d'une mission dans le panneau des runs)
- **À créer** : `src/lib/missions/cra-weeks.ts` et `src/lib/missions/cra-weeks.test.ts` (semaines à écrire)
- **À modifier** : `src/components/features/admin/agents/job-icons.ts` (`Sun`, `Moon`, `FilePenLine`)
- **À modifier** : `src/components/features/admin/agents/JobButton.tsx` (rendu d'un run actif partagé)
- **À créer** : `src/components/features/admin/agents/JobMenuButton.tsx` (bouton de job à menu)
- **À modifier** : `src/components/features/admin/agents/JobButtonSlot.tsx` (`JobMenuButtonSlot`)
- **À modifier** : `src/components/features/admin/agents/ActiveRunsPanel.tsx` (relance d'un job de mission)
- **À créer** : `src/components/features/admin/missions/MissionJobButtons.tsx` (les trois boutons d'une mission)
- **À modifier** : `src/components/features/admin/missions/MissionHeader.tsx` (prop `actions`, rendue dans un conteneur qui applique `PHONE_COMPACT_BUTTONS`)
- **À modifier** : `src/app/admin/(protected)/missions/[companyId]/page.tsx` et `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx` (boutons passés à l'en-tête)
- **À modifier** : `src/components/layout/admin/AdminPageShell.tsx` (`PHONE_COMPACT_BUTTONS` : bouton carré)
- **À modifier** : `src/testing/prisma.ts` (cible de run d'une mission de test)
- **À modifier** : `src/server/agent-os/openapi.json` (par `just agent-os-contract`, sur le tag de la release d'`agent-os`) et `docs/VERSIONS.md` (version du contrat d'`agent-os`, via le skill `versions-doc`)
- **À modifier** : `docs/DESIGN.md` (ligne « Bouton de job » complétée du placement dans l'en-tête de mission et de la règle du bouton carré ; les deux arbitrages du 2026-12-09 retirés de § Arbitrages, via le skill `design-doc`)
- **À modifier** : `docs/ARCHITECTURE.md` (verrou de lancement et `CrmJobRun` : cible mission, via le skill `architecture-doc`)
- **À modifier** : `docs/PRODUCTION.md` (`target` `mission` des logs `agent_job:*`, ordre de déploiement d'un nouveau type de run, via le skill `production-doc`)
- **À modifier** : `.claude/skills/verify/SKILL.md` (jobs de mission contre le faux agent-os, boutons carrés au téléphone)

`agent-os` :

- **À modifier** : `src/agent_os/domain/runs.py` (trois `RunType`, `OpportunityId`, `MissionDailyReviewJob`, `MissionDailyWrapJob`, `MissionCraJob`, unions et `attachment_ids_of`)
- **À modifier** : `src/agent_os/domain/jobs.py` (`job_arguments`)
- **À modifier** : `src/agent_os/domain/profiles.py` (`initial_message`, `_end_instruction_of`)
- **À modifier** : `src/agent_os/profiles/catalog.py` (`profile_for`)
- **À modifier** : `src/agent_os/profiles/parsing.py` (`opportunity_id` dans `_FREE_TEXT_FIELDS`)
- **À modifier** : `src/agent_os/telegram/rendering.py` (`run_label`)
- **À modifier** : `tests/helpers/runs.py`, `tests/domain/test_jobs.py`, `tests/domain/test_profiles.py`, `tests/profiles/test_parsing.py`, `tests/telegram/test_rendering.py`, `tests/api/test_wire.py`
- **À modifier** : `docs/BRAINSTORM.md`, `docs/ARCHITECTURE_AUTOMATION.md`, `docs/ARCHITECTURE.md` (jobs de mission)

Design system (artifact Claude et copie locale `.design-sync/design-system/`) :

- **À modifier** : `components/bundle.css` (règle `data-compact-buttons` : bouton carré), `components/AdminPageShell/README.md`, `github.md` (registre de sync), `design-system.json` (`lastChange`)

Maquette (artifact Claude et copie locale `.design-sync/maquette/`) :

- **À modifier** : `Espace admin.dc.html` (en-tête `isMissions` : trois boutons de job et menu du CRA ; libellés et glyphes des jobs de mission)

## Architecture approach

- **Cible de run `mission`** :
  - `CrmJobRun.opportunityId` (relation `Opportunity`, `onDelete: Cascade` comme les autres cibles) ;
  - `JobRunTarget` gagne `{ kind: "mission"; opportunityId: OpportunityId }`, dont la colonne seule filtre (`matchOf`) ;
  - le verrou de lancement prend la clé `mission:<id>` (`lockLaunches`, `.claude/rules/prisma/locking.md`). La mission se comporte comme une fiche : son dernier run, tous jobs confondus, interdit un second lancement tant qu'il est actif. Les trois jobs écrivent dans les mêmes chantiers et le même CRA : une seule proposition à la fois.
- **Refus avant lancement**, lus sous le verrou (`refusalOf`) : `findMissionJobFacts(opportunityId, db)` rend `null` pour une opportunité absente ou qui n'est plus `ACCEPTEE`, d'où `mission_gone` « Cette mission n'existe plus ». Une suite demandée depuis le fil d'un run de mission revérifie la mission et l'absence de run actif, comme une suite de fiche. Le refus d'un run actif dit « … est déjà en cours pour cette mission ».
- **Lancement** : la Server Action `launchMissionJob(input, idempotencyKey)` (`.claude/rules/nextjs/server-actions-security.md`) parse `missionJobSchema`, union discriminée sur `job` :
  - `MISSION_DAILY_REVIEW` et `MISSION_DAILY_WRAP` : `opportunityId` ;
  - `MISSION_CRA` : `opportunityId` et `day`, date ISO d'un lundi (refus « Date de semaine invalide »).

  Les demandes envoyées à `agent-os` valent `{ type: "mission_daily_review" | "mission_daily_wrap", opportunity_id }` et `{ type: "mission_cra", opportunity_id, day }`. Le lancement revalide la mise en page sous `ADMIN_MISSIONS_PATH`, une suite aussi.
- **Libellés** (`JOB_LABELS`, `JOB_LAUNCHED_TOASTS`, `JOB_DEFAULT_ORIGINS`) :

| Job | Libellé | Toast | Origine | Glyphe |
|---|---|---|---|---|
| `MISSION_DAILY_REVIEW` | Revue du matin | Revue du matin lancée | Suivi mission | `Sun` |
| `MISSION_DAILY_WRAP` | Clôture du soir | Clôture du soir lancée | Suivi mission | `Moon` |
| `MISSION_CRA` | CRA de la semaine | CRA de la semaine lancé | Suivi mission | `FilePenLine` |

  La cible affichée (fil, toast, panneau des runs) est le nom du client de la mission, l'intermédiaire quand l'opportunité n'a pas de client (`missionClientIdOf`).
- **Boutons de l'en-tête de mission** (décision du propriétaire du 2026-12-09) :
  - `MissionHeader` (props du 03 : `client`, `missions`, `selectedId`, `dayPhaseLabel`, `ongoing`, `via`) reçoit `actions`, rendus à droite après la phase du jour et le badge « via », sur les onglets Mission et CRA. Ces pages suivent `AdminFormPage` et n'utilisent pas `AdminPageShell`, qui seul applique `PHONE_COMPACT_BUTTONS` à ses actions : le conteneur des `actions` de `MissionHeader` l'applique lui-même (constante exportée d'`AdminPageShell.tsx`, déjà réutilisée par `FormPage` et `DataTable`), sans quoi les boutons ne se réduiraient pas à leur glyphe au téléphone ;
  - `MissionJobButtons` (composant serveur) reçoit la mission de `loadMissionPage` (03), le nom du client et le jour ;
  - la revue du matin et la clôture du soir sont des `JobButtonSlot` à la cible de la mission, rendus seulement pour une mission en cours (`ongoing`). Le serveur les accepte sur toute mission acceptée : masquer les boutons sert la pertinence, pas la sûreté et un onglet ancien qui lance une clôture le lendemain de la fin ne casse rien ;
  - le CRA est un `JobMenuButtonSlot` ;
  - au téléphone, la phase, le badge et le groupe des boutons se suivent sur une ligne, centrés verticalement, boutons réduits à leur glyphe à 32 px. Le groupe ne se coupe jamais : quand la ligne ne le tient pas (libellé de phase ou intermédiaire long), il passe en entier à la ligne suivante, calé à gauche comme les actions des autres en-têtes. Rien n'est tronqué.
- **Semaines à écrire du CRA** (décision du propriétaire du 2026-12-09), `craWeeksToWrite` (`src/lib/missions/cra-weeks.ts`, pure) :
  - **entrée** : les phases et les CRA de la mission (mois, date d'envoi, contenu) et le jour ;
  - **candidates** : les semaines ISO qui ont au moins un jour ouvré, du lundi au vendredi, dans une phase, de la première phase jusqu'à la semaine du jour ;
  - **part d'une semaine** : la semaine coupée par mois (`monthWorkWeeks` du 05). Une part est écrite quand le CRA de son mois est envoyé ou porte le titre `## Semaine <n>` ;
  - **résultat** : la semaine en cours, sauf si toutes ses parts sont dans des CRA envoyés, puis chaque semaine passée dont une part n'est pas écrite, de la plus récente à la plus ancienne ;
  - **jour** : le jour du fuseau `Europe/Paris` (`zonedIsoDay`), lu par la page.

  Chaque semaine rend `{ monday, isoWeek, friday, current }`.
- **Bouton de job à menu** (`JobMenuButton`, client) :
  - **au repos** : le clic ouvre un `DropdownMenu`. « Cette semaine » porte `CalendarDays`, chaque semaine passée « Semaine `<n>` » porte `CircleAlert` au ton `warning` et les dates « JJ/MM → JJ/MM » sont en mono. Chaque entrée lance le job par sa propre Server Action liée (`launchMissionJob.bind`) ;
  - **clés** : une clé d'idempotence par semaine (portée `cra:<lundi>`). Un délai dépassé rejoue donc le même run au clic suivant sur la même semaine ;
  - **liste vide** : bouton désactivé, infobulle « Aucune semaine à écrire » ;
  - **pendant un run** : même rendu et même clic que `JobButton`, rendu d'un run actif partagé entre les deux composants.
- **Panneau des runs** : un run de mission se range sous la cible `{ kind: "mission", id }` et se nomme par le client. Un échec de revue du matin ou de clôture du soir se relance sur la même mission. Un échec du CRA n'entre pas au panneau : sa semaine n'est pas gardée en base, comme le vendredi de la revue de la semaine. La semaine, restée à écrire, se relance depuis le menu. Comme aujourd'hui, un bouton de job ne montre que l'état d'un run actif, jamais un échec.
- **Boutons réduits au glyphe, carrés** (décision du propriétaire du 2026-12-09) : dans un en-tête ou une barre d'outils au téléphone, tout bouton qu'il ne reste que son glyphe une fois son libellé (`CompactLabel`) masqué devient un carré à la hauteur de son palier (32 px par défaut, 28 px pour un `sm`). « Colonnes » et « Filtres » gardent leur largeur tant qu'ils portent leur compteur (`Badge`). `PHONE_COMPACT_BUTTONS` vise le parent direct du libellé quel que soit son `data-slot`, sauf s'il porte un badge. Aujourd'hui, la règle vise `data-slot=button`, que le déclencheur d'un dialog remplace : ces boutons font 36 × 32 avec un glyphe décalé, les autres 34 × 32. La même règle passe dans le DESIGN.md, dans la règle `data-compact-buttons` du design system et dans la maquette.
- **Taille** : les boutons de job gardent l'échelle des contrôles `radix-nova` (32 px), sans s'aligner sur le badge (20 px). Le badge informe et le bouton agit. 20 px passe sous la cible tactile minimale (WCAG 2.5.8, 24 px).
- **`agent-os`** :
  - `MissionDailyReviewJob(opportunity_id)`, `MissionDailyWrapJob(opportunity_id)`, `MissionCraJob(opportunity_id, day: date)`, dataclasses gelées validées par `require_job_text` ;
  - `job_arguments` rend `"<id>"` et pour le CRA `"<id>" "<JJ/MM/AAAA>"` (date entre guillemets, contrat du 08) ;
  - profils `_job_profile("mission-daily-review")`, `("mission-daily-wrap")`, `("mission-cra")` ;
  - libellés Telegram « Revue du matin », « Clôture du soir », « CRA de la semaine · `<JJ/MM/AAAA>` » (lundi), sans identifiant.
- **Contrat et déploiement** :
  - les 01, 03, 05 et 08 sont livrés avant, dans l'ordre de la feature. La PR d'`agent-os` du 08 est fusionnée dans `develop` et déjà publiée (release et Deploy à l'étape 7 du 08) ;
  - la PR d'`agent-os` de ce sub-project part de `develop` après celle du 08 et s'y fusionne dès sa revue ;
  - ce dépôt se développe contre le contrat copié depuis la branche locale d'`agent-os` (`just agent-os-contract`, qui affiche `git describe --dirty`) ;
  - étapes du propriétaire, selon le `docs/PRODUCTION.md` d'`agent-os` : PR `develop` vers `main` en squash titrée `feat:` (nouveau type de run), merge de la PR release-please (tag), puis Deploy lancé à la main dans Dokploy juste après le tag, sans run en cours ;
  - la copie du contrat se refait sur le tag de cette release avant la fusion de la PR de ce dépôt ;
  - `agent-os` se déploie avant l'app, qui sinon lancerait un type refusé (`422`).

  Au démarrage, un worker compare les fichiers de `commands/` de la copie du toolkit aux commandes que charge la sonde (`worker/startup_check.py`, `worker/expectations.py`). `profile.command` n'est jamais vérifié : un job lancé sans sa commande part quand même, avec le message en clair `exécute <commande>`. Rien ne contrôle donc que les trois commandes existent : elles sont livrées par le 08 (PR du dépôt des skills fusionnée) avant tout lancement.
- **Design system et maquette** :
  - **procédure** : synchronisation manuelle, fichier par fichier, par l'outil Artifact (`.design-sync/NOTES.md`). Relire le distant avant d'écrire, publier `design-system.json` en dernier avec son `lastChange`, tenir `github.md` à jour, rapatrier chaque copie locale ;
  - **moment** : dernière tâche, dans la session principale (un sous-agent n'a pas toujours l'outil de publication). Elle vient après la revue du code et avant le commit et fait partie de la définition de fini : une publication plus tôt désynchroniserait le distant d'un code encore refusable ;
  - **arbitrages** : la ligne « Bouton de job » du Mapping décrit déjà le bouton à menu. Une fois les deux sources réalignées, les deux arbitrages du 2026-12-09 quittent la liste du DESIGN.md ; ce que cette ligne ne dit pas encore (placement dans l'en-tête de mission, bouton carré) la rejoint ;
  - **`_ds/`** : le dossier de la maquette se rafraîchit côté application, jamais à la main ;
  - **demande** : la maquette se modifie ici sur demande explicite du propriétaire (2026-12-09).

## Acceptance criteria

### Scénario 1 : lancer la revue du matin
**GIVEN** la mission « Refonte du portail client » d'Acme via Globex, en cours, sans run
**WHEN** le propriétaire clique « Revue du matin » sur la page Mission
**THEN** `agent-os` reçoit `{ type: "mission_daily_review", opportunity_id: <id> }` et une ligne `CrmJobRun` porte l'opportunité
**AND** le toast « Revue du matin lancée » nomme Acme, le fil s'ouvre sur « Lancé depuis Suivi mission · Acme » et le bouton montre l'état du run

### Scénario 2 : un seul run par mission
**GIVEN** la revue du matin de la mission Acme en cours
**WHEN** le propriétaire clique « Clôture du soir » ou choisit une semaine dans le menu du CRA
**THEN** aucun run n'est créé et le toast dit « Un run « Revue du matin » est déjà en cours pour cette mission »

### Scénario 3 : menu des semaines à écrire
**GIVEN** le mercredi 17/03/2027, une phase du 04/01/2027 au 31/03/2027, le CRA de janvier envoyé, celui de février en brouillon avec les semaines 5, 6 et 7, aucun CRA en mars
**WHEN** le propriétaire ouvre « CRA de la semaine »
**THEN** le menu liste « Cette semaine 15/03 → 19/03 », « Semaine 10 08/03 → 12/03 », « Semaine 9 01/03 → 05/03 », « Semaine 8 22/02 → 26/02 », dans cet ordre, sans aucune semaine de janvier
**AND** choisir « Semaine 9 » envoie `{ type: "mission_cra", opportunity_id: <id>, day: "2027-03-01" }`, qu'`agent-os` exécute en `exécute mission-cra "<id>" "01/03/2027"`

### Scénario 4 : mission terminée
**GIVEN** une mission Acme terminée dont tous les CRA sont envoyés
**WHEN** le propriétaire ouvre sa page
**THEN** ni « Revue du matin » ni « Clôture du soir » ne s'affichent
**AND** « CRA de la semaine » est désactivé, avec l'infobulle « Aucune semaine à écrire »

### Scénario 5 : mission qui n'en est plus une
**GIVEN** la page de la mission Acme ouverte, puis son opportunité repassée `EN_PAUSE` dans un autre onglet
**WHEN** le propriétaire clique « Revue du matin »
**THEN** aucun run n'est créé et le toast dit « Cette mission n'existe plus »

### Scénario 6 : relance depuis le panneau des runs
**GIVEN** une clôture du soir et un CRA de la mission Acme en échec
**WHEN** le propriétaire ouvre le panneau des runs
**THEN** la clôture du soir porte « Relancer », qui lance une clôture du soir sur la même mission
**AND** le CRA en échec n'y figure pas : sa semaine, toujours à écrire, reste dans le menu, d'où elle se relance

### Scénario 7 : boutons d'en-tête au téléphone
**GIVEN** une fenêtre de 360 px
**WHEN** le propriétaire ouvre la page de la mission Acme, puis les Leads, les Actions et les Revues hebdo
**THEN** les trois boutons de job sont des carrés de 32 px sur la ligne de « BDC T1 » et du badge « via Globex », centrés verticalement
**AND** avec un intermédiaire au nom long, le groupe des trois boutons passe en entier à la ligne suivante, sans rien tronquer
**AND** tout bouton d'en-tête réduit à son glyphe mesure 32 × 32, ceux qui ouvrent un dialog compris (« Nouveau lead », « Nouvelle action », « Clôturer la semaine »)

### Scénario 8 : contrat d'agent-os
**GIVEN** `agent-os` à jour de ce sub-project
**WHEN** l'app dépose un run `mission_cra` dont le `day` manque, ou un run de mission dont l'`opportunity_id` est vide ou contient un guillemet
**THEN** `agent-os` répond `422` en nommant le champ, sans sa valeur
**AND** un run valide s'affiche sur Telegram en « CRA de la semaine · 01/03/2027 », sans identifiant

## Tests à écrire

### Unit
- `src/lib/missions/cra-weeks.test.ts` :
  - lists the current week then the missing past weeks, most recent first (données du scénario 3)
  - skips every week of a sent report
  - keeps a week across two months while one of its parts lacks its heading
  - ignores work days outside every phase, before the first phase and between two phases
  - returns nothing for a mission without phase
  - keeps the current week even when written, unless all its parts are sent
- `src/lib/agent-jobs/active-runs.test.ts` (ajouts) :
  - relaunches a failed daily review or wrap on the same mission
  - never relaunches a failed weekly report
  - keeps the latest run per job and per mission
- `src/server/actions/agent-jobs.test.ts` (ajouts) :
  - refuses a weekly report launch whose day is not a Monday

### Integration
- `src/server/crm/agent-jobs.integration.test.ts` (ajouts) :
  - records a mission job run on its opportunity with the request sent to agent-os
  - refuses any mission job while another run of the same mission is active
  - refuses a mission job on an opportunity no longer accepted or deleted
  - launches a single run under two simultaneous launches on the same mission
  - refuses a follow-up of a mission run once the opportunity is no longer accepted
- `src/server/crm/job-runs.integration.test.ts` (ajouts) :
  - reads back a mission target from a recorded run
- `agent-os` (pytest, conventions du dépôt) :
  - `tests/domain/test_jobs.py` : arguments des trois jobs, date du CRA entre guillemets
  - `tests/profiles/test_parsing.py` : jobs de mission valides ; refus d'un `opportunity_id` vide ou à guillemet, d'un `day` absent ou mal formé
  - `tests/domain/test_profiles.py` : commande et domaines de chaque job de mission
  - `tests/telegram/test_rendering.py` : libellés des jobs de mission sans identifiant
  - `tests/api/test_wire.py` : variantes `mission_*` du contrat

## Edge cases

- **Lundi 00 h 30 à Paris** : la semaine qui commence est la semaine en cours, le jour se lisant dans le fuseau `Europe/Paris`.
- **Semaine passée pré-remplie par le bouton du 05** : son titre existe, elle sort du menu. La semaine en cours y reste, comme toute semaine en cours non envoyée. Ses jours se saisissent dans le formulaire du CRA (la commande n'ajoute les jours qu'à la première écriture d'une semaine, 08).
- **CRA envoyé pendant qu'un run l'écrit** : la commande s'arrête pour ce mois (08), le menu ne propose plus la semaine au rendu suivant.
- **Longue liste de semaines** (CRA jamais tenus dans l'app) : le menu défile, toutes les semaines restent proposées.
- **Mission sans client** : la page appartient à l'intermédiaire, qui nomme aussi la cible des runs.
- **Opportunité supprimée** : ses lignes `CrmJobRun` partent avec elle, ses runs restent lisibles chez `agent-os` jusqu'à leur purge.
- **`agent-os` pas encore déployé** : un lancement rend l'erreur du contrat (`422`), affichée par le toast d'erreur existant. L'ordre de déploiement l'évite.

## Architectural decisions

### Décision : cible des runs de mission

**Options envisagées :**
- **A. L'opportunité acceptée** (colonne `opportunityId`, cible `mission`) : une colonne et une migration de plus, mais le run vise exactement la mission que la commande reçoit.
- **B. L'entreprise cliente** (cible `company` existante) : pas de migration. Pourtant, un client qui a deux missions ne distingue plus leurs runs et une revue du matin bloquerait l'enrichissement de la fiche entreprise, tous jobs confondus.

**Choix : A**

**Rationale :**
- L'argument des commandes est l'identifiant de l'opportunité (08) : cible et argument coïncident.
- Une mission et sa fiche entreprise gardent chacune leur garde de lancement.

### Décision : semaines proposées par le job CRA

**Options envisagées :**
- **A. Menu de toutes les semaines à écrire** : la semaine en cours et toutes les semaines manquantes des CRA non envoyés.
- **B. Cette semaine ou la semaine dernière** : plus simple, mais un retard de plus d'une semaine ne se rattrape plus depuis l'admin.
- **C. Champ date libre** : toute semaine, deux gestes de plus pour le cas courant et aucune indication de ce qui manque.

**Choix : A** (décision du propriétaire du 2026-12-09)

**Rationale :**
- Le menu dit ce qui manque, sans calcul à faire de tête.
- Un run écrit une semaine (contrat du 08). Le menu se met à jour après chaque run.
