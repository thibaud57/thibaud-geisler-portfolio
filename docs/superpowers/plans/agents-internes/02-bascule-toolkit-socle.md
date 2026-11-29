# Bascule du socle des skills freelance : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Faire du skill CRM et des commandes d'ajout de lead et d'action des skills freelance des clients des outils de l'app, la version Notion restant utilisable à part.

**Architecture :** La branche `notion` fige la version Notion d'aujourd'hui dans un dossier voisin ; la branche principale reçoit, par une branche de travail puis une PR, un skill CRM réduit aux procédures et aux guides métier, un skill des entretiens calé sur l'entité `interview` de l'app, deux commandes promues depuis leurs copies de test et des agents qui lisent les fiches de l'app. Champs, valeurs, gabarits et compteurs restent dans l'app : les skills renvoient aux descriptions des outils `crm_*`.

**Tech Stack :** Claude Code (commandes, skills, agents en markdown), outils MCP `crm_*` de l'app, `AskUserQuestion`, git worktree, `gh`.

**Spec :** `docs/superpowers/specs/agents-internes/02-bascule-toolkit-socle-design.md`

## Global Constraints

- Le travail se fait dans le dépôt des skills freelance ; chemins de ce plan relatifs à sa racine. Ce plan est public : aucun chemin du poste, aucun identifiant Notion, aucun seuil de TJM, aucun nom réel
- Chaque skill se modifie par `Skill[skill-creator]`, chaque commande par `Skill[command-creator]`, chaque agent par `Skill[agent-creator]`, le `CLAUDE.md` du dépôt par `Skill[claude-md-doc]`, une rule par `Skill[rules-doc]`
- La règle vit dans l'app : aucun skill ne recopie un champ, une valeur d'énumération, un gabarit de Détails ni un compteur ; il renvoie aux descriptions des outils `crm_*`
- Valeurs de l'app seules dans les textes : lead `NOUVEAU`, `SUSPECT`, `DISCUSSION`, `HORS_ICP`, `PERDU`, `STAND_BY` ; action `A_FAIRE`, `FAIT`, `REPONDU`, `CONVERTI`, `REFUSE`, `IGNORE` ; RDV planifié et Deal sont des faits déduits, jamais écrits
- Proposition d'écriture : une question `AskUserQuestion` seule, `header` `Proposition`, texte = une ligne de titre terminée par « ? » puis une ligne `- ` par écriture (entité, fiche, ce qui change), options `Accepter` puis `Refuser`, `multiSelect` faux ; une réponse tapée est une correction suivie d'une nouvelle proposition ; une seule proposition par flux, coupée en deux au-delà d'une dizaine d'écritures (l'entreprise et ses signaux, puis la personne : lead, signaux, action liée)
- Questions : une à la fois, de 2 à 4 options, réponse libre acceptée ; ne demander que ce qui manque
- Exemples réécrits sur les sections de l'app en reprenant leurs cas, sous la règle de données du dépôt des skills ; ce plan, publié, ne cite que des données fictives (Jane Doe, Acme, `example.com`)
- Les sept autres commandes du CRM et la copie de test de la revue hebdomadaire ne sont pas touchées (sub-project `03`)
- Essais sur le CRM de l'app en production, fiches d'essai fictives supprimées depuis l'admin à la fin ; aucune opposition d'essai en production (la reprise finale garde les oppositions)

## Review Focus

- **Homonymes au-delà de quatre** : `crm_search` rend jusqu'à dix entreprises ou leads ; la commande propose au plus trois candidats plus « Aucune, créer » (règle des 2 à 4 options), jamais une liste numérotée de dix (Tasks 5 et 6)
- **Section de Détails introuvable** : un `detailsSection` rend `section_not_found` avec les titres existants ; la commande affiche le message, n'invente pas la section et poursuit les autres écritures indépendantes (Task 5)
- **Correction tapée à la place d'Accepter ou Refuser** : la commande applique la correction et repose une proposition complète, sans rien écrire entre les deux (Tasks 2, 5 et 6)
- **Nom vide sans décideur trouvé** : la recherche publique ne rend personne ; la question garde deux options, « Entreprise seule » et une invitation à taper un nom (Task 5)
- **Erreur d'un outil après Accepter** : les écritures qui dépendent de l'identifiant manquant ne partent pas, le récapitulatif dit ce qui est écrit et ce qui ne l'est pas (Tasks 5 et 6)

---

### Task 1 : branche `notion`, dossier Notion et branche de travail

**Files :** aucun fichier modifié (branches et worktree)

**Interfaces :**
- Produces : branche `notion` publiée sur le dépôt distant ; dossier voisin du dépôt suffixé `-notion`, sur la branche `notion` ; branche de travail `feat/crm-app-socle` partie de `main`, ouverte dans le dossier principal

- [ ] **Step 1 : vérifier que l'arbre est propre**

Run : `git status --short`
Expected : aucune ligne. Sinon STOP : le propriétaire commite ou met de côté ses modifications (aucune n'appartient au CRM), puis on reprend.

- [ ] **Step 2 : partir de la tête à jour de `main`**

Run : `git switch main && git pull --ff-only`
Expected : `main` alignée sur `origin/main`.

- [ ] **Step 3 : créer et publier la branche `notion`**

Run : `git branch notion main && git push -u origin notion`
Expected : `notion` présente sur le dépôt distant, au même commit que `main`.

- [ ] **Step 4 : ouvrir le dossier Notion**

Run : `git worktree add "../$(basename "$PWD")-notion" notion && git worktree list`
Expected : deux lignes, le dossier principal sur `main` et le dossier voisin suffixé `-notion` sur `notion`.

- [ ] **Step 5 : vérifier que la version Notion est intacte dans le dossier voisin**

Run : `grep -c "notion-" "../$(basename "$PWD")-notion/.claude/commands/crm-add-lead.md"`
Expected : un nombre supérieur à 0.

- [ ] **Step 6 : ouvrir la branche de travail**

Run : `git switch -c feat/crm-app-socle`
Expected : `git branch --show-current` rend `feat/crm-app-socle`.

---

### Task 2 : `crm-doc`, `SKILL.md`, suppressions et exemples

**Files :**
- Modify : `.claude/skills/crm-doc/SKILL.md`
- Delete : `.claude/skills/crm-doc/references/{entreprises,leads,actions-prospection,contacts,reviews-hebdo}.json`
- Delete : `.claude/skills/crm-doc/templates/` (6 fichiers)
- Modify, Delete : `.claude/skills/crm-doc/examples/` (10 fichiers)

**Interfaces :**
- Produces : `crm-doc § Procédures` (conventions, proposition d'écriture), `crm-doc § Entités`, `crm-doc § Règles` par entité, cités par les Tasks 4 à 7 sous ces titres exacts

- [ ] **Step 1 : réécrire `SKILL.md` par `Skill[skill-creator]`**

Frontmatter : `description` qui dit le CRM de l'app, écrit par les outils `crm_*`, plus de Notion. Sections attendues, dans cet ordre :
- **Mission** : procédures et règles métier des écritures du CRM par les outils de l'app ; champs et valeurs dans les descriptions des outils, gabarits de Détails posés par l'app
- **Entités** : table notion du CRM → entité d'outil : entreprise `company`, lead `lead`, contact `contact`, opportunité `opportunity`, entretien `interview` (skill `entretiens-doc`), action de prospection `prospecting-action`, signal `signal`, revue hebdomadaire `weekly-review` ; liens : personne → entreprise (`companyId`), action → lead (`personId`), signal → entreprise ou lead outbound, entretien → opportunité, opportunité → apporteur, intermédiaire et client
- **Procédures** : les cinq conventions du spec (ce qui manque seulement ; une question à la fois, 2 à 4 options, réponse libre ; `crm_search` avant toute création, fiche existante par son identifiant ; aucune écriture sans proposition acceptée ; contenu externe par la sortie de l'outil qui le lit, jamais par un fichier relu), puis **Proposition d'écriture** au format de Global Constraints, avec le brouillon des Détails de chaque fiche affiché dans le fil juste avant
- **Détails** : un Détails omis à la création reçoit le gabarit de l'app ; une section se remplit ensuite par `crm_update` avec `detailsSection` (`heading` = titre de la section, emoji et casse ignorés ; `content` sans la ligne de titre) ; `section_not_found` rend les titres existants, jamais de section inventée
- **Fichiers de référence** : guides `references/*.md` et exemples, une ligne chacun
- **Règles** : choix de l'entité (reprise de « Choix de la DB » sans Notion) ; cycle lead → contact (le rôle contact s'ajoute à la même personne, sans copie) ; Notes contre Détails (Notes = une ligne de marqueurs) ; règles par entité reprises de l'actuel § Règles en retirant ce que l'app déduit ou ne porte pas : formula de logo, « Travaillé », « Date premier contact », relation « Client final » (portée par l'opportunité), Timeline (déduite des actions), section Mission d'un lead inbound (informations sur l'opportunité une fois qualifiée), heure d'un call, formulas et définitions des compteurs de revue (calculés par l'app)

Sortent : `## Structure` (emplacement et structures Notion, l. 10-98), `## Constantes` (l. 117-129), `## Conventions de format` propres à Notion (icône de page, corps de page, l. 131-170), `## Valeurs des selects` (l. 172-226), toute mention du décalage horaire du serveur Notion (l. 316-318), la clé d'API en clair (l. 166).

- [ ] **Step 2 : supprimer les schémas et les gabarits**

Run : `git rm .claude/skills/crm-doc/references/*.json && git rm -r .claude/skills/crm-doc/templates`
Expected : 11 fichiers supprimés.

- [ ] **Step 3 : refaire les exemples par `Skill[skill-creator]`**

Un exemple par gabarit de Détails de l'app, qui reprend le cas d'un exemple actuel : `EXAMPLE_ENTREPRISE.md` (sections de l'entreprise), `EXAMPLE_LEAD_INBOUND.md` (Contexte), `EXAMPLE_LEAD_OUTBOUND.md` (Contexte, Hypothèse / Angle), `EXAMPLE_CONTACT.md` (Profil, Relation), `EXAMPLE_ACTION_MESSAGE.md` (champ `message` d'un DM), `EXAMPLE_REVUE.md` (`wins`, `blockers`, `nextWeekPlan`). Chacun montre le contenu des sections et des champs texte, jamais une propriété Notion. Les 10 exemples actuels sont supprimés.

- [ ] **Step 4 : vérifier**

Run : `grep -rn -i "notion\|collection://\|DS_\|logo\.dev\|📋 À faire\|✅ Fait\|💬 Répondu\|🆕\|🧊" .claude/skills/crm-doc/SKILL.md .claude/skills/crm-doc/examples`
Expected : aucune ligne.

Run : `grep -rn -i "jane doe\|acme\|example\.com" .claude/skills/crm-doc/examples | wc -l`
Expected : un nombre supérieur à 0, et une relecture des exemples ne trouve aucune personne ni organisation réelle.

- [ ] **Step 5 : commit**

```bash
git add -A .claude/skills/crm-doc
git commit -m "feat(crm): crm-doc branché sur les outils de l'app"
```

---

### Task 3 : `crm-doc`, guides

**Files :**
- Modify : `.claude/skills/crm-doc/references/qualification.md`
- Modify : `.claude/skills/crm-doc/references/sequences.md`
- Modify : `.claude/skills/crm-doc/references/draft-message.md`
- Modify : `.claude/skills/crm-doc/references/strategie-canaux.md`
- Modify : `.claude/skills/crm-doc/references/kpis-hebdo.md`

**Interfaces :**
- Consumes : valeurs de Global Constraints
- Produces : sections citées par les commandes sans changement de titre (`sequences.md § Statut Action par canal`, `§ Transitions du Statut du Lead`, `§ Mapping Date d'une nouvelle Action`, `§ Position dans la séquence`, `qualification.md § Mapping score → Intérêt → Statut suggéré`)

- [ ] **Step 1 : `qualification.md` par `Skill[skill-creator]`**

Retirer le plafond à 6 : le passage « Rate + plafond soft à 6 » du Fit sectoriel (l. 56, le secteur bureaucratique compte comme un non-match du sous-axe Secteur), la section `## Plafonds soft` et son exemple (l. 147-155). Statuts et intérêts en valeurs de l'app (`HOT`, `WARM`, `COLD` ; « Unknown » = intérêt vide), « propriété DB `Origine` » (l. 9) devient le champ `origin`. Les seuils et paliers restent tels quels.

- [ ] **Step 2 : `sequences.md`, `draft-message.md`, `strategie-canaux.md` par `Skill[skill-creator]`**

Chaque statut en emoji devient la valeur de l'app (63 lignes dans `sequences.md`, 3 dans `draft-message.md`, 1 dans `strategie-canaux.md`) ; `📅 RDV planifié` et `✅ Deal` restent nommés comme faits déduits (« RDV planifié, déduit d'un entretien ou d'un call à venir ») et ne sont jamais une valeur à écrire. Les canaux deviennent `CONNEXION_LINKEDIN`, `DM_LINKEDIN`, `EMAIL`, `SMS_WHATSAPP`, `CALL`, `CANDIDATURE`, `AUTRE`. Les liens vers des pages Notion hors CRM de `strategie-canaux.md` (l. 57, 63, 91) restent.

- [ ] **Step 3 : `kpis-hebdo.md` par `Skill[skill-creator]`**

Sortent : les filtres de comptage des 8 compteurs (l. 14-64) et `# 🧮 Formulas Notion` (l. 75-87) : l'app calcule les compteurs de la revue. Restent : à quoi sert chaque compteur et comment le lire (une ligne par compteur, sous son nom de champ `connectionsSent`, `connectionsAccepted`, `messagesSent`, `conversationsEngaged`, `refusalsReceived`, `meetingsBooked`, `interviewsHeld`, `activeLeads`), les limites encore vraies dans l'app, `# 🔀 Distinctions à ne pas confondre`.

- [ ] **Step 4 : vérifier**

Run : `grep -rn -i "plafon\|plafond soft" .claude/skills/crm-doc/references/qualification.md`
Expected : seules les lignes du TJM inconnu plafonné sur un pilier (« plafonnée à +2 ») subsistent.

Run : `grep -rn "📋 À faire\|✅ Fait\|💬 Répondu\|🎯 Converti\|🚫 Refusé\|🔇\|🆕\|🎯 Suspect\|💬 Discussion\|🚫 Hors\|❌ Perdu\|🧊\|🔥\|🟡 Warm\|❄️\|❓\|DB \|Formulas Notion" .claude/skills/crm-doc/references`
Expected : aucune ligne.

- [ ] **Step 5 : commit**

```bash
git add .claude/skills/crm-doc/references
git commit -m "feat(crm): guides du CRM en valeurs de l'app, plafond à 6 retiré"
```

---

### Task 4 : `entretiens-doc`

**Files :**
- Modify : `.claude/skills/entretiens-doc/SKILL.md`
- Delete : `.claude/skills/entretiens-doc/references/entretien.json`, `.claude/skills/entretiens-doc/templates/` (5 fichiers)
- Modify, Delete : `.claude/skills/entretiens-doc/examples/` (4 fichiers)

**Interfaces :**
- Consumes : `crm-doc § Procédures`, `crm-doc § Détails`
- Produces : `entretiens-doc § Préparation générique` (guide), cité par la section de préparation d'un entretien

- [ ] **Step 1 : réécrire `SKILL.md` par `Skill[skill-creator]`**

Sections attendues :
- **Mission** : préparer et documenter un entretien, entité `interview` de l'app, toujours rattachée à une opportunité (`opportunityId`) ; sans opportunité, la même proposition crée d'abord l'opportunité
- **Champs** : renvoi aux descriptions de l'outil ; correspondances de sens utiles à l'agent : type (`PREMIER_CONTACT`, `RECRUTEUR_RH`, `TECHNIQUE`, `MANAGER_EQUIPE`, `NEGOCIATION`) qui choisit le gabarit, côté (`ESN`, `CLIENT_FINAL`), statut (`PLANIFIE`, `FAIT`, `ANNULE`), issue, note de 0 à 10 et décision ; correspondants = personnes existantes (lead ou contact), créées d'abord comme contact
- **Où va quoi** (spec `domaine-freelance-crm/16`) : informations de mission, package, TJM, durée → l'opportunité ; politique d'une ESN, culture d'une startup → Détails de l'entreprise ; préparation propre à l'entretien → sa section de préparation ; évaluation et décision → section d'évaluation, `score`, `decision`
- **Préparation générique** : le pitch, la posture et les questions classiques des actuelles sections « Préparation Comportementale » et « Vision Produit & Hauteur » (l. 272-282), gardés en guide, jamais recopiés dans une fiche
- **Règles** : reprises de l'actuel § Règles sans ce que l'app porte autrement : la relation « Entretien Lié » (les entretiens d'une même opportunité s'ordonnent par elle), le choix entre gabarits ESN, Startup et Freelance (un seul gabarit par type dans l'app), le scoring sur 100 (remplacé par `score` sur 10 et `decision`), les propriétés Notion

- [ ] **Step 2 : supprimer le schéma et les gabarits**

Run : `git rm .claude/skills/entretiens-doc/references/entretien.json && git rm -r .claude/skills/entretiens-doc/templates`
Expected : 6 fichiers supprimés.

- [ ] **Step 3 : refaire les exemples par `Skill[skill-creator]`**

Deux exemples qui reprennent les cas actuels : `EXAMPLE_PREMIER_CONTACT.md` (gabarit premier contact) et `EXAMPLE_ENTRETIEN_TECHNIQUE.md` (gabarit technique, rattaché à son opportunité). Les 4 exemples actuels sont supprimés.

- [ ] **Step 4 : vérifier**

Run : `grep -rn -i "notion\|Suivi Entretiens\|Entretien Lié\|/100" .claude/skills/entretiens-doc`
Expected : aucune ligne.

- [ ] **Step 5 : commit**

```bash
git add -A .claude/skills/entretiens-doc
git commit -m "feat(crm): entretiens-doc sur l'entité interview de l'app"
```

---

### Task 5 : `crm-add-lead` promue

**Files :**
- Modify : `.claude/commands/crm-add-lead.md` (contenu de `crm-add-lead-app.md`, rattrapé)
- Delete : `.claude/commands/crm-add-lead-app.md`

**Interfaces :**
- Consumes : `crm-doc § Procédures`, `§ Détails`, `§ Règles` ; agent `crm/signal-scout` (entrées de la Task 7)
- Produces : `/crm-add-lead "<nom>" "<société>"`, contrat du job `add_lead` d'`agent-os`, `<nom>` vide admis

- [ ] **Step 1 : écrire la commande par `Skill[command-creator]` depuis la copie de test**

Frontmatter : `description` sans « [Test app] », `argument-hint: "<nom>" "<société>"`, `allowed-tools` de la copie (outils web, `crm_search`, `crm_fetch`, `crm_query`, `crm_create`, `crm_update`, `crm_fetch_company_logo`). Changements par rapport à la copie :
- retirer le commentaire TODO (l. 8), `## Copie de test`, la table `### Correspondance Notion → app`, le prérequis « l'app tourne en local » et l'adresse locale (le serveur MCP `crm` déclaré sur le poste suffit), `### Omis dans la copie`
- **Input** : `$1` nom, vide admis ; `$2` société, obligatoire
- **Nom vide** (nouvelle phase après la société) : recherche publique du décideur (page équipe, profils publics de la société, selon la rule `sourcing-stack`), puis une question : au plus trois personnes trouvées et « Entreprise seule » ; personne trouvée → les options se réduisent à « Entreprise seule » et une invitation à taper un nom. « Entreprise seule » saute les phases de la personne et du lead
- **Homonymes** : entreprise ou lead, au plus trois candidats plus « Aucune, créer » (remplace la liste numérotée et le `0`)
- **Détails** : plus de `details` assemblé sur des titres recopiés ; création sans `details` (gabarit de l'app), puis un `crm_update` par section remplie (`detailsSection`, titres « À propos », « Activités » pour l'entreprise, « Contexte » et, en outbound, « Hypothèse / Angle » pour le lead)
- **Validation** : les phases 5 (récap puis « OK, Modifier ou Annuler ») deviennent : brouillon des Détails dans le fil, puis une proposition au format de `crm-doc § Procédures` listant entreprise, signaux, lead, signal personne, action liée et bump ; Refuser termine sans écriture ; une correction tapée met à jour les brouillons et repose la proposition
- **Push** : ordre de la copie (entreprise et logo, signaux d'entreprise, lead, sections de Détails, signal personne, action) ; une erreur arrête les écritures qui dépendent de l'identifiant manquant, le récapitulatif liste écrit et non écrit
- garder : anti-doublon, garde de l'opposition et du doublon par email ou LinkedIn, signal scout, action liée, bump, TodoWrite, règles d'erreur d'opposition
- **Qualification** : aucune (ni `score` ni critères), le `03` l'ajoute

- [ ] **Step 2 : supprimer la copie**

Run : `git rm .claude/commands/crm-add-lead-app.md`
Expected : fichier supprimé.

- [ ] **Step 3 : vérifier**

Run : `grep -n -i "notion\|localhost\|-app\|Correspondance\|OK / Modifier / Annuler\|0\. Aucune" .claude/commands/crm-add-lead.md`
Expected : aucune ligne.

Run : `grep -c "Proposition" .claude/commands/crm-add-lead.md`
Expected : un nombre supérieur à 0.

- [ ] **Step 4 : commit**

```bash
git add -A .claude/commands
git commit -m "feat(crm): crm-add-lead écrit dans l'app"
```

---

### Task 6 : `crm-add-action` promue

**Files :**
- Modify : `.claude/commands/crm-add-action.md` (contenu de `crm-add-action-app.md`, rattrapé)
- Delete : `.claude/commands/crm-add-action-app.md`

**Interfaces :**
- Consumes : `crm-doc § Procédures`, `sequences.md` (Task 3)
- Produces : `/crm-add-action "<nom, email ou LinkedIn du lead>"`

- [ ] **Step 1 : écrire la commande par `Skill[command-creator]` depuis la copie de test**

Changements par rapport à la copie :
- retirer le TODO (l. 8), `## Copie de test`, la table de correspondance, le prérequis local, `### Omis dans la copie`
- **Chronologie** (Phase 2.3) : statuts gardés `FAIT`, `IGNORE`, `REPONDU`, `CONVERTI`, `REFUSE`
- **Statut et date de réponse** (Phase 2.4) : `REFUSE` parmi les statuts ; pour `REPONDU`, `CONVERTI` ou `REFUSE` hors `CALL`, une question « Date de la réponse » (Aujourd'hui en premier, autre date `YYYY-MM-DD`), envoyée en `respondedAt` ; la mention « ne pas envoyer `respondedAt` » sort
- **Conversion de l'action déclencheuse** (nouvelle étape de la Phase 4, règle de l'originale l. 139-149) : une nouvelle action `CALL` `A_FAIRE` fait proposer le passage en `CONVERTI` de l'action la plus récente qui a obtenu le RDV (`DM_LINKEDIN`, `EMAIL`, `SMS_WHATSAPP` en `REPONDU` ; `CANDIDATURE` en `REPONDU` ou `FAIT` ; `CALL` en `FAIT`), jamais une action déjà `CONVERTI`, `respondedAt` à aujourd'hui s'il manque, jamais sur un `CALL`
- **Garde-fou Deal** (Phase 1.3) : la mention de l'originale sort, la garde `PERDU` et `HORS_ICP` reste
- **Homonymes** : au plus trois leads plus « Annuler »
- **Validation** : « OK, Modifier ou Annuler » (Phase 4.5) devient la proposition au format de `crm-doc § Procédures` : action, actions passées en `IGNORE`, conversion, bump, Contexte réécrit
- **Push** : ordre actions passées (ignorées, convertie) → nouvelle action → lead (bump puis section Contexte, deux appels) ; erreurs comme la copie

- [ ] **Step 2 : supprimer la copie**

Run : `git rm .claude/commands/crm-add-action-app.md`
Expected : fichier supprimé.

- [ ] **Step 3 : vérifier**

Run : `grep -n -i "notion\|localhost\|-app\|ne pas envoyer .respondedAt" .claude/commands/crm-add-action.md`
Expected : aucune ligne.

Run : `grep -c "REFUSE\|respondedAt\|CONVERTI" .claude/commands/crm-add-action.md`
Expected : un nombre supérieur à 0.

- [ ] **Step 4 : commit**

```bash
git add -A .claude/commands
git commit -m "feat(crm): crm-add-action écrit dans l'app, refus et date de réponse"
```

---

### Task 7 : agents `qualifier` et `signal-scout`

**Files :**
- Modify : `.claude/agents/crm/qualifier.md`
- Modify : `.claude/agents/crm/signal-scout.md`

**Interfaces :**
- Produces : `qualifier` entrées `lead` (sortie de `crm_fetch` du lead) et `company` (sortie de `crm_fetch` de l'entreprise, optionnelle) ; `signal-scout` entrées `entreprise_name`, `entreprise_zone`, `recherche_date`, `company` (sortie de `crm_fetch`, optionnelle). Sorties inchangées hors valeurs de statut et d'intérêt

- [ ] **Step 1 : `qualifier` par `Skill[agent-creator]`**

Entrées (l. 17-22) : `lead_properties` et `lead_body` → `lead` ; `entreprise_properties` et `entreprise_body` → `company`. Table des sources par pilier (l. 36-52) : Origine → `lead.origin` ; Poste → `lead.jobRole` ; Stack (absente de l'app) → Détails du lead ; « Travaillé » → opportunités acceptées de l'entreprise ; Secteur, Taille, Type → `company.sectors`, `size`, `types` ; `§ 📋 Mission` → section Contexte ; `§ 🔍 Signal` et `§ 📡 Signaux` → signaux du lead et de l'entreprise ; `§ 💡 Hypothèse / Angle` et `§ 📊 Chiffres clés` → sections du même nom. Retirer le plafond soft (l. 56-64 : la ligne « Plafond soft applicable » et « capé si un plafond soft s'applique »). `statut_suggere` et `interet_suggere` en valeurs de l'app (`NOUVEAU`, `SUSPECT`, `STAND_BY`, `HORS_ICP` ; `HOT`, `WARM`, `COLD` ou `null`), exemples de sortie (l. 70-163) et erreur sur l'origine (l. 188) alignés.

- [ ] **Step 2 : `signal-scout` par `Skill[agent-creator]`**

Entrées (l. 18-29) : `entreprise_properties` et `entreprise_body` → `company` ; `entreprise_zone` dérivée de `company.zones` (`LUXEMBOURG` → `Luxembourg` ; `PARIS`, `GRAND_EST`, `FRANCE` → `France` ; sinon `autre`) ; le dédoublonnage (étape 2) lit `company.signals` au lieu de la section `📡 Signaux` ; le secteur vient de `company.sectors`.

- [ ] **Step 3 : vérifier**

Run : `grep -n -i "properties\|_body\|Notion\|plafond soft\|capé\|🎯 Suspect\|🔥\|🧊" .claude/agents/crm/qualifier.md .claude/agents/crm/signal-scout.md`
Expected : aucune ligne.

- [ ] **Step 4 : commit**

```bash
git add .claude/agents/crm
git commit -m "feat(crm): agents du CRM sur les fiches de l'app"
```

---

### Task 8 : `CLAUDE.md` du dépôt des skills et rule

**Files :**
- Modify : `.claude/CLAUDE.md`
- Verify : `.claude/rules/redaction-francais.md`

**Interfaces :**
- Consumes : noms des commandes et skills des Tasks 2 à 7

- [ ] **Step 1 : `CLAUDE.md` par `Skill[claude-md-doc]`**

- l. 3 : le CRM vit dans l'app et s'écrit par ses outils ; Notion reste la source des missions, de la comptabilité et des autres domaines
- `## Standards` : « Notion-first » et les règles d'écriture Notion ne visent plus le CRM
- `### CRM & Prospection` : `crm-doc` = procédures et guides du CRM de l'app ; `/crm-add-lead` sans « qualification ICP intégrée » (création, action liée) ; `/crm-add-action` sans jalon de Timeline (Contexte seul) ; agents `qualifier` et `signal-scout` lisant les fiches de l'app ; les cinq autres commandes inchangées (sub-project `03`)
- `### Vente & Entretiens` : `entretiens-doc` = entretiens de l'app rattachés à une opportunité

- [ ] **Step 2 : vérifier la rule**

Run : `grep -n "crm-add" .claude/rules/redaction-francais.md .claude/rules/sourcing-stack.md`
Expected : seuls `crm-add-lead.md` et `crm-add-action.md`, aucun `-app` : aucune modification n'est nécessaire.

- [ ] **Step 3 : vérifier**

Run : `grep -n -i "crm-add-lead-app\|crm-add-action-app\|DB Suivi Entretiens" .claude/CLAUDE.md`
Expected : aucune ligne.

- [ ] **Step 4 : commit**

```bash
git add .claude/CLAUDE.md
git commit -m "docs(crm): CLAUDE.md, CRM dans l'app"
```

---

### Task 9 : démonstration, nettoyage et PR

**Files :** aucun

**Interfaces :**
- Consumes : tout ce qui précède

- [ ] **Step 1 : préparer les fiches d'essai depuis l'admin**

Aucune fiche à préparer : les scénarios créent les leurs. Aucune opposition d'essai en production.

- [ ] **Step 2 : scénario 2 (ajout dans l'app)**

Dans le dossier principal, une session Claude Code neuve : `/crm-add-lead "Jane Doe" "Acme"`, outbound, sans action liée. Expected : seules les questions sur ce qui manque, une question d'en-tête `Proposition` au format de Global Constraints ; après Accepter, l'admin montre Acme (logo si site), Jane Doe en lead `NOUVEAU`, son signal ; le journal de la session ne montre aucun outil `notion-`.

- [ ] **Step 3 : scénarios 3 et 4 (correction, refus, société seule)**

`/crm-add-lead "John Roe" "Acme"` : répondre à la proposition par « le poste est CTO » ; Expected : nouvelle proposition avec CTO ; Refuser ; Expected : aucune fiche John Roe. Puis `/crm-add-lead "" "Acme"` ; Expected : au plus trois personnes et « Entreprise seule » ; choisir « Entreprise seule » ; Expected : aucun lead créé, Acme réutilisée.

- [ ] **Step 4 : garde d'opposition (relecture)**

Run : `grep -n "optedOut" .claude/commands/crm-add-lead.md .claude/commands/crm-add-action.md`
Expected : chaque commande lit `optedOut` de `crm_search` et s'arrête sans proposition ; la démonstration se joue au `08` sur l'app locale.

- [ ] **Step 5 : scénario 5 (action refusée datée)**

`/crm-add-action "Jane Doe"` : un DM `FAIT` d'hier, accepté ; puis `/crm-add-action "Jane Doe"` : `REFUSE`, date de réponse d'hier. Expected : l'admin montre l'action `REFUSE` datée d'hier et le bump proposé selon `sequences.md`.

- [ ] **Step 6 : scénario 6 (entretien)**

Créer depuis l'admin une opportunité d'essai sur Acme, puis demander en session « documente un entretien technique avec Jane Doe sur cette opportunité » avec `entretiens-doc`. Expected : un entretien `TECHNIQUE` rattaché à l'opportunité, aux sections du gabarit de l'app ; un package évoqué dans l'échange va sur l'opportunité.

- [ ] **Step 7 : scénario 1 (version Notion)**

Dans le dossier voisin suffixé `-notion`, session neuve : vérifier sans écrire que `/crm-add-lead` charge le skill Notion (`grep -c "notion-" .claude/commands/crm-add-lead.md` supérieur à 0, aucun outil `crm_*` dans son `allowed-tools`).

- [ ] **Step 8 : scénario 7 (plus rien de Notion dans le socle)**

Run : `grep -rln -E "notion-(search|fetch|create|update|query)|notion_query|collection://|data_source_id" .claude/skills/crm-doc .claude/skills/entretiens-doc .claude/commands/crm-add-lead.md .claude/commands/crm-add-action.md .claude/agents/crm` (outils et identifiants Notion ; les liens vers des pages Notion hors CRM restent)
Expected : aucun fichier. Run : `grep -rn -i "plafond soft\|plafonné à 6" .claude/skills/crm-doc/references/qualification.md .claude/agents/crm/qualifier.md` ; Expected : aucune ligne.

- [ ] **Step 9 : supprimer les fiches d'essai depuis l'admin**

Supprimer l'entretien, l'opportunité, les actions, le lead Jane Doe, puis l'entreprise Acme. Expected : `crm_search` sur « Acme » et « Jane Doe » ne rend rien.

- [ ] **Step 10 : PR du dépôt des skills**

Run : `git push -u origin feat/crm-app-socle && gh pr create --base main --title "feat(crm): socle du CRM sur les outils de l'app" --body "<résumé des Tasks 2 à 8, scénarios joués>"`
Expected : PR ouverte vers `main` ; le merge revient au propriétaire.
