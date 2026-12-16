# Écran des chantiers d'une mission : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** livrer la card Chantiers de la page Mission, en table ou en board, avec la création, le détail interactif et la suppression d'un chantier.

**Architecture:**
- **Données** : la page Mission charge, en une seule lecture, les chantiers de la mission choisie, chacun avec son détail.
- **Card** : une card client filtre (`useFacetedSearch`), puis rend une table (`CardTable` du 03) ou un board (`StatusBoard`, extrait d'`ActionsBoard`).
- **Détail** : un `DetailDialog` dont les blocs d'éléments sont des composants client qui appellent les Server Actions du 02.
- **Règles d'affichage** : pures, dans `src/lib/missions/workstream-view.ts`.

**Tech Stack:** Next.js 16 (App Router, Server Actions), React 19, shadcn/ui, ReUI `Kanban`, Vitest, lucide-react.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/04-ecran-chantiers-design.md`. Il s'appuie sur les interfaces des plans `02-chantiers-donnees.md` et `03-ecran-mission-phases.md` :
- `WorkstreamRow`, `WorkstreamDetail` ;
- `findWorkstreamForAdmin` ;
- `compareWorkstreams`, `taskProgress`, `groupItems`, `nextDeliverableStatus` ;
- libellés `WORKSTREAM_*_LABELS`, `DELIVERABLE_STATUS_LABELS`, `WORKSTREAM_DETAILS_TEMPLATE` ;
- actions de la Task 10 du `02` ;
- route `/admin/api/deliverables/[id]/file` ;
- `loadMissionPage`, `CardTable`, `viaLabel`, `NumberField` décimal du `03`.

## Global Constraints

- **Maquette et design system** : la maquette fait foi sur l'apparence (`.design-sync/maquette/Espace admin.dc.html`), le design system sur les composants. Lecture selon `.claude/rules/design/claude-design.md`.
  - Écrans de la maquette : card Chantiers de `isMissions`, `dlgChantierForm`, `dlgChantier`, `delete-chantier`.
  - Lignes de `docs/DESIGN.md` : « Tableau kanban », « Card à tableau (admin) », « Vue détail (admin) ».
- **Écarts tranchés** :
  - pas de colonne, champ ni filtre « Mission » ;
  - « Date demande » devient « Prise en charge » ;
  - le formulaire gagne « Détails » (markdown) ;
  - le board, dans sa card, prend la hauteur de son contenu.
- **Ordre des cards de la page** : Faits, Phases, Chantiers, Pièces.
- **Libellés** : « Chantiers », « Le travail réel de la mission, découpé en chantiers. », « Table », « Board », « Nouveau chantier », « Rechercher un chantier », « Filtres », « Tâches », « Prise en charge », « Chantier déplacé », « Au moins un type est requis. ».
- **Glyphes** :
  - statut : `BACKLOG` `CircleDot`, `EN_COURS` `CircleDashed`, `FAIT` `CircleCheck`, `EN_PAUSE` `CirclePause`, `ABANDONNE` `CircleX` ;
  - priorité : `HAUTE` `SignalHigh`, `MOYENNE` `SignalMedium`, `BASSE` `SignalLow` ;
  - types : `ANALYSE` `ScanSearch`, `ARCHITECTURE` `Blocks`, `DEVELOPPEMENT` `Code`, `CADRAGE` `Target`, `MENTORAT` `HeartHandshake`, `OFFRES` `Package`, `FORMATION` `Presentation`, `SUPPORT` `LifeBuoy`, `INFRA` `Server` ;
  - livrable : `PREVU` `Circle`, `EN_COURS` `CircleDashed`, `EN_PAUSE` `CirclePause`, `FAIT` `CircleCheck` ;
  - point ouvert `CircleAlert`, résolu `CircleCheck`.
- **Tons** : chantier `BACKLOG` muted, `EN_COURS` info, `FAIT` success, `EN_PAUSE` warning, `ABANDONNE` destructive ; livrable `PREVU` muted, `EN_COURS` info, `EN_PAUSE` warning, `FAIT` success.
- **Dialogs** : aucun dialog ne s'ouvre par-dessus le détail.
- **Textes** : « mission » ne désigne que l'opportunité acceptée (`.claude/rules/shadcn-ui/admin-textes.md`) ; apostrophe droite.
- **Tests** : AAA, noms en anglais au présent, données fictives (Acme, Globex), helpers dans `src/testing/`.
- **Commit** : aucun `git commit` pendant l'exécution.

## Review Focus

- **Détails d'une autre mission** : la page n'en reçoit aucun, même pour un client à deux missions. Test en Task 2.
- **Message de dépôt au pluriel et au singulier** : « 1 tâche reste ouverte », « 2 tâches restent ouvertes ». Test en Task 1.
- **Lien externe sans hôte lisible** (`https://example.com/x` comme `http://localhost:3000/doc`) : la puce montre l'hôte, jamais une URL entière qui déborde. Test en Task 1.
- **Board d'une mission sans chantier** : cinq colonnes vides, pas d'état vide de table. Test en Task 1 (`boardColumns([])`).
- **Glisser une carte quand l'action échoue** (session expirée, chantier supprimé) : la carte revient dans sa colonne avec le toast d'erreur. Contrôle en Task 10.

---

### Task 1 : glyphes, tons et règles d'affichage

**Files:**
- Modify: `src/lib/missions/workstreams.ts`
- Create: `src/lib/missions/workstream-view.ts`
- Test: `src/lib/missions/workstream-view.test.ts`

**Interfaces:**
- Consumes : `WorkstreamStatus`, `WorkstreamPriority`, `WorkstreamType`, `DeliverableStatus` (`@/generated/prisma/browser`), `compareWorkstreams` (Task 2 du `02`)
- Produces :
  - **Glyphes et tons** (`workstreams.ts`) :
    - `WORKSTREAM_STATUS_ICONS`, `WORKSTREAM_PRIORITY_ICONS`, `WORKSTREAM_TYPE_ICONS`, `DELIVERABLE_STATUS_ICONS`, de type `Record<…, IconComponent | null>` ;
    - `OPEN_POINT_ICON`, `RESOLVED_POINT_ICON` ;
    - `type WorkstreamTone = "muted" | "info" | "success" | "warning" | "destructive"` ;
    - `WORKSTREAM_STATUS_TONES: Record<WorkstreamStatus, WorkstreamTone>`, `DELIVERABLE_STATUS_TONES: Record<DeliverableStatus, WorkstreamTone>` ;
    - `TONE_TEXT_CLASS: Record<WorkstreamTone, string>` (`text-muted-foreground`, `text-info`, `text-success`, `text-warning`, `text-destructive`).
  - **Règles d'affichage** (`workstream-view.ts`) :
    - `WORKSTREAM_BOARD_ORDER: readonly WorkstreamStatus[] = ["BACKLOG", "EN_COURS", "FAIT", "EN_PAUSE", "ABANDONNE"]` ;
    - `boardColumns<T extends BoardRowLike>(rows: readonly T[]): { status: WorkstreamStatus; rows: T[] }[]`, avec `BoardRowLike` = les champs que lit `compareWorkstreams` plus `status` ;
    - `type DeliverableLocation = { kind: "file"; fileName: string; size: number } | { kind: "url"; url: string; host: string } | { kind: "reference"; reference: string } | { kind: "none" }` ;
    - `deliverableLocation(d: { fileName: string | null; size: number | null; url: string | null; reference: string | null }): DeliverableLocation` ;
    - `deliverableUploadMessage(refusal: { status: number; code: string | null }): string` ;
    - `openTasksMessage(open: number): string | null` (`null` à 0).

- [ ] **Step 1 : écrire les tests** (`workstream-view.test.ts`, project `unit`)
  - `it("lays out the five board columns in mockup order, empty ones included")` : `boardColumns([])` donne cinq colonnes vides dans l'ordre de `WORKSTREAM_BOARD_ORDER` (Review Focus)
  - `it("sorts the cards of a column by priority then taking date")` : deux `EN_COURS`, Moyenne du 2027-01-02 et Haute du 2027-01-10 ; la Haute vient d'abord
  - `it("reads where a deliverable lives")` : fichier « lot-1.pptx » 10 695 475 octets donne `kind: "file"` ; `https://example.com/doc/42` donne `{ kind: "url", host: "example.com" }` ; `http://localhost:3000/doc` donne `host: "localhost:3000"` ; référence « DOC-7 » donne `kind: "reference"` ; rien donne `kind: "none"` (Review Focus)
  - `it("explains a refused upload")` :
    - 400 `file_too_large` donne « Fichier trop lourd : 32 Mo au plus. » ;
    - 400 `file_type_not_allowed` donne « Format refusé : PDF, Office, CSV, texte ou image. » ;
    - 404 donne « Ce livrable n'existe plus. » ;
    - 401 donne « Session expirée : reconnectez-vous. »
  - `it("words the open tasks left after a move to done")` : 0 donne `null`, 1 donne « 1 tâche reste ouverte », 2 donne « 2 tâches restent ouvertes » (Review Focus)
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/missions/workstream-view.test.ts`, FAIL
- [ ] **Step 3 : implémenter** les tables (valeurs des Global Constraints) et les fonctions ; un code 400 inconnu ou un autre statut rend `GENERIC_ERROR_TOAST` (`src/lib/admin/toasts.ts`)
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 2 : lecture des chantiers d'une mission

**Files:**
- Modify: `src/server/queries/workstreams.ts`
- Test: `src/server/queries/workstreams.integration.test.ts` (ajout)

**Interfaces:**
- Consumes : `WorkstreamDetail` et la sélection de `findWorkstreamForAdmin` (Task 8 du `02`), `seedAcceptedOpportunity`, `seedWorkstream`
- Produces : `findMissionWorkstreamDetailsForAdmin(opportunityId: OpportunityId): Promise<WorkstreamDetail[]>`. Même sélection et même mise en forme que `findWorkstreamForAdmin`, factorisées dans une fonction commune, pour tous les chantiers de la mission, triés par `compareWorkstreams`. `WorkstreamDetail` étend `WorkstreamRow` : c'est l'unique lecture de la page, la table et le board en tirent leurs lignes.

- [ ] **Step 1 : écrire le test** : `it("returns the detail of every workstream of the mission and none of another mission")`. Acme a deux missions acceptées, chacune avec un chantier ; seule celle demandée revient, avec ses tâches groupées et ses champs de ligne (`taskProgress`, `openPointsCount`) (Review Focus).
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/queries/workstreams.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter**, en factorisant la sélection de `findWorkstreamForAdmin`
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 3 : cadre de board partagé

**Files:**
- Create: `src/components/features/admin/board/StatusBoard.tsx`
- Modify: `src/components/features/admin/prospecting-actions/ActionsBoard.tsx`

**Interfaces:**
- Consumes : `Kanban` (`src/components/reui/kanban.tsx`), le rendu actuel d'`ActionsBoard`
- Produces : `StatusBoard<S extends string, T extends { id: string }>(props)`, avec les props suivantes :
  - `columns: readonly { status: S; label: string; icon: IconComponent | null; iconClassName?: string; items: readonly T[] }[]` ;
  - `renderCard: (item: T) => ReactNode` ;
  - `cardLabel: (item: T) => string` ;
  - `onMove: (item: T, to: S) => void` ;
  - `onOpen: (item: T) => void` ;
  - `fillHeight?: true`.

  Il porte ce qu'`ActionsBoard` porte aujourd'hui : colonnes en `Card`, en-tête (glyphe, libellé au registre Label, compteur `Badge` `outline`), largeur minimale, glisser vers une autre colonne, clic et clavier sur une carte. `fillHeight` donne le comportement pleine hauteur de l'écran Actions.

- [ ] **Step 1 : extraire le cadre** et aligner `ActionsBoard` dessus (`fillHeight`, contenu de carte inchangé), sans changement de rendu ni de comportement
- [ ] **Step 2 : vérifier** : `just typecheck`, `just lint` et `pnpm vitest run --project unit` verts ; sur `just dev`, le board des actions de prospection rend et déplace une carte comme avant

---

### Task 4 : méta d'une section de vue détail

**Files:**
- Modify: `src/components/features/admin/detail/DetailDialog.tsx`
- Modify: `src/components/features/admin/display/TitledBlock.tsx`

**Interfaces:**
- Produces : `DetailSection` gagne `meta?: string`. `TitledBlock` gagne `meta?: string`, rendu après le titre en `text-xs` `text-muted-foreground` `tabular-nums`, sur la même ligne de base.

- [ ] **Step 1 : ajouter la prop** et la passer de `DetailDialog` à `TitledBlock`
- [ ] **Step 2 : vérifier** : `just typecheck` vert ; les vues détail existantes rendent à l'identique

---

### Task 5 : formulaire et suppression d'un chantier

**Files:**
- Create: `src/components/features/admin/missions/workstreams/WorkstreamFormDialog.tsx`
- Create: `src/components/features/admin/missions/workstreams/DeleteWorkstreamDialog.tsx`

**Interfaces:**
- Consumes :
  - `createWorkstreamAction`, `updateWorkstreamAction`, `deleteWorkstreamAction` et leurs états (`02`) ;
  - `WORKSTREAM_DETAILS_TEMPLATE` ;
  - `FormDialog`, `FormDialogForm`, `useFormActionSubmit`, `useSaveFeedback`, `RecordVersionField`, `FieldInput`, `SelectField`, `MultiSelectCombobox`, `NumberField` (`decimal`), `DateField`, `MarkdownEditorField`, `ConfirmDeleteDialog`.
- Produces :
  - `WorkstreamFormDialog(props: { opportunityId: OpportunityId; workstream: WorkstreamDetail | null; open: boolean; onOpenChange: (open: boolean) => void; onSaved?: (id: WorkstreamId) => void })` ;
  - `DeleteWorkstreamDialog(props: { workstream: { id: WorkstreamId; title: string } })`.

- [ ] **Step 1 : écrire le formulaire** d'après `dlgChantierForm` :
  - Titre (deux colonnes) ;
  - Statut et Priorité (`SelectField` avec glyphes, Backlog par défaut, priorité requise) ;
  - Type (`MultiSelectCombobox` avec glyphes, aide « Au moins un type est requis. ») ;
  - Estimation (j) (`NumberField decimal`, pas de 0,5) ;
  - Prise en charge (`DateField`, aujourd'hui par défaut) ;
  - Détails (`MarkdownEditorField` sur deux colonnes, prérempli de `WORKSTREAM_DETAILS_TEMPLATE` à la création) ;
  - titres « Nouveau chantier » ou « Modifier `<titre>` » ; `stale` par `STALE_RECORD_TOAST`.
- [ ] **Step 2 : écrire la suppression** : description « Ses tâches, livrables, points ouverts et notes disparaissent avec lui, fichiers compris. Pour un chantier arrêté, préférez le statut « Abandonné ». »
- [ ] **Step 3 : vérifier** : `just typecheck` et `just lint` verts (les deux dialogs sont ouverts par la card de la Task 6)

---

### Task 6 : card Chantiers, table et board

**Files:**
- Create: `src/components/features/admin/missions/workstreams/WorkstreamsCard.tsx`
- Create: `src/components/features/admin/missions/workstreams/workstream-columns.tsx`
- Create: `src/components/features/admin/missions/workstreams/WorkstreamsBoard.tsx`
- Modify: `src/app/admin/(protected)/missions/[companyId]/page.tsx`

**Interfaces:**
- Consumes :
  - Task 1 (glyphes, tons, `boardColumns`, `openTasksMessage`), Task 2, Task 3, Task 5 (`WorkstreamFormDialog`, `DeleteWorkstreamDialog`) ;
  - `CardTable`, `TableCardColumn` (Task 4 du `03`), `viaLabel` (Task 1 du `03`) ;
  - `useFacetedSearch`, `SearchInput`, `OptionsPopover`, `EnumBadge`, `BadgeList`, `TruncateTooltip`, `EditRowButton`, `Tabs`, `formatDays`, `formatDateOnly` ;
  - `setWorkstreamStatusAction` (`02`).
- Produces :
  - `WorkstreamsCard(props: { clientName: string; via: string | null; opportunityId: OpportunityId; workstreams: readonly WorkstreamDetail[] })`. `WorkstreamDetail` étend `WorkstreamRow` : la table et le board lisent les mêmes éléments. Le bouton « Nouveau chantier » et le bouton Modifier d'une ligne ouvrent `WorkstreamFormDialog`, la corbeille d'une ligne `DeleteWorkstreamDialog`. `?detail=` s'ajoute à la Task 7 par `useRowDetail`, qui garde les paramètres de l'adresse, `?mission=` compris.
  - `workstreamColumns(handlers): TableCardColumn<WorkstreamRow>[]`.
  - `WorkstreamsBoard(props: { rows: readonly WorkstreamRow[]; onOpen: (row: WorkstreamRow) => void })`.

- [ ] **Step 1 : écrire la card** d'après la card Chantiers de `isMissions` :
  - en-tête : titre, description, `Tabs` « Table » / « Board » (état local, Table par défaut), bouton « Nouveau chantier » qui ouvre `WorkstreamFormDialog` ;
  - dessous : `SearchInput` « Rechercher un chantier » et « Filtres » (`OptionsPopover`, facettes Statut, Priorité, Type avec compteurs) ;
  - filtrage et pagination par `useFacetedSearch`, recherche sur le titre.
- [ ] **Step 2 : écrire les colonnes** :
  - Titre (`TruncateTooltip` `font-medium`, puis pastille `outline` `text-warning` avec `OPEN_POINT_ICON` et le nombre de points ouverts quand il y en a) ;
  - Statut et Priorité (`EnumBadge`), Type (`BadgeList` avec glyphes) ;
  - Tâches (mono à droite, « faites/total »), Estimation (mono à droite, `formatDays`, `EmptyValue` sans estimation), Prise en charge (mono, `formatDateOnly`) ;
  - Actions (`EditRowButton` qui ouvre le formulaire, `DeleteWorkstreamDialog`).
- [ ] **Step 3 : écrire le board** sur `StatusBoard`, colonnes de `boardColumns` :
  - en-tête au ton du statut ;
  - carte : titre, badges des types et pastille des points, priorité `outline` à droite, pied mono « prise en charge » à gauche et « faites/total · estimation » à droite ;
  - glisser : mise à jour optimiste, `setWorkstreamStatusAction`, toast « Chantier déplacé », puis `openTasksMessage` vers Fait ; en cas d'échec, retour de la carte et `GENERIC_ERROR_TOAST`.
- [ ] **Step 4 : brancher la page** :
  - lire `findMissionWorkstreamDetailsForAdmin(mission.id)` pour la mission choisie par `loadMissionPage` ;
  - poser la card entre Phases et Pièces, avec `via` de `viaLabel(mission)`.
- [ ] **Step 5 : vérifier** : `just typecheck` et `just lint` verts ; sur `just dev`, scénarios 1 (hors détail), 6 et 8 du spec, table et board fidèles à la maquette à 1280px et à la largeur minimale

---

### Task 7 : détail, chantiers liés et tâches

**Files:**
- Create: `src/components/features/admin/missions/workstreams/workstream-detail.tsx`
- Create: `src/components/features/admin/missions/workstreams/WorkstreamLinksBlock.tsx`
- Create: `src/components/features/admin/missions/workstreams/WorkstreamTasksBlock.tsx`
- Create: `src/components/features/admin/missions/workstreams/GroupField.tsx`
- Modify: `src/components/features/admin/missions/workstreams/WorkstreamsCard.tsx`

**Interfaces:**
- Consumes :
  - Task 1, Task 4 (`meta`), Task 5 (`WorkstreamFormDialog`), Task 6 (`WorkstreamsCard`) ;
  - `useRowDetail` (mode adresse), `DetailDialog`, `headerBadge`, `markdownSection` ;
  - `linkWorkstreamsAction`, `unlinkWorkstreamsAction`, `addTaskAction`, `updateTaskAction`, `setTaskDoneAction`, `deleteTaskAction` (`02`).
- Produces :
  - `buildWorkstreamDetail(detail: WorkstreamDetail, context: { clientName: string; via: string | null; rows: readonly WorkstreamRow[]; onEdit: () => void }): DetailContent` ;
  - `GroupField(props: { id: string; name: string; groups: readonly string[]; defaultValue?: string | null })`.

- [ ] **Step 1 : brancher l'ouverture** :
  - `useRowDetail` sur `workstreams`, qui portent déjà leur détail ;
  - un clic sur une ligne, une carte ou un chantier lié écrit `?detail=<id>` par `useRowDetail` ;
  - « Modifier » ferme le détail (`closeThen`), ouvre `WorkstreamFormDialog`, puis rouvre le détail à l'enregistrement (`onSaved`).
- [ ] **Step 2 : écrire `buildWorkstreamDetail`** :
  - titre, sous-titre « `<client>` » suivi de « · `<via>` » ;
  - badges statut et priorité ;
  - bloc « Chantier » : type, estimation, prise en charge, `WorkstreamLinksBlock` en pleine largeur ;
  - bloc « Détails » (`markdownSection`) ;
  - bloc « Tâches » (méta « faites sur total ») en ligne pleine largeur ; les blocs « Livrables », « Points ouverts » et « Notes » s'ajoutent aux Tasks 8 et 9.
- [ ] **Step 3 : écrire `WorkstreamLinksBlock`** : lien vers le détail du chantier lié avec son statut (`EnumBadge`), croix de retrait, combobox d'ajout limité aux autres chantiers de la mission non encore liés
- [ ] **Step 4 : écrire `WorkstreamTasksBlock` et `GroupField`** :
  - `detail.taskGroups` (sans groupe d'abord, compteur par groupe) ;
  - case `Checkbox` vers `setTaskDoneAction`, libellé barré une fois fait, puce de la référence (lien si `ticketUrl`), date de fait en mono ;
  - au survol, crayon pour l'édition en place (libellé, référence, lien, groupe) et corbeille (toast « Tâche supprimée ») ;
  - ajout en pied : libellé « Ajouter une tâche, Entrée pour valider » et `GroupField` ;
  - `GroupField` : saisie libre avec les groupes du chantier en suggestion (`Popover` + `Command`).
- [ ] **Step 5 : vérifier** : `just typecheck` vert ; sur `just dev`, scénarios 1 (gabarit des détails), 3 et 7 du spec (Retour remonte au premier chantier)

---

### Task 8 : livrables

**Files:**
- Create: `src/components/features/admin/missions/workstreams/WorkstreamDeliverablesBlock.tsx`
- Modify: `src/components/features/admin/missions/workstreams/workstream-detail.tsx`

**Interfaces:**
- Consumes :
  - Task 1 (`deliverableLocation`, `deliverableUploadMessage`, tons) ;
  - `DELIVERABLE_FILE_TYPES` (`src/lib/missions/deliverable-files.ts` du `02`) ;
  - `addDeliverableAction`, `updateDeliverableAction`, `advanceDeliverableAction`, `detachDeliverableFileAction`, `deleteDeliverableAction` (`02`) ;
  - `GroupField` (Task 7), `DropdownMenu`, `Popover`.
- Produces : `WorkstreamDeliverablesBlock(props: { workstreamId: WorkstreamId; groups: readonly string[]; deliverableGroups: WorkstreamDetail["deliverableGroups"] })`, posé par `buildWorkstreamDetail` en ligne pleine largeur, sous « Tâches »

- [ ] **Step 1 : écrire la ligne** :
  - pastille du statut au ton du statut, bouton nommé « Passer à `<statut suivant>` », vers `advanceDeliverableAction` ;
  - libellé ;
  - puce de l'emplacement : fichier avec lien `GET /admin/api/deliverables/<id>/file`, nom et taille ; lien externe avec l'hôte, nouvel onglet ; référence en texte ;
  - date du dernier changement en mono.
- [ ] **Step 2 : écrire le menu « … »** :
  - **Déposer un fichier** : sélecteur natif, `accept` dérivé de `DELIVERABLE_FILE_TYPES`, `fetch` `POST` en `multipart/form-data` (champ `file`) ; « Dépôt… » sur la ligne pendant l'envoi ; `router.refresh()` au succès ; toast de `deliverableUploadMessage` au refus ;
  - **Poser un lien** et **Poser une référence** : popover d'une saisie, vers `updateDeliverableAction` ;
  - **Mettre en pause** ou **Reprendre** ;
  - **Modifier** : édition en place du libellé et du groupe ;
  - **Supprimer** : popover de confirmation « Supprimer ce livrable et son fichier ? ».
- [ ] **Step 3 : écrire l'ajout** en pied : libellé et `GroupField`
- [ ] **Step 4 : vérifier** : `just typecheck` vert ; sur `just dev`, scénario 4 du spec (un `pptx` déposé puis téléchargé, un `zip` refusé avec son message)

---

### Task 9 : points ouverts et notes

**Files:**
- Create: `src/components/features/admin/missions/workstreams/WorkstreamOpenPointsBlock.tsx`
- Create: `src/components/features/admin/missions/workstreams/WorkstreamNotesBlock.tsx`
- Modify: `src/components/features/admin/missions/workstreams/workstream-detail.tsx`

**Interfaces:**
- Consumes :
  - `addOpenPointAction`, `updateOpenPointAction`, `resolveOpenPointAction`, `reopenOpenPointAction`, `deleteOpenPointAction`, `addNoteAction`, `updateNoteAction`, `deleteNoteAction` (`02`) ;
  - `OPEN_POINT_ICON`, `RESOLVED_POINT_ICON`, `MarkdownContent`, `OptionalDateField` ou `DateField`, `Popover`.
- Produces :
  - `WorkstreamOpenPointsBlock(props: { workstreamId: WorkstreamId; openPoints: WorkstreamDetail["openPoints"]; resolvedPoints: WorkstreamDetail["resolvedPoints"] })` ;
  - `WorkstreamNotesBlock(props: { workstreamId: WorkstreamId; notes: WorkstreamDetail["notes"] })`.
  - `buildWorkstreamDetail` pose ces deux blocs en ligne pleine largeur, sous « Livrables », dans l'ordre Points ouverts puis Notes.

- [ ] **Step 1 : écrire les points ouverts** :
  - ligne : `OPEN_POINT_ICON` `text-warning`, texte, « depuis » et sa date en mono, bouton « Résoudre » ;
  - « Résoudre » ouvre un popover avec « Résolution (facultatif) », vers `resolveOpenPointAction` ;
  - historique replié « `<n>` résolu » ou « `<n>` résolus » : `RESOLVED_POINT_ICON` `text-success`, texte barré, « ouvert → résolu » en mono, résolution dessous, « Rouvrir » ;
  - au survol, crayon et corbeille ;
  - ajout en pied : texte et date « depuis » (aujourd'hui par défaut, pas de date future).
- [ ] **Step 2 : écrire les notes** :
  - de la plus récente à la plus ancienne, date en mono puis texte en `MarkdownContent` ;
  - au survol, crayon et corbeille ;
  - ajout en pied : date (aujourd'hui par défaut) et « Ajouter une note… ».
- [ ] **Step 3 : vérifier** : `just typecheck` vert ; sur `just dev`, scénario 5 du spec (la pastille des points disparaît de la table)

---

### Task 10 : gate qualité et état livré

- [ ] **Step 1 : quality gate** : `just lint`, `just typecheck`, `just test`, tout vert
- [ ] **Step 2 : `/verify` de l'état livré**, selon la recette `.claude/skills/verify/SKILL.md` :
  1. Créer un chantier depuis la page Mission.
  2. Le glisser de Backlog à En cours sur le board.
  3. Dans son détail, cocher une tâche.
  4. Faire avancer un livrable et lui déposer un fichier, puis le télécharger.
  5. Résoudre un point ouvert avec sa phrase.
  6. Couper la session dans un autre onglet, glisser une carte et constater son retour avec le toast d'erreur (Review Focus).
  7. Capturer table, board et détail à 1280px et à la largeur minimale, en clair et en sombre.
