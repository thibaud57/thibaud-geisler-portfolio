---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "reprise-gel-notion-projets"
goal: "Reprendre en production, dans les projets de Dev, ce que les fiches Notion des projets perso disent et qu'aucune autre source ne dit, geler la base et rebrancher sur l'app les outils du toolkit qui la lisent."
status: "implemented"
complexity: "L"
tdd_scope: "none"
execution: "inline"
model: "opus"
effort: "high"
depends_on: ["01-projets-fiche-journal-design.md"]
date: "2026-12-22"
---

# Reprise des projets perso Notion et gel

## Scope

Couvre le gel de la base Notion « Projets Perso », la création en production d'un projet de Dev par dépôt de la GitHub App d'`agent-os` (nom, description, statut, dépôt, projets publics, journal), le report des évolutions encore prévues dans la BRAINSTORM de leur dépôt et le rebranchement du toolkit (`projets-doc`, commandes et skill LinkedIn) sur les outils `dev`. Exclus : les fiches dont le dépôt n'est pas dans l'App, toute carte du Kanban, toute modification de code de ce dépôt, la base Notion des posts LinkedIn (Feature 8), une synchronisation continue avec Notion.

### État livré

À la fin de ce sub-project, on peut :
- ouvrir en production la liste « Projets » et y trouver un projet par dépôt repris, relié à ses projets publics, au journal « Rempli » quand la fiche disait quelque chose de plus que les autres sources ;
- constater que la base Notion est verrouillée ;
- lancer `/linkedin-post` et le voir lire la matière d'un projet dans l'app.

## Dependencies

- `01-projets-fiche-journal-design.md` : modèle, page d'un projet et outils `dev_*`, déployés en production. Ce sub-project se joue donc en dernier, après la release de la feature, comme la reprise des missions ; les autres ne l'attendent pas (décision du propriétaire du 2026-12-22)

Hors de ce dépôt :
- GitHub App d'`agent-os` installée par le propriétaire sur chaque dépôt qu'il veut suivre, un dépôt archivé compris ;
- serveur MCP `dev` de production déclaré sur le poste, avec une clé du domaine `dev` créée par le propriétaire ;
- travail en cours du toolkit commité et intégré par le propriétaire avant le rebranchement ;
- accès Notion par le MCP du plugin officiel.

## Files touched

- **Dans ce dépôt** : aucun
- **Hors dépôt, toolkit** : skill `projets-doc` (`SKILL.md`, template et exemple d'un projet perso, `references/projets-perso.json` retiré), commandes `linkedin-post.md` et `linkedin-scout.md`, skill `linkedin-doc` (`SKILL.md`, `references/posts-linkedin.json`, exemples `EXAMPLE_POST_RETEX.md` et `EXAMPLE_POST_CARROUSEL.md`), `.claude/CLAUDE.md`, `index.yaml`
- **Hors dépôt, dépôts des projets repris** : `docs/BRAINSTORM.md`, section Post-MVP, là où une évolution manque

## Architecture approach

- **Modèle** : la reprise des journaux d'expérience (`domaine-freelance-missions/12`, Task 12), nettoyage compris. Relevés dans un dossier de travail hors de tout dépôt, écarts tranchés par le propriétaire, une Proposition par écriture, relecture par empreinte. Aucune donnée réelle dans ce dépôt, public. Ce spec n'en dit que les écarts
- **Gel d'abord** : le propriétaire verrouille la base. Les fiches se lisent par le MCP Notion et un script extrait leur texte de la réponse de l'outil, sans recopie par un agent
- **Les dépôts de la GitHub App font la liste**, pas les fiches Notion : un projet par dépôt de `GET /repos` que le propriétaire retient. Deux fiches du même dépôt donnent un projet relié à leurs deux projets publics. Une fiche sans dépôt dans l'App n'est pas reprise et reste dans Notion gelé
- **Une place par information**. Avant d'être repris, chaque passage d'une fiche est croisé avec les champs du projet, son projet public (`portfolio_fetch`) et les docs de son dépôt. Verdict « présent » (avec l'endroit), « partiel » (avec ce qui manque) ou « absent ». Seuls l'absent et la part manquante du partiel vont au journal :

| Fiche Notion | Sa place |
|---|---|
| Titre | nom du projet, 60 caractères au plus |
| Statut | proposé d'après l'activité du dépôt : « Actif », « En pause », ou « Archivé » pour un dépôt archivé |
| Lien GitHub | dépôt, ramené à `propriétaire/nom` |
| Projet public au même sujet | lien « Projets publics » |
| Dates, durée, priorité, type, technologies, démo | non repris : au projet public, ou abandonné |
| Contexte et motivation | BRAINSTORM du dépôt, sinon « 🛠️ Technique » |
| Stack technique | ARCHITECTURE et VERSIONS du dépôt, sinon « 🛠️ Technique » |
| Fonctionnalités et défis, impact | « 🛠️ Technique » |
| Ressenti | « 💬 Ressenti » |
| Éléments de pitch, réserves sur ce qui se dit en public | « 🎙️ Pitch » |
| Évolutions prévues | Post-MVP de la BRAINSTORM du dépôt |
| Notes libres, liens | la section qu'ils concernent |

- **Texte** : repris mot pour mot. Seules transformations : balises et échappements de Notion en markdown, callout en paragraphe, texte d'attente `<…>` et section vide retirés, titres au format du journal. La description d'une ligne, que Notion n'a pas, est proposée par la session
- **Forme de « Technique »** : celle de la même section d'une expérience, `## Stack`, `## Réalisations`, `## Impact`, chacune omise si rien n'y va. Un dépôt à plusieurs projets publics prend d'abord un `##` par projet public et descend le reste d'un niveau
- **Évolutions prévues** : une évolution déjà livrée, ou déjà dite par la BRAINSTORM, ne se reporte pas. Celle qui manque y est ajoutée après accord quand c'est une feature ; une simple tâche n'y a pas sa place. Sans BRAINSTORM dans le dépôt, l'évolution reste dans Notion gelé, sauf si le propriétaire la veut dans « Technique »
- **Contrôle** : un script vérifie que chaque ligne reprise se trouve telle quelle dans la source, puis un agent neuf refait le croisement de tout passage écarté. Un passage dont l'endroit cité ne dit pas la même chose revient au journal
- **Lecture par le propriétaire**, avant toute écriture en production : une page avant/après, un volet par projet, passages écartés et leur endroit compris ; une question par écart (nom, statut, titre du projet public, contradiction entre sources) ; puis les vraies pages dans l'app locale, chargées depuis les fichiers du relevé
- **Écriture** : `dev_create` en production, une Proposition par projet, avec le journal entier. Relecture par `dev_fetch`, empreinte SHA-256 égale à celle du texte proposé. Un journal des écritures, au relevé, garde l'identifiant et l'empreinte de chacune. Aucun enregistrement par l'écran avant cette relecture : l'éditeur réécrit les fins de ligne. Un écart constaté sur le projet public passe par sa propre Proposition (`portfolio_update`)
- **Toolkit** (skills par `skill-creator`, commandes par `command-creator`, exemples fictifs) :
  - `projets-doc` garde un seul sujet, raconter un projet, dans trois domaines de l'app : section « Technique » d'une expérience client (`crm_*`), journal d'un projet perso (`dev_*`), étude de cas publique des deux (`portfolio_*`). Le reste d'une expérience demeure dans `crm-doc`, ses chantiers et ses CRA dans `missions-doc`. Seul le projet perso change : il s'écrit et se lit dans l'app (`dev-project`), selon `.claude/CLAUDE.md § Écritures dans l'app`. L'étude de cas se décline des docs du dépôt et du journal. Tout ce qui tient à la base Notion est réécrit, dont le cycle de vie, sur les statuts de l'app
  - `/linkedin-post` et `/linkedin-scout` : matière cherchée par `dev_search` (sujet) ou `dev_query` (statut) puis lue par `dev_fetch`, avec l'étude de cas reliée (`portfolio_fetch`), en lecture seule. Elles n'écrivent plus « Projet lié » : le projet se cite dans le corps de la row, comme un projet client
  - `linkedin-doc` : relation « Projet lié » réservée aux posts passés, comme « Projet client lié »
  - `CLAUDE.md` renvoie à l'app, ajoute Dev aux domaines de § Écritures dans l'app et classe les projets perso hors du Notion-first, sa page miroir Notion suit (écriture sur accord). `index.yaml` annote la base gelée, en lecture seule
- **Retour arrière** : le journal d'un projet repris se vide puis le projet se supprime par l'écran, la base se déverrouille. Les relevés sont gardés jusqu'à la validation du propriétaire, puis supprimés

## Acceptance criteria

### Scénario 1 : passage déjà dit ailleurs
**GIVEN** la fiche fictive « Agent de veille » dont la stack est celle de l'ARCHITECTURE de `acme/agent-veille`
**WHEN** le croisement est fait
**THEN** la page avant/après montre la stack écartée, avec le fichier et la section qui la disent
**AND** le journal proposé n'a pas de `## Stack`

### Scénario 2 : passage propre à la fiche
**GIVEN** un défi technique que ni le projet public ni le dépôt ne racontent
**WHEN** le projet est écrit en production
**THEN** ce défi figure mot pour mot sous « 🛠️ Technique »
**AND** l'empreinte du journal relu est celle du texte accepté

### Scénario 3 : deux fiches, un dépôt
**GIVEN** deux fiches fictives rattachées à `acme/outils`
**WHEN** elles sont reprises
**THEN** un seul projet est créé, relié aux deux projets publics
**AND** « Technique » porte un sous-titre par projet public

### Scénario 4 : Proposition refusée
**GIVEN** un projet proposé
**WHEN** le propriétaire refuse
**THEN** rien n'est écrit et le relevé reprend sa correction avant une nouvelle Proposition

### Scénario 5 : évolution prévue
**GIVEN** une évolution toujours prévue, absente de la BRAINSTORM de son dépôt
**WHEN** le propriétaire l'accepte
**THEN** elle est ajoutée au Post-MVP de cette BRAINSTORM
**AND** le journal du projet n'en parle pas

### Scénario 6 : toolkit sur l'app
**GIVEN** la reprise validée et le toolkit rebranché
**WHEN** `/linkedin-post` cherche la matière d'un sujet tiré d'un projet
**THEN** il lit le projet par `dev_fetch`, sans requête sur la base « Projets Perso »

### Scénario 7 : base gelée
**GIVEN** la reprise terminée
**WHEN** on ouvre la base « Projets Perso »
**THEN** elle est verrouillée et l'`index.yaml` du toolkit l'annote gelée, avec sa date

## Edge cases

- **Fiche qui ne dit rien de plus que les autres sources** : le projet est créé au gabarit, sans badge « Rempli »
- **Dépôt de l'App sans fiche Notion** : le projet est créé au gabarit, sur accord
- **Dépôt archivé** : le journal est repris comme les autres, aucun run ne s'y lancera
- **Fiche surtout faite de texte d'attente** : seul ce qui est écrit est repris
- **Deux sources qui se contredisent** (date, chiffre, statut) : question au propriétaire, la correction se fait dans la source fausse
- **Nom d'une personne ou d'un client dans une fiche** : signalé avant la Proposition, gardé ou retiré par le propriétaire
- **Projet né après le gel** : créé dans l'app, jamais dans Notion. Un post qui en parle ne remplit pas « Projet lié »

## Architectural decisions

### Décision : écriture par les outils ou par script

**Options envisagées :**
- **A. Outils `dev_*`, une Proposition par projet** : la façon de faire de la reprise des journaux d'expérience, aucun code à écrire ni à retirer
- **B. Script jetable** : utile au volume, comme pour le suivi de mission, mais un accès à écrire pour une dizaine de projets

**Choix : A** (décision du propriétaire du 2026-12-22)

**Rationale :**
- Le volume est faible et chaque projet porte des écarts à trancher
- La relecture par empreinte prouve que le texte long est passé intact, ce que la reprise précédente a montré

### Décision : tout reprendre ou seulement ce qui manque

**Options envisagées :**
- **A. Seulement ce qu'aucune autre source ne dit** : un croisement par passage, un journal court
- **B. Tout, mot pour mot** : rien à juger, mais la stack, le contexte et les réalisations en double du dépôt et de l'étude de cas

**Choix : A** (décision du propriétaire du 2026-12-22)

**Rationale :**
- Une information a une seule place : une redite vieillit à côté de la version tenue à jour
- Les journaux d'expérience, d'abord repris en entier, ont dû être nettoyés ensuite
- La base gelée garde la fiche complète
