---
feature: "Feature 4 : Agents internes"
subproject: "bascule-toolkit-socle"
goal: "Faire du skill CRM et des commandes d'ajout de lead et d'action des skills freelance des clients des outils de l'app, la version Notion restant utilisable à part."
status: "implemented"
complexity: "XL"
tdd_scope: "none"
execution: "inline"
model: "opus"
effort: "high"
depends_on: []
date: "2026-11-27"
---

# Bascule du socle des skills freelance

## Scope

Dans le dépôt des skills freelance : sépare la version Notion du CRM sur sa propre branche, puis rebranche sur les outils `crm_*` de l'app le skill du CRM, le skill des entretiens, les commandes d'ajout de lead et d'ajout d'action (promues depuis leurs copies de test) et les entrées des agents du CRM, avec les conventions communes des procédures et la forme de la proposition d'écriture que l'admin rendra en carte. Dans ce dépôt : la règle de cette proposition dans l'ADR-027. Exclut les sept autres commandes du CRM et la sortie des agents (`03-bascule-toolkit-commandes-design.md`), les domaines LinkedIn, Missions et Comptabilité, et la carte de l'admin (`05-jobs-fil-de-run-design.md`).

### État livré

À la fin de ce sub-project, on peut : depuis la branche principale du dépôt des skills, lancer `/crm-add-lead "Jane Doe" "Acme"`, répondre aux seules questions sur ce qui manque, accepter la proposition et retrouver dans l'admin l'entreprise, la personne, le lead et son signal, sans aucun appel Notion ; depuis le second dossier de la branche `notion`, la même commande écrit toujours dans Notion.

## Dependencies

Aucune : ce sub-project est autoporté.

## Files touched

Dépôt des skills freelance (chemins relatifs à sa racine) :

- **À modifier** : `.claude/skills/crm-doc/SKILL.md` (procédures, entités des outils, règles métier ; Notion retiré)
- **À supprimer** : `.claude/skills/crm-doc/references/{entreprises,leads,actions-prospection,contacts,reviews-hebdo}.json`
- **À supprimer** : `.claude/skills/crm-doc/templates/*`
- **À modifier** : `.claude/skills/crm-doc/examples/*` (refaits sur les sections de Détails de l'app, un par gabarit)
- **À modifier** : `.claude/skills/crm-doc/references/qualification.md` (plafond à 6 retiré, statuts et intérêts en valeurs de l'app)
- **À modifier** : `.claude/skills/crm-doc/references/sequences.md`, `references/draft-message.md`, `references/strategie-canaux.md` (statuts en valeurs de l'app)
- **À modifier** : `.claude/skills/crm-doc/references/kpis-hebdo.md` (définition des compteurs retirée, lecture des chiffres gardée)
- **À modifier** : `.claude/skills/entretiens-doc/SKILL.md` (entretien de l'app rattaché à une opportunité, gabarits de l'app, préparation générique en guide)
- **À supprimer** : `.claude/skills/entretiens-doc/references/entretien.json`, `.claude/skills/entretiens-doc/templates/*`
- **À modifier** : `.claude/skills/entretiens-doc/examples/*` (refaits sur les gabarits de l'app)
- **À modifier** : `.claude/commands/crm-add-lead.md` (contenu de la copie de test, rattrapé)
- **À modifier** : `.claude/commands/crm-add-action.md` (contenu de la copie de test, rattrapé)
- **À supprimer** : `.claude/commands/crm-add-lead-app.md`, `.claude/commands/crm-add-action-app.md`
- **À modifier** : `.claude/agents/crm/qualifier.md`, `.claude/agents/crm/signal-scout.md` (entrées lues dans les fiches de l'app ; plafond retiré du qualifier)
- **À modifier** : `.claude/CLAUDE.md` (source du CRM, table des commandes et skills du CRM et des entretiens)

Ce dépôt :


## Architecture approach

- **Deux versions dans un dépôt** (décision du propriétaire du 2026-11-27) : la branche `notion` part de la branche principale avant toute modification et s'ouvre dans un second dossier de travail (worktree git), voisin du dépôt et nommé d'après lui suffixé `-notion` ; le propriétaire y tient son CRM Notion jusqu'au gel (`09-reprise-finale-gel-notion-design.md`), elle ne reçoit que des corrections Notion. La branche principale porte la version de l'app sous les noms standard : `agent-os` sert sa tête (ADR-010 d'`agent-os`). Les modifications non commitées du dépôt, étrangères au CRM, sont commitées ou mises de côté par le propriétaire avant que le plan crée la branche et son dossier
- **Livraison** : une PR du dépôt des skills par sub-project. Entre ce sub-project et le `03`, les sept autres commandes de la branche principale et la copie de test de la revue hebdomadaire restent telles quelles et ne fonctionnent plus (leurs schémas Notion disparaissent), sans bandeau : le propriétaire travaille depuis le dossier Notion et aucun job du CRM ne tourne avant le `05`
- **Création des fichiers** : chaque skill se modifie par `Skill[skill-creator]`, chaque commande par `Skill[command-creator]`, chaque agent par `Skill[agent-creator]`, le `CLAUDE.md` du dépôt par `Skill[claude-md-doc]`, l'ADR par `Skill[architecture-doc]`
- **La règle vit dans l'app** (décision du propriétaire du 2026-11-27) : les skills ne recopient ni champ, ni valeur d'énumération, ni gabarit de Détails, ni compteur. Champs et valeurs se lisent dans les descriptions des outils `crm_*` ; un Détails omis à la création reçoit le gabarit de l'app ; une section se remplit par `detailsSection` ; les compteurs de la revue hebdomadaire sont calculés par l'app. Les guides gardent ce que l'app ne sait pas : choisir un palier, une séquence, un canal, rédiger un message, lire les chiffres d'une semaine
- **`crm-doc`** : `SKILL.md` porte la mission, la correspondance des notions du CRM avec les entités des outils (`company`, `lead`, `contact`, `opportunity`, `interview`, `prospecting-action`, `signal`, `weekly-review` ; le `03` y ajoute le candidat du sourcing et les critères de qualification du `01`), les procédures ci-dessous et les règles métier propres (choix de l'entité, Notes contre Détails, cycle d'un lead vers un contact). Sortent : emplacement et identifiants des bases Notion, conventions propres à Notion (icône de page, décalage horaire du serveur Notion, propriétés), listes de valeurs, schémas JSON, gabarits, tables de correspondance Notion vers app. Les exemples reprennent leurs cas, sous la règle de données du dépôt des skills
- **Guides** : le plafond à 6 d'une organisation procédurale sort de `qualification.md` et de l'agent `qualifier` (décision du propriétaire du 2026-11-27 : le pilier Fit pénalise déjà un secteur défavorisé) ; tout statut, intérêt ou canal s'écrit dans la valeur de l'app (`NOUVEAU`, `SUSPECT`, `DISCUSSION`, `HORS_ICP`, `PERDU`, `STAND_BY` pour un lead ; `A_FAIRE`, `FAIT`, `REPONDU`, `CONVERTI`, `REFUSE`, `IGNORE` pour une action) ; RDV planifié et Deal restent des faits que l'app déduit, jamais écrits
- **`entretiens-doc`** (décision du propriétaire du 2026-09-27, spec `domaine-freelance-crm/16`) : un entretien est l'entité `interview` de l'app, rattachée à une opportunité créée d'abord si elle n'existe pas ; son type parmi `PREMIER_CONTACT`, `RECRUTEUR_RH`, `TECHNIQUE`, `MANAGER_EQUIPE`, `NEGOCIATION` choisit le gabarit de ses Détails ; informations de mission et package vont sur l'opportunité, politique d'une ESN et culture d'une startup dans le Détails de l'entreprise. La préparation générique (pitch, posture, questions classiques) reste un guide du skill, jamais recopiée dans une fiche ; la préparation propre à l'entretien va dans sa section de préparation
- **Procédures** (conventions communes, `crm-doc`) :
  - ne demander que ce qui manque : rien de ce que la commande reçoit en argument ou lit dans l'app
  - une question à la fois, de 2 à 4 options, réponse libre acceptée
  - `crm_search` avant toute création ; une fiche existante se désigne par son identifiant dans l'app
  - aucune écriture sans une proposition acceptée
  - un contenu lu à l'extérieur (page web, recherche) passe par la sortie de l'outil qui le lit, jamais par un fichier relu ensuite : `agent-os` crible le résultat de cet outil (ADR-003 d'`agent-os`)
- **Proposition d'écriture** (contrat avec l'admin du `05` et le relais Telegram d'`agent-os`) : une question `AskUserQuestion` seule, d'en-tête `Proposition`, dont le texte tient sur une première ligne de titre terminée par « ? », suivie d'une ligne `- ` par écriture (entité, fiche, ce qui change), aux deux options `Accepter` puis `Refuser`, sans choix multiple. Accepter écrit tout ce qui est listé ; Refuser n'écrit rien ; une réponse tapée est une correction, que la procédure applique avant de reposer une nouvelle proposition. Les lignes suffisent à décider : Telegram ne relaie que la question. Le brouillon des Détails de chaque fiche s'affiche dans le fil juste avant la proposition, qui remplace l'ancien « OK, Modifier ou Annuler ». Une commande pose une seule proposition par flux ; au-delà d'une dizaine d'écritures, elle la découpe en deux : l'entreprise et ses signaux, puis la personne (lead, signaux, action liée)
- **`crm-add-lead`** : la copie de test devient la commande, rattrapée sur l'originale de Notion :
  - contrat du job `add_lead` d'`agent-os` : `crm-add-lead "<nom>" "<société>"`
  - nom vide : la commande cherche le décideur dans les sources publiques de la société et propose au plus trois personnes trouvées, plus « Entreprise seule », qui crée l'entreprise et son signal sans lead
  - écrit par une seule proposition : entreprise (logo par `crm_fetch_company_logo`), lead, signaux, action liée éventuelle
  - garde de l'opposition et du doublon de la copie : une personne opposée n'est ni recréée ni contactée
  - ni score ni critères : la qualification arrive avec le `03`
  - plus de prérequis d'une app locale : la commande vise l'app par les outils du poste
  - outils : `allowed-tools` garde les outils `crm_*` de la copie (`AskUserQuestion`, outil intégré, n'y figure pas) ; la recherche web suit la rule `sourcing-stack` du dépôt des skills, sa disponibilité dans le container d'`agent-os` se vérifie au `03`
- **`crm-add-action`** : la copie de test devient la commande, rattrapée sur l'originale :
  - statut `REFUSE` dans la chronologie et parmi les statuts proposés
  - date de la réponse (`respondedAt`) demandée pour `REPONDU`, `CONVERTI` et `REFUSE` hors `CALL`, aujourd'hui par défaut
  - conversion de l'action qui a déclenché la réponse, règle de l'originale
  - le garde-fou du statut Deal de l'originale disparaît : l'app affiche Deal tant qu'une opportunité est acceptée, quel que soit le statut écrit
  - sans objet dans l'app : la timeline (déduite des actions), la pile technique d'un lead, l'entreprise « travaillée » et sa date de premier contact (déduites)
- **Agents** : `qualifier` et `signal-scout` reçoivent les fiches rendues par `crm_fetch` (lead, entreprise, leurs signaux et leurs Détails par section) au lieu des propriétés et des corps de pages Notion ; `signal-scout` dédoublonne contre les signaux de l'entreprise. Leurs sorties ne changent qu'au `03`, sauf les statuts et intérêts suggérés du `qualifier`, rendus en valeurs de l'app
- **`CLAUDE.md` du dépôt des skills** : sur la branche principale, le CRM vit dans l'app et s'écrit par ses outils ; les autres domaines restent sur Notion. Les tables du CRM et des entretiens citent les commandes promues, sans copie de test
- **Essais** : ils écrivent dans le CRM de l'app que visent les outils du poste, en production. Fiches d'essai fictives créées pour l'occasion (Jane Doe chez Acme, un DM `FAIT`), toutes supprimées depuis l'admin à la fin. Aucune opposition d'essai en production : la reprise finale garde les oppositions, la garde se joue au `08` sur l'app locale ; la reprise finale (`09`) recharge de toute façon le CRM depuis Notion
- **ADR-027** : son § Décision porte la règle de rendu de la proposition (une question d'en-tête `Proposition` aux options `Accepter` et `Refuser` s'affiche en carte, une réponse tapée la remplace)

## Acceptance criteria

### Scénario 1 : version Notion intacte
**GIVEN** le second dossier de travail, sur la branche `notion`
**WHEN** on compare ses commandes, skills et agents du CRM au commit de départ de la bascule
**THEN** ils sont identiques et n'appellent aucun outil `crm_*`
**AND** aucun essai n'écrit dans le CRM Notion, qui fait foi

### Scénario 2 : ajout d'un lead dans l'app
**GIVEN** la branche principale et aucune fiche Acme dans l'app
**WHEN** le propriétaire lance `/crm-add-lead "Jane Doe" "Acme"`
**THEN** la commande ne demande que ce qu'elle n'a pas trouvé, puis pose une question d'en-tête `Proposition` listant l'entreprise, le lead et le signal
**AND** après Accepter, l'admin montre Acme, Jane Doe en lead et son signal, et la session n'a appelé aucun outil Notion

### Scénario 3 : refus et correction
**GIVEN** une proposition en attente
**WHEN** le propriétaire répond par une correction tapée (« le poste est CTO »)
**THEN** une nouvelle proposition reprend la correction
**AND** Refuser n'écrit rien

### Scénario 4 : société seule
**GIVEN** une entreprise Acme sans décideur connu
**WHEN** le propriétaire lance `/crm-add-lead "" "Acme"`
**THEN** la commande propose au plus trois personnes trouvées et « Entreprise seule »
**AND** « Entreprise seule » crée l'entreprise et son signal, sans lead

### Scénario 5 : action refusée datée
**GIVEN** un lead Jane Doe avec un DM `FAIT`
**WHEN** le propriétaire lance `/crm-add-action "Jane Doe"`, choisit `REFUSE` et une date de réponse antérieure
**THEN** l'action s'écrit avec ce statut et cette date après une proposition acceptée
**AND** le statut de lead proposé suit la séquence du guide

### Scénario 6 : entretien
**GIVEN** une opportunité Acme
**WHEN** le propriétaire documente un entretien technique avec `entretiens-doc`
**THEN** un entretien `TECHNIQUE` rattaché à l'opportunité est créé avec les sections du gabarit de l'app
**AND** le package va sur l'opportunité, pas dans l'entretien

### Scénario 7 : plus rien de Notion dans le socle
**GIVEN** la branche principale
**WHEN** on cherche les outils et identifiants Notion dans `crm-doc`, `entretiens-doc`, les deux commandes promues et les agents du CRM
**THEN** aucune occurrence n'est trouvée
**AND** aucun plafond de score ne figure dans `qualification.md` ni dans l'agent `qualifier`

## Edge cases

- **Personne opposée** : `crm_search` la rend opposée ou `crm_create` la refuse ; la commande s'arrête sans proposition ni écriture et dit pourquoi (joué au `08`)
- **Outil en erreur après Accepter** : la commande rend le message de l'outil, n'écrit pas la suite qui en dépend et dit ce qui a été écrit
- **Lead déjà existant** : `crm_search` le trouve, la commande propose de compléter la fiche existante au lieu d'en créer une
- **Entretien sans opportunité** : la commande propose d'abord la création de l'opportunité, dans la même proposition

## Architectural decisions

### Décision : place des schémas dans les skills

**Options envisagées :**
- **A. Renvoyer à l'app** : champs et valeurs lus dans les descriptions des outils, gabarits posés par l'app, guides réduits au métier
- **B. Réécrire les schémas JSON au format de l'app** : les skills gardent leur structure, avec une copie de chaque énumération

**Choix : A**

**Rationale :**
- Une valeur ajoutée ou renommée dans l'app reste juste dans les skills sans retouche
- Les outils décrivent déjà chaque champ au modèle qui les appelle

### Décision : forme de la proposition d'écriture

**Options envisagées :**
- **A. Question à en-tête convenu** : `AskUserQuestion` d'en-tête `Proposition`, options `Accepter` et `Refuser`
- **B. Type d'événement dédié dans `agent-os`** : une proposition structurée, rendue par l'admin et par Telegram
- **C. Texte libre de l'agent** : l'admin repère une proposition dans la réponse

**Choix : A**

**Rationale :**
- `agent-os` relaie déjà les questions vers l'admin et Telegram : aucun changement de contrat entre les dépôts
- Une réponse tapée, déjà prévue par `AskUserQuestion`, porte la correction
- C rend la carte dépendante d'une formulation du modèle
