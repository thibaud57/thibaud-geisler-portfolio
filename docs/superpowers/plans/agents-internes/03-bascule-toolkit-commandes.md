# Bascule des commandes CRM des skills freelance : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Écrire ou réécrire sur les outils de l'app les sept autres commandes CRM des skills freelance, au contrat des jobs d'agent-os.

**Architecture :** Sur une branche de travail partie de la branche principale (où la PR du `02` est fusionnée), les agents du CRM rendent les champs des entités de l'app, `crm-doc` gagne le candidat du sourcing, les critères et une procédure d'enrichissement partagée, puis chaque commande est réécrite ou créée sur les outils `crm_*` : sourcing qui dépose des candidats, enrichissement, ajout de lead qualifié, requalification, entité légale par l'annuaire public, marquage d'action, revues du jour et de la semaine. Ce que l'app calcule (score, fraîcheur, statut affiché, compteurs, dates de statut) sort du dépôt des skills ; délais et bumps restent dans les guides.

**Tech Stack :** Claude Code (commandes, skills, agents en markdown), outils MCP `crm_*` de l'app, serveur Gmail aux noms du connecteur, `curl` en Bash, API Recherche d'entreprises, `AskUserQuestion`, `gh`.

**Spec :** `docs/superpowers/specs/agents-internes/03-bascule-toolkit-commandes-design.md`

## Global Constraints

- Le travail se fait dans le dépôt des skills freelance ; chemins de ce plan relatifs à sa racine. Ce plan est public : aucun chemin du poste, aucun identifiant Notion, aucun seuil de TJM ni délai chiffré recopié d'un guide (renvoi à la section), aucun nom réel
- Prérequis : PR du `02` fusionnée sur la branche principale ; démonstrations seulement une fois le `01` déployé en production
- Chaque commande se crée ou se modifie par `Skill[command-creator]`, chaque agent par `Skill[agent-creator]`, `crm-doc` et ses guides par `Skill[skill-creator]`, une rule par `Skill[rules-doc]`, le `CLAUDE.md` du dépôt par `Skill[claude-md-doc]`
- Une règle, un endroit : score tiré des points, fraîcheur d'un signal (`freshness`), statut affiché d'un lead (`displayStatus`), refus d'un candidat déjà vu (`already_seen`) ou périmé (`stale_signal`), compteurs de la revue, dates portées par le statut d'une action : lus dans l'app, jamais recalculés. Délais et bumps des séquences, statut effectif d'une requalification, choix d'un palier, intérêt suggéré : dans les guides
- Contrats des jobs (arguments entre guillemets doubles posés par `agent-os`) : `crm-scout [focus]` ; `crm-add-lead "<nom>" "<société>"` (nom vide admis) ; `crm-enrich-company "<id>"` ; `crm-qualify "<id>"` ; `crm-prefill-legal-entity "<id>"` ; `crm-daily-review` ; `crm-weekly-review [JJ/MM/AAAA]`. `crm-mark-action-done` n'est pas un job
- Valeurs de l'app seules : lead `NOUVEAU`, `SUSPECT`, `DISCUSSION`, `HORS_ICP`, `PERDU`, `STAND_BY` (`RDV_PLANIFIE` et `DEAL` lus dans `displayStatus`, jamais écrits) ; action `A_FAIRE`, `FAIT`, `REPONDU`, `CONVERTI`, `REFUSE`, `IGNORE` ; intérêt `HOT`, `WARM`, `COLD` ou vide
- Champs de l'app : candidat `companyName`, `title`, `family` (`OFFRE_MISSION`, `SIGNAL_ENTREPRISE`), `signalType`, `occurredOn`, `relevance` (`HAUTE`, `MOYENNE`, `FAIBLE`), `zone`, `contactName`, `contactJobTitle`, `matchReason`, `sourceUrl`, `status` (`A_TRIER`, `GARDE`, `ECARTE`) ; points du lead `budgetPoints` et `needPoints` (0 à 3), `authorityPoints` et `fitPoints` (0 à 2), `null` = non renseigné ; entité légale `legalEntity` (`name`, `legalForm`, `siret`, `vatNumber`, `rcsCity`, `rcsNumber`, `phone`, `capitalAmount`, `capitalCurrency`, `address` : `street`, `postalCode`, `city`, `country`)
- Proposition d'écriture et questions : format de `crm-doc § Procédures` (`02`) ; un seul `AskUserQuestion` d'en-tête `Proposition`, options `Accepter` puis `Refuser`, correction tapée suivie d'une nouvelle proposition ; questions de 2 à 4 options, une à la fois ; le sourcing dépose ses candidats sans proposition
- Lecture externe par la sortie de l'outil qui la lit, jamais par un fichier relu : aucun `jq` sur un fichier cache
- Essais sur le CRM de l'app en production, fiches d'essai fictives (Jane Doe, Acme, `example.com`) supprimées depuis l'admin, aucune opposition d'essai ; l'entité légale s'essaie sur une entreprise française immatriculée choisie au moment de l'essai, jamais nommée dans un fichier

## Review Focus

- **Argument de job vide ou absent** : `crm-add-lead "" "Acme"` lance la recherche du décideur, `crm-scout` sans focus balaie tout le périmètre, `crm-weekly-review` sans date prend le dernier vendredi échu ; aucune commande ne s'arrête sur un argument vide permis par le contrat (Tasks 4, 5, 10)
- **Refus de l'app pendant le dépôt** : `already_seen` et `stale_signal` comptent le candidat dans le résumé et passent au suivant, sans relance ni arrêt du run (Task 4)
- **Entreprise fermée dans l'annuaire** : un résultat dont `etat_administratif` vaut `F` n'est jamais proposé comme siège ; s'il est le seul, la commande s'arrête et le dit (Task 7)
- **Lead déduit en pipeline mais saisi plus bas** : un lead `SUSPECT` dont `displayStatus` vaut `RDV_PLANIFIE` ou `DEAL` garde son statut à la requalification (Task 6)
- **Plus de dix transitions dans la revue du jour** : propositions successives par paquets de dix, chacune écrite après son Accepter, une correction tapée retirant une transition du paquet en cours (Task 9)

---

### Task 1 : branche de travail et sorties des agents

**Files :**
- Modify : `.claude/agents/crm/lead-finder.md`
- Modify : `.claude/agents/crm/qualifier.md`
- Modify : `.claude/agents/crm/signal-scout.md`

**Interfaces :**
- Produces :
  - `lead-finder` : `candidats[]` aux champs du candidat de l'app (`companyName`, `title`, `family`, `signalType`, `occurredOn`, `relevance`, `zone` ou `null`, `contactName`, `contactJobTitle`, `matchReason`, `sourceUrl`) plus `canal`, `tjm_indique`, `date_precision`, `sources_secondaires` ; `candidats_ecartes: { hors_icp }` ; `note`
  - `qualifier` : `origin`, `budgetPoints`, `needPoints`, `authorityPoints`, `fitPoints`, `statut_suggere`, `interet_suggere`, `scoring_detail` (une clé par champ de points), `red_flags`, `data_incomplete`, `decision`
  - `signal-scout` : `signaux[]` aux champs `signalType`, `occurredOn`, `content`, `sourceUrl`, `date_precision`, `sources_secondaires`

- [ ] **Step 1 : ouvrir la branche de travail**

Run : `git switch main && git pull --ff-only && git switch -c feat/crm-app-commandes`
Expected : `git log --oneline -1` montre le merge de la PR du `02`.

- [ ] **Step 2 : `lead-finder` par `Skill[agent-creator]`**

Sortie (l. 80-110) renommée vers les champs du candidat : `famille` → `family`, `type` → `signalType` (`offre_poste` → `OFFRE_POSTE`, `levee` → `LEVEE`, `expansion_equipe` → `EXPANSION`, `nouveau_produit` → `NOUVEAU_PRODUIT`), `societe` → `companyName`, `intitule` → `title`, `date` → `occurredOn`, `pertinence` → `relevance`, `zone` → valeur de `Zone` la plus précise ou `null`, `contact` → `contactName`, `poste_contact` → `contactJobTitle`, `raison_match` → `matchReason`, `url` → `sourceUrl`. Sortent : `fraicheur`, `candidats_ecartes.perime`, la lecture de la matrice de décote (l. 35), l'étape de décote et l'écart des périmés (l. 58, 60), l'auto-vérification de fraîcheur (l. 74-75), `§ Décote temporelle` (l. 140-143), la règle « Périmé écarté » (l. 148). Le tri devient `relevance` puis `occurredOn` décroissante (l. 67). Gardés : filtre ICP et `hors_icp`, date toujours posée (1er du mois ou de l'année quand le jour manque), déduplication.

- [ ] **Step 3 : `qualifier` par `Skill[agent-creator]`**

Sortie (l. 70-163) : `score` remplacé par les quatre champs de points, dans la borne de chaque pilier, `null` quand le pilier n'est pas évaluable ; correspondance Outbound : Capacité à payer → `budgetPoints`, Force du signal → `needPoints`, Accessibilité du décideur → `authorityPoints`, Angle différenciant → `fitPoints` ; Inbound : Budget, Besoin, Autorité ou relation, Fit technique et sectoriel dans le même ordre. Red flag : `statut_suggere: HORS_ICP`, quatre points `null`. `statut_suggere` et `interet_suggere` tirés de la somme des points renseignés (formule de l'app, sans plafond) par `qualification.md § Mapping score → Intérêt → Statut suggéré`. La décote d'un signal lit son `freshness` (`A_CONFIRMER` un cran de moins, `PERIME` 0).

- [ ] **Step 4 : `signal-scout` par `Skill[agent-creator]`**

Sortie (l. 76-95) : `type` → `signalType` (types d'entreprise de l'app), `date` → `occurredOn`, `description` → `content`, `url` → `sourceUrl` ; sortent `fraicheur`, `source`, `signaux_perimes_exclus`, la matrice et `§ Décote temporelle` (l. 59, 68, 111-120, 135 pour la fraîcheur). Le dédoublonnage reste contre `company.signals` (même source, ou même type et même date).

- [ ] **Step 5 : vérifier**

Run : `grep -n -i "fraicheur\|décote\|perime\|\"score\"\|famille\|societe\|intitule" .claude/agents/crm/*.md`
Expected : aucune ligne.

Run : `grep -c "budgetPoints\|companyName\|signalType" .claude/agents/crm/qualifier.md .claude/agents/crm/lead-finder.md .claude/agents/crm/signal-scout.md`
Expected : un nombre supérieur à 0 pour chacun.

- [ ] **Step 6 : commit**

```bash
git add .claude/agents/crm
git commit -m "feat(crm): sorties des agents aux champs de l'app"
```

---

### Task 2 : `crm-doc` et guides

**Files :**
- Modify : `.claude/skills/crm-doc/SKILL.md`
- Modify : `.claude/skills/crm-doc/references/qualification.md`
- Modify : `.claude/skills/crm-doc/references/strategie-canaux.md`

**Interfaces :**
- Consumes : `crm-doc § Entités`, `§ Procédures`, `§ Détails`, `§ Règles` (`02`)
- Produces : `crm-doc § Enrichissement d'une entreprise` (procédure partagée par `crm-enrich-company` et `crm-add-lead`), `crm-doc § Procédures d'un job`

- [ ] **Step 1 : `SKILL.md` par `Skill[skill-creator]`**

- `§ Entités` : ligne candidat du sourcing → `sourcing-candidate` (statuts `A_TRIER`, `GARDE`, `ECARTE`, contact effacé au tri, refus `already_seen` et `stale_signal`) ; ligne critères de qualification → quatre champs de points du lead, score calculé par l'app ; faits déduits lus : `displayStatus` d'un lead, `freshness` d'un signal
- `§ Procédures d'un job` (nouvelle) : arguments du contrat (Global Constraints) ; questions et propositions relayées au fil de l'admin et à Telegram, aucune réponse attendue hors d'une question ; homonymes en une question d'au plus trois candidats plus une option de sortie ; un sourcing dépose sans proposition
- `§ Enrichissement d'une entreprise` (nouvelle, reprise de la Phase 1.3 de l'ajout de lead Notion, l. 52-59) : recherche web selon la rule `sourcing-stack` (description, site, secteurs, taille, zones, sections À propos, Chiffres clés et Activités), signaux par `signal-scout` dédoublonnés contre `company.signals`, logo par `crm_fetch_company_logo` quand un site est connu ; seuls les champs et sections vides s'écrivent, une valeur saisie qui diffère est signalée dans le résumé

- [ ] **Step 2 : `qualification.md` par `Skill[skill-creator]`**

`§ Force du signal` (l. 97) : « matrice dans `strategie-canaux.md` » devient la fraîcheur rendue par l'app (`freshness`). Nouvelle ligne en tête de `§ Mapping score → Intérêt → Statut suggéré` : l'agent choisit un palier par pilier, l'app en tire le score ; le mapping lit ce score. `§ Étapes systématiques` (l. 224-233) : l'étape CRM écrit les points, jamais un score.

- [ ] **Step 3 : `strategie-canaux.md` par `Skill[skill-creator]`**

`### ⏱️ Décote temporelle des signaux` (l. 99-107) sort ; une ligne la remplace dans `§ Sources de veille pour signaux outbound` : la fraîcheur d'un signal est calculée par l'app et rendue sur chaque signal par ses outils.

- [ ] **Step 4 : vérifier**

Run : `grep -rn -i "décote\|Fresh |À confirmer |<3 mois" .claude/skills/crm-doc`
Expected : aucune ligne.

Run : `grep -n "Enrichissement d'une entreprise\|Procédures d'un job\|sourcing-candidate" .claude/skills/crm-doc/SKILL.md`
Expected : trois correspondances au moins.

- [ ] **Step 5 : commit**

```bash
git add .claude/skills/crm-doc
git commit -m "feat(crm): crm-doc, candidat du sourcing, critères et enrichissement partagé"
```

---

### Task 3 : `crm-enrich-company`

**Files :**
- Create : `.claude/commands/crm-enrich-company.md`

**Interfaces :**
- Consumes : `crm-doc § Enrichissement d'une entreprise`, `§ Procédures`, `§ Procédures d'un job` ; sortie de `signal-scout` (Task 1)
- Produces : `/crm-enrich-company "<id>"`, contrat du job `enrich_company`

- [ ] **Step 1 : créer la commande par `Skill[command-creator]`**

Frontmatter : `argument-hint: "<id de l'entreprise>"`, `model: sonnet`, `allowed-tools` : outils web de la rule `sourcing-stack`, `crm_fetch`, `crm_update`, `crm_create`, `crm_fetch_company_logo`, `Agent`. Phases :
- **0** : charger `crm-doc` ; `crm_fetch` de `$1` (identifiant inconnu → arrêt avec le message de l'outil ; sur le poste, un `$1` qui n'est pas un identifiant se cherche par `crm_search`, au plus trois entreprises plus « Annuler »)
- **1** : `§ Enrichissement d'une entreprise`
- **2** : brouillon des sections dans le fil, puis une proposition : champs à remplir, sections, signaux, logo ; valeurs divergentes listées hors proposition
- **3** : écritures après Accepter : `crm_update` des champs, `crm_update` par section (`detailsSection`), `crm_create` de chaque signal (`companyId`), `crm_fetch_company_logo` si `websiteUrl` ; récapitulatif écrit et non écrit

- [ ] **Step 2 : vérifier**

Run : `grep -n -i "notion\|fraicheur\|DS_" .claude/commands/crm-enrich-company.md`
Expected : aucune ligne.

- [ ] **Step 3 : commit**

```bash
git add .claude/commands/crm-enrich-company.md
git commit -m "feat(crm): crm-enrich-company sur une entreprise existante"
```

---

### Task 4 : `crm-scout`

**Files :**
- Modify : `.claude/commands/crm-scout.md`

**Interfaces :**
- Consumes : sortie de `lead-finder` (Task 1) ; `crm-doc § Procédures d'un job`
- Produces : `/crm-scout [focus]`, contrat du job `source_leads` ; candidats `A_TRIER` dans l'app

- [ ] **Step 1 : réécrire la commande par `Skill[command-creator]`**

Frontmatter : `description` (dépose dans l'app les candidats du sourcing), `argument-hint: "[focus]"`, `allowed-tools` : `mcp__claude_ai_Gmail` (outils `search_threads`, `get_thread`, `unlabel_thread`), `crm_search`, `crm_create`, `Agent` ; `Bash(jq *)` et les outils Notion sortent. Changements :
- **Input** : `$1` focus facultatif ; absent, balayage de tout le périmètre (les deux familles, France et Luxembourg)
- `## Constantes` (l. 18-23) : seuls les deux libellés Gmail restent
- **Phase 1** : `get_thread` en texte brut (`messageFormat` qui rend le corps en clair) ; le texte se lit dans la sortie de l'outil, jamais dans un fichier ; `§ Récupération Gmail` (l. 138-143) réécrite sans fichier cache ni `jq`. Gmail indisponible : la commande continue sur le web seul et le dit dans le résumé, sans question
- **Phase 3** (dédoublonnage, l. 64-79) : `crm_search` du contact (`entities: ["lead"]`) quand il est nommé ; un lead dont la société correspond écarte le candidat (compté « déjà en pipeline ») ; plus de recherche d'entreprise
- **Phases 4 à 6** remplacées : chaque candidat restant devient un `crm_create` de l'entité `sourcing-candidate`, champs de la sortie de `lead-finder` ; `tjm_indique` rejoint `matchReason` ; un candidat sans `sourceUrl` est écarté et compté ; `already_seen` et `stale_signal` sont comptés et la boucle continue
- **Marquage** (l. 145-150) : après le dépôt de tous les candidats, `unlabel_thread` (`UNREAD`) sur les fils lus ; jamais avant
- **Résumé** : déposés, déjà vus, périmés, déjà en pipeline, sans source, hors ICP (`candidats_ecartes.hors_icp`), sources skippées (`note`)
- sortent : sélection par `AskUserQuestion` (Phase 5), commandes `/crm-add-lead` affichées (Phase 6.1), renvoi à `/crm-outreach` (l. 119, 165-169, 175)

- [ ] **Step 2 : vérifier**

Run : `grep -n -i "notion\|jq\|DS_\|crm-outreach\|fraicheur\|AskUserQuestion" .claude/commands/crm-scout.md`
Expected : aucune ligne.

Run : `grep -c "sourcing-candidate\|already_seen\|stale_signal" .claude/commands/crm-scout.md`
Expected : un nombre supérieur à 0.

- [ ] **Step 3 : commit**

```bash
git add .claude/commands/crm-scout.md
git commit -m "feat(crm): crm-scout dépose les candidats dans l'app"
```

---

### Task 5 : `crm-add-lead` complétée

**Files :**
- Modify : `.claude/commands/crm-add-lead.md`

**Interfaces :**
- Consumes : version du `02` ; sortie de `qualifier` (Task 1) ; `crm-doc § Enrichissement d'une entreprise`
- Produces : `/crm-add-lead "<nom>" "<société>"` qui écrit les points et applique les défauts de l'outreach

- [ ] **Step 1 : compléter la commande par `Skill[command-creator]`**

- **Candidat gardé** (nouvelle étape avant la société) : `crm_search` de `$2` (`entities: ["sourcing-candidate"]`), `crm_fetch` des candidats trouvés, le plus récent au statut `GARDE` retenu ; il fournit `origin: OUTBOUND`, la zone et le signal (`signalType`, `occurredOn`, `title` en contenu, `sourceUrl`) ; le signal n'est pas recréé si l'entreprise en porte un de même source, ou de même type et même date ; le candidat n'est pas modifié
- **Entreprise en création** : `crm-doc § Enrichissement d'une entreprise` au lieu de la recherche web propre à la commande
- **Origine** : demandée seulement sans candidat gardé
- **Défauts de l'outreach retiré** (repris de `crm-outreach.md`, l. 151-179), proposés sans question : `channel: LINKEDIN`, `metAt` du jour, et, quand `statut_suggere` vaut `SUSPECT`, une action `CONNEXION_LINKEDIN` `A_FAIRE` du jour, sans message ; email et téléphone omis
- **Qualification** (reprise de la Phase 3.4 de l'originale Notion, l. 93-103, sans sa question d'ouverture) : `qualifier` sur la fiche en construction ; ses points, `statut_suggere` et `interet_suggere` entrent dans la même proposition que le lead et partent dans le `crm_create` du lead ; red flag : `HORS_ICP` sans points, sans action liée
- **Proposition** : ajoute le détail par pilier (palier et points), le score attendu (somme) et les red flags

- [ ] **Step 2 : vérifier**

Run : `grep -c "budgetPoints\|GARDE\|CONNEXION_LINKEDIN\|LINKEDIN" .claude/commands/crm-add-lead.md`
Expected : un nombre supérieur à 0.

Run : `grep -n -i "notion\|\"score\"\|Qualifier ce Lead maintenant" .claude/commands/crm-add-lead.md`
Expected : aucune ligne.

- [ ] **Step 3 : commit**

```bash
git add .claude/commands/crm-add-lead.md
git commit -m "feat(crm): crm-add-lead qualifie et reprend les défauts de l'outreach"
```

---

### Task 6 : `crm-qualify`

**Files :**
- Modify : `.claude/commands/crm-qualify.md`

**Interfaces :**
- Consumes : sorties de `qualifier` et `signal-scout` (Task 1) ; `displayStatus`, `freshness` des outils (`01`)
- Produces : `/crm-qualify "<id>"`, contrat du job `qualify_lead`

- [ ] **Step 1 : réécrire la commande par `Skill[command-creator]`**

Frontmatter : `argument-hint: "<id du lead>"`, `allowed-tools` : `crm_search`, `crm_fetch`, `crm_update`, `crm_create`, `Agent`. Phases :
- **1** : `crm_fetch` du lead (identifiant inconnu → arrêt ; sur le poste, un nom se cherche par `crm_search`, au plus trois leads plus « Annuler ») ; fiche réduite d'une personne opposée → arrêt sans proposition ; `crm_fetch` de son entreprise. Le garde-fou de statut figé (l. 40) se lit sur `displayStatus` (`DEAL`) et `status` (`PERDU`)
- **2** : la vérification d'origine (l. 44) sort, l'origine étant requise par l'app ; lead outbound sans aucun signal `RECENT` sur son entreprise → `signal-scout`, signaux nouveaux écrits dans la même proposition ; le pré-contrôle des données (l. 50-56) lit les sections Contexte et Hypothèse / Angle
- **3** : `qualifier` sur `lead` et `company` ; `statut_effectif` par `§ Préservation Statut pipeline` (l. 162-171) réécrite en valeurs de l'app, avec une ligne pour le cas déduit : un lead saisi `NOUVEAU`, `SUSPECT` ou `STAND_BY` dont `displayStatus` vaut `RDV_PLANIFIE` ou `DEAL` garde son statut, seuls ses points, son intérêt et sa section Contexte changent
- **4** : une proposition : quatre points (palier et points par pilier), score attendu (somme), intérêt (correction tapée pour le changer, l'« Override Intérêt » sort), statut effectif, section Contexte réécrite selon `§ Side effects` ; après Accepter : `crm_update` des points, de l'intérêt et du statut, `crm_update` de la section Contexte, `crm_create` des signaux ; `crm_fetch` relit le score pour le résumé
- `§ Side effects body Lead` (l. 116-129) : la colonne du jalon Timeline sort (l'app déduit la timeline), les déclencheurs de réécriture du Contexte restent, l'écart de score se mesure entre `score` lu avant et la somme proposée

- [ ] **Step 2 : vérifier**

Run : `grep -n -i "notion\|timeline\|Override Intérêt\|DS_\|matrice" .claude/commands/crm-qualify.md`
Expected : aucune ligne.

Run : `grep -c "displayStatus\|budgetPoints\|freshness" .claude/commands/crm-qualify.md`
Expected : un nombre supérieur à 0.

Run : `grep -n "RDV_PLANIFIE" .claude/commands/crm-qualify.md`
Expected : la ligne du cas déduit figure dans `§ Préservation Statut pipeline`.

- [ ] **Step 3 : commit**

```bash
git add .claude/commands/crm-qualify.md
git commit -m "feat(crm): crm-qualify écrit les points par pilier"
```

---

### Task 7 : `crm-prefill-legal-entity`

**Files :**
- Create : `.claude/commands/crm-prefill-legal-entity.md`

**Interfaces :**
- Consumes : `crm_update` avec `legalEntity` (`01`) ; `crm-doc § Procédures d'un job`
- Produces : `/crm-prefill-legal-entity "<id>"`, contrat du job `prefill_legal_entity`

- [ ] **Step 1 : créer la commande par `Skill[command-creator]`**

Frontmatter : `argument-hint: "<id de l'entreprise>"`, `allowed-tools` : `crm_fetch`, `crm_search`, `crm_update`, `Bash(curl *)`, outils web de la rule `sourcing-stack`. Phases :
- **0** : `crm_fetch` de `$1` (identifiant inconnu → arrêt avec le message de l'outil ; sur le poste, un `$1` qui n'est pas un identifiant se cherche par `crm_search`, au plus trois entreprises plus « Annuler ») ; type `MA_SOCIETE` → arrêt sans proposition (« l'entité légale de ta société se modifie dans l'admin ») ; entité légale déjà renseignée → la proposition ne porte que les champs vides
- **1 France** (pays du site, zones de l'entreprise ou question « France ou autre pays ») :
  - `curl -s -w '\n%{http_code}' "https://recherche-entreprises.api.gouv.fr/search?q=<nom encodé>&per_page=5"` (ajouter `&code_postal=` quand une ville est connue) ; dernière ligne = code HTTP ; `429` → arrêt sans écriture, « relance plus tard »
  - résultats dont `etat_administratif` vaut `F` écartés ; plusieurs restants → une question d'au plus trois établissements (raison sociale, ville du siège) plus « Aucun », qui arrête
  - correspondances : `nom_raison_sociale` → `name` ; `siege.siret` → `siret` ; siège (`numero_voie`, `type_voie`, `libelle_voie`, `code_postal`, `libelle_commune`) → `address`, `country: FR` ; `nature_juridique` → `legalForm` par la table ci-dessous ; `vatNumber` = `FR` + clé + SIREN, clé = (12 + 3 × (SIREN mod 97)) mod 97 sur deux chiffres
  - mentions légales du site, quand il existe : `capitalAmount`, `capitalCurrency`, `rcsCity` ; vides sinon
- **1 autre pays** : mentions légales du site seules (raison sociale, forme, identifiants, siège complet) ; sans raison sociale ni siège complet, arrêt qui dit pourquoi
- **2** : une proposition « Écrire l'entité légale de <société> ? », une ligne par champ ; après Accepter, `crm_update` avec `fields.legalEntity`

Table des catégories juridiques de l'INSEE (niveau III) vers `LegalForm` ; un code absent laisse `legalForm` vide :

| Code | `LegalForm` |
|---|---|
| `1000` | `ENTREPRENEUR_INDIVIDUEL` |
| `5498` | `EURL` |
| autres `54xx` | `SARL` |
| `5710` | `SAS` |
| `5720` | `SASU` |
| `55xx`, `56xx` | `SA` |
| `52xx` | `SNC` |
| `654x` | `SCI` |
| `92xx` | `ASSOCIATION` |

- [ ] **Step 2 : vérifier la table contre la nomenclature publique**

Lire la nomenclature des catégories juridiques publiée par l'INSEE ; Expected : chaque code de la table y porte la forme indiquée, sinon corriger la table avant le commit.

- [ ] **Step 3 : vérifier**

Run : `grep -c "recherche-entreprises.api.gouv.fr\|etat_administratif\|MA_SOCIETE\|429" .claude/commands/crm-prefill-legal-entity.md`
Expected : un nombre supérieur à 0.

- [ ] **Step 4 : commit**

```bash
git add .claude/commands/crm-prefill-legal-entity.md
git commit -m "feat(crm): crm-prefill-legal-entity par l'annuaire public"
```

---

### Task 8 : `crm-mark-action-done`

**Files :**
- Modify : `.claude/commands/crm-mark-action-done.md`

**Interfaces :**
- Consumes : `sequences.md § Statut Action par canal`, `§ Bump Statut Lead par canal`, `§ Stand-by & Perdu` (Task 3 du `02`)
- Produces : `/crm-mark-action-done "<lead ou titre de l'action>"`, sur le poste et pour l'assistant

- [ ] **Step 1 : réécrire la commande par `Skill[command-creator]`**

Frontmatter : `argument-hint: "<lead ou titre de l'action>"`, `allowed-tools` : `crm_search`, `crm_fetch`, `crm_query`, `crm_update`. Changements :
- **Phase 1** : `crm_search` sur `prospecting-action` et `lead` ; un lead → `crm_query` de ses actions (`filters.personId`) aux statuts `A_FAIRE` puis `FAIT`, au plus trois proposées plus « Annuler » ; `MODE` tiré du statut ; garde-fou de statut figé sur `status` (`PERDU`, `HORS_ICP`) et `displayStatus` (`DEAL`)
- **Phase 2** : statuts proposés limités à ceux que le canal permet (l'app refuse les autres) ; date d'envoi réelle : l'app pose l'heure de l'envoi en quittant `A_FAIRE`, un antidatage envoie `occurredAt` dans le même `crm_update` ; date de réponse demandée (Aujourd'hui en premier) et envoyée en `respondedAt` hors `CALL` ; verbatim dans `message`, résumé de la réponse dans `reply`
- **Phase 3** : bump par `sequences.md § Bump Statut Lead par canal` ; `§ Parcage à l'acceptation` gardé ; le jalon Timeline sort (l. 74-79, `§ Format Timeline` l. 155-159) ; `§ Maj Contexte` (l. 161-175) en valeurs de l'app
- **Phases 4 et 5** : une proposition (action, bump, Contexte) ; après Accepter, `crm_update` de l'action, puis du lead (statut, puis section Contexte)

- [ ] **Step 2 : vérifier**

Run : `grep -n -i "notion\|timeline\|DS_\|📋\|✅\|💬" .claude/commands/crm-mark-action-done.md`
Expected : aucune ligne.

- [ ] **Step 3 : commit**

```bash
git add .claude/commands/crm-mark-action-done.md
git commit -m "feat(crm): crm-mark-action-done sur les outils de l'app"
```

---

### Task 9 : `crm-daily-review`

**Files :**
- Modify : `.claude/commands/crm-daily-review.md`

**Interfaces :**
- Consumes : `displayStatus` (`01`) ; `sequences.md` et `qualification.md` (sections citées par l'actuelle commande)
- Produces : `/crm-daily-review`, contrat du job `daily_review`

- [ ] **Step 1 : réécrire la commande par `Skill[command-creator]`**

`allowed-tools` : `crm_query`, `crm_fetch`, `crm_update`. Changements :
- **Phase 1** : chaque requête Notion (l. 34-48) devient un `crm_query` : actions par `status`, `channel` (un canal par requête, plusieurs requêtes pour DM, email et SMS) et `occurredAt` (intervalle `to` = seuil) ; leads `NOUVEAU` et `STAND_BY` par `status`, la date de rencontre et le score filtrés dans la commande ; pagination par `offset` jusqu'à `total`
- **Phase 2** : chaque lead concerné relu par `crm_fetch` : `displayStatus` `DEAL` ou `RDV_PLANIFIE` → sauté (l. 59-61) ; position dans la séquence par un `crm_query` des actions du lead (`filters.personId`), sans plafond ; seuils lus dans les sections que cite l'actuelle `§ Décision transition`, jamais écrits dans la commande
- **Phase 4** : le choix du mode (l. 119-130) sort ; les transitions automatiques passent en propositions par paquets de dix (statut du lead, action passée `IGNORE`, ordre lead puis action de `§ Application transition auto`) ; Refuser n'écrit rien, une correction tapée retire une transition ; suggestions listées avec `/crm-add-action`, `/crm-qualify "<id>"` ou `/crm-mark-action-done`
- `§ Validation AVANT écriture` en propositions ; « supprimer côté Notion » (l. 205) devient « le propriétaire la supprime dans l'admin »

- [ ] **Step 2 : vérifier**

Run : `grep -n -i "notion\|DS_\|Lecture seule\|Apply auto" .claude/commands/crm-daily-review.md`
Expected : aucune ligne.

Run : `grep -c "displayStatus\|paquets de dix" .claude/commands/crm-daily-review.md`
Expected : un nombre supérieur à 0.

- [ ] **Step 3 : commit**

```bash
git add .claude/commands/crm-daily-review.md
git commit -m "feat(crm): crm-daily-review sur les outils de l'app"
```

---

### Task 10 : `crm-weekly-review` promue

**Files :**
- Modify : `.claude/commands/crm-weekly-review.md` (contenu de `crm-weekly-review-app.md`, rattrapé)

**Interfaces :**
- Consumes : `kpis-hebdo.md § Limites connues` (`02`)
- Produces : `/crm-weekly-review [JJ/MM/AAAA]`, contrat du job `weekly_review`

- [ ] **Step 1 : écrire la commande par `Skill[command-creator]` depuis la copie de test**

- retirer le TODO (l. 8), `## Copie de test`, la table de correspondance (l. 18-41), `## Prérequis` (l. 42-45), `### Omis dans la copie` (l. 177-184)
- **Phase 2.2** : « Rappeler les approximations » devient un renvoi à `kpis-hebdo.md § Limites connues`
- **Phase 5.3** (correction des compteurs) sort : les huit compteurs se calculent à la création et ne se corrigent pas ; **Phase 5.4** (ajuster le statut) reste
- **Phase 4** : « OK, Modifier ou Annuler » devient une proposition (`closingFriday`, statut, motivation, bilan, blocages, plan, notes)
- `$1` absent : dernier vendredi échu ; cadence (l. 165-169) gardée ; semaine déjà revue refusée par l'app : la commande le dit et s'arrête

- [ ] **Step 2 : vérifier**

Run : `grep -n -i "notion\|Override\|Approximations\|\[Test app\]\|localhost" .claude/commands/crm-weekly-review.md`
Expected : aucune ligne.

- [ ] **Step 3 : commit**

```bash
git add .claude/commands/crm-weekly-review.md
git commit -m "feat(crm): crm-weekly-review sur les compteurs de l'app"
```

---

### Task 11 : retraits, rule et `CLAUDE.md`

**Files :**
- Delete : `.claude/commands/crm-outreach.md`, `.claude/commands/crm-promote-to-contact.md`, `.claude/commands/crm-weekly-review-app.md`
- Modify : `.claude/rules/sourcing-stack.md`
- Modify : `.claude/CLAUDE.md`

**Interfaces :**
- Consumes : noms des commandes des Tasks 3 à 10

- [ ] **Step 1 : supprimer les trois commandes**

Run : `git rm .claude/commands/crm-outreach.md .claude/commands/crm-promote-to-contact.md .claude/commands/crm-weekly-review-app.md`
Expected : trois fichiers supprimés.

- [ ] **Step 2 : rule par `Skill[rules-doc]`**

`paths:` de `sourcing-stack.md` (l. 2-11) gagne `.claude/commands/crm-enrich-company.md` et `.claude/commands/crm-prefill-legal-entity.md`.

- [ ] **Step 3 : `CLAUDE.md` par `Skill[claude-md-doc]`**

`### CRM & Prospection` (l. 220-236) : `/crm-scout` dépose les candidats dans l'app ; `/crm-enrich-company` et `/crm-prefill-legal-entity` ajoutés ; `/crm-add-lead` avec qualification par points et défauts de l'outreach ; `/crm-qualify` par points ; `/crm-mark-action-done`, `/crm-daily-review`, `/crm-weekly-review` sur l'app ; lignes `/crm-outreach` et `/crm-promote-to-contact` retirées (un contact s'ajoute à un lead par l'assistant ou l'admin) ; agents décrits par leurs sorties de la Task 1.

- [ ] **Step 4 : vérifier**

Run : `grep -rn -i "crm-outreach\|crm-promote-to-contact\|crm-weekly-review-app" .claude`
Expected : aucune ligne.

Run : `grep -rln -i "notion-\|notion_query\|DS_LEADS\|DS_ENTREPRISES\|DS_ACTIONS\|DS_REVIEWS" .claude/commands/crm-*.md .claude/agents/crm .claude/skills/crm-doc`
Expected : aucun fichier.

- [ ] **Step 5 : commit**

```bash
git add -A .claude
git commit -m "feat(crm): outreach, promotion et copie de revue retirées"
```

---

### Task 12 : démonstrations, nettoyage et PR

**Files :** aucun

**Interfaces :**
- Consumes : tout ce qui précède ; le `01` déployé en production

- [ ] **Step 1 : vérifier le déploiement du `01`**

Dans une session neuve du dossier principal : `crm_create` d'un candidat dont `occurredOn` a sept mois et `signalType: OFFRE_POSTE`. Expected : refus `stale_signal`. Sinon STOP : attendre le déploiement.

- [ ] **Step 2 : scénario 1 (sourcing)**

`/crm-scout`. Expected : candidats déposés, relus par `crm_query` (`entity: "sourcing-candidate"`, `filters.status: A_TRIER`) ; fils marqués lus. Second `/crm-scout` : aucun doublon, le résumé compte des « déjà vus ». Les candidats réels restent pour le tri du `06`.

- [ ] **Step 3 : scénarios 2 et 3 (enrichissement, ajout d'un lead gardé)**

Créer depuis l'admin l'entreprise Acme (site `https://acme.example.com`), un candidat d'essai Acme par `crm_create` passé `GARDE` par `crm_update`. `/crm-enrich-company "<id d'Acme>"`, accepter. Expected : champs, sections et signaux écrits, divergences signalées. `/crm-add-lead "Jane Doe" "Acme"`. Expected : proposition avec `OUTBOUND` sans question d'origine, signal du candidat non recréé s'il existe déjà, `LINKEDIN`, points par pilier, connexion LinkedIn `A_FAIRE` si `SUSPECT`.

- [ ] **Step 4 : scénario 4 (qualification)**

Passer Jane Doe en `DISCUSSION` depuis l'admin, puis `/crm-qualify "<id de Jane Doe>"`, accepter. Expected : points écrits, score relu, statut `DISCUSSION` inchangé.

- [ ] **Step 5 : scénario 5 (entité légale)**

Créer depuis l'admin une entreprise française immatriculée choisie au moment de l'essai ; `/crm-prefill-legal-entity "<id>"`, accepter. Expected : raison sociale, forme, SIRET, TVA, siège écrits. `/crm-prefill-legal-entity "<id de la société du propriétaire>"`. Expected : arrêt sans proposition.

- [ ] **Step 6 : scénarios 6 à 8 (revues, action marquée)**

Sur Jane Doe, un DM `FAIT` antidaté au-delà du délai de relance de `sequences.md`. `/crm-daily-review`. Expected : la relance figure en suggestion, un lead à opportunité acceptée est sauté ; Refuser n'écrit rien. `/crm-mark-action-done "Jane Doe"`, réponse reçue hier. Expected : DM `REPONDU`, `respondedAt` d'hier. `/crm-weekly-review` sur une semaine close sans revue, accepter. Expected : revue créée, huit compteurs calculés par l'app.

- [ ] **Step 7 : scénario 9 (plus rien de Notion)**

Run : `grep -rln -E "notion-(search|fetch|create|update|query)|notion_query|collection://|data_source_id" .claude/commands/crm-*.md .claude/agents/crm .claude/skills/crm-doc` (outils et identifiants Notion ; les liens vers des pages Notion hors CRM restent)
Expected : aucun fichier ; `ls .claude/commands` ne montre ni `crm-outreach.md`, ni `crm-promote-to-contact.md`, ni `crm-weekly-review-app.md`.

- [ ] **Step 8 : supprimer les fiches d'essai depuis l'admin**

Revue de la semaine d'essai, actions, lead Jane Doe, entreprise Acme, entreprise de l'essai d'entité légale. Le candidat d'essai Acme reste `GARDE` jusqu'à sa purge. Expected : `crm_search` sur « Acme » et « Jane Doe » ne rend aucun lead ni entreprise.

- [ ] **Step 9 : PR du dépôt des skills**

Run : `git push -u origin feat/crm-app-commandes && gh pr create --base main --title "feat(crm): commandes du CRM sur les outils de l'app" --body "<résumé des Tasks 1 à 11, scénarios joués>"`
Expected : PR ouverte vers `main` ; le merge revient au propriétaire.
