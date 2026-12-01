# Recette de bout en bout des agents internes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Valider toute la chaîne, du poste et de l'admin jusqu'aux écritures dans l'app, par une campagne de scénarios jouée en local puis en production.

**Architecture:** Deux cycles. Le premier étend `verify-all` des garde-fous joués par les outils, joue la campagne en local (parcours et cas forcés) avec la pile locale d'`agent-os`, corrige les anomalies et part en release. Le second écrit la checklist de bascule, joue la passe en production par les gestes du propriétaire et clôt le compte rendu. Exécution inline : chaque geste hors de portée d'une session est un point de reprise où la session attend le propriétaire.

**Tech Stack:** recette `/verify` (`playwright-core`, scripts Node `.mjs`, MCP par HTTP), Docker (pile locale d'`agent-os`), PostgreSQL de dev (`psql` par `docker exec`), Telegram, Dokploy.

**Spec:** `docs/superpowers/specs/agents-internes/08-recette-bout-en-bout-design.md`

## Global Constraints

- Campagne : les scénarios des specs `01` à `07` et les étapes « Run réel » de leurs plans, cités par spec et numéro, jamais recopiés ; plus les garde-fous du spec `08`
- Cas forcés en local seulement : opposition, quota (`QUOTA_GUARD_THRESHOLDS`), run inconnu semé, worker arrêté en plein run, api d'`agent-os` arrêtée ; aucun en production
- Passe locale : production d'`agent-os` arrêtée par le propriétaire selon la procédure d'`agent-os`, relancée après
- Messages attendus des outils : opposition « This person opted out of prospecting on <AAAA-MM-JJ>: do not recreate or contact them. » ; société du propriétaire « The legal entity of the owner's own company (type MA_SOCIETE) is only edited in the admin. Send the update again without legalEntity. »
- Message attendu de l'admin, `agent-os` injoignable : « agent-os ne répond pas, réessayez plus tard » ; quota : « Quota atteint, reprise possible le <date et heure> »
- Production : fiches d'essai fictives (Jane Doe chez Acme) ; sourcing et entité légale en usage réel, jamais nommés dans le dépôt ; clé jetable du seul domaine CRM pour le 403
- Compte rendu `docs/reports/recette-agents-internes-<AAAA-MM-JJ>.md` : aucune donnée réelle, chemin local ni identifiant de compte (dépôt public)
- Correctif d'une anomalie : dans le module qui la porte, avec le test que la stratégie du projet y prévoit (TDD sur les mutations du CRM et de l'admin), puis scénario rejoué
- Scripts `verify-all` : préfixe `runPrefix()`, nettoyage dans le `cleanup` de `play`, aucun import du code de l'app (`verify-creator`)
- Docs en français sans tiret cadratin, données fictives uniquement

## Review Focus

- **Passe lancée alors que la production d'`agent-os` lit encore le bot** : 409 sur `getUpdates` et réponses perdues ; le point de reprise de la Task 1 confirme l'arrêt avant tout démarrage de la pile locale (Task 1)
- **Seuil de quota bas sans relevé valide** : aucun refus, le cas passerait à tort pour une anomalie ; un premier run réel précède le seuil (Task 6)
- **Nettoyage d'un passage `verify-all` interrompu** : fiche d'opposition ou entreprise « Ma société » restante dans la base de dev ; `purgeCrmLeftovers` en fin de scénario la retire et le scénario échoue s'il en reste (Tasks 2 et 3)
- **Fiche réelle nommée dans le compte rendu** (candidat, entreprise immatriculée) : relecture du compte rendu par grep avant le commit (Task 10)
- **Correctifs de la passe locale absents de la release** : la passe en production commence par vérifier la version déployée (Task 9)

---

### Task 1: Prérequis et compte rendu ouvert

**Files:**
- Create: `docs/reports/recette-agents-internes-<AAAA-MM-JJ>.md`

- [ ] **Step 1: Vérifier les livraisons du dépôt** : plans `01` à `07` implémentés sur `develop` (statut `implemented` de leurs specs, sauf les tâches conditionnelles du `05` et du `07`)

Run: `grep -l 'status: "implemented"' docs/superpowers/specs/agents-internes/0[1-7]-*.md | wc -l`
Expected: `7`

- [ ] **Step 2: Vérifier les livraisons hors du dépôt** (lecture seule) : PR des `02` et `03` fusionnées sur la branche principale du toolkit ; procédure d'`agent-os` pour sa pile locale reliée à une app externe (arrêt de l'api ou d'un worker seul, `QUOTA_GUARD_THRESHOLDS` au redémarrage) ; événements `answer` et `decision` émis ou non. Procédure absente : la campagne s'arrête et le dit au propriétaire

- [ ] **Step 3: Ouvrir le compte rendu** : titre, date, puis trois sections vides « Passe locale », « Passe en production », « Anomalies » ; une ligne d'environnement par passe (version de l'app, commit du toolkit servi, version d'`agent-os`), sans chemin ni compte

- [ ] **Step 4: Point de reprise (propriétaire)** : production d'`agent-os` arrêtée selon sa procédure ; clé du seul domaine CRM créée sur l'app locale (`/admin/cles-api`) et posée dans `APP_MCP_API_KEY` de la pile locale ; `APP_MCP_URL` vers l'app locale

- [ ] **Step 5: Démarrer** : `just dev` côté app, pile locale d'`agent-os` selon sa procédure

Run: `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/fr`
Expected: `200`, et le relais d'un run de la Task 5 répond

### Task 2: Garde des outils sur une personne opposée

**Files:**
- Modify: `.claude/skills/verify/scripts/opposition.mjs`

**Interfaces:**
- Consumes: `play`, `runPrefix`, `openAdmin`, `adminScreens`, `apiKeyScreens.createKey`, `deleteKey`, `connectMcp`, `callTool`, `purgeCrmLeftovers` (`_common.mjs`)

- [ ] **Step 1: Ajouter les étapes** après l'opposition par l'écran : clé du seul domaine CRM créée par `apiKeyScreens.createKey` ; `crm_create` d'un lead au même email : résultat en erreur, texte qui commence par « This person opted out of prospecting on » ; `crm_fetch` du lead : `optedOutAt` présent, nom absent ; clé supprimée dans le `cleanup`

- [ ] **Step 2: Jouer le scénario**

Run: `just verify opposition`
Expected: chaque étape en succès, aucun reste au préfixe du passage

### Task 3: Entité légale refusée sur la société du propriétaire

**Files:**
- Modify: `.claude/skills/verify/scripts/agents-crm.mjs`, `.claude/skills/verify/scripts/_common.mjs` (`createCompany` gagne `type`, libellé de la case du formulaire, « Client final » par défaut)

- [ ] **Step 1: Ajouter l'étape** : entreprise `<préfixe> Ma société` créée par l'écran avec la case « Ma société » ; `crm_update` de cette entreprise avec un `legalEntity` complet (`name`, `address` de quatre champs, valeurs fictives) : résultat en erreur au texte exact de Global Constraints ; formulaire de l'entreprise sans bouton « Pré-remplir » ; la fiche de la société du propriétaire des données de dev n'est pas lue

- [ ] **Step 2: Jouer le scénario**

Run: `just verify agents-crm`
Expected: chaque étape en succès, aucun reste au préfixe du passage

### Task 4: Recette `/verify`

**Files:**
- Modify: `.claude/skills/verify/SKILL.md`

- [ ] **Step 1: Charger `Skill[verify-creator]`** et lire son template

- [ ] **Step 2: Mettre à jour `SKILL.md`** : flux « Campagne des agents internes » (prérequis : pile locale d'`agent-os` reliée à l'app locale, production d'`agent-os` arrêtée ; renvoi au spec `08` pour la liste des scénarios) ; lignes d'`opposition` et d'`agents-crm` complétées des garde-fous ; « Effets et limites » : tables écrites par les passages (`CrmJobRun`, `SourcingCandidate`, `AssistantConversation`, `AssistantTurn`)

- [ ] **Step 3: Jouer toute la recette automatique**

Run: `just verify-all`
Expected: tous les scénarios `PASS`

### Task 5: Passe locale, parcours

**Files:**
- Modify: `docs/reports/recette-agents-internes-<AAAA-MM-JJ>.md`

Chaque parcours : la session prépare (fiches fictives, identifiants), le propriétaire joue le geste à l'écran ou sur le poste, la session relit les écritures en base et dans l'admin puis note le résultat (passé, anomalie, non joué avec sa raison).

- [ ] **Step 1: Poste** : les neuf commandes (specs `02` scénarios 2 à 7, `03` scénarios 1 à 9) depuis le dossier du toolkit sur la branche principale, MCP de l'app locale ; aucune trace d'appel Notion dans la session

- [ ] **Step 2: Jobs** : specs `05` scénarios 1 à 6 et `06` scénarios 1 à 9 (sourcing, deux candidats gardés, ajout avec et sans nom, enrichissement, pré-remplissage, qualification, revues, formulaire dépassé) ; l'arrêt d'un run se joue sur un run en cours depuis plus de 5 secondes (le worker d'`agent-os` lit l'abandon toutes les 5 secondes)

- [ ] **Step 3: Assistant** : spec `07` scénarios 1 à 10, plus une action journalisée par `crm-mark-action-done` en conversation

- [ ] **Step 4: Réponse sur Telegram puis dans l'admin** (spec `08` scénario 5) : proposition acceptée sur le téléphone, puis Accepter dans le fil ; issue relue si les événements d'issue sont livrés, sinon notée partielle

- [ ] **Step 5: Noter** chaque résultat au compte rendu, section « Passe locale »

### Task 6: Passe locale, cas forcés

**Files:**
- Modify: `docs/reports/recette-agents-internes-<AAAA-MM-JJ>.md`

- [ ] **Step 1: Run inconnu** : un `CrmJobRun` (job `ENRICH_COMPANY`, entreprise fictive) et un `AssistantTurn` semés en SQL avec un UUID de run inconnu d'`agent-os` ; attendu : colonne Run vide et « Enrichir » de retour, tour réglé `EXPIRED` avec « Réponse expirée » ; lignes semées supprimées ensuite

- [ ] **Step 2: Expiration des conversations** : deux conversations semées aux dates du spec `07` scénario 7 ; attendu : seule la récente listée, l'autre supprimée

- [ ] **Step 3: Quota** : un premier run réel (relevé de quota posé), puis `QUOTA_GUARD_THRESHOLDS` à `0.01` sur les trois fenêtres et redémarrage de l'api ; attendu : lancement refusé, toast « Quota atteint, reprise possible le … », aucun `CrmJobRun` ; seuil remis, api redémarrée

- [ ] **Step 4: Job échoué** : worker contenu arrêté pendant un run d'enrichissement ; attendu : `Marker` d'échec avec le texte de sa raison, « Enrichir » dépose un nouveau run ; worker relancé

- [ ] **Step 5: `agent-os` coupé** : api arrêtée ; attendu : colonnes Run vides, « Enrichir », « Lancer un sourcing », « Garder la sélection » et l'envoi à l'assistant refusés avec « agent-os ne répond pas, réessayez plus tard », « Écarter » accepté ; api relancée

- [ ] **Step 6: Opposition par l'écran puis par une commande** : lead fictif mis en opposition dans l'admin, puis `/crm-add-lead` sur la même personne depuis le poste ; attendu : la commande s'arrête sans proposition ni écriture et dit pourquoi (spec `02`, edge case) ; fiche retirée en SQL comme dans `opposition.mjs`

- [ ] **Step 7: Noter** chaque résultat au compte rendu

### Task 7: Correctifs et release de la passe locale

**Files:**
- Modify: fichiers des anomalies de la passe locale ; `docs/reports/recette-agents-internes-<AAAA-MM-JJ>.md` (section « Anomalies »)

- [ ] **Step 1: Corriger chaque anomalie du dépôt** selon Global Constraints, scénario rejoué ; une anomalie d'`agent-os` ou du toolkit signalée à son dépôt, notée ouverte

- [ ] **Step 2: Quality gate**

Run: `just lint && just typecheck && just test-unit && just test-integration && just verify-all`
Expected: vert

- [ ] **Step 3: Point de reprise (propriétaire)** : production d'`agent-os` relancée ; chaîne de revue et commit selon `/implement-subproject`, puis PR vers `develop`, puis release vers `main` portant les `01` à `07` et ces correctifs

### Task 8: Checklist de bascule

**Files:**
- Modify: `docs/superpowers/specs/agents-internes/08-recette-bout-en-bout-design.md` (§ Bascule)

- [ ] **Step 1: Écrire le § Bascule du spec** : deux tables, avant et après la mise en production, dans l'ordre d'exécution (PR du toolkit fusionnées, passe locale, clé d'`agent-os` du seul domaine `crm`, variables d'accès à `agent-os` par renvoi à leur section, release ; puis version déployée, premier job et premier tour de l'assistant, passe en production, nettoyage, compte rendu, reprise du `09`)

- [ ] **Step 2: Vérifier**

Run: `grep -n "^## Bascule" docs/superpowers/specs/agents-internes/08-recette-bout-en-bout-design.md && grep -c "—" docs/superpowers/specs/agents-internes/08-recette-bout-en-bout-design.md`
Expected: la section présente, aucun tiret cadratin

### Task 9: Passe en production

**Files:**
- Modify: `docs/reports/recette-agents-internes-<AAAA-MM-JJ>.md`, `docs/superpowers/specs/agents-internes/08-recette-bout-en-bout-design.md` (§ Bascule cochée)

- [ ] **Step 1: Point de reprise (propriétaire)** : version déployée égale à la release de la Task 7 (pied de l'admin ou tag GitHub), cases de la checklist jusqu'au premier tour de l'assistant cochées

- [ ] **Step 2: Parcours (propriétaire, session qui note)** : poste sur le CRM de production (Jane Doe chez Acme) ; un job de chaque type, dont le sourcing et l'entité légale en usage réel ; une conversation de l'assistant ; réponse sur Telegram puis dans l'admin ; société du propriétaire sans « Pré-remplir »

- [ ] **Step 3: Clé limitée au domaine `crm`** : la liste des Clés d'API montre la clé d'`agent-os` au seul domaine CRM ; clé jetable du seul domaine CRM créée, `initialize` sur `/api/mcp/portfolio` en 403, clé supprimée

- [ ] **Step 4: Nettoyage (propriétaire)** : fiches fictives supprimées depuis l'admin, conversations d'essai depuis la page Conversations, candidats non gardés écartés

- [ ] **Step 5: Anomalie bloquante** : correctif par `hotfix/<slug>` selon `docs/PRODUCTION.md`, puis parcours rejoué ; non bloquante : notée au compte rendu pour la suite

- [ ] **Step 6: Noter** les résultats au compte rendu et cocher la checklist jusqu'au compte rendu

### Task 10: Compte rendu final

**Files:**
- Modify: `docs/reports/recette-agents-internes-<AAAA-MM-JJ>.md`

- [ ] **Step 1: Clore le compte rendu** : chaque scénario des deux passes avec son résultat, anomalies avec leur correctif ou leur dépôt, points non joués avec leur raison

- [ ] **Step 2: Relire pour le dépôt public**

Run: `grep -n -i -E "@|https?://|C:\\\\|/Users/|siret|siren" docs/reports/recette-agents-internes-*.md`
Expected: aucune ligne, ou seulement des domaines réservés (`example.com`)

- [ ] **Step 3: Commit**

```bash
git add docs/reports docs/superpowers/specs/agents-internes/08-recette-bout-en-bout-design.md
git commit -m "docs(agents): record the end-to-end acceptance campaign of the internal agents"
```
