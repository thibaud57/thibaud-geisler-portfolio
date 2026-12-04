---
feature: "Feature 4 : Agents internes"
subproject: "recette-bout-en-bout"
goal: "Valider toute la chaîne, du poste et de l'admin jusqu'aux écritures dans l'app, par une campagne de scénarios jouée en local puis en production."
status: "draft"
complexity: "L"
tdd_scope: "none"
execution: "inline"
model: "opus"
effort: "high"
depends_on: ["06-jobs-ecrans-design.md", "07-assistant-interne-design.md"]
date: "2026-11-27"
---

# Recette de bout en bout des agents internes

## Scope

Joue la campagne de la feature en deux passes : en local, tous les scénarios des sub-projects `01` à `07` et les garde-fous, cas forcés compris (quota, run expiré, job échoué, `agent-os` coupé, personne en opposition) ; en production, les parcours sans cas forcé, la réponse sur Telegram et la clé limitée au domaine `crm`. Étend la recette `/verify` des garde-fous des outils, corrige les anomalies trouvées et consigne les résultats de la campagne dans la checklist de bascule (§ Bascule). Exclut la reprise de Notion et le gel (`09`), le trombone et le repli de la dictée tant que leurs tâches conditionnelles ne sont pas livrées.

### État livré

À la fin de ce sub-project, on peut : lire la checklist de bascule cochée avec les résultats d'une campagne où chaque scénario des deux passes est passé ou corrigé puis rejoué, et `just verify-all` vert avec les garde-fous des outils.

## Dependencies

- `06-jobs-ecrans-design.md` (statut: draft) : jobs des écrans et vue Sourcing ; porte avec lui les `01`, `03` et `05`
- `07-assistant-interne-design.md` (statut: draft) : assistant et page Conversations ; porte avec lui le `04`

Hors de ce dépôt :
- **Toolkit** : PR des `02` et `03` fusionnées sur la branche principale, qu'`agent-os` sert à ses workers
- **Pile locale d'`agent-os`** : procédure d'`agent-os` pour lancer en local son api et ses workers reliés à une app externe (`APP_MCP_URL`, `APP_MCP_API_KEY`), sa recette visant un faux MCP ; elle doit permettre d'arrêter l'api ou un worker seul et de poser `QUOTA_GUARD_THRESHOLDS` au redémarrage. Sans elle, la passe locale ne se joue pas
- **Bot Telegram** : la passe locale reprend le bot de production selon la procédure d'`agent-os` (production d'`agent-os` arrêtée pendant la passe, relancée après)
- **Issues des questions et des accords** : les événements `answer` et `decision` d'`agent-os` (dernière tâche du `05`) ; sans eux, la réponse sur Telegram se joue mais son issue ne se relit pas dans le fil

## Files touched

- **À modifier** : `.claude/skills/verify/SKILL.md` (flux de la campagne, tables écrites, prérequis d'une passe avec `agent-os`)
- **À modifier** : `.claude/skills/verify/scripts/opposition.mjs` (garde des outils sur une personne opposée)
- **À modifier** : `.claude/skills/verify/scripts/agents-crm.mjs` (entité légale refusée sur la société du propriétaire)
- **À modifier** : `docs/superpowers/specs/agents-internes/08-recette-bout-en-bout-design.md` (§ Bascule : résultats de la campagne)
- **À modifier** : fichiers des anomalies corrigées

## Architecture approach

- **Campagne** : l'union des scénarios des specs `01` à `07` et des étapes « Run réel » de leurs plans, rejoués bout à bout avec les écritures relues dans l'admin, plus les garde-fous ; chaque scénario cité par son spec et son numéro, jamais recopié
  - poste : les neuf commandes (specs `02` et `03`) sans appel Notion
  - jobs : sourcing puis deux candidats gardés, ajout de lead avec et sans nom, enrichissement, pré-remplissage, qualification, revues (specs `05` et `06`)
  - assistant : ajout en conversation, correction d'une proposition, action journalisée, tour arrêté, conversation reprise (spec `07`)
  - garde-fous : personne en opposition, société du propriétaire, réponse sur Telegram puis dans l'admin, run arrêté, job échoué, run expiré, quota atteint, `agent-os` coupé, clé limitée au domaine `crm`
- **Passe locale** : app par `just dev` sur la base de dev, `agent-os` par sa pile locale, `APP_MCP_URL` vers l'app locale et une clé du seul domaine `crm` créée sur l'app locale ; toute la campagne, et seuls endroits des cas forcés :
  - personne en opposition : une fiche d'opposition ne se retire qu'en SQL avant ses 3 ans de conservation, et la reprise du `09` garde les oppositions
  - quota : seuil bas dans `QUOTA_GUARD_THRESHOLDS` d'`agent-os`, après un premier run réel qui pose un relevé de quota valide ; attendu : 429 `quota_guard` au lancement, toast avec l'heure de reprise
  - run expiré : un `CrmJobRun` et un `AssistantTurn` semés avec un identifiant de run inconnu d'`agent-os` (404 `run_not_found`, identique à un run purgé) ; expiration des conversations par des dates semées
  - job échoué : worker contenu arrêté en plein run ; attendu : `Marker` d'échec avec le texte de sa raison, le bouton dépose un nouveau run
  - `agent-os` coupé : api arrêtée ; attendu : colonnes Run vides, lancements et envois refusés avec « agent-os ne répond pas, réessayez plus tard », « Écarter » toujours possible
- **Passe en production** : après la release qui porte les `01` à `07` et les correctifs de la passe locale, et la fusion des PR du toolkit ; parcours du poste, d'un job de chaque type et d'une conversation de l'assistant, réponse sur Telegram, société du propriétaire ; aucun cas forcé, aucune opposition
  - fiches d'essai fictives (Jane Doe chez Acme), supprimées depuis l'admin à la fin, conversations d'essai depuis la page Conversations
  - le sourcing et l'entité légale se jouent comme un usage réel : candidats et entreprise immatriculée réels, traités comme le Traitement 7 le prévoit, jamais nommés dans le dépôt ; candidats non gardés écartés. Le contenu du CRM de production repart de la reprise du `09`, qui vide ses tables
  - clé limitée au domaine `crm` : la liste des Clés d'API montre la clé d'`agent-os` au seul domaine CRM ; une clé jetable du seul domaine CRM, créée par cet écran puis supprimée, reçoit 403 sur `/api/mcp/portfolio`
- **Rôles** : le propriétaire joue les gestes hors de portée d'une session (connexion à l'admin de production, téléphone, arrêt et relance d'`agent-os` en production, Dokploy) ; la session prépare chaque passe, sème et relit la base locale, lit les journaux, consigne dans la checklist de bascule les résultats que le propriétaire lui rend
- **Deux cycles** : passe locale et ses correctifs, extension de la recette, puis PR et release ; passe en production et clôture de la checklist ensuite. Une anomalie de la passe en production suit le flux de correctif du projet (`hotfix/<slug>` si elle bloque la production)
- **Recette `/verify`** (`Skill[verify-creator]`) : les parcours qui demandent une session Claude restent des flux de la recette, joués à la main (coût en quota, résultat non déterministe, gestes du téléphone) ; `verify-all` gagne seulement les garde-fous joués par les outils, sans `agent-os` :
  - `opposition.mjs` : après l'opposition par l'écran, `crm_create` d'un lead au même email par une clé du domaine `crm` refusé, `crm_fetch` du lead réduit ; un candidat de sourcing n'a pas de garde, faute d'email et de profil LinkedIn (spec `01`)
  - `agents-crm.mjs` : une entreprise du passage typée « Ma société », créée par l'écran, reçoit un `crm_update` d'entité légale refusé ; la fiche de la société du propriétaire des données de dev n'est jamais touchée
  - `SKILL.md` : flux « Campagne des agents internes » (prérequis : pile locale d'`agent-os`, production d'`agent-os` arrêtée) et tables écrites par les passages (`CrmJobRun`, `SourcingCandidate`, `AssistantConversation`, `AssistantTurn`)
- **Anomalies** : chacune corrigée dans le module qui la porte, avec le test que la stratégie du projet y prévoit (TDD sur les mutations du CRM et de l'admin), puis le scénario rejoué ; une anomalie d'`agent-os` ou du toolkit se signale à son dépôt et reste ouverte dans son dépôt
- **Checklist de bascule** (§ Bascule) : contrôles uniques de la release qui ouvre les agents internes, dans la spec et non dans `docs/PRODUCTION.md`, qui ne garde que ce qui reste vrai après la release (cf. skill production-doc § Règles > Contrôles uniques d'une release postérieure) ; deux listes dans l'ordre d'exécution, avant et après la mise en production ; la campagne y consigne ses résultats, un état daté par ligne (passé, corrigé puis rejoué, non joué avec sa raison), sans donnée réelle, chemin local ni identifiant de compte (dépôt public)

## Acceptance criteria

### Scénario 1 : passe locale
**GIVEN** l'app locale et la pile locale d'`agent-os`, production d'`agent-os` arrêtée
**WHEN** la campagne est jouée
**THEN** chaque scénario est passé, ou corrigé puis rejoué
**AND** la checklist de bascule porte le résultat de la passe

### Scénario 2 : garde des outils sur une personne opposée
**GIVEN** un lead mis en opposition par l'écran sur l'app locale
**WHEN** une clé du domaine `crm` crée par les outils un lead au même email
**THEN** la création est refusée et `crm_fetch` rend le lead réduit
**AND** `just verify opposition` le joue

### Scénario 3 : société du propriétaire
**GIVEN** une entreprise typée « Ma société »
**WHEN** `crm_update` lui écrit une entité légale, puis le propriétaire ouvre son formulaire
**THEN** l'écriture est refusée et « Pré-remplir » est absent
**AND** `just verify agents-crm` joue le refus

### Scénario 4 : cas forcés
**GIVEN** la passe locale
**WHEN** le quota est forcé, un run inconnu est semé, le worker s'arrête en plein run, puis l'api d'`agent-os` s'arrête
**THEN** le lancement est refusé avec l'heure de reprise, la fiche au run inconnu montre une colonne Run vide et son bouton de job, le run interrompu par l'arrêt du worker montre son échec, et sans api les lancements et envois sont refusés avec le message du service injoignable

### Scénario 5 : réponse sur Telegram puis dans l'admin
**GIVEN** un job en attente d'une proposition, relayée sur Telegram
**WHEN** le propriétaire l'accepte sur Telegram, puis clique Accepter dans le fil
**THEN** le run reprend et écrit la fiche
**AND** le clic de l'admin rend le message de conflit et le fil se recharge, l'issue Acceptée affichée quand les événements d'issue sont livrés

### Scénario 6 : passe en production
**GIVEN** la release des `01` à `07` déployée et les PR du toolkit fusionnées
**WHEN** le propriétaire joue les parcours du poste, un job de chaque type et une conversation de l'assistant
**THEN** chaque écriture se relit dans l'admin de production
**AND** la clé d'`agent-os` n'a que le domaine CRM, une clé jetable du même domaine reçoit 403 sur `/api/mcp/portfolio`, et après la passe aucune fiche fictive ni conversation d'essai ne reste

### Scénario 7 : bascule documentée
**GIVEN** les deux passes terminées
**WHEN** le propriétaire lit le § Bascule
**THEN** la checklist de bascule est cochée jusqu'à la reprise du `09` et ne porte aucune donnée réelle

## Edge cases

- **Relevé de quota absent** : le seuil bas ne refuse rien tant qu'aucune session n'a posé de relevé valide ; un premier run réel précède le cas forcé
- **Messages en attente sur le bot** : au démarrage de l'api locale, `agent-os` répond aux messages en attente que le pilotage se fait depuis l'admin ; la production relancée fait de même
- **Raison d'échec sans texte propre** : un échec dont la raison n'a pas de texte dans `failureText` montre le texte générique, attendu tel quel
- **Run arrêté dans ses premières secondes** : le worker d'`agent-os` lit l'abandon d'un job toutes les 5 secondes (recette d'`agent-os`) ; un run plus bref finit avant d'être coupé (`abort_requested` puis son statut final), l'arrêt se joue donc sur un run en cours depuis plus longtemps
- **Anomalie hors du dépôt** : signalée au dépôt concerné, scénario noté non joué ou partiel avec sa raison, la bascule attend sa correction si elle bloque un parcours
- **Tâche conditionnelle livrée entre-temps** (trombone, repli de la dictée) : son scénario rejoint la campagne

## Architectural decisions

### Décision : part automatisée de la campagne

**Options envisagées :**
- **A. `verify-all` limité aux garde-fous des outils, parcours avec l'agent joués à la main** : scénarios déterministes et gratuits, campagne manuelle consignée dans la checklist de bascule
- **B. `verify-all` qui pilote un `agent-os` réel** : campagne rejouable d'une commande, mais chaque passage consomme le quota de l'abonnement, dépend de réponses non déterministes et ne peut jouer ni Telegram ni la production (sans `dev-login` ni SQL)

**Choix : A**

**Rationale :**
- La règle de `verify-all` exige un parcours rejouable sans relance jusqu'au vert, ce qu'une session Claude ne garantit pas
- Les gestes du téléphone et la production restent manuels de toute façon

## Bascule

Contrôles uniques de la release qui ouvre les agents internes, dans l'ordre où ils se font. Les contrôles de chaque release restent dans `docs/PRODUCTION.md` § Checklist Release.

### Avant la mise en production

| Point | Origine | État |
|---|---|---|
| PR du toolkit des `02` et `03` fusionnées sur sa branche principale | `02`, `03` | ✅ 2026-11-30 |
| Passe locale de la campagne et ses correctifs | `08` | ✅ 2026-12-01 : 4 anomalies dont 2 corrigées, 6 scénarios non joués, tous les autres passés |
| Clé d'API d'`agent-os` créée depuis `/admin/cles-api` de production, domaine `crm` seul, posée dans son `APP_MCP_API_KEY` | `01`, `07` | ✅ 2026-12-03, déclaré par le propriétaire, contrôlé à la passe en production |
| Variables d'accès à `agent-os` posées dans l'Environment du Compose du portfolio (`docs/PRODUCTION.md` § Variables Secrets) | `04` | ✅ 2026-12-04 : `AGENT_OS_URL` portait la valeur locale, corrigée vers le service `api` d'agent-os sur `dokploy-network` à la passe en production |
| Release portant les `01` à `07` et les correctifs de la passe locale | `08` | ✅ 2026-12-04 : 2.12.0, déployée après l'ajout des variables de build (`NEXT_PUBLIC_*`) dans l'Environment du Compose |

### Après la mise en production

| Point | Origine | État |
|---|---|---|
| Version déployée égale à cette release | `08` | ✅ 2026-12-04 : 2.12.0, puis 2.12.1 (fenêtre flottante masquée par l'en-tête collant des listes, déploiement par `compose.deploy`), déployée par le job de release |
| PR du toolkit qui associe la catégorie juridique `5800` à la forme `SE` fusionnée, après le déploiement de la forme dans l'app | `08` | ⬜ |
| Premier job et premier tour de l'assistant | `05`, `07` | ✅ 2026-12-04 |
| Passe en production de la campagne, réponse sur Telegram comprise (scénarios 5 et 6) | `08` | ⚠️ 2026-12-04, partiel : clés, qualification, ajout de lead, pré-remplissage, sourcing, revues arrêtées à leur proposition, assistant et les neuf commandes du poste passés ; l'enrichissement échoue à la reprise après une décision, acceptée sur Telegram comme dans l'admin, et l'assistant écrit sans proposition : deux anomalies d'agent-os, ouvertes dans son dépôt |
| Fiches d'essai, conversations d'essai et candidats non gardés retirés | `08` | ✅ 2026-12-04 : fiches et conversation d'essai supprimées par l'admin ; candidats du sourcing gardés à trier, sur décision du propriétaire |
| Reprise finale et gel de Notion | `09` | ✅ 2026-12-03 : chargée sur la production 2.11.1 avant la release, empreintes des tables de contenu égales à la base de dev contrôlée |
