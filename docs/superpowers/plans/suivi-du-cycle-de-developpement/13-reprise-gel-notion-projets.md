# Reprise des projets perso Notion et gel : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (écritures en production et gestes du propriétaire : jamais en sous-agents). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** reprendre en production, dans les projets de Dev, ce que les fiches Notion des projets perso disent et qu'aucune autre source ne dit, geler la base et rebrancher sur l'app les outils du toolkit qui la lisent.

**Architecture:** relevés dans un dossier de travail hors de tout dépôt, croisement passage par passage avec le projet public et les docs du dépôt, lecture par le propriétaire, puis `dev_create` en production, une Proposition par projet, relue par empreinte. Aucun code.

**Tech Stack:** MCP `dev` et `portfolio` de production, export Markdown de Notion, `gh`, Node pour les contrôles d'empreinte.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/13-reprise-gel-notion-projets-design.md`. Modèle : `docs/superpowers/plans/domaine-freelance-missions/12-historique-journal-engagements.md`, Task 12.

## Global Constraints

- **Aucune donnée réelle dans ce dépôt**, public : ni nom de projet privé, ni extrait, ni chemin local. Tout vit dans le dossier de travail.
- **Aucune écriture en production** sans `AskUserQuestion` « Proposition » acceptée (300 caractères au plus, détail dans la page ou le chat avant).
- **Source de la liste** : dépôts de `GET /repos`, jamais les fiches Notion.
- **Texte repris mot pour mot** ; transformations permises : celles de la spec, rien d'autre.
- **Titres du journal** : `# 🛠️ Technique`, `# 💬 Ressenti`, `# 🎙️ Pitch` ; sous Technique `## Stack`, `## Réalisations`, `## Impact`.
- **Aucun enregistrement par l'écran** d'un projet repris avant sa relecture par empreinte.
- **Toolkit** : branche `feat/projets-app` depuis `main` à jour, dans son propre worktree ; skills par `skill-creator`, commandes par `command-creator`, exemples fictifs.

## Review Focus

- **Passage écarté à tort** : l'endroit cité parle du même sujet sans dire la même chose → second croisement par un agent neuf (Task 2).
- **Réserve sur ce qui se dit en public** perdue au tri → recherchée dans chaque fiche, toujours gardée sous « 🎙️ Pitch » (Task 2).
- **Texte long altéré à l'écriture** → empreinte relue avant de passer au projet suivant (Task 4).
- **Projet public déjà rattaché** à un autre projet → liens contrôlés sur l'ensemble des relevés avant la première écriture (Task 3).
- **Commande LinkedIn sur un poste sans serveur `dev`** : elle le dit et poursuit sans cette matière, sans revenir à Notion → contrôle joué (Task 6).

---

### Task 1 : contrôles et gel

- [ ] **Step 1 : contrôler les prérequis** : `dev_query` répond en production (vide), `portfolio_query` aussi ; la liste Dépôt du formulaire « Nouveau projet » montre les dépôts attendus par le propriétaire. Sinon s'arrêter et le signaler.
- [ ] **Step 2 : gel (propriétaire)** : `AskUserQuestion` : verrouiller la base, puis l'exporter (Markdown et CSV, pages comprises) dans le dossier de travail.
- [ ] **Step 3 : table de correspondance** : `00-synthese.md` : une ligne par dépôt de l'App avec sa fiche (ou ses fiches), ses projets publics (slug), son état (archivé ou non) ; à part, les fiches sans dépôt dans l'App, non reprises. Accord du propriétaire sur la table avant la suite.

### Task 2 : relevés et croisement

Un agent en lecture seule par projet, trois au plus à la fois ; chacun reçoit sa fiche exportée, le slug de ses projets publics et son dépôt.

- [ ] **Step 1 : croiser** : `croisement-NN.md` : chaque passage de la fiche, son verdict « présent » (fichier et section, ou champ du projet public), « partiel » (ce qui manque) ou « absent ». Sources : `portfolio_fetch`, `docs/` du dépôt sur sa branche d'intégration, champs du projet.
- [ ] **Step 2 : composer** : `journal-NN.md` : les passages absents et la part manquante des partiels, à la place que donne le tableau de la spec ; `fiche-NN.md` : nom, description proposée (160 caractères), statut proposé, dépôt, projets publics, évolutions à reporter, écarts entre sources.
- [ ] **Step 3 : contrôler le mot pour mot** : un script du dossier de travail vérifie que chaque ligne de `journal-NN.md`, titres exclus, est une sous-chaîne de la source normalisée par les seules transformations permises. Expected: aucune ligne inconnue.
- [ ] **Step 4 : second croisement** : un agent neuf, sans accès à `croisement-NN.md` au-delà de ses références, relit chaque passage écarté à l'endroit cité. Un passage dont l'endroit ne dit pas la même chose revient dans `journal-NN.md`, puis Step 3 rejoué.

### Task 3 : lecture par le propriétaire

- [ ] **Step 1 : avant/après** : une page HTML par projet dans le dossier de travail : texte gardé, texte barré avec l'endroit qui le dit déjà, champs proposés. Ouverte dans le navigateur.
- [ ] **Step 2 : écarts** : une `AskUserQuestion` par écart (nom, statut, titre, contradiction), réponses reportées dans les relevés. Aucun projet public dans deux relevés.
- [ ] **Step 3 : rendu réel** : app locale (`just dev`), projets chargés depuis les relevés par un SQL du dossier de travail (projets publics absents de la base locale laissés sans lien) ; le propriétaire relit les pages. Lignes retirées ensuite.

### Task 4 : écriture en production

- [ ] **Step 1 : une Proposition par projet** : puis `dev_create` (`name`, `description`, `status`, `repo`, `publicProjectIds`, `details` = texte entier de `journal-NN.md`, `null` si le journal est vide).
- [ ] **Step 2 : relire** : `dev_fetch` ; SHA-256 du `details` rendu égal à celui de `journal-NN.md` sans blanc de tête ni de fin, que l'app retire. Un écart : corriger par `dev_update` et relire avant le projet suivant. Chaque écriture notée dans `journal-ecritures.md` (identifiant, longueur, empreinte, avant et après).
- [ ] **Step 3 : projets publics** : écarts retenus en Task 3 : Proposition, `portfolio_update`, relecture.
- [ ] **Step 4 : contrôler l'écran** : liste « Projets » de production : un projet par ligne de la table acceptée, badges « Rempli » attendus, projets actifs dans le menu.

### Task 5 : évolutions prévues

- [ ] **Step 1 : trier** : évolutions des fiches ni livrées ni déjà dites par la BRAINSTORM de leur dépôt ; liste par dépôt au propriétaire, en une question par dépôt.
- [ ] **Step 2 : reporter** : par le skill `brainstorm-doc`, dans le Post-MVP de chaque BRAINSTORM concernée, sur une branche `docs/<slug>` du dépôt ; commit et PR sur accord. Sans BRAINSTORM : rien, sauf demande du propriétaire de les ajouter sous « 🛠️ Technique » (`dev_update`, `detailsSection`).

### Task 6 : toolkit sur l'app

- [ ] **Step 0 : arbre propre** : `git -C <toolkit> status --short` ne rend rien, sinon STOP (point de reprise propriétaire) ; puis branche et worktree.
- [ ] **Step 1 : `projets-doc`** : un projet perso est l'entité `dev-project` : sections du journal et leur contenu, règle « une seule place » avec les docs du dépôt, étude de cas déclinée des deux ; base annotée gelée, comme celle des projets clients. À réécrire : template et exemple ; dans `SKILL.md`, `description` et intro, « Emplacement Notion » et structure de la fiche, « Choix du livrable », « Fichiers de référence », « Constantes » (les deux identifiants et la page parente), « Icône de page », « Valeurs des selects », « Cohérence DB vs contenu », « Cycle de vie » (statuts de l'app : Conception, Actif, En pause, Archivé), « Déterminer le type de livrable » ; « Évolutions prévues » de l'étude de cas perso, tirées de la BRAINSTORM du dépôt et de la fiche. `references/projets-perso.json` retiré. Tout `dev_*` qui écrit renvoie à `.claude/CLAUDE.md § Écritures dans l'app`, comme les autres skills. Section « Technique » client et études de cas : inchangées, le skill garde les trois livrables.
- [ ] **Step 2 : commandes LinkedIn** : `linkedin-post.md` et `linkedin-scout.md` : constante de la base retirée ; matière cherchée par `dev_search` (sujet) ou `dev_query` (statut seul) puis lue par `dev_fetch`, en lecture seule ; les commandes n'écrivent plus `Projet lié` : le projet se cite dans le corps de la row (ligne `Matière` de la `💡 Note d'idée`), comme un projet client ; `matiere` porte son nom ; `allowed-tools` : `mcp__dev__dev_search`, `mcp__dev__dev_query`, `mcp__dev__dev_fetch` ; serveur `dev` absent : le dire et poursuivre sans cette matière, jamais par Notion.
- [ ] **Step 3 : `linkedin-doc`** : relation « Projet lié » réservée aux posts passés, dans `SKILL.md` et `references/posts-linkedin.json`, à l'image de « Projet client lié » ; `EXAMPLE_POST_RETEX.md` et `EXAMPLE_POST_CARROUSEL.md` alignés.
- [ ] **Step 4 : `CLAUDE.md` et `index.yaml`** : intro (outils `dev_*`), § Écritures dans l'app (Dev parmi les domaines), standard « Notion-first hors CRM, suivi de mission, comptabilité et projets publics du site » (les projets perso s'écrivent aussi dans l'app), lien « Projets perso » vers l'app, ligne du skill `projets-doc` ; page miroir Notion de `CLAUDE.md` alignée, sur accord ; base « Gelée le <date>, lecture seule ».
- [ ] **Step 5 : contrôler** : `git grep` des deux identifiants de la base, lus dans l'inventaire du toolkit. Expected: seulement `index.yaml` et `posts-linkedin.json` (posts passés). `/linkedin-post` lancé sur un sujet tiré d'un projet jusqu'à la collecte de matière : `dev_fetch` appelé, aucune requête sur la base.
- [ ] **Step 6 : intégrer** : commit et PR du toolkit vers `main` sur accord du propriétaire.

### Task 7 : clôture

- [ ] **Step 1 : contrôle final** : base Notion verrouillée, projets de production conformes à la table, toolkit intégré.
- [ ] **Step 2 : relevés** : supprimés après accord du propriétaire, export compris.
