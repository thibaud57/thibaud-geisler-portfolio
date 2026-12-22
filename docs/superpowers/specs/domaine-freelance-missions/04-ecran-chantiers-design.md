---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "ecran-chantiers"
goal: "Livrer la card Chantiers de la page Mission, en table ou en board, avec la création, le détail interactif et la suppression d'un chantier."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["02-chantiers-donnees-design.md", "03-ecran-mission-phases-design.md"]
date: "2026-12-08"
---

# Écran des chantiers d'une mission

## Scope

Couvre :
- la card Chantiers de la page Mission : recherche, filtres, table, board par statut en glisser-déposer ;
- le formulaire d'un chantier, détails markdown compris ;
- le détail interactif : tâches, livrables, points ouverts, notes et chantiers liés s'y ajoutent, s'y modifient et s'y suppriment ;
- la suppression d'un chantier ;
- les glyphes des statuts, priorités, types et statuts de livrable.

Exclut :
- le pré-remplissage du CRA (05) ;
- l'accueil (06) ;
- les outils MCP et les agents (07 à 09).

### État livré

À la fin de ce sub-project, `/verify` déroule le parcours suivant :
- créer un chantier depuis la page Mission ;
- le glisser de Backlog à En cours sur le board ;
- dans son détail, cocher une tâche, faire avancer un livrable et lui déposer un fichier, puis résoudre un point ouvert avec sa phrase.

## Dependencies

- `02-chantiers-donnees-design.md` (statut: draft) : modèles, règles et libellés de `src/lib/missions/workstreams.ts`, lecture `findWorkstreamForAdmin`, Server Actions du chantier et de ses éléments, route de fichier des livrables.
- `03-ecran-mission-phases-design.md` (statut: draft) : page Mission et son chargement `loadMissionPage`, mission choisie, corps de table `CardTable` (extrait de `TableCard`), `viaLabel`.

## Références de design

- **Maquette** : écran `isMissions`, card Chantiers (onglets Table et Board, recherche, filtres, table, board, pagination), modale `dlgChantierForm`, modale `dlgChantier`, confirmation `delete-chantier`.
- **Design system** : Card, Tabs, SearchInput, FacetFilter, Checkbox, Kanban, Table, Badge, BadgeList, TruncateTooltip, EmptyValue, EmptyState, RowActionButton, PaginationFooter, DetailDialog, TitledBlock, MarkdownContent, Dialog, ConfirmDeleteDialog, Popover, DropdownMenu, Command, Input, Select, MultiSelectCombobox, DateField, Button, Toast.
- **Règle de lecture** : `.claude/rules/design/claude-design.md`. Ce que la maquette ne dessine pas (édition des tâches, livrables, points ouverts, notes et groupes) suit § Architecture approach > Éléments, tiré du rendu comparé et validé par le propriétaire au 02.

## Files touched

- **À créer** : `src/components/features/admin/missions/workstreams/WorkstreamsCard.tsx` (en-tête, onglets, recherche, filtres, table ou board)
- **À créer** : `src/components/features/admin/missions/workstreams/workstream-columns.tsx` (colonnes de la table)
- **À créer** : `src/components/features/admin/missions/workstreams/WorkstreamsBoard.tsx`
- **À créer** : `src/components/features/admin/missions/workstreams/WorkstreamFormDialog.tsx`
- **À créer** : `src/components/features/admin/missions/workstreams/DeleteWorkstreamDialog.tsx`
- **À créer** : `src/components/features/admin/missions/workstreams/workstream-detail.tsx` (`buildWorkstreamDetail`)
- **À créer** : `src/components/features/admin/missions/workstreams/WorkstreamTasksBlock.tsx`
- **À créer** : `src/components/features/admin/missions/workstreams/WorkstreamDeliverablesBlock.tsx`
- **À créer** : `src/components/features/admin/missions/workstreams/WorkstreamOpenPointsBlock.tsx`
- **À créer** : `src/components/features/admin/missions/workstreams/WorkstreamNotesBlock.tsx`
- **À créer** : `src/components/features/admin/missions/workstreams/WorkstreamLinksBlock.tsx`
- **À créer** : `src/components/features/admin/missions/workstreams/GroupField.tsx` (texte libre avec les groupes du chantier en suggestion)
- **À créer** : `src/components/features/admin/board/StatusBoard.tsx` (cadre de board extrait d'`ActionsBoard`)
- **À créer** : `src/lib/missions/workstream-view.ts` (colonnes du board, emplacement d'un livrable, message d'un dépôt refusé)
- **À créer** : `src/lib/missions/workstream-view.test.ts`
- **À modifier** : `src/lib/missions/workstreams.ts` (`WORKSTREAM_STATUS_ICONS`, `WORKSTREAM_PRIORITY_ICONS`, `WORKSTREAM_TYPE_ICONS`, `DELIVERABLE_STATUS_ICONS`, tons des statuts)
- **À modifier** : `src/server/queries/workstreams.ts` (`findMissionWorkstreamDetailsForAdmin` : les chantiers d'une mission, chacun avec son détail)
- **À modifier** : `src/app/admin/(protected)/missions/[companyId]/page.tsx` (lit les chantiers, range les cards : Faits, Phases, Chantiers, Pièces)
- **À modifier** : `src/components/features/admin/detail/DetailDialog.tsx` et `src/components/features/admin/display/TitledBlock.tsx` (méta d'une section, pour un compteur)
- **À modifier** : `src/components/features/admin/prospecting-actions/ActionsBoard.tsx` (aligné sur `StatusBoard`)

## Architecture approach

- **Place** : la card Chantiers suit la card Phases, avant la card Pièces (ordre Faits, Phases, Chantiers, Pièces, comme la maquette). La page lit `findMissionWorkstreamDetailsForAdmin(missionId)` avec le reste, une seule lecture : `WorkstreamDetail` étend `WorkstreamRow`, chaque élément sert donc à la table, au board et au détail. Les chantiers suivent la mission choisie (`?mission=`).
- **En-tête** (`WorkstreamsCard`, maquette card Chantiers) :
  - à gauche, le titre « Chantiers » et la description « Le travail réel de la mission, découpé en chantiers. » ;
  - à droite, le bouton « Nouveau chantier » (`outline` `sm`) ;
  - dessous, la barre d'outils commune (`ListToolbar`) : la recherche sur le titre et le bouton « Filtres » (`OptionsPopover`) : Statut, Priorité, Type, avec compteurs, communs à la table et au board, puis au bout de la ligne les onglets « Table » et « Board » (`Tabs`, Table par défaut, état local) ;
  - l'en-tête est monté une seule fois, la vue changeant dessous (`renderBody` de `CardTable`) ;
  - filtrage et pagination par `useFacetedSearch`.
  - La barre d'outils vit dans l'en-tête de la card, comme la maquette et non au-dessus comme sur un écran de liste : la card partage la page avec les autres.
- **Table** (`CardTable` du 03) :
  - **Titre** : `TruncateTooltip` en `font-medium`, suivi d'une pastille `outline` au ton `warning` avec `CircleAlert` et le nombre de points ouverts quand il y en a ;
  - **Statut**, **Priorité** : `EnumBadge` avec glyphe ;
  - **Type** : `BadgeList` avec glyphes ;
  - **Tâches** : mono à droite, « faites/total » ;
  - **Estimation** : mono à droite, `formatDays`. L'en-tête et le détail disent « Estimation », sans l'unité que porte la valeur. Seul le formulaire dit « Estimation (j) », sa saisie étant un nombre nu (comme la maquette, décidé par le propriétaire le 2026-12-11) ;
  - **Prise en charge** : mono, `formatDateOnly` ;
  - **Actions** : `EditRowButton`, `DeleteWorkstreamDialog`.
  - Tri par `compareWorkstreams` (02). Pagination `PaginationFooter` sous la table seule : le board ne pagine pas, comme celui des actions. La maquette place le pied sous les deux vues ; décidé par le propriétaire le 2026-12-11.
  - La colonne « Mission » de la maquette est retirée : un chantier est rattaché à la mission, pas à une phase (02). « Date demande » devient « Prise en charge ».
- **Board** (`WorkstreamsBoard` sur `StatusBoard`) :
  - Une colonne par statut, à parts égales, dans l'ordre de la maquette : Backlog, En cours, Fait, En pause, Abandonné.
  - En-tête de colonne : glyphe au ton du statut, libellé, compteur.
  - Carte : titre et glyphe de priorité, les types en texte « A · B » sur une ligne tronquée, puis en pied la prise en charge à gauche et, à droite, les points ouverts, l'anneau des tâches et l'estimation.
  - Glisser une carte appelle `setWorkstreamStatusAction` en mise à jour optimiste, avec le toast « Chantier déplacé ». Vers Fait, s'il reste des tâches ouvertes, le toast le dit (« 2 tâches restent ouvertes »).
  - Cliquer une carte ouvre le détail.
  - Le board prend la hauteur de son contenu dans la card et défile horizontalement.
  - `StatusBoard` est le cadre extrait d'`ActionsBoard` : colonnes par valeur d'énumération, en-tête, glisser vers une autre colonne, clic sur une carte. L'écran fournit le contenu de la carte et `ActionsBoard` s'aligne dessus sans changer son rendu (« un rôle, une définition »).
- **Formulaire** (`WorkstreamFormDialog`, `dlgChantierForm`, `FormDialog` + `FormDialogForm`, `useActionState`, `useFormActionSubmit`, `RecordVersionField`) :
  - Champs : Titre ; Statut (`SelectField` avec glyphes, Backlog par défaut) ; Priorité (`SelectField` avec glyphes, requise) ; Type (`MultiSelectCombobox` avec glyphes, avec l'aide « Au moins un type est requis. ») ; Estimation (j) (`NumberField` décimal, pas de 0,5) ; Prise en charge (`DateField`, aujourd'hui par défaut) ; Détails (`MarkdownEditorField`, celui des opportunités).
  - Pour un nouveau chantier, l'éditeur des détails est prérempli de `WORKSTREAM_DETAILS_TEMPLATE` ; vidé, il s'enregistre vide, comme les fiches du CRM. La priorité vaut « Moyenne » à la création, comme la maquette (décidés par le propriétaire le 2026-12-11).
  - Le champ « Mission » de la maquette est retiré.
  - Actions : `createWorkstreamAction`, `updateWorkstreamAction` (02). `stale` passe par `STALE_RECORD_TOAST`.
- **Détail** (`buildWorkstreamDetail` sur `DetailDialog`) :
  - **Ouverture** : `useRowDetail` en mode adresse, comme les listes : le chantier ouvert s'écrit par `?detail=<id>` à côté de `?mission=`, sans aller-retour serveur et Retour remonte la chaîne des chantiers ouverts (DESIGN § Overlays, « Vue détail »). Le hook ouvre et enchaîne par l'historique du navigateur : le détail de chaque chantier de la mission est donc chargé avec la page, par la lecture unique `findMissionWorkstreamDetailsForAdmin` (même forme que `findWorkstreamForAdmin`, pour tous les chantiers de la mission, triés par `compareWorkstreams`). Le volume d'une mission en usage mono-utilisateur le permet et un chantier lié s'ouvre sans délai.
  - **Aucun dialog par-dessus le détail** (03 : aucun écran n'empile deux dialogs) : le dépôt de fichier passe par le sélecteur natif, la confirmation de suppression d'une ligne par un popover. « Modifier » ferme le détail puis ouvre le formulaire (`closeThen`, comme toute vue détail) et le détail se rouvre après l'enregistrement.
  - **En-tête** : le titre, le sous-titre « `<client>` » suivi de « · via `<ESN>` » selon `viaLabel`, puis les badges du statut et de la priorité.
  - **Blocs, dans l'ordre** :
    - **Chantier** : type, estimation, prise en charge ;
    - **Détails** : `markdownSection` ;
    - **Tâches**, avec le compteur « faites sur total » en méta de section ;
    - **Livrables**, **Points ouverts** (compteur « résolus sur total » en méta), **Notes** ;
    - **Chantiers liés** (`WorkstreamLinksBlock`) : lien vers leur détail, statut à jour au bord droit, ajout par un combobox des autres chantiers de la mission, retrait par une croix au survol.
  - Chaque bloc d'éléments est un composant client posé en ligne pleine largeur ; après chaque écriture, la page se relit (`revalidatePath` des actions) et le dialog suit. « Modifier » ouvre le formulaire.
  - `DetailSection` gagne `meta?: string`, rendu en `text-xs` `text-muted-foreground` après le titre par `TitledBlock`.
- **Éléments** : une seule ligne pour tous (`ItemRow`, DESIGN.md § Cards et grilles, « Lignes d'éléments ») : état ou glyphe, texte, date au bord droit, crayon et corbeille au survol, ajout en pied par « + » ou Entrée.
  - **Tâches** (`WorkstreamTasksBlock`) :
    - les sans-groupe d'abord, puis chaque groupe avec son compteur (`groupItems`) ;
    - case à cocher (`setTaskDoneAction`), libellé barré une fois fait, puce de la référence de ticket (lien si `ticketUrl`), date de fait ;
    - modification en place : libellé, groupe, lien du ticket, référence ;
    - ajout : libellé et `GroupField`.
  - **Livrables** (`WorkstreamDeliverablesBlock`) :
    - pastille du statut cliquable (`advanceDeliverableAction`), libellé, puce de l'emplacement, date du dernier changement ;
    - puce : fichier (nom et taille, lien `GET /admin/api/deliverables/<id>/file`), lien externe (domaine, nouvel onglet) ou référence (texte) ;
    - modification en place : libellé, groupe, emplacement, statut (la mise en pause comprise) ;
    - emplacement en un seul champ, « Lien, référence ou fichier » (`locationEntry`) : une adresse web est un lien, tout autre texte une référence, vidé il retire l'emplacement, inchangé il le laisse, fichier compris ;
    - **fichier** : choisi au bout du champ par le sélecteur natif, filtré sur les formats de `deliverable-files.ts`, il ne part qu'à l'enregistrement, après les champs, par `fetch` en `POST` sur la route du 02, puis `router.refresh()`. La ligne reste en modification si le dépôt échoue. Un refus (400 avec le code d'erreur de domaine, 401, 404, réponses de la route du 02) donne le message de `deliverableUploadMessage` ;
    - ajout : libellé et `GroupField`.
  - **Points ouverts** (`WorkstreamOpenPointsBlock`) :
    - cocher résout le point (`resolveOpenPointAction`), décocher le rouvre et efface sa résolution (`reopenOpenPointAction`) ;
    - une seule liste, les ouverts d'abord avec leur date d'ouverture, les résolus barrés à la suite avec leur date de résolution, la résolution dessous ;
    - modification en place : texte, date d'ouverture, et la résolution d'un point résolu (`updateOpenPointAction`) ;
    - ajout : texte et date d'ouverture (aujourd'hui par défaut, jamais future).
  - **Notes** (`WorkstreamNotesBlock` sur `DatedNotesBlock`) :
    - de la plus récente à la plus ancienne, glyphe `StickyNote`, texte en markdown court (`MarkdownContent`) ;
    - ajout et modification : texte, qui grandit avec la saisie, et date (aujourd'hui par défaut) ; Entrée va à la ligne.
  - **Suppressions** : confirmées dans le popover de la corbeille, un livrable partant avec son fichier.
  - **`GroupField`** : saisie libre avec, en suggestion (`Popover` + `Command`), les groupes déjà employés dans le chantier (`findWorkstreamForAdmin`) ; une valeur neuve est admise.
- **Suppression d'un chantier** (`DeleteWorkstreamDialog` sur `ConfirmDeleteDialog`, `delete-chantier`) : description « Ses tâches, livrables, points ouverts et notes disparaissent avec lui, fichiers compris. Pour un chantier arrêté, préférez le statut « Abandonné ». ». La maquette y parle des publications, absentes ici.
- **Glyphes** : tables à côté des libellés de `workstreams.ts` (`Record<…, IconComponent | null>`).
  - **Statut du chantier** (maquette) : `CircleDot` (Backlog), `CircleDashed` (En cours), `CircleCheck` (Fait), `CirclePause` (En pause), `CircleX` (Abandonné).
  - **Statut d'un livrable** : `Circle` (Prévu), `CircleDashed` (En cours), `CirclePause` (En pause), `CircleCheck` (Fait).
  - **Point ouvert** : `CircleAlert`, sur la pastille du compteur.
  - **Priorité** : `SignalHigh`, `SignalMedium`, `SignalLow`.
  - **Types** : `ScanSearch` (Analyse), `Blocks` (Architecture), `Code` (Développement), `Target` (Cadrage), `HeartHandshake` (Mentorat), `Package` (Offres), `Presentation` (Formation), `LifeBuoy` (Support), `Server` (Infra).
  - **Tons** (dans la table des glyphes, `tintedIcons`) : Backlog `muted`, En cours `info`, Fait `success`, En pause `warning`, Abandonné `destructive`. Ils servent à l'en-tête des colonnes du board et à la pastille d'un livrable (Prévu `muted`, En cours `info`, En pause `warning`, Fait `success`).
- **Règles pures** (`workstream-view.ts`) :
  - `boardColumns` : rangement par statut dans l'ordre du board, tri `compareWorkstreams` ;
  - `deliverableLocation` : fichier, lien, référence ou rien ;
  - `deliverableUploadMessage` : réponse refusée de la route (statut et code d'erreur) vers le texte affiché.
- **Rules** : `.claude/rules/shadcn-ui/components.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/react/components.md`, `.claude/rules/react/hooks.md`, `.claude/rules/tailwind/conventions.md`, `.claude/rules/nextjs/server-client-components.md`, `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/server-actions.md`, `.claude/rules/typescript/conventions.md`, `.claude/rules/vitest/setup.md`.

## Acceptance criteria

### Scénario 1 : créer un chantier
**GIVEN** la page Mission d'Acme
**WHEN** l'admin crée « Refonte du moteur de recherche », priorité Haute, types Architecture et Développement, estimation 8 jours
**THEN** le chantier apparaît en Backlog dans la table avec « 0/0 » tâches
**AND** son détail montre les détails prérempli du gabarit (`# 🎯 Contexte`, `# 🔗 Ressources`)

### Scénario 2 : déplacer un chantier sur le board
**GIVEN** le chantier en Backlog et une tâche ouverte
**WHEN** l'admin passe sur Board et le glisse dans Fait
**THEN** la carte reste dans Fait après rechargement
**AND** le toast signale « 1 tâche reste ouverte »

### Scénario 3 : cocher une tâche dans le détail
**GIVEN** le détail ouvert, deux tâches dont « Brancher la file d'événements » (« SEARCH-42 »)
**WHEN** l'admin la coche
**THEN** elle est barrée avec la date du jour, le compteur passe à « 1 sur 2 », la colonne Tâches de la table à « 1/2 »

### Scénario 4 : livrable avancé et fichier déposé
**GIVEN** un livrable « Rapport de charge » Prévu
**WHEN** l'admin clique sa pastille, puis lui dépose un `pptx` de 20 Mo par le menu « … »
**THEN** il passe En cours et sa puce montre le nom et la taille du fichier, qui se télécharge depuis la puce
**AND** un fichier `zip` est refusé avec le message des formats admis, sans changement

### Scénario 5 : résoudre un point ouvert
**GIVEN** un point « Accès à l'environnement de préproduction » ouvert depuis le 06/01
**WHEN** l'admin le résout avec « Accès ouvert par l'équipe infra de Globex »
**THEN** il quitte les points ouverts et apparaît dans l'historique replié avec sa résolution
**AND** la pastille des points ouverts disparaît de la table

### Scénario 6 : filtrer et chercher
**GIVEN** trois chantiers, dont un Infra en pause
**WHEN** l'admin filtre sur le type Infra, puis passe sur Board
**THEN** seul ce chantier reste, dans la colonne En pause

### Scénario 7 : chantier lié
**GIVEN** deux chantiers de la mission
**WHEN** l'admin lie le second depuis le détail du premier, puis clique le lien
**THEN** le détail du second s'ouvre et montre le premier dans ses chantiers liés
**AND** Retour revient au détail du premier

### Scénario 8 : supprimer un chantier
**GIVEN** un chantier avec un livrable à fichier
**WHEN** l'admin le supprime et confirme
**THEN** il disparaît de la table et du board

## Tests à écrire

### Unit
- `src/lib/missions/workstream-view.test.ts` :
  - colonnes du board dans l'ordre Backlog, En cours, Fait, En pause, Abandonné, colonnes vides comprises, cartes triées par priorité puis prise en charge
  - emplacement d'un livrable : fichier, lien, référence, aucun
  - message d'un dépôt refusé : 400 `file_too_large` (plafond), 400 `file_type_not_allowed` (formats), 404 (livrable supprimé), 401 (session)

## Edge cases

- **`?detail=` d'un chantier supprimé ou d'une autre mission** : aucune ligne ne correspond, aucun dialog, la page s'affiche normalement.
- **Mission sans chantier** : état vide de la table avec « Nouveau chantier » ; le board garde ses cinq colonnes vides.
- **Deux onglets ouverts sur le même chantier** : une case cochée des deux côtés aboutit au même état (02) ; le formulaire du chantier détecte la version périmée.
- **Dépôt interrompu ou refusé** : le livrable garde son emplacement précédent, le message dit pourquoi.
- **Groupe saisi avec une casse différente** d'un groupe existant : gardé tel quel, comme toute saisie libre (02).

## Architectural decisions

### Décision : voir et modifier un chantier

**Options envisagées :**
- **A. Deux modales, comme la maquette** : un détail interactif écrit dans l'adresse, un formulaire qui gagne l'éditeur markdown des détails.
- **B. Une page par chantier** : fiche à cards, comme le CRM ; plus de place, un écran absent de la maquette.

**Choix : A**

**Rationale :**
- Le détail est la vue de travail du quotidien : cocher, ajouter, résoudre sans changer d'écran.
- Fidèle à la maquette et le détail dans l'adresse permet un lien direct depuis l'accueil ou le CRA.
- Décidé par le propriétaire le 2026-12-08.

### Décision : avancement visible dans la card

**Options envisagées :**
- **A. Avec l'avancement** : colonne « Tâches » et pastille des points ouverts, reprises sur la carte du board.
- **B. Colonnes de la maquette seulement**.

**Choix : A**

**Rationale :**
- La lecture des chantiers (02) fournit déjà le compteur et le nombre de points ouverts.
- Les points ouverts sont ce que la revue du matin fait remonter en premier.
- Décidé par le propriétaire le 2026-12-08.

### Décision : ordre des cards de la page Mission

**Options envisagées :**
- **A. Faits, Phases, Chantiers, Pièces** : la card du quotidien avant celle qu'on consulte rarement, comme la maquette.
- **B. Faits, Phases, Pièces, Chantiers** : le 03 tel qu'écrit à son approbation.

**Choix : A**

**Rationale :**
- La maquette enchaîne Phases et Chantiers.
- Décidé par le propriétaire le 2026-12-08.
