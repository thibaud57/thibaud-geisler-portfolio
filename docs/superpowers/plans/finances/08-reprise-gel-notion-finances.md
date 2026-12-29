# Reprise et gel des finances Notion : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** reprendre dans l'app, par les outils du domaine finances, le budget, les placements, les prêts et les comptes tenus dans Notion, contrôler les totaux contre Notion, geler les bases Budget et Portefeuille et retirer la reprise provisoire des fichiers en clair.

**Architecture:**
- Une session Claude lit Notion, puis écrit hors de tout dépôt un `reprise.json` et un `releve.md`.
- Elle écrit en production par les outils `crm_*`, `finances_*` et `comptabilite_*`, lot par lot, chaque lot sur une proposition acceptée puis relu.
- Le retrait de `encryptExistingFiles` est le seul diff du dépôt, sur sa propre branche.
- Exécution inline : chaque geste du propriétaire (réponses, accord de gel, lecture d'un écran, PR du toolkit) est un point de reprise.

**Tech Stack:** MCP Notion (plugin officiel), serveurs MCP de production du portfolio, TypeScript, Vitest, git.

**Spec:** `docs/superpowers/specs/finances/08-reprise-gel-notion-finances-design.md`. Précédent : `docs/superpowers/plans/domaine-freelance-comptabilite/06-reprise-gel-notion-comptabilite.md` (gel, relevé, points de reprise). Il s'appuie sur les plans du même dossier :
- `01` : `encryptExistingFiles`, `isEncryptedPrivateFile`, `PRIVATE_FILE_HEADER_BYTES`, `fakeBucket` ;
- `02` à `06` : règles du coût par mois, du minimum vital, des phases d'un prêt, du versé d'un relevé, du plafond (`microCeiling` de l'entité `accounting-rate`, `06`) ;
- `07` : entités et entrées des outils `finances_*`, skill `finances-doc`.

## Global Constraints

- **Calendrier** : après la release qui porte 01 à 07, depuis le checkout principal du portfolio, dossier du toolkit sur la branche `feat/finances-app`. Les Tasks 1 à 7 ne touchent aucun fichier du dépôt.
- **Données hors du dépôt** : `reprise.json`, `releve.md` et `fichiers/` sous `~/reprise-finances/`. Aucun nom réel, identifiant Notion, montant ni établissement dans un fichier du dépôt, un message de commit ou un titre de PR.
- **Écritures** : contrat de `.claude/CLAUDE.md` § Écritures dans l'app du toolkit. Détail d'abord dans le fil, une ligne `- ` par écriture, puis une question `Proposition` (`Accepter`, `Refuser`) de 300 caractères au plus. Dix écritures au plus par proposition, une seule entité, trois suppressions au plus. `crm_fetch_company_logo` compte pour une écriture. Une erreur d'outil se traite selon sa section « Erreur d'un outil après Accepter ».
- **Noms et unités des champs** : ceux que décrivent les outils (`tools/list`), jamais devinés. Montants en euros, taux d'un prêt en pourcentage annuel, part cible en pourcentage entier, jours `AAAA-MM-JJ`.
- **Rien ne s'invente** : une valeur obligatoire que ni Notion, ni un document, ni le propriétaire ne donne laisse sa fiche hors de la reprise, listée au relevé. Le versé d'un relevé ne s'estime jamais.
- **Lecture de Notion** : modes `rows` et `view` de `notion-query-data-sources`, jamais `sql`. Code d'une formule par `notion-fetch` de son `formulaCode://`.
- **Correspondances et règles** : tableaux et règles du spec. Un point non tranché passe au relevé.
- **Secrets** : aucune clé d'API lue ni affichée, `.env` jamais lu.
- **Docs du dépôt** (Task 8) : chacune par son skill (`production-doc`, `verify-creator`, `rules-doc`), en remplaçant ce qui devient faux.
- **tdd_scope none** : aucun test écrit. La reprise se vérifie par la relecture de chaque lot et les contrôles de la Task 5, le retrait par les tests existants de `src/server/assets` et la recette `/verify`.

## Review Focus

- **Montant saisi deux fois** : ligne `Invest` ou ligne de prêt du Budget créée en dépense. Contrôle des destinations en Task 3, vue Tout du Budget en Task 5.
- **Fiche créée deux fois** après une erreur d'outil ou une reprise interrompue : `finances_query` avant toute nouvelle tentative, identifiants notés dans `written` au fil des lots (Task 4).
- **Palier écrit avec une fin** : il scinde l'amortissement, qui reprend ensuite aux anciennes conditions. Relecture des phases de chaque prêt en Task 4.
- **Versé ou restant dû reconstitué** faute de source : la fiche reste au relevé. Relecture de `reprise.json` par le propriétaire en Task 3.
- **Objet privé en clair après le retrait** : refusé à la lecture, plus rien ne le chiffre. Contrôle du bucket de dev en Task 8.

---

### Task 1 : prérequis et dossier de reprise

**Files:** aucun dans le dépôt (`~/reprise-finances/`)

- [ ] **Step 1 : lire les règles** : `.claude/CLAUDE.md` § Écritures dans l'app et `.claude/skills/finances-doc/SKILL.md` du toolkit (branche `feat/finances-app`), puis la description de chaque outil `finances_*`, de `crm_create`, `crm_fetch_company_logo` et de l'entité `accounting-rate` de `comptabilite_update`.
- [ ] **Step 2 : contrôler les accès** : `finances_query` sur chaque entité (`expense`, `loan`, `placement`, `bank-account`, `forecast-scenario`), `crm_search` et `comptabilite_query` sur `accounting-rate` répondent depuis le poste.

Expected: chaque lecture répond ; les cinq listes de finances sont vides. Une fiche présente : arrêt, la session la nomme, le propriétaire la supprime.

- [ ] **Step 3 : créer `~/reprise-finances/`** avec `fichiers/` et un `releve.md` qui porte la date et les comptes vides de la Step 2.
- [ ] **Step 4 : point de reprise (propriétaire)** : il range dans `fichiers/` les documents de prêt et les rapports annuels qu'il a et prépare ses réponses (banque, solde et date de chaque compte ; restant dû daté de chaque prêt et celui du 31 décembre précédent ; phase accordée ou non par le prêteur).

---

### Task 2 : gel et lecture de référence

**Files:** aucun dans le dépôt

- [ ] **Step 1 : gel (session, sur accord du propriétaire)** : `notion-update-data-source` sur chacune des deux bases, `description` « Gelée le AAAA-MM-JJ, lecture seule : ces données vivent dans l'espace admin du portfolio. ». Date notée dans `releve.md`.
- [ ] **Step 2 : lire les deux bases en entier**, contenu de chaque page de ligne compris, et le code des formules `Monthly Cost` et `Annual Cost`. Comptes notés dans `releve.md` : lignes par base, par `Frequency`, par étiquette de `Subscription Type`, par `Statut`.
- [ ] **Step 3 : lire les pages** de stratégie de prêt, de stratégie de versement, de trésorerie et de comptabilité : prêts et leurs faits écrits, rôle de chaque compte, établissement de chaque placement, chiffre du minimum vital. Ce qui manque à une fiche se note dans `releve.md`.

---

### Task 3 : fichier de reprise et relevé

**Files:** aucun dans le dépôt (`~/reprise-finances/reprise.json`, `releve.md`)

**Interfaces:**
- Produces : `reprise.json`, clés
  - `frozenOn` ;
  - `companies[]` : `ref`, `existingId` ou les champs de `crm_create` (`name`, `slug`, `types`, `websiteUrl`, `details: null`) ;
  - `bankAccounts[]`, `expenses[]`, `loans[]` (avec `phases[]` et `balances[]`), `placements[]` (avec `statements[]`, `file` facultatif) : `ref`, `source` (adresse de la ligne ou de la page Notion), champs de l'outil, `companyRef`, bloc `notion` des valeurs à comparer (`monthlyCost` ; `budgetPayment`, `budgetInsurance` ; `value`, `updatedOn`, `dca`, `targetFraction`, `investAmount`) ;
  - `microCeilings[]` : `rateId`, `microCeiling` ;
  - `loanDocuments[]` : `loanRef`, `file`, `name` ;
  - `skipped[]` : `source`, `reason` ;
  - `written` : `ref` → identifiant rendu par l'app, rempli par la Task 4.

- [ ] **Step 1 : donner une destination à chaque ligne du Budget** selon le tableau du spec : dépense, versement d'un placement, montant d'un prêt, non reprise avec sa raison.
- [ ] **Step 2 : écrire les fiches** : dépenses, placements et leurs relevés, prêts avec leurs phases à venir et leurs restants dus, comptes, entreprises (`crm_search` d'abord, `existingId` pour une entreprise trouvée).
- [ ] **Step 3 : écrire `releve.md`**, une ligne par point, avec ses valeurs en cause : usage d'une ligne `Business` et `Personal`, catégorie proposée, statut d'un placement `Terminé`, rapprochement d'une ligne `Invest` et de son placement, montants divergents, date de palier calculée, livret présent des deux côtés, charge citée par une page et absente de la base, valeur manquante.
- [ ] **Step 4 : contrôler le fichier**

Expected: comptes par destination égaux au nombre de lignes du Budget ; chaque ligne du Portefeuille en `placements` ou en `skipped` ; chaque `companyRef` résolu ; aucun `paidIn` sur le plus ancien relevé d'un placement ; aucun prêt sans restant dû daté ; phases d'un prêt sans chevauchement, seules `DIFFERE` et `SUSPENSION` portant une fin.

- [ ] **Step 5 : point de reprise (propriétaire)** : il tranche chaque point de `releve.md` et relit `reprise.json`. La session applique ses réponses, rejoue la Step 4, puis relit les deux bases et les compare à la lecture de la Task 2 : un écart renvoie à la Step 1.

---

### Task 4 : écritures par lots

**Files:** aucun dans le dépôt

Chaque lot : détail dans le fil, proposition, écritures, relecture par `finances_fetch` (ou `crm_fetch`) de chaque fiche contre `reprise.json`, identifiants notés dans `written`. Un écart se corrige par une nouvelle proposition avant le lot suivant.

- [ ] **Step 1 : entreprises** : cinq `crm_create` et leurs cinq `crm_fetch_company_logo` par proposition. Un `slug` déjà pris ou un logo en échec passe au relevé sans arrêter le lot.
- [ ] **Step 2 : comptes** (`bank-account`).
- [ ] **Step 3 : dépenses** (`expense`), dix par proposition.
- [ ] **Step 4 : prêts** : un `loan` par proposition avec sa situation de départ, puis dans la proposition suivante ses `loan-phase` dans l'ordre des dates et son second `loan-balance`.

Expected, par prêt : `finances_fetch` rend les phases de `reprise.json` sans phase de reprise imprévue, une date de fin calculée et la mensualité du moment attendue.

- [ ] **Step 5 : placements** (`placement`), puis leurs `placement-statement` du plus ancien au plus récent.
- [ ] **Step 6 : plafond** : `comptabilite_update` de `microCeiling` sur chaque taux de `microCeilings`.
- [ ] **Step 7 : reprise après interruption** : relire chaque entité par `finances_query`, rapprocher les fiches de `reprise.json` par leur libellé, compléter `written`, reprendre au premier lot non écrit.

---

### Task 5 : contrôles

**Files:** aucun dans le dépôt

- [ ] **Step 1 : contrôles de la session**, résultats dans `releve.md`, chaque écart avec ses deux valeurs et sa raison :
  - coût par mois de chaque dépense contre `notion.monthlyCost`, pour les lignes mensuelles, trimestrielles et annuelles ;
  - mensualité et assurance de la phase du jour de chaque prêt, sommées, contre les lignes de prêt du Budget ;
  - versement mensuel de chaque placement contre `notion.investAmount` et `notion.dca` ;
  - relevé daté `notion.updatedOn` contre `notion.value`, part cible contre `notion.targetFraction` × 100 ;
  - minimum vital recalculé depuis les montants Notion par la règle de l'app (coûts par an des dépenses reprises et douze mensualités de chaque prêt, divisés par 12, arrondis une fois), noté avec la somme des `Monthly Cost` hors `Invest` et le chiffre de la page de trésorerie.
- [ ] **Step 2 : point de reprise (propriétaire)** : en production, il lit l'indicateur Minimum vital de Budget, vue Tout, et le compare au chiffre de la Step 1 ; il parcourt les vues Prêts et Versements, Dettes, Investissement et Trésorerie.

Expected: minimum vital égal ; aucune dépense qui soit un versement ou une mensualité ; chaque prêt avec son restant dû et sa date de fin ; chaque placement avec sa valeur ; chaque compte avec son solde.

- [ ] **Step 3 : corriger** ce que les contrôles relèvent, par `finances_update` ou `finances_delete` sur proposition, puis rejouer la Step 1 sur les fiches touchées.

---

### Task 6 : fichiers

**Files:** aucun dans le dépôt

- [ ] **Step 1 : déposer**, les contrôles de la Task 5 passés : par proposition, une ligne par dépôt (`- <Entité> : <emplacement> depuis <nom du fichier local>`), puis `finances_upload` (document d'un prêt avec son `name`, rapport d'un relevé) et la commande qu'il rend. Un fichier au-delà du plafond de l'outil se dépose à l'écran.
- [ ] **Step 2 : vérifier** : `finances_fetch` de chaque prêt liste ses documents, celui de chaque relevé dit son rapport ; le propriétaire ouvre un document et un rapport depuis l'admin.

---

### Task 7 : pages Notion et toolkit

**Files:** aucun dans le dépôt

- [ ] **Step 1 : callouts (session, sur accord du propriétaire)** : en tête de chaque page qui porte un chiffre repris, `<callout icon="ℹ️" color="blue_bg">` qui dit que ce chiffre se lit dans l'espace admin du portfolio depuis la date du gel, sans autre changement de la page.
- [ ] **Step 2 : point de reprise (propriétaire)** : fusion de la PR `feat/finances-app` du toolkit ; un défaut du playbook relevé pendant la reprise s'y corrige d'abord.

---

### Task 8 : retrait de la reprise provisoire des fichiers

**Files:**
- Delete: `src/server/assets/encrypt-existing-files.ts`, `src/server/assets/encrypt-existing-files.test.ts`
- Modify: `src/instrumentation.ts`, `src/server/assets/private-files.ts`, `src/server/assets/private-files.test.ts`, `src/testing/r2.ts`
- Modify: `.claude/rules/nextjs/assets.md`, `docs/PRODUCTION.md`, `.claude/skills/verify/SKILL.md`

- [ ] **Step 1 : contrôler le prérequis** : le log du dernier démarrage de production (propriétaire) et celui du dernier `just dev` ne portent aucun `private_files:`. Sinon arrêt : des fichiers restent en clair.
- [ ] **Step 2 : branche** `refactor/retrait-reprise-fichiers` depuis `develop` à jour.
- [ ] **Step 3 : retirer** le module, son test et son appel dans `register()` ; puis chaque export de `private-files.ts` et chaque branche de `fakeBucket` restés sans appelant.

Run: `grep -rn "isEncryptedPrivateFile\|PRIVATE_FILE_HEADER_BYTES\|encryptExistingFiles\|encrypt-existing" src`
Expected: aucune ligne hors d'un usage interne à `private-files.ts`.

- [ ] **Step 4 : docs**
  - `.claude/rules/nextjs/assets.md` : un fichier privé n'entre dans le bucket que par l'app ou ses outils, un objet posé en clair dans un dossier privé restant illisible ;
  - `docs/PRODUCTION.md` § Niveaux : événements `private_files:encrypted` et `private_files:encryption_failed` retirés ;
  - `.claude/skills/verify/SKILL.md` : ligne de flux des fichiers privés sans `encrypt-existing-files.ts` ni second démarrage, § Image de production sans l'attendu `private_files:encryption_failed`.

Run: `grep -rn "private_files:\|encrypt-existing" docs/PRODUCTION.md .claude/skills/verify/SKILL.md .claude/rules`
Expected: aucune ligne.

- [ ] **Step 5 : vérifier**

Run: `just vitest src/server/assets`, puis `just typecheck`, `just lint` et `just build`
Expected: PASS, sortie du build sans `private_files:`.

- [ ] **Step 6 : contrôler sur l'app lancée** (`/verify`, flux des fichiers privés) : une facture, une facture d'achat, une pièce contractuelle et le PDF d'un CRA s'ouvrent ; l'objet brut d'un PDF fictif déposé sur une facture d'essai commence par `TGPF` ; `just logs` sans `private_files:`. Supprimer la facture d'essai.

---

### Task 9 : fin de la reprise

**Files:** aucun dans le dépôt

- [ ] **Step 1 : supprimer** `~/reprise-finances/reprise.json` et `releve.md`, une fois la production contrôlée (Task 5) et les fichiers déposés (Task 6). Les fichiers de `fichiers/` restent au propriétaire. Supprimer aussi, sur sa confirmation, le fichier local de préparation de la Feature 7 (hors dépôt) : plus rien ne s'en sert.
- [ ] **Step 2 : vérifier**

Run: `git status --short`
Expected: les seuls fichiers de la Task 8, aucun fichier de reprise dans le dépôt.

- [ ] **Step 3 : point de reprise (propriétaire)** : PR de la Task 8 vers `develop`, titrée `refactor(assets):`. Elle ne déclenche aucune release : le retrait atteint la production avec la suivante, où le scénario 10 du spec se contrôle une seconde fois.
