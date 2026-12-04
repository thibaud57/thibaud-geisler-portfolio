---
feature: "Feature 4 : Agents internes"
subproject: "bascule-toolkit-commandes"
goal: "Écrire ou réécrire sur les outils de l'app les sept autres commandes CRM des skills freelance, au contrat des jobs d'agent-os."
status: "implemented"
complexity: "XL"
tdd_scope: "none"
execution: "inline"
model: "opus"
effort: "high"
depends_on: ["01-ouvertures-outils-crm-design.md", "02-bascule-toolkit-socle-design.md"]
date: "2026-11-27"
---

# Bascule des commandes CRM des skills freelance

## Scope

Dans le dépôt des skills freelance : réécrit sur les outils `crm_*` de l'app le sourcing, la qualification, le marquage d'une action, les revues du jour et de la semaine ; crée l'enrichissement d'une entreprise et le pré-remplissage de son entité légale ; complète l'ajout de lead des critères de qualification et des défauts de l'outreach ; aligne les sorties des agents du CRM sur les entités de l'app ; retire l'outreach en lot, la promotion en contact et la copie de test de la revue. À la fin, la branche principale ne porte plus aucune référence Notion du CRM. Exclut le client d'`agent-os` et les écrans des jobs (`04` à `06`), la reprise des données (`09`).

### État livré

À la fin de ce sub-project, on peut : sur le poste, lancer chacune des sept commandes, la voir proposer puis écrire dans l'app ; `/crm-scout` dépose des candidats que `crm_query` relit, `/crm-qualify "<id>"` écrit des points par pilier dont l'app tire le score, `/crm-prefill-legal-entity "<id>"` écrit l'entité légale d'une entreprise française lue dans l'annuaire public.

## Dependencies

- `01-ouvertures-outils-crm-design.md` (statut: draft) : entité `sourcing-candidate`, points par pilier, écriture de l'entité légale, fraîcheur des signaux et statut affiché d'un lead rendus par les outils
- `02-bascule-toolkit-socle-design.md` (statut: draft) : procédures et proposition d'écriture, `crm-doc` sans Notion, ajout de lead et d'action promus, branche `notion`

## Files touched

Dépôt des skills freelance (chemins relatifs à sa racine) :

- **À modifier** : `.claude/commands/crm-scout.md`, `.claude/commands/crm-qualify.md`, `.claude/commands/crm-mark-action-done.md`, `.claude/commands/crm-daily-review.md`
- **À modifier** : `.claude/commands/crm-weekly-review.md` (contenu de la copie de test, rattrapé)
- **À modifier** : `.claude/commands/crm-add-lead.md` (critères, défauts de l'outreach, candidat gardé)
- **À créer** : `.claude/commands/crm-enrich-company.md`, `.claude/commands/crm-prefill-legal-entity.md`
- **À supprimer** : `.claude/commands/crm-outreach.md`, `.claude/commands/crm-promote-to-contact.md`, `.claude/commands/crm-weekly-review-app.md`
- **À modifier** : `.claude/agents/crm/lead-finder.md`, `.claude/agents/crm/qualifier.md`, `.claude/agents/crm/signal-scout.md` (sorties)
- **À modifier** : `.claude/skills/crm-doc/SKILL.md` (candidat du sourcing, critères, procédures d'un job, enrichissement d'une entreprise)
- **À modifier** : `.claude/skills/crm-doc/references/qualification.md` (choix d'un palier par pilier, suggestions depuis le score de l'app)
- **À modifier** : `.claude/skills/crm-doc/references/strategie-canaux.md` (matrice de décote retirée)
- **À modifier** : `.claude/rules/sourcing-stack.md` (chemins des deux commandes créées)
- **À modifier** : `.claude/CLAUDE.md` (table des commandes du CRM)

## Architecture approach

- **Une règle, un endroit** (décision du propriétaire du 2026-11-27) : ce que l'app calcule se lit dans ses outils et sort du dépôt des skills (score tiré des points, fraîcheur d'un signal, statut affiché d'un lead, refus d'un candidat déjà vu ou périmé, compteurs de la revue, dates portées par le statut d'une action) ; ce que seuls les guides portent y reste (délais et bumps des séquences, statut effectif d'une requalification, choix d'un palier, intérêt suggéré), les délais et les bumps relevant des agents (spec `domaine-freelance-crm/22`). La matrice de décote quitte `strategie-canaux.md`
- **Création des fichiers** : `Skill[command-creator]` pour chaque commande, `Skill[agent-creator]` pour chaque agent, `Skill[skill-creator]` pour `crm-doc`, `Skill[rules-doc]` pour la rule, `Skill[claude-md-doc]` pour le `CLAUDE.md` du dépôt des skills
- **Procédures** : celles du `02` (ne demander que ce qui manque, proposition d'écriture avant toute écriture, lecture externe sur la sortie de l'outil). Dans un job, questions et propositions remontent au fil de l'admin et à Telegram par `agent-os` ; aucune commande ne dépend d'une réponse tapée dans la session
- **Contrats des jobs** (catalogue d'`agent-os`, ADR-010 d'`agent-os`), chaque fiche désignée par son identifiant dans l'app :

| Job | Commande |
|---|---|
| `source_leads` | `crm-scout [focus]` |
| `add_lead` | `crm-add-lead "<nom>" "<société>"` |
| `enrich_company` | `crm-enrich-company "<id>"` |
| `qualify_lead` | `crm-qualify "<id>"` |
| `prefill_legal_entity` | `crm-prefill-legal-entity "<id>"` |
| `daily_review` | `crm-daily-review` |
| `weekly_review` | `crm-weekly-review [JJ/MM/AAAA]` |

  `crm-mark-action-done` n'est pas un job : il sert sur le poste et à l'assistant, qui journalise les actions. Sur le poste, une commande à identifiant accepte aussi un nom, qu'elle résout par `crm_search`
- **Outils d'un job** : ceux du profil d'`agent-os` (outils de l'app, `jina`, Bright Data, Gmail pour le seul sourcing, ADR-003 et ADR-015 d'`agent-os`) ; la recherche web suit la rule `sourcing-stack`. Aucun `CLAUDE.md` propre au container (décision du propriétaire du 2026-11-27) : `agent-os` n'a aucun mécanisme pour le poser, les jobs lisent celui du dépôt des skills
- **`crm-scout`** :
  - alertes lues par le serveur Gmail aux noms du connecteur (`search_threads`, `get_thread`, `unlabel_thread`), servi au job par `agent-os`, sur le poste par le connecteur ; le texte se lit dans la sortie de `get_thread`, jamais par un fichier cache relu (criblage)
  - `lead-finder` inchangé dans sa mission ; chaque candidat retenu devient un `crm_create` de l'entité `sourcing-candidate`, sans proposition (décision ci-dessous)
  - un candidat dont le contact et la société désignent un lead existant (`crm_search`) n'est pas déposé ; l'app refuse un candidat déjà vu ou périmé
  - les fils lus ne sont marqués lus qu'après le dépôt : un run repris relit les mêmes alertes, que l'app refuse comme déjà vues
  - un candidat sans adresse source est écarté, le TJM qu'indique une offre rejoint la raison du match
  - le résumé compte les candidats déposés, déjà vus, périmés, déjà en pipeline, sans source et les hors ICP écartés par `lead-finder`
- **`crm-enrich-company "<id>"`** : sa procédure vit dans `crm-doc` (une commande n'en appelle pas une autre), partagée avec l'ajout de lead ; extraite de l'ajout de lead Notion (recherche web, signaux) pour une entreprise existante : description, site, secteurs, taille, zones et sections de Détails, signaux par `signal-scout` dédoublonnés contre ceux de l'entreprise, logo par `crm_fetch_company_logo` quand un site est connu, le tout dans une proposition. Elle remplit les champs et les sections de Détails vides ; une valeur déjà saisie qui diffère est signalée dans le résumé, jamais remplacée
- **`crm-add-lead`** :
  - candidat gardé : le plus récent des candidats `GARDE` de la même société (`crm_search`) fournit l'origine `OUTBOUND`, le signal (type, date, intitulé, source) et la zone ; le signal n'est pas recréé si l'entreprise en porte déjà un de même source ou de même type et même date ; le candidat reste `GARDE`
  - défauts de l'outreach retiré, proposés sans question : canal `LINKEDIN`, date de rencontre du jour, connexion LinkedIn `A_FAIRE` du jour quand le statut suggéré est `SUSPECT`
  - origine demandée seulement sans candidat gardé
  - `qualifier` rend les points par pilier, écrits par `crm_create` dans la même proposition que le lead
- **`crm-qualify "<id>"`** :
  - lit le lead et son entreprise par `crm_fetch`, avec la fraîcheur des signaux ; relance `signal-scout` pour un lead outbound sans signal `RECENT`
  - `qualifier` rend les points ; la proposition porte les points, l'intérêt, le statut effectif (règle du guide, un lead déjà en discussion y reste) et la section Contexte
  - l'app calcule le score, relu pour le résumé
- **`crm-prefill-legal-entity "<id>"`** :
  - entreprise de type `MA_SOCIETE` : arrêt, son entité légale se modifie dans l'admin (l'app la refuse aussi)
  - France : l'API Recherche d'entreprises de l'État (ouverte, sans clé, 7 requêtes par seconde), lue par `curl` en Bash, qui rend le JSON brut et le code HTTP et que `agent-os` crible (ADR-003 d'`agent-os`) ; un rejet du criblage ferme le run sans écriture ; un homonyme se tranche par une question d'au plus trois établissements plus « Aucun » ; raison sociale, SIRET du siège, siège, forme juridique (catégorie juridique vers `LegalForm`, table dans la commande), numéro de TVA calculé depuis le SIREN
  - capital et ville du RCS : lus dans les mentions légales du site quand elles existent, laissés vides sinon
  - autre pays : mentions légales du site seules ; rien de fiable, la commande s'arrête et dit pourquoi
  - une proposition « Écrire l'entité légale de <société> ? », puis `crm_update` avec `legalEntity`
- **`crm-mark-action-done`** : retrouve l'action par le lead (`crm_search`, `crm_query` des actions de la personne) ; propose le statut permis par le canal, que l'app contrôle ; date de réponse demandée quand elle n'est pas d'aujourd'hui, l'app posant les autres dates ; message et réponse dans leurs champs ; bump du lead selon `sequences.md`
- **`crm-daily-review`** : actions par `crm_query` (statut, canal, intervalle de dates, plusieurs requêtes pour plusieurs canaux), leads par statut ; chaque lead retenu relu par `crm_fetch` pour son statut affiché (un lead `DEAL` ou `RDV_PLANIFIE` est sauté) ; seuils lus dans `sequences.md` et `qualification.md` ; les transitions automatiques (statut d'un lead, action passée `IGNORE`) dans une proposition, par paquets de dix au-delà, les suggestions listées avec la commande à lancer. Le mode lecture seule et la sélection manuelle disparaissent : Refuser n'écrit rien, une correction tapée retire une transition. La position dans une séquence se lit par un `crm_query` des actions de chaque lead retenu, sans plafond
- **`crm-weekly-review [JJ/MM/AAAA]`** : la copie de test devient la commande, rattrapée : les huit compteurs se calculent à la création par l'app, ne s'envoient ni ne se corrigent (la correction de la copie disparaît) ; bilan, blocages, plan, statut et motivation demandés et ajustables ; garde de cadence gardée ; renvois à `§ Limites connues` du guide des KPIs
- **Agents** :
  - `lead-finder` rend famille, type de signal, pertinence et zone en valeurs de l'app (`OFFRE_MISSION`, `SIGNAL_ENTREPRISE` ; types de `SignalType` ; `HAUTE`, `MOYENNE`, `FAIBLE` ; `Zone` ou rien) et une date toujours posée (1er du mois quand le jour manque) ; il ne calcule plus de fraîcheur ni n'écarte les périmés
  - `qualifier` rend `budgetPoints`, `needPoints`, `authorityPoints`, `fitPoints` (rien quand un pilier n'est pas évaluable), un red flag menant au statut suggéré `HORS_ICP` sans points ; intérêt et statut suggérés depuis la somme des points, la formule de l'app
  - `signal-scout` rend ses signaux en types de l'app, sans fraîcheur
- **Retraits** : l'outreach en lot (équipe d'agents) cède la place à un ajout de lead par candidat ; la promotion en contact relève de l'app, où un contact est un rôle de la même personne (`crm_create` d'un contact avec `fromLeadId`, par l'assistant ou l'admin) ; la copie de test de la revue fusionne dans la commande
- **Essais** : une fois le `01` déployé, sur le CRM de l'app en production que visent les outils du poste, fiches d'essai supprimées depuis l'admin, sans opposition d'essai (`02`) ; l'entité légale s'essaie sur une entreprise française immatriculée, retirée ensuite

## Acceptance criteria

### Scénario 1 : sourcing
**GIVEN** des alertes non lues dans les libellés de veille
**WHEN** le propriétaire lance `/crm-scout`
**THEN** les candidats retenus sont déposés dans l'app et `crm_query` les relit à trier
**AND** un second lancement ne dépose aucun doublon, le résumé les compte comme déjà vus

### Scénario 2 : enrichissement
**GIVEN** une entreprise Acme sans secteur ni signal
**WHEN** le propriétaire lance `/crm-enrich-company "<id d'Acme>"` et accepte
**THEN** ses champs, ses sections de Détails et ses signaux sont écrits
**AND** son logo est récupéré quand un site est connu

### Scénario 3 : ajout d'un lead gardé
**GIVEN** un candidat `GARDE` de la société Acme
**WHEN** le job ou le propriétaire lance `/crm-add-lead "Jane Doe" "Acme"`
**THEN** la proposition porte l'origine `OUTBOUND`, le signal du candidat, le canal LinkedIn, les points par pilier et, pour un statut suggéré `SUSPECT`, une connexion LinkedIn à faire
**AND** l'origine n'est pas demandée

### Scénario 4 : qualification
**GIVEN** un lead Jane Doe en `DISCUSSION`
**WHEN** le propriétaire lance `/crm-qualify "<id de Jane Doe>"` et accepte
**THEN** ses points sont écrits et l'app en tire le score
**AND** son statut reste `DISCUSSION`

### Scénario 5 : entité légale française
**GIVEN** une entreprise française immatriculée, sans entité légale
**WHEN** le propriétaire lance `/crm-prefill-legal-entity "<id>"` et accepte
**THEN** raison sociale, forme juridique, SIRET, TVA et siège sont écrits depuis l'annuaire public
**AND** la société du propriétaire arrête la commande sans proposition

### Scénario 6 : revue du jour
**GIVEN** une relance due d'après les délais de `sequences.md` et un lead à opportunité acceptée
**WHEN** le propriétaire lance `/crm-daily-review`
**THEN** la relance figure parmi les actions du jour, le lead `DEAL` est sauté
**AND** Refuser la proposition des transitions n'écrit rien

### Scénario 7 : revue de la semaine
**GIVEN** une semaine close sans revue
**WHEN** le propriétaire lance `/crm-weekly-review` et accepte
**THEN** la revue est créée, ses huit compteurs calculés par l'app

### Scénario 8 : action marquée
**GIVEN** un DM `FAIT` de Jane Doe
**WHEN** le propriétaire lance `/crm-mark-action-done` pour ce DM, réponse reçue hier
**THEN** l'action passe `REPONDU` datée d'hier après une proposition acceptée

### Scénario 9 : plus rien de Notion
**GIVEN** la branche principale
**WHEN** on cherche les outils et identifiants Notion dans les commandes, les agents et le skill du CRM
**THEN** aucune occurrence n'est trouvée
**AND** l'outreach, la promotion en contact et la copie de test de la revue n'existent plus

## Edge cases

- **Gmail indisponible** : le sourcing continue sur le web seul et le dit dans son résumé
- **Annuaire saturé (429)** : la commande s'arrête sans écrire et dit de relancer plus tard
- **Homonymes dans l'annuaire** : au plus trois établissements proposés, plus « Aucun », qui arrête la commande
- **Candidat sans date connue** : `lead-finder` pose le 1er du mois ou de l'année, l'app en tire la fraîcheur
- **Lead opposé** : `crm_fetch` le rend réduit, la commande s'arrête sans proposition
- **Signal ancien** : `signal-scout` ne juge plus la fraîcheur ; un signal ancien figure dans la proposition avec sa date et l'app l'affiche périmé une fois écrit
- **Revue d'une semaine déjà revue** : l'app la refuse, la commande le dit et s'arrête

## Architectural decisions

### Décision : dépôt des candidats du sourcing

**Options envisagées :**
- **A. Dépôt direct** : chaque candidat retenu est créé sans proposition, la vue Sourcing servant au tri
- **B. Proposition avant dépôt** : le propriétaire accepte la liste avant qu'elle n'entre dans l'app

**Choix : A**

**Rationale :**
- Le tri de la vue Sourcing est déjà la validation : une proposition ferait trier deux fois
- Un candidat écarté perd son contact et s'efface à 18 mois (`01`)

### Décision : source de l'entité légale

**Options envisagées :**
- **A. API Recherche d'entreprises** pour la France, mentions légales du site ailleurs
- **B. Mentions légales du site seules**
- **C. Annuaire privé à clé** (offre payante d'un agrégateur)

**Choix : A**

**Rationale :**
- Donnée officielle, ouverte et sans clé à gérer dans `agent-os`
- Les mentions légales seules sont souvent incomplètes ou absentes
- Aucun annuaire ouvert équivalent hors de France : le site reste la seule source sans coût
