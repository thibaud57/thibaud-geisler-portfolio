---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "chantiers-donnees"
goal: "Poser le modèle et la logique métier des chantiers d'une mission avec leurs tâches, livrables, points ouverts et notes."
status: "implemented"
complexity: "L"
tdd_scope: "full"
execution: "subagent-driven"
model: "sonnet"
effort: "high"
depends_on: ["01-phases-cra-donnees-design.md"]
date: "2026-12-08"
---

# Données des chantiers d'une mission

## Scope

Couvre le schéma, la logique de domaine, les lectures, les Server Actions et les routes de fichier des chantiers d'une mission : le chantier (un epic du client), son markdown de détails à sections, ses tâches (les tickets de l'epic), ses livrables (fichier dans l'app, lien externe ou référence texte), ses points ouverts gardés avec leur résolution et ses notes datées. Exclut les écrans et les glyphes (sub-project 04), le pré-remplissage du CRA (05), les outils MCP (07) et les agents (08, 09) ; les tâches récurrentes de Notion ne sont pas reprises.

### État livré

À la fin de ce sub-project, on peut : faire passer les tests d'intégration qui créent un chantier sur une opportunité acceptée, cochent une tâche, font avancer un livrable et lui déposent un fichier, résolvent un point ouvert avec sa résolution et changent le statut du chantier.

## Dependencies

- `01-phases-cra-donnees-design.md` (statut: draft) : modèle de mission (opportunité `ACCEPTEE`), `src/lib/missions/`, `src/server/missions/` (dont `storage.ts` et `mission-data.ts`), `LOCKABLE_TABLES`, constructeurs de clés de `src/lib/asset-keys.ts`, références de l'écran Assets, `checkViolation` de `src/testing/matchers.ts`.

## Files touched

- **À modifier** : `prisma/schema.prisma` (enums `WorkstreamStatus`, `WorkstreamPriority`, `WorkstreamType`, `DeliverableStatus` ; modèles `Workstream`, `WorkstreamTask`, `WorkstreamDeliverable`, `WorkstreamOpenPoint`, `WorkstreamNote`, `WorkstreamLink` ; relation `Opportunity.workstreams`)
- **À créer** : `prisma/migrations/<horodatage>_workstreams/migration.sql` (tables, contraintes `CHECK` nommées `<Table>_<règle>_check`)
- **À modifier** : `src/lib/ids.ts` (`WorkstreamId`, `WorkstreamTaskId`, `WorkstreamDeliverableId`, `WorkstreamOpenPointId`, `WorkstreamNoteId`)
- **À créer** : `src/lib/missions/workstreams.ts` (libellés, gabarit des détails, tri du board, compteur de tâches, statut suivant d'un livrable, éléments d'une période)
- **À créer** : `src/lib/missions/deliverable-files.ts` (extensions et types de contenu admis, plafond)
- **À créer** : `src/lib/schemas/workstream.ts`, `src/lib/schemas/workstream-items.ts`
- **À modifier** : `src/lib/asset-keys.ts` (`deliverableFileKey`)
- **À créer** : `src/server/missions/workstreams.ts`, `src/server/missions/workstream-tasks.ts`, `src/server/missions/workstream-deliverables.ts`, `src/server/missions/workstream-open-points.ts`, `src/server/missions/workstream-notes.ts`
- **À modifier** : `src/server/missions/mission-data.ts` (un chantier compte comme donnée de mission)
- **À modifier** : `src/server/record-version.ts` (`Workstream` et `WorkstreamDeliverable` rejoignent `LOCKABLE_TABLES`)
- **À créer** : `src/server/missions/workstream-links.ts` (lier, délier deux chantiers de la même mission)
- **À créer** : `src/server/queries/workstreams.ts` (chantiers d'une mission pour la table et le board, détail d'un chantier, fichier d'un livrable par id pour la route de téléchargement)
- **À créer** : `src/server/actions/workstreams.ts` + `.types.ts`, `src/server/actions/workstream-items.ts` + `.types.ts`
- **À créer** : `src/app/admin/(protected)/api/deliverables/[id]/file/route.ts` (`POST` dépôt, `GET` téléchargement ; réutilise `contentDispositionOf` de `src/lib/assistant/attachments.ts`)
- **À modifier** : `src/proxy.ts` (route de dépôt exclue du matcher, comme `admin/api/attachments`)
- **À modifier** : `src/server/queries/assets.ts`, `src/server/actions/assets.ts` (un fichier de livrable est « utilisé »)
- **À modifier** : `src/testing/prisma.ts` (`resetDatabase`, `seedWorkstream`, seeds des éléments)
- **À créer** : les fichiers de test listés en § Tests à écrire
- **À modifier** : `docs/ARCHITECTURE.md` (`portfolio-admin` : `freelance/missions/livrables/` ; seconde route admin hors du matcher du proxy)
- **À modifier** : `docs/PRODUCTION.md` (dépôt des fichiers de livrable : 32 Mio, formats, route hors proxy)

## Architecture approach

- **Chantier = epic du client, rattaché à la mission** (opportunité `ACCEPTEE`, pas à une phase : BRAINSTORM § Feature 5). Modèles nommés en anglais comme le reste du schéma, schema `freelance` (`.claude/rules/prisma/schema-migrations.md`, `.claude/rules/prisma/data-modeling.md`).
- **Modèle** :
  - `Workstream` : `opportunityId` (`Restrict`), `title`, `status` (`WorkstreamStatus` : `BACKLOG`, `EN_COURS`, `FAIT`, `EN_PAUSE`, `ABANDONNE`, défaut `BACKLOG`), `priority` (`WorkstreamPriority` : `HAUTE`, `MOYENNE`, `BASSE`), `types` (`WorkstreamType[]` : `ANALYSE`, `ARCHITECTURE`, `DEVELOPPEMENT`, `CADRAGE`, `MENTORAT`, `OFFRES`, `FORMATION`, `SUPPORT`, `INFRA`, au moins un par `CHECK`), `estimatedDays` (`Float?`, positif, multiple de 0,5), `takenOn` (`@db.Date`, date de prise en charge), `details` (markdown optionnel).
  - `WorkstreamTask` (le ticket de l'epic) : `workstreamId` (`Cascade`), `label`, `group` optionnel, `ticketRef` optionnelle (« SEARCH-42 », lisible même sans accès à l'outil du client), `ticketUrl` optionnelle, `doneOn` (`@db.Date?`).
  - `WorkstreamDeliverable` : `workstreamId` (`Cascade`), `label`, `group` optionnel, `status` (`DeliverableStatus` : `PREVU`, `EN_COURS`, `EN_PAUSE`, `FAIT`, défaut `PREVU`), `statusChangedOn` (`@db.Date`) et au plus un emplacement par `CHECK` : fichier dans l'app (`fileKey` unique, `fileName`, `contentType`, `size`), lien externe (`url`), ou référence texte (`reference`, quand l'outil du client n'a pas d'URL accessible).
  - `WorkstreamOpenPoint` : `workstreamId` (`Cascade`), `text`, `openedOn` (`@db.Date`), `resolvedOn` (`@db.Date?`), `resolution` optionnelle, nulle tant que le point est ouvert (`CHECK`).
  - `WorkstreamNote` : `workstreamId` (`Cascade`), `date` (`@db.Date`, obligatoire), `text` (markdown court). Un fait sans date (équipe, stack retenue, origine de la demande) va dans les détails, pas en note.
  - Chantiers liés : relation simple entre deux chantiers de la même mission (`WorkstreamLink`, couple non ordonné unique, `Cascade`), lue des deux côtés avec le statut à jour de l'autre chantier ; pas de type de lien.
  - **Groupe** (« Lot 1 », « Epic 2 », « V1 ») : texte libre optionnel sur une tâche ou un livrable ; la lecture rend les éléments sans groupe d'abord, puis par groupe dans l'ordre de première apparition, avec un compteur par groupe ; les groupes proposés à la saisie sont ceux déjà employés dans le chantier.
  - L'ordre d'affichage des éléments est celui de leur création (`createdAt`) ; les notes se lisent de la plus récente à la plus ancienne. Pas d'ordre manuel : le board range par priorité puis `takenOn`, glisser une carte ne change que son statut (maquette).
- **Détails à sections `#`**, comme le corps Notion et comme les champs markdown du CRM : un chantier naît avec le gabarit `WORKSTREAM_DETAILS_TEMPLATE` (`# 🎯 Contexte` puis `# 🔗 Ressources`, glyphes comme `OPPORTUNITY_DETAILS_TEMPLATE` de `src/lib/crm/details-templates.ts`) ; entre les deux, des sections libres propres à chaque chantier, présentes dans 17 chantiers Notion sur 24 (« Architecture » pour un chantier de développement, « Objectifs & contraintes » pour un cadrage, « Protocole de comparaison » pour une analyse, « 🔁 Activités récurrentes » pour un chantier de support ou de mentorat, aucune pour un chantier simple). Le gabarit préremplit l'éditeur du formulaire à la création, et l'outil de création d'un agent le pose quand l'appel n'envoie aucun détail (07) ; le domaine garde `details` tel quel, vide compris, comme les fiches du CRM (décidé par le propriétaire le 2026-12-11). Un agent remplace une section seule par `resolveDetailsSection` (`src/server/crm/details-section.ts`, ADR-024). Les ressources y sont des lignes à référence texte, le lien en plus quand il existe.
- **Dates posées par le domaine** (« aujourd'hui » = `isoDayToDate(zonedIsoDay(now))`, `src/lib/date-time.ts`) : cocher une tâche pose `doneOn`, la décocher l'efface ; changer le statut d'un livrable pose `statusChangedOn` ; résoudre un point pose `resolvedOn`, le rouvrir efface `resolvedOn` et `resolution`. Dates choisies, aujourd'hui par défaut : `takenOn`, `openedOn`, la date d'une note.
- **Règles pures dans `src/lib/missions/workstreams.ts`** : libellés (`WORKSTREAM_STATUS_LABELS`, `WORKSTREAM_PRIORITY_LABELS`, `WORKSTREAM_TYPE_LABELS`, `DELIVERABLE_STATUS_LABELS`, les glyphes viennent au 04 à côté d'eux) ; tri du board ; compteur de tâches (faites sur total) ; statut suivant d'un livrable au clic (`PREVU` → `EN_COURS` → `FAIT`, `EN_PAUSE` hors cycle) ; notes d'une période, livrables `EN_COURS` ou `FAIT` dont le dernier changement tombe dans la période et points ouverts pendant la période, que lira le pré-remplissage du CRA (05) ; pas d'historique des changements de statut ; regroupement des éléments par groupe.
- **Logique de domaine dans `src/server/missions/`** en `DomainResult`, commune à l'admin et aux outils MCP (ADR-025) ; Server Actions minces (`getCurrentUser()` en première ligne hors de `createActionLogger`, `safeParse`, `revalidatePath(ADMIN_MISSIONS_PATH)`), sur les patterns du `01` (`.claude/rules/nextjs/server-actions.md`, `.claude/rules/nextjs/server-actions-security.md`, `.claude/rules/zod/validation.md`, `.claude/rules/zod/schemas.md`, `.claude/rules/typescript/conventions.md`).
- **Concurrence** : le formulaire du chantier prend `lockRow` puis `checkRecordVersion` (`.claude/rules/prisma/locking.md`) ; le changement de statut seul (glisser sur le board) et le remplacement d'une section des détails par un agent prennent `lockRow` sans version ; un élément (cocher, ajouter, résoudre) s'écrit seul, en une instruction, sans version : l'admin et un agent qui cochent la même tâche aboutissent au même état. Les opérations de fichier d'un livrable verrouillent sa ligne (`WorkstreamDeliverable` rejoint `LOCKABLE_TABLES`) pour relire `fileKey` avant de supprimer l'ancien objet.
- **Création** : `priority` est requise, `takenOn` vaut aujourd'hui quand elle n'est pas fournie (domaine), `status` vaut `BACKLOG` quand il n'est pas fourni : le formulaire du chantier (04) a un champ Statut, `workstreamInputSchema` porte donc `status` optionnel. `setWorkstreamStatus` reste pour les changements hors formulaire (glisser sur le board). Une création prend `lockRow(tx, "Opportunity", opportunityId)` en premier ordre de transaction, avant de lire le statut de l'opportunité : un passage hors `ACCEPTEE` concurrent est refusé d'un côté ou de l'autre (`updateOpportunity` prend le même verrou puis lit `hasMissionData`).
- **Patch** : une mise à jour prend `Partial<…Input>` : champ absent inchangé, `null` efface ; les champs effaçables (`estimatedDays`, `details`, `group`, `ticketRef`, `ticketUrl`, `resolution`) sont typés `T | null` dans les schémas (valeur vide du formulaire transformée en `null`), sans `.nullish()` ; `status`, `takenOn`, `openedOn` et la date d'une note, optionnels à la création et jamais nuls, restent inchangés quand ils sont absents.
- **Données commerciales** (tarif, jours-budget, conditions d'urgence, trouvées en texte dans 5 chantiers Notion) : hors du chantier, elles relèvent de la phase ou de l'opportunité (`01`).
- **Fichiers de livrable** : jusqu'à 32 Mio, formats `pdf`, `docx`, `xlsx`, `pptx`, `csv`, `txt`, `md`, `png`, `jpg`, `jpeg`, `webp` (table propre au livrable, `CONTENT_TYPE_MAP` et la route d'assets restant inchangés). Au-delà de la limite des Server Actions (10 Mo) et de la troncature du proxy, le dépôt passe par une route `POST /admin/api/deliverables/[id]/file` exclue du matcher (motif `admin/api/deliverables/[^/]+/file$`, `GET` compris), qui vérifie la session elle-même et répond 401, comme `/admin/api/attachments` (PRODUCTION.md § pièces jointes de l'assistant). Le corps est lu en entier (`request.formData()`, 32 Mio au plus en mémoire, acceptable en single-user) puis écrit par `PutObjectCommand` avec sa longueur : pas de `@aws-sdk/lib-storage`. L'extension décide du type, enregistré sous sa forme canonique de `deliverable-files.ts` et servi tel quel au `GET` ; le type annoncé par le navigateur est ignoré (`csv`, `md`, `txt` arrivent souvent vides ou génériques). Écriture et suppression par `putMissionFile` et `deleteMissionFile` (`src/server/missions/storage.ts` du `01`). Clé `freelance/missions/livrables/<id du chantier>/<uuid>.<ext>` sur `portfolio-admin` (`src/server/missions/storage.ts` du `01`), métadonnées en base ; le téléchargement passe par `GET` sur la même route, par id (`findDeliverableFileForAdmin`, `src/server/queries/workstreams.ts` : clé, nom et type enregistrés du livrable, `null` sans fichier), `Content-Disposition: attachment` écrit par `contentDispositionOf` (nom encodé RFC 8187, aucun caractère du nom ne passe tel quel dans l'en-tête), `no-store`. Un `id` qui n'est pas un id de livrable répond 404. Réponses du `POST` : 200 `{ ok: true }` ; 400 `{ code: <code> }` où `code` vaut `file_missing` (corps non multipart ou champ `file` absent) ou un code d'erreur du dépôt (`file_empty`, `file_too_large`, `file_type_not_allowed`), que l'écran (04) lit par `code` ; 401 sans session ; 404 livrable inconnu. Réponses du `GET` : 200, 401, 404 sans livrable ou sans fichier. Les formats bureautiques et texte sortent de la liste blanche de `validateAssetPath` : l'écran Assets ne peut déjà pas les supprimer (`deleteAsset` répond `invalid_path` avant toute précondition) ; `asset_in_use` protège les fichiers de livrable aux formats image et `pdf`, que la liste blanche laisse passer. Déposer un fichier remplace le lien ou la référence ; poser un lien ou une référence supprime le fichier ; supprimer le livrable ou le chantier supprime ses fichiers après commit.
- **Donnée de mission** : une opportunité qui porte un chantier ne peut plus quitter `ACCEPTEE` ni être supprimée (`hasMissionData` du `01`).
- **Logs** : `workstream:*`, `workstream_task:*`, `workstream_deliverable:*`, `workstream_open_point:*`, `workstream_note:*`, ids et tailles seulement, jamais un texte saisi (`.claude/rules/pino/usage.md`).
- **Tests** : règles pures en unit, domaine et lectures sur la base de test, R2 mocké, route testée par appel direct du handler (`.claude/rules/nextjs/tests.md`, `.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`).

## Acceptance criteria

### Scénario 1 : créer un chantier
**GIVEN** une opportunité acceptée chez Acme
**WHEN** l'admin crée « Refonte du moteur de recherche », priorité Haute, types Architecture et Développement, estimation 8 jours, prise en charge le 2027-01-04
**THEN** le chantier est enregistré en `BACKLOG`
**AND** sans aucun type, la création est refusée

### Scénario 2 : cocher une tâche
**GIVEN** un chantier avec deux tâches ouvertes, dont « Brancher la file d'événements » portant la référence « SEARCH-42 »
**WHEN** l'admin coche cette tâche le 2027-01-12
**THEN** `doneOn` vaut 2027-01-12 et le compteur vaut « 1 sur 2 »
**AND** la décocher efface `doneOn`

### Scénario 3 : faire avancer un livrable
**GIVEN** un livrable « Rapport de charge » `PREVU`
**WHEN** l'admin clique sa pastille le 2027-01-15, puis la reclique
**THEN** il passe à `EN_COURS` puis `FAIT`, `statusChangedOn` valant 2027-01-15

### Scénario 4 : où vit un livrable
**GIVEN** un livrable avec un lien externe
**WHEN** l'admin lui dépose une présentation `pptx` de 20 Mio
**THEN** le fichier est écrit sous `freelance/missions/livrables/<id du chantier>/<uuid>.pptx`, le lien est effacé
**AND** un fichier de 33 Mio ou une archive `zip` est refusé sans écriture

### Scénario 5 : résoudre un point ouvert
**GIVEN** un point « Accès à l'environnement de préproduction » ouvert le 2027-01-06
**WHEN** l'admin le résout le 2027-01-11 avec « Accès ouvert par l'équipe infra de Globex »
**THEN** le point reste en base avec `resolvedOn` 2027-01-11 et sa résolution et sort des points ouverts
**AND** le rouvrir efface la date et la résolution

### Scénario 6 : notes d'une période
**GIVEN** des notes datées des 2027-01-05, 2027-01-12 et 2027-01-19
**WHEN** les notes de la semaine du 2027-01-11 au 2027-01-15 sont lues
**THEN** seule la note du 2027-01-12 est rendue

### Scénario 7 : changer le statut d'un chantier
**GIVEN** un chantier `EN_COURS` avec une tâche ouverte
**WHEN** l'admin le glisse dans la colonne Fait
**THEN** il passe à `FAIT`, la tâche reste ouverte

### Scénario 8 : groupes et chantiers liés
**GIVEN** un chantier dont trois tâches portent le groupe « Lot 1 », deux le groupe « Lot 2 » et une aucun groupe et un second chantier de la même mission
**WHEN** le détail du premier chantier est lu après l'avoir lié au second
**THEN** la tâche sans groupe vient d'abord, puis « Lot 1 » et « Lot 2 » avec chacun son compteur
**AND** le lien apparaît des deux côtés avec le statut à jour de l'autre chantier ; lier un chantier d'une autre mission est refusé (`link_other_mission`)

### Scénario 9 : opportunité protégée
**GIVEN** une opportunité acceptée qui porte un chantier, sans phase
**WHEN** l'admin la repasse « En pause »
**THEN** l'écriture est refusée (`has_mission_data`)

## Tests à écrire

### Unit
- `src/lib/missions/workstreams.test.ts` :
  - tri du board : priorité Haute d'abord, puis `takenOn` le plus ancien
  - compteur de tâches faites sur total
  - statut suivant d'un livrable : `PREVU` → `EN_COURS` → `FAIT`, `FAIT` reste `FAIT`, `EN_PAUSE` → `EN_COURS`
  - notes d'une période, bornes incluses ; livrables `EN_COURS` ou `FAIT` dont le dernier changement tombe dans la période, `EN_PAUSE` exclu
  - regroupement : sans groupe d'abord, puis groupes dans l'ordre de première apparition, compteur par groupe
- `src/lib/schemas/workstream.test.ts` :
  - au moins un type, estimation au demi-jour, `ticketUrl` en `http(s)`
- `src/lib/missions/deliverable-files.test.ts` :
  - formats admis, `zip` et `exe` refusés, plafond de 32 Mio
- `src/lib/asset-keys.test.ts` :
  - clé de livrable gardée par la route admin
- `src/server/actions/workstreams.test.ts` :
  - refus sans session avant toute lecture (garde hors de l'instrumentation)
- `src/server/actions/assets.test.ts` :
  - suppression refusée (`asset_in_use`) pour une clé `pdf` référencée par un livrable

### Integration
- `src/server/missions/workstream-schema.integration.test.ts` :
  - `CHECK` : chantier sans type, estimation hors demi-jour, livrable à deux emplacements, résolution sur un point ouvert, lien aux ids non ordonnés
- `src/server/missions/workstreams.integration.test.ts` :
  - création sur opportunité acceptée, statut `BACKLOG` par défaut ou statut fourni, refus sinon (`opportunity_not_accepted`)
  - modification refusée sur version périmée (`stale`)
  - remplacement d'une section des détails, section absente refusée (`section_not_found`)
  - changement de statut seul, tâches inchangées
  - suppression : éléments supprimés, fichiers de livrable supprimés sur R2
- `src/server/missions/workstream-tasks.integration.test.ts` :
  - ajout avec référence de ticket, cocher et décocher (`doneOn`), suppression
- `src/server/missions/workstream-deliverables.integration.test.ts` :
  - changement de statut et sa date, dépôt d'un fichier qui efface le lien, lien posé qui supprime le fichier et son objet, objet supprimé si la transaction échoue
- `src/server/missions/workstream-open-points.integration.test.ts` :
  - ouverture à une date passée, résolution avec phrase, réouverture
- `src/server/missions/workstream-notes.integration.test.ts` :
  - ajout à la date du jour par défaut, ajout daté, modification, suppression
- `src/server/missions/workstream-links.integration.test.ts` :
  - lien lu des deux côtés, doublon inversé refusé (`already_linked`), lien vers soi refusé (`self_link`), autre mission refusée (`link_other_mission`), lien supprimé avec l'un des chantiers
- `src/server/queries/workstreams.integration.test.ts` :
  - chantiers d'une mission avec compteur de tâches et nombre de points ouverts, détail avec éléments ordonnés, points résolus à part
  - fichier d'un livrable par id, `null` sans fichier
- `src/app/admin/(protected)/api/deliverables/[id]/file/route.integration.test.ts` :
  - dépôt refusé sans session (401) avant toute lecture, dépôt accepté, dépôt refusé (400 `{ code }` : `file_missing`, `file_type_not_allowed`), livrable inconnu (404), téléchargement avec `Content-Disposition: attachment` portant le nom enregistré
- `src/server/crm/opportunities.integration.test.ts` :
  - quitter `ACCEPTEE` refusé avec un chantier (`has_mission_data`)

## Edge cases

- **Chantier passé à Fait avec des tâches ouvertes** : permis ; l'écran pourra le signaler (04).
- **Livrable sans emplacement** : permis (livrable prévu, pas encore produit).
- **Référence de ticket sans lien** : permis, c'est le cas d'un outil client inaccessible après la mission.
- **Point ouvert depuis une date future** : refusé (`opened_in_future`).
- **Note datée dans le futur** : permise (jalon prévu), elle ne compte dans une période que si sa date y tombe.
- **Dépôt interrompu** : aucun objet orphelin ne doit rester ; un échec de suppression R2 après commit est loggé en `warn` (`event: "workstream_deliverable:orphan_file"`).

## Architectural decisions

### Décision : forme de chaque élément du corps d'un chantier

**Options envisagées :**
- **A. Markdown pour ce qui s'explique, lignes pour ce qui se coche, se suit ou se date** : détails à sections ; tâches, livrables, points ouverts et notes en tables.
- **B. Un seul markdown, comme Notion** : corps à sections fixes, cases et pastilles dans le texte.

**Choix : A**

**Rationale :**
- Le compteur de tâches, la date de fait, l'avancement des livrables et les notes d'une semaine (lues par le CRA) se calculent sans relire du texte.
- Un agent coche ou ajoute une ligne précise au lieu de réécrire tout le corps, comme le font aujourd'hui la revue du matin et le bilan du soir.
- Décidé par le propriétaire le 2026-12-08, après comparaison visuelle.

### Décision : groupes, demandeur, chantiers liés

**Options envisagées :**
- **A. Structurer ce qui se répète et sert** : groupe optionnel sur tâches et livrables (6 chantiers Notion sur 24 découpent en lots ou epics), relation de chantiers liés (11 liens dont des statuts recopiés devenus faux) ; demandeur et canal laissés dans le Contexte (lus une fois, aucun flux ne s'en sert).
- **B. Tout laisser en texte, comme Notion** : préfixe dans le libellé, lien markdown vers l'autre chantier, demandeur en phrase.

**Choix : A**

**Rationale :**
- Fondé sur la lecture des 24 chantiers Notion (relevé du 2026-12-08) et non sur le gabarit seul.
- Décidé par le propriétaire le 2026-12-08, groupes choisis sur maquette comparée.

### Décision : point ouvert résolu

**Options envisagées :**
- **A. Gardé avec sa résolution** : date et phrase de résolution, historique replié.
- **B. Comme Notion** : le point disparaît, une note datée le remplace.

**Choix : A**

**Rationale :**
- Le lien entre le blocage et sa résolution reste lisible, sans note recopiée.
- Décidé par le propriétaire le 2026-12-08.

### Décision : emplacement d'un livrable

**Options envisagées :**
- **A. Fichier, lien ou référence** : l'app stocke le fichier (Drive devient une copie de secours, Feature 13), ou pointe vers l'externe, ou en garde la référence texte.
- **B. Lien ou référence seulement** : aucun fichier stocké.

**Choix : A**

**Rationale :**
- L'app devient la source des documents de mission, comme pour les pièces et les CRA (`01`).
- Une présentation dépasse les 10 Mo des Server Actions : d'où la route en flux, déjà éprouvée par les pièces jointes de l'assistant.
- Décidé par le propriétaire le 2026-12-08.
