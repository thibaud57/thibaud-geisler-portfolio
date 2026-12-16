---
feature: "Feature 4 : Agents internes"
subproject: "reprise-finale-gel-notion"
goal: "Reprendre un instantané complet du CRM Notion dans l'app, geler Notion puis retirer sa version du toolkit."
status: "draft"
complexity: "L"
tdd_scope: "none"
execution: "inline"
model: "fable"
effort: "high"
depends_on: ["08-recette-bout-en-bout-design.md"]
date: "2026-11-27"
---

# Reprise finale du CRM Notion et gel

## Scope

Gèle les bases CRM de Notion, remplace le contenu CRM de l'app par leur instantané complet en gardant ce que Notion n'a pas (entités légales, logos, oppositions, liens des projets, candidats, conversations), le charge en production, puis retire du toolkit la version Notion du CRM (worktree et branche `notion`). Script jetable, retiré en fin de sub-project. Exclut Missions, Comptabilité, LinkedIn et Projets, dont les bases Notion restent la source.

### État livré

À la fin de ce sub-project, on peut : ouvrir l'admin de production et y retrouver les fiches du CRM Notion au compte près du JSON de reprise (personnes opposées exclues), avec les entités légales, logos, oppositions et liens des projets d'avant la reprise ; les bases CRM de Notion sont verrouillées et le toolkit n'a plus ni worktree ni branche `notion`.

## Dependencies

- `08-recette-bout-en-bout-design.md` (statut: implemented) : chaîne validée en production, checklist de bascule dont la reprise est la dernière case ; porte avec lui les `01` à `07` et les PR du toolkit (`02`, `03`)

Hors de ce dépôt : accès Notion par le MCP du plugin officiel (`notion-fetch`, `notion-query-data-sources`) ; accès SSH au VPS et au container de la base de production (geste du propriétaire).

## Files touched

- **À créer puis supprimer** : `scripts/reprise-notion/index.ts`, `import-file.ts`, `write.ts` (repris de `git show 01297f4^:scripts/reprise-notion/<fichier>`, remis au schéma du jour) et leur `tsconfig` dédié
- **À supprimer** : `scripts/reprise-notion/tsconfig.tsx.tsbuildinfo` (résidu de build de la reprise précédente)
- **À modifier puis rétablir** : `Justfile` (recette `reprise-notion` le temps du sub-project)
- **À modifier** : `docs/PRODUCTION.md` (case de la reprise cochée dans la checklist de bascule)
- **Hors dépôt, toolkit** : `index.yaml` (bases CRM annotées gelées), `.claude/CLAUDE.md` (dernières mentions de la version Notion du CRM), worktree `freelance-toolkit-notion` et branche `notion` (locale et distante) retirés

## Architecture approach

- **Modèle** : la reprise du spec `domaine-freelance-crm/20` (session Claude qui écrit le JSON et le relevé hors de tout dépôt, script qui valide par les schémas des formulaires puis écrit en une transaction, simulation par défaut, refus de toute base qui n'est pas `localhost` / `portfolio_dev`), avec ses règles de mapping, de dates et des champs publics des entreprises ; ce spec n'en dit que les écarts
- **Gel d'abord** (BRAINSTORM, Feature 4) : avant l'export, les cinq bases du CRM (Entreprises, Leads & Opportunités, Actions Prospection, Reviews Hebdo, Contacts & Relations) et Suivi Entretiens, passé dans l'app au `02`, sont verrouillées dans Notion, leurs automatisations coupées, et le propriétaire cesse de les écrire. Entreprises reste ouverte à la seule création d'un nouveau client, que la Comptabilité et les Projets Clients relient, tant qu'ils n'ont pas basculé. Après la reprise, les bases gelées restent gardées (décision du propriétaire du 2026-11-27)
- **Lecture de Notion** par `notion-query-data-sources`, là où le `20` lisait par `notion_query_data_source_by_values` : propriétés en mode `view` sur une vue enregistrée sans filtre de chaque base (pagination par curseur, hors quota) ; `createdTime` de chaque fiche, que ce mode ne rend pas, et comptes en mode `sql`, dont le quota est partagé avec le mode `rows` par tout l'espace de travail (épuisé après 10 requêtes le 2026-12-01, rétabli en une heure environ) ; corps de page par `notion-fetch`
- **Contrôle du gel** : les six bases portent une propriété « Dernière modification » (date de dernière modification de la fiche) ; le compte et la plus récente modification de chaque base sont relevés avant l'export, après lui et avant `--write`, un écart renvoyant à l'export
- **Production recopiée en dev** : ce qu'il faut garder n'existe qu'en production. La base de dev est remplacée par un dump de la production (schemas `public` et `freelance`, sans `auth` ni `dev`), après l'arrêt d'`agent-os` en production et sans écriture dans l'admin jusqu'au chargement final
- **Remplacement du contenu CRM** dans la base de dev, en une transaction :
  - ce que l'app porte seule depuis le chargement du 2026-10-14, hors des données gardées ci-dessous, est perdu par choix : Notion reste la seule source jusqu'au gel (BRAINSTORM, décision Reprise finale du CRM) ; le relevé en donne le compte et la liste, hors de tout dépôt
  - mêmes sources et dérivations qu'au `20` (pages de synthèse de mission, actions « Premier contact » et « Dernier échange », opportunités des clients finaux, signaux des corps de page) : ces fiches se régénèrent
  - entreprises : une entreprise Notion se rapproche d'une fiche existante par nom ou site web, comme au `20`, mise à jour en place (identifiant, entité légale, logo et liens `ClientMeta` gardés ; champs publics du portfolio remplis seulement s'ils sont vides, champs CRM écrasés par Notion ; « Dormante » repris `ACTIVE`, l'app la déduisant) ; un rapprochement ambigu (homonymes, même site sous deux noms) passe au relevé ; une entreprise Notion sans fiche est créée, son logo récupéré ; une fiche absente de Notion est supprimée, sauf si un projet la rattache (`ClientMeta`) ou si elle est la société du propriétaire, son entité légale orpheline avec elle
  - personnes : supprimées puis rechargées depuis Notion, sauf les personnes opposées, gardées telles quelles avec leur rôle Lead et ce que l'app leur a laissé (actions faites, effacement des échanges) ; une fiche Notion qui renvoie à une personne exclue (parrain d'une opportunité, correspondant d'un entretien, action) est reprise sans ce lien, comme au `20` ; une personne de Notion dont l'email ou le profil LinkedIn est celui d'une personne opposée n'est pas reprise. Les opposées sans email ni LinkedIn, supprimées à leur opposition, ne se reconnaissent que par le journal privé des demandes RGPD : la session les exclut du JSON par leur nom, sans que ce nom entre dans un dépôt
  - leads, contacts, actions, signaux, opportunités, entretiens, revues hebdo : vidés puis rechargés ; `CrmJobRun` vidé (les runs portaient sur les fiches remplacées) ; `SourcingCandidate`, `AssistantConversation` et `AssistantTurn` gardés
- **Écarts de mapping depuis le `20`** : `Refusé` vers `REFUSE` avec sa date de réponse ; statuts permis par canal du spec `domaine-freelance-crm/22`, une action hors règle passant au relevé ; « Refus reçus » vers `refusalsReceived` ; score d'un lead écrit tel quel, hors du schéma du formulaire, points de qualification vides (spec `01`) ; `reply` d'une action vide
- **Simulation** : sans point à trancher, elle joue toute l'écriture dans sa transaction, y relit les comptes puis l'annule ; les contraintes de la base (unicités, clés étrangères, `CHECK`), que les schémas des formulaires ne voient pas, sont éprouvées sans rien écrire
- **Relevé** : comme au `20`, une ligne par fiche que le script ne peut pas trancher (entreprise rapprochée sans certitude, entreprise de l'app absente de Notion mais rattachée à un projet, personne exclue pour opposition, action hors règle de canal), à laquelle le propriétaire répond avant `--write`
- **Contrôles en dev** : comptes par modèle de l'app égaux à ceux du JSON (une base Notion en alimente plusieurs), plus les personnes opposées gardées ; fiches tirées au sort relues dans l'admin ; personnes opposées toujours réduites et non recréées ; projets du site toujours rattachés à leur entreprise ; entités légales et logos d'avant présents
- **Chargement en production** (procédure de `git show 3de38e8^:docs/PRODUCTION.md`, l.682-725, jouée une fois et non réécrite dans `PRODUCTION.md`) : contrôle que la production n'a pas bougé depuis sa copie (même `count` et `max("updatedAt")` par table) ; dump de la base de dev ; logos créés recopiés de `portfolio-admin-dev` vers `portfolio-admin` et relus par hash ; `TRUNCATE` des tables des schemas `public` et `freelance` puis chargement dans une seule transaction (tables missions de la Feature 5 comprises dès que leurs migrations sont appliquées, vides à ce moment et contrôlées telles avant de vider) ; redéploiement (cache en mémoire) ; smoke test ; relance d'`agent-os`
- **Toolkit**, après la validation en production : worktree et branche `notion` retirés ; `index.yaml` garde les entrées des bases CRM, annotées gelées (Entreprises : création d'un client seulement) ; dernières mentions de la version Notion du CRM retirées du `CLAUDE.md`
- **Données personnelles**, faits à porter au registre (Traitement 7) par la session qui le tient : instantané de la bascule chargé à sa date ; bases CRM de Notion gelées et gardées, avec les données des prospects, personnes opposées comprises, hors des purges de l'app
- **Retrait** : script, recette du `Justfile`, `reprise.json`, `releve.md` et dumps supprimés en fin de sub-project, le dépôt n'en gardant que l'historique git

## Acceptance criteria

### Scénario 1 : gel avant l'export
**GIVEN** les bases CRM de Notion et Suivi Entretiens ouvertes
**WHEN** le propriétaire les gèle
**THEN** elles sont verrouillées, leurs automatisations coupées, et aucune fiche n'y change jusqu'à la fin de la reprise
**AND** Entreprises n'accepte plus que la création d'un client
**AND** le compte et la plus récente « Dernière modification » de chaque base, relus après l'export puis avant `--write`, sont ceux d'avant l'export

### Scénario 2 : reprise en dev
**GIVEN** la base de dev recopiée de la production et le JSON relu avec le relevé tranché
**WHEN** le script écrit (`--write`)
**THEN** chaque modèle de l'app compte autant de fiches que le JSON, plus les personnes opposées gardées
**AND** les entités légales, logos et liens des projets d'avant sont présents, les personnes opposées restent réduites, `CrmJobRun` est vide, candidats et conversations sont intacts

### Scénario 3 : personne opposée dans Notion
**GIVEN** une personne opposée dans l'app dont la fiche Notion porte encore son email
**WHEN** le script écrit
**THEN** elle n'est pas recréée et le relevé la compte parmi les exclusions

### Scénario 4 : chargement en production
**GIVEN** la production inchangée depuis sa copie
**WHEN** le dump de dev y est chargé
**THEN** l'admin de production montre les comptes contrôlés en dev, les logos des nouvelles entreprises s'affichent et les projets du site public gardent leur client
**AND** `agent-os` relancé, un job lancé depuis une fiche reprise aboutit

### Scénario 5 : toolkit sans version Notion
**GIVEN** la reprise validée en production
**WHEN** le worktree et la branche `notion` sont retirés
**THEN** `git worktree list` et `git branch -a` du toolkit ne les montrent plus, et `index.yaml` annote les bases CRM gelées

### Scénario 6 : script retiré
**GIVEN** la reprise terminée
**WHEN** le sub-project se clôt
**THEN** `scripts/reprise-notion/` et la recette `reprise-notion` n'existent plus dans le dépôt

## Edge cases

- **Fiche Notion modifiée pendant l'export** : le relevé d'après l'export diffère de celui d'avant, l'export se refait
- **Production modifiée depuis sa copie** : le contrôle échoue, la copie et la reprise en dev se refont
- **Entreprise renommée dans Notion** : son slug ne rapproche plus la fiche ; une fiche rattachée à un projet passe au relevé au lieu d'être supprimée
- **Logo introuvable pour une nouvelle entreprise** : logo vide, listé au relevé, à poser depuis l'admin
- **Personne opposée qui n'est qu'un contact dans Notion** : exclue comme les autres, par sa clé ou par le journal privé (question ouverte du `20`)
- **Nouveau client à créer pendant la reprise** : créé dans Entreprises de Notion, puis repris par l'instantané s'il précède l'export, sinon saisi dans l'admin après le chargement

## Architectural decisions

### Décision : transfert de la reprise

**Options envisagées :**
- **A. Production recopiée en dev, reprise sur cette copie, puis dump vers la production** : ce que garde la production (entités légales, logos, oppositions, liens des projets, candidats, conversations) reste en place, une étape de copie en plus
- **B. Base de dev vide, reprise, puis réapplication des données gardées exportées de la production** : chaque donnée gardée demande son export et sa clé de rapprochement, au risque d'en oublier une
- **C. Écriture directe en production** : la base n'est joignable que du réseau Docker interne et l'image de l'app ne porte pas de script

**Choix : A**

**Rationale :**
- Au `20`, la production n'avait rien que la dev n'ait ; depuis le chargement du 2026-10-14, elle porte seule ce qu'il faut garder
- Les identifiants des entreprises restent ceux de la production, donc les liens des projets et des entités légales sans rapprochement
