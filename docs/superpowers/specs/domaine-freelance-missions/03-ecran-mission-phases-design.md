---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "ecran-mission-phases"
goal: "Livrer l'écran de suivi d'un client actif, entrée du menu « Suivi mission » comprise, avec ses faits, sa card Phases contractuelles et sa card Pièces contractuelles."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-phases-cra-donnees-design.md"]
date: "2026-12-08"
---

# Écran mission : menu, en-tête, phases et pièces

## Scope

Couvre :
- le groupe « Suivi mission » du menu, alimenté par les clients actifs ;
- la page Mission d'un client, avec son sélecteur de mission, son en-tête et ses faits ;
- la card Phases contractuelles : tableau, détail, formulaire avec dépôt de la pièce, suppression ;
- la card Pièces contractuelles ;
- le lien depuis l'opportunité acceptée ;
- les glyphes des statuts de phase et des types de pièce.

Exclut :
- l'onglet CRA : la sous-entrée reste grisée jusqu'au 05 ;
- les chantiers (04) et l'accueil (06) ;
- le contexte de page de l'assistant (07) ;
- la colonne Factures (Feature 6).

### État livré

À la fin de ce sub-project, `/verify` déroule le parcours suivant :
- depuis le menu « Suivi mission », ouvrir Acme et voir sa mission ;
- créer une phase en déposant un bon de commande non signé et la voir « À signer » ;
- ajouter la date de signature depuis le formulaire de la phase et la voir « En cours » ;
- rouvrir le fichier depuis la card Pièces, puis supprimer la phase.

## Dependencies

- `01-phases-cra-donnees-design.md` (statut: draft) : il fournit ce que l'écran consomme :
  - les modèles ;
  - les règles déduites (`phaseStatus`, `phaseAmount`, `consumedDays`, `isMissionOngoing`, `proposedContractorIdOf`) ;
  - les lectures `findActiveClientsForAdmin` et `findClientMissionsForAdmin`, avec les types `ClientMission`, `ClientMissionPhase`, `ClientMissionDocument` de `src/server/queries/missions.ts` ;
  - `CONTRACT_DOCUMENT_KINDS` (ordre des types de pièce) ;
  - les fonctions de domaine des phases et des pièces, les Server Actions des pièces et la suppression d'une phase (l'enregistrement d'une phase est ajouté ici) ;
  - `ADMIN_MISSIONS_PATH`.

## Références de design

- **Maquette** :
  - groupe `mission` de la sidebar (entrée par client, sous-entrées Mission et CRA) ;
  - écran `isMissions`, onglet Mission : en-tête, cards de faits, card « Phases contractuelles » ;
  - modale `dlgPhaseForm` ;
  - vue détail d'une phase (`rowClick` des `phaseRows`) ;
  - confirmation `delete-phase`.
- **Design system** : AdminPageShell, Sidebar, CompanyLogoTile, StatusDot, Badge, Card, Table, StackedCell, TruncateTooltip, EmptyValue, EmptyState, RowActionButton, PaginationFooter, DetailDialog, Dialog, ConfirmDeleteDialog, DateField, OptionalDateField, Input, Select, Combobox, Button, Skeleton, StackedSkeleton, Toast, RecordLink, RelatedLinksList.
- **Règle de lecture** : `.claude/rules/design/claude-design.md`. Arbitrages appliqués : « Pièces contractuelles d'une régie », « Contrat d'une phase », « Badge via ESN » (`docs/DESIGN.md` § Arbitrages).

## Files touched

- **À créer** : `src/app/admin/(protected)/missions/[companyId]/page.tsx` (page Mission d'un client)
- **À créer** : `src/app/admin/(protected)/missions/[companyId]/loading.tsx` (réexport du `loading.tsx` de `(protected)/`, comme les autres sections)
- **À créer** : `src/server/missions/mission-page.ts` (`loadMissionPage` : client, missions, mission choisie, partagé par les pages Mission et CRA)
- **À créer** : `src/components/features/admin/missions/MissionHeader.tsx` (logo, nom du client en `h1`, badge via ESN, sélecteur ou titre de la mission)
- **À créer** : `src/components/features/admin/missions/MissionSelect.tsx` (sélecteur de mission, navigue vers le `href` de l'option choisie)
- **À créer** : `src/components/features/admin/missions/MissionFacts.tsx` (cards de faits)
- **À créer** : `src/components/features/admin/missions/PhasesCard.tsx` (tableau, détail, formulaire, suppression)
- **À créer** : `src/components/features/admin/missions/phase-detail.tsx` (`buildPhaseDetail`, contenu du `DetailDialog`)
- **À créer** : `src/components/features/admin/missions/PhaseFormDialog.tsx`
- **À créer** : `src/components/features/admin/missions/ContractDocumentFields.tsx` (bloc de la pièce : type, référence, signée le, fichier ; commun au formulaire de phase et à celui de la pièce)
- **À créer** : `src/components/features/admin/missions/ContractDocumentsCard.tsx`
- **À créer** : `src/components/features/admin/missions/ContractDocumentFormDialog.tsx`
- **À créer** : `src/components/features/admin/missions/DeletePhaseDialog.tsx`
- **À créer** : `src/components/features/admin/missions/DeleteContractDocumentDialog.tsx`
- **À créer** : `src/components/features/admin/detail/TableCard.tsx` (cadre partagé d'une card à tableau, repris par les chantiers au 04 et les CRA au 05)
- **À créer** : `src/components/features/admin/detail/CardHeading.tsx` (en-tête commun d'une card : titre, description, action, barre d'outils)
- **À créer** : `src/components/features/admin/missions/phase-columns.tsx` (colonnes de lecture d'une phase, reprises par la fiche d'une expérience au 12)
- **À créer** : `src/components/features/admin/form/FileDropZone.tsx` (zone de dépôt extraite d'`AssetUploadDialog`)
- **À créer** : `src/lib/missions/mission-view.ts` (sélection, valeurs d'affichage et props de `MissionHeader`, pures)
- **À créer** : `src/lib/missions/mission-view.test.ts`
- **À créer** : `src/lib/currency.ts` (`formatEuros`)
- **À créer** : `src/server/missions/phase-with-document.ts` (enregistrement d'une phase et de sa pièce)
- **À créer** : `src/server/missions/phase-with-document.integration.test.ts`
- **À créer** : `src/lib/admin/page-title.test.ts`
- **À créer** : `src/config/admin-nav-items.test.ts`
- **À modifier** : `src/config/admin-nav-items.ts` (groupe « Suivi mission » construit depuis les clients actifs, item avec logo)
- **À modifier** : `src/lib/admin/routes.ts` (`missionPagePath`)
- **À modifier** : `src/components/layout/admin/AdminSidebar.tsx` (reçoit les clients actifs, rend leur logo à la place du glyphe)
- **À modifier** : `src/app/admin/(protected)/layout.tsx` (lit `findActiveClientsForAdmin` pour la sidebar)
- **À modifier** : `src/lib/admin/page-title.ts` (titre « Suivi mission » sous `/admin/missions`)
- **À modifier** : `src/lib/missions/phases.ts` (`PHASE_STATUS_ICONS`)
- **À modifier** : `src/lib/missions/contract-documents.ts` (`CONTRACT_DOCUMENT_KIND_ICONS`)
- **À modifier** : `src/lib/schemas/mission-phase.ts` (bloc de la pièce du formulaire de phase)
- **À modifier** : `src/lib/schemas/mission-phase.test.ts`
- **À modifier** : `src/server/actions/mission-phases.ts` et `src/server/actions/mission-phases.types.ts` (ajout des actions de création et de modification d'une phase, par `phase-with-document.ts` ; revalidation de la mise en page admin, suppression comprise)
- **À modifier** : `src/server/queries/missions.ts` (`findContractDocumentOptionsForAdmin`, `findMissionClientForAdmin` pour le nom et le logo de l'en-tête)
- **À modifier** : `src/server/actions/opportunities.ts` (`invalidateOpportunityCaches` revalide la mise en page admin, pour le menu)
- **À modifier** : `src/lib/crm/opportunities.ts` (`formatDays` au demi-jour, virgule française ; `formatDayCount`, le nombre sans unité)
- **À modifier** : `src/lib/crm/opportunities.test.ts`
- **À modifier** : `src/components/layout/admin/AdminPageShell.tsx` (`ADMIN_SCREEN_TITLE_CLASS`, le palier « Titre d'écran (admin) » lu par `AdminPageShell` et par `MissionHeader`)
- **À modifier** : `src/components/features/admin/form/FormPage.tsx` (lit `ADMIN_SCREEN_TITLE_CLASS`)
- **À modifier** : `src/components/features/admin/form/NumberField.tsx` (saisie décimale pour les jours au demi-jour)
- **À modifier** : `src/components/features/admin/assets/AssetUploadDialog.tsx` (zone de dépôt par `FileDropZone`)
- **À modifier** : `src/app/admin/(protected)/opportunites/[id]/page.tsx` (bouton « Suivi de mission » d'une opportunité acceptée, passé à `OpportunityForm`)
- **À modifier** : `src/components/features/admin/opportunities/OpportunityForm.tsx` (prop `actions?: React.ReactNode`, transmise à `FormPage`)
- **À modifier** : `src/components/features/admin/opportunities/opportunity-detail.tsx` (ligne « Suivi de mission » de la vue détail)

## Architecture approach

- **Routes** : la page Mission vit sur `/admin/missions/[companyId]`, la page CRA sur `/admin/missions/[companyId]/cra` (au 05).
  - Le client, l'entreprise d'`missionClientIdOf`, est repéré par son uuid. La mission choisie passe par `?mission=<id opportunité>`.
  - La page appelle `getCurrentUser()` d'abord. Sa section async appelle `loadMissionPage(companyId, mission, now)` (`src/server/missions/mission-page.ts`), partagé avec la page CRA du 05 : il valide `companyId` par `companyIdSchema` et `mission` par `opportunityIdSchema`, lit `findMissionClientForAdmin` et `findClientMissionsForAdmin(companyId, now)`, puis choisit la mission par `selectMission`.
  - `notFound()` si un paramètre est mal formé, si le client est absent ou sans mission, ou si `?mission` ne désigne pas une de ses missions.
  - **Titre d'écran** : le nom du client, connu après la lecture, est le seul `h1` de la page. La page n'utilise donc pas `AdminPageShell`, dont le `title` est une chaîne synchrone : elle suit les pages de fiche (`AdminFormPage` : marge de page et `<Suspense>` à squelette, le `h1` rendu dans la section async). `MissionHeader` rend ce `h1` au palier « Titre d'écran (admin) » de `docs/DESIGN.md`, par `ADMIN_SCREEN_TITLE_CLASS`.
  - Pas de page `/admin/missions` seule : le menu mène toujours à un client.
  - Rules : `.claude/rules/nextjs/routing.md`, `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/server-client-components.md`.
- **Mission choisie par défaut** (`defaultMissionOf`, pure) : la mission en cours ; à plusieurs, celle qui a commencé le plus tard ; à défaut de mission en cours, la plus récente. Le début d'une mission est celui de sa première phase, à défaut `startMonth`.
- **Menu** :
  - Le layout protégé lit `findActiveClientsForAdmin(now)` dans sa section async déjà sous `<Suspense>` et le passe à `AdminSidebar`.
  - `missionNavItems(clients)`, dans `src/config/admin-nav-items.ts`, construit une entrée par client actif : nom, `CompanyLogoTile` `sm` à la place du glyphe, sous-entrées « Mission » vers la page et « CRA » sans `href` (grisée jusqu'au 05).
  - Sans client actif, le groupe garde une entrée grisée « Aucun client actif ».
  - Les sous-entrées n'ont pas de glyphe, comme toutes les sous-entrées du menu (`AdminNavSubLink`), là où la maquette en dessine.
  - Une navigation douce ne rend pas le layout à nouveau. Les écritures qui changent l'ensemble des clients actifs revalident donc la mise en page admin par `revalidatePath(ADMIN_ROOT, "layout")` : création, modification et suppression d'une phase, enregistrement et suppression d'une opportunité (`invalidateOpportunityCaches`). La fin d'une phase par le seul passage du temps attend le prochain chargement.
  - `adminPageTitleOf` rend « Suivi mission » sous `/admin/missions`.
- **En-tête** (`MissionHeader`, props construites par `missionHeaderProps` de `mission-view.ts`) :
  - à gauche : `CompanyLogoTile` `lg`, le nom du client en `h1` (seul titre de la page), puis le titre de l'opportunité ; il devient `MissionSelect` (`Select`) seulement si le client a plus d'une mission, chaque option portant « en cours » ou l'année de fin de sa dernière phase (« sans phase » à défaut) ;
  - chaque `MissionOption` porte son `href`, calculé par la page et non par `MissionSelect`. La page Mission passe `missionPagePath(clientId, id)`, la page CRA du 05 `missionReportsPath(clientId, id)` : changer de mission garde l'onglet courant. `missionHeaderProps(page, hrefOf)` reçoit cette fonction `hrefOf(opportunityId)` ;
  - le badge `secondary` « via `<intermédiaire>` » suit le nom quand l'opportunité a un client et un intermédiaire, rien sinon (arbitrage « Badge via ESN ») : sans client, l'intermédiaire est lui-même le client de la mission et porte la page ;
  - le sous-titre tient sur une ligne tronquée ; aucun libellé de phase ni pastille d'état, la carte Rôle porte la phase en cours.
- **Cards de faits** (`MissionFacts`, maquette `mission.facts`) : quatre cards `size="sm"`, chacune en une valeur puis sa précision en `text-xs` muted, une valeur absente rendue par `EmptyValue`. Libellés lus dans `OPPORTUNITY_FIELD_LABELS` (Période dans `ENGAGEMENT_FIELD_LABELS`).
  - **Rôle** : `role` de l'opportunité ; précision : le libellé de la phase qui couvre aujourd'hui, rien hors de toute phase.
  - **Période** : du début de la première phase à la fin de la dernière, la durée en précision, par le calcul de la fiche d'une expérience (`engagementPeriod`, `engagementPeriodLines`).
  - **TJM** : celui de la phase qui couvre aujourd'hui, à défaut de la dernière phase, à défaut de l'opportunité, montant seul ; précision : « `<montant>` facturés », les jours des CRA envoyés au TJM de leur phase sur toutes les phases (`billedAmount`), rien tant qu'aucun CRA n'est envoyé.
  - **Rythme** : « 5 j / semaine », précision « Hybride · 2 j sur site » (`weeklyRhythmLines`, partagée avec la carte de l'accueil et la fiche d'une expérience).
- **`TableCard`** (cadre partagé, `components/features/admin/detail/`) :
  - le cadre porte titre, description d'une phrase au plus, bouton de création `outline` `sm` à droite (`CardHeading`), état vide (`EmptyState`) et pagination (`PaginationFooter` au-delà de `DEFAULT_PAGE_SIZE`) ;
  - son corps, exporté seul sous le nom `CardTable` (repris par la card Chantiers du 04), pose un `Table` `table-fixed` de `ui/table` dans `CardContent` sans marge, avec un défilement horizontal ;
  - l'écran fournit les colonnes et les lignes ;
  - une ligne est cliquable et focusable hors de la colonne Actions, comme dans `DataTable`.
- **Card Phases** :
  - Phases triées par début croissant ; description « Période, TJM et pièce contractuelle de chaque phase. »
  - Colonnes :
    - **Phase** : le libellé ;
    - **Période** : mono, « début → fin » par `formatDateOnly` ;
    - **TJM** : `formatEuros` ;
    - **Jours** : anneau des jours consommés sur vendus, leur compte dans l'infobulle ;
    - **Montant** : `formatEuros` ;
    - **Pièce contractuelle** : `StackedCell`, avec la pièce en haut (`contractDocumentLabel`) et son état de signature dessous ;
    - **Statut** : `EnumBadge` avec `PHASE_STATUS_ICONS` ;
    - **Actions** : `EditRowButton`, `DeletePhaseDialog`.
  - Sans colonnes Chantiers (rattachés à la mission, spec 02) ni Factures (Feature 6). La description de la card ne cite plus les chantiers.
- **Vue détail d'une phase** (`buildPhaseDetail`, `useRowDetail` en état local comme les autres cards de fiche) :
  - titre « `<client>` · `<libellé>` », sous-titre « début → fin », badge du statut ;
  - bloc « Phase » : TJM, jours vendus, jours consommés, reste à consommer, montant vendu ;
  - bloc « Pièce contractuelle » : cocontractant (`CompanyLink`), pièce, signée le, fichier ouvrable par `buildGuardedAssetUrl` ;
  - « Modifier » ouvre le formulaire. La ligne « Factures émises » de la maquette attend la Feature 6.
- **Formulaire de phase** (`PhaseFormDialog`, `FormDialog` + `FormDialogForm`, `useActionState`, `useFormActionSubmit`, `RecordVersionField`) :
  - Champs : Phase, Cocontractant (`CompanyCombobox` sur toutes les entreprises, `findCompanyOptions`, proposé par `proposedContractorIdOf` : une société de portage peut être cocontractante), Début et Fin (`DateField`), TJM (`NumberField`), Jours vendus (`NumberField` décimal, pas de 0,5), Pièce contractuelle. « Contrat » est réservé au statut de l'opportunité.
  - **Pièce** : `SingleSelectCombobox` des pièces du cocontractant choisi, chacune avec le glyphe de son type, suivies de « Déposer une nouvelle pièce ». Aucune pièce est admis, la phase reste alors « À signer ».
  - Les pièces proposées viennent de `findContractDocumentOptionsForAdmin()`, ajoutée à `src/server/queries/missions.ts` : toutes les pièces, avec leur entreprise, leurs champs et leur version, chargées par la page et filtrées dans le formulaire par cocontractant. Le volume d'un usage mono-utilisateur le permet et aucune lecture ne passe par une Server Action (`.claude/rules/nextjs/server-actions.md`).
  - Changer de cocontractant vide la pièce choisie.
  - Dès qu'une pièce est choisie ou à déposer, `ContractDocumentFields` s'affiche sous la liste : type (`SelectField` avec `CONTRACT_DOCUMENT_KIND_ICONS`), référence, signée le (`OptionalDateField`), fichier (`FileDropZone`). Pour une pièce existante, le bloc est prérempli : c'est là qu'on ajoute la date de signature quand le bon de commande revient signé.
  - Pas de champ Statut, le statut est déduit (spec 01). « Signé le » et « Bon de commande » de la maquette sont les champs de la pièce.
- **Enregistrement d'une phase et de sa pièce** (`savePhaseWithDocument`, `src/server/missions/phase-with-document.ts`) : fonction de domaine, rendue en `DomainResult` et appelée par `createMissionPhaseAction` et `updateMissionPhaseAction`, que ce sub-project ajoute à `src/server/actions/mission-phases.ts` à côté de la suppression du 01 (`.claude/rules/nextjs/server-actions.md`). Selon le bloc de la pièce :
  - **nouvelle** : `createContractDocument` puis la phase avec son id ; si la phase est refusée, `deleteContractDocument` la retire, ce qui supprime aussi son objet R2 ;
  - **existante modifiée** (champ changé ou fichier joint) : `updateContractDocument` avec sa version, puis la phase ; une pièce périmée arrête tout avant la phase ;
  - **aucune ou inchangée** : la phase seule.
  - Le schéma du formulaire (`src/lib/schemas/mission-phase.ts`) ajoute à `missionPhaseInputSchema` une union discriminée `document` (`none`, `existing` avec id et version, `new`) qui reprend `contractDocumentInputSchema` (`.claude/rules/zod/validation.md`, `.claude/rules/zod/schemas.md`).
  - Erreurs rendues dans le formulaire :
    - `phase_overlap` et `invalid_period` sur les dates ;
    - `activity_reports_outside_period` en message sur les dates ;
    - `document_other_contractor` et `MissionFileError` sur la pièce ;
    - `stale` par `STALE_RECORD_TOAST`.
- **Suppression d'une phase** (`DeletePhaseDialog` sur `ConfirmDeleteDialog`) :
  - la description reprend celle de `delete-phase`, sans les chantiers ;
  - `has_activity_reports` passe en `denials` : « Des CRA sont rattachés à cette phase » ;
  - la pièce reste, elle appartient au cocontractant.
- **Card Pièces contractuelles** :
  - Elle suit la card Chantiers (04) : la page range Faits, Phases, Chantiers, Pièces. Dans un `Card` titré « Pièces contractuelles », description « Contrat-cadre, bons de commande et avenants. », avec le bouton `outline` « Nouvelle pièce » (`Upload`).
  - Elle liste les pièces des entreprises de la mission : client, intermédiaire, cocontractants de ses phases.
  - Une ligne par pièce, au format `RelatedLinkRow` : glyphe du type, `contractDocumentLabel`, méta « entreprise · signée le … ou à signer · phases qui la pointent », fichier ouvrable, actions Modifier et Supprimer.
  - Ordre : `CONTRACT_DOCUMENT_KINDS`, puis la plus récente d'abord.
  - Le dialog de la pièce (`ContractDocumentFormDialog`) : entreprise (`CompanyCombobox` restreint aux entreprises de la mission, immuable en modification), puis `ContractDocumentFields`.
  - Suppression : `document_in_use` passe en `denials`, « Une phase pointe cette pièce ».
- **Dépôt de fichier** :
  - `FileDropZone` est extraite d'`AssetUploadDialog`, qui s'aligne dessus : glisser-déposer ou sélecteur natif, survol en `border-primary` (DESIGN § États). Le fichier part dans le `FormData` sous `file`.
  - Le contrôle de type et de taille reste côté serveur (`checkMissionFile`, spec 01) ; la zone n'annonce que les formats et le plafond.
- **Glyphes** : tables à côté des libellés, `Record<…, IconComponent | null>` (`.claude/rules/typescript/conventions.md`).
  - Statuts de phase : `PenLine` (À signer), `CalendarClock` (À venir), `CirclePlay` (En cours), `CircleCheck` (Terminée).
  - Types de pièce : `FileStack` (Contrat-cadre), `FileText` (Contrat), `Receipt` (Bon de commande), `FilePlus2` (Avenant), `ClipboardList` (Feuille de mission), `Lock` (Accord de confidentialité).
- **Lien depuis l'opportunité acceptée** : il mène à `/admin/missions/<client de la mission>?mission=<id>`. Il apparaît à deux endroits quand l'opportunité est `ACCEPTEE` et a un client ou un intermédiaire :
  - un bouton `outline` « Suivi de mission » dans les actions de l'en-tête de sa fiche : la page le passe à `OpportunityForm` par une prop `actions`, que le formulaire transmet à `FormPage` ;
  - une ligne de sa vue détail.
- **Formats** : `formatEuros` (`Intl.NumberFormat("fr-FR")`, euros entiers, espace insécable des milliers). `formatDays` passe à la virgule française pour une demi-journée (« 39,5 j ») ; `formatDayCount` rend le même nombre sans unité, pour la colonne Jours et les compteurs « 39,5 / 60 j ».
- **Textes et composants** : « mission » ne désigne que l'opportunité acceptée suivie (`.claude/rules/shadcn-ui/admin-textes.md`) ; `TableCard` et `FileDropZone` suivent leurs lignes de `docs/DESIGN.md` § Mapping Composants ; `.claude/rules/shadcn-ui/components.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/react/components.md`, `.claude/rules/react/hooks.md`, `.claude/rules/tailwind/conventions.md`.

## Acceptance criteria

### Scénario 1 : entrée du menu par client actif
**GIVEN** Acme, cliente d'une mission avec une phase qui couvre aujourd'hui et Initech, dont la dernière phase a fini hier
**WHEN** l'admin ouvre l'espace admin
**THEN** le groupe « Suivi mission » montre Acme avec son logo, sans Initech
**AND** la sous-entrée « Mission » mène à `/admin/missions/<id Acme>`, la sous-entrée « CRA » est grisée

### Scénario 2 : en-tête et faits d'une mission via une ESN
**GIVEN** la mission d'Acme proposée par Globex, phase « BDC T1 » en cours à 600 € avec un bon de commande signé de Globex
**WHEN** l'admin ouvre la page d'Acme
**THEN** l'en-tête montre Acme, le badge « via Globex » et le titre de la mission
**AND** les faits montrent « BDC T1 » sous le rôle, la période de la phase et « 600 € »

### Scénario 3 : client avec deux missions
**GIVEN** Acme a une mission terminée en 2025 et une mission en cours
**WHEN** l'admin ouvre la page d'Acme sans paramètre
**THEN** la mission en cours est affichée et un sélecteur liste les deux missions
**AND** choisir l'ancienne écrit `?mission=<id>` dans l'adresse et affiche ses phases

### Scénario 4 : phase créée avec une nouvelle pièce
**GIVEN** la mission d'Acme, cocontractant proposé Globex
**WHEN** l'admin crée la phase « BDC T2 » du 2027-04-01 au 2027-06-30, TJM 620, 60 jours, en déposant un bon de commande « BC-0002 » non signé avec un PDF
**THEN** la phase apparaît dans le tableau, « 0 / 60 j », « 37 200 € », statut « À signer »
**AND** la pièce apparaît dans la card Pièces, fichier ouvrable

### Scénario 5 : signature ajoutée depuis la phase
**GIVEN** la phase « BDC T2 » pointant le bon de commande non signé, période en cours
**WHEN** l'admin modifie la phase et renseigne « Signé le » dans le bloc de la pièce
**THEN** la phase passe « En cours » et la pièce affiche sa date de signature

### Scénario 6 : phase refusée, pièce retirée
**GIVEN** une phase existante du 2027-01-04 au 2027-03-31
**WHEN** l'admin crée une phase qui la chevauche en déposant une nouvelle pièce
**THEN** le formulaire signale le chevauchement sur les dates
**AND** aucune pièce n'a été créée et l'objet déposé a été supprimé du bucket

### Scénario 7 : suppressions refusées
**GIVEN** une phase avec un CRA et une pièce pointée par une phase
**WHEN** l'admin tente de supprimer la phase, puis la pièce
**THEN** chaque confirmation affiche son refus en rouge, sans toast et rien n'est supprimé

### Scénario 8 : lien depuis l'opportunité acceptée
**GIVEN** une opportunité acceptée d'Acme et une opportunité en process
**WHEN** l'admin ouvre leurs fiches
**THEN** seule l'opportunité acceptée montre « Suivi de mission », qui mène à la page d'Acme avec cette mission choisie

## Tests à écrire

### Unit
- `src/lib/crm/opportunities.test.ts` (ajouts) :
  - `formatDays` et `formatDayCount` : demi-journée en virgule française, entier sans décimale
  - `weeklyRhythmLines` : jours par semaine précisés du mode de travail et des jours sur site
- `src/lib/missions/phases.test.ts` (ajouts) :
  - `billedAmount` : jours des CRA envoyés au TJM de leur phase, brouillons exclus, rien sans CRA envoyé
- `src/lib/missions/mission-view.test.ts` :
  - props de l'en-tête : une option par mission avec son `href` issu de `hrefOf`, « en cours » ou l'année de fin, badge « via »
  - mission par défaut : en cours, la plus récente des deux en cours, la plus récente sans mission en cours
  - phase du jour et TJM affiché (phase du jour, dernière phase, opportunité)
  - badge « via » : client et intermédiaire, rien en direct, rien quand l'intermédiaire est seul
  - libellé de pièce : type et référence, type seul
  - lignes de la card Pièces : ordre par type puis récence
- `src/config/admin-nav-items.test.ts` :
  - une entrée par client actif avec ses deux sous-entrées, CRA sans `href`
  - aucune entrée sans client actif (la sidebar rend alors « Aucun client actif »)
- `src/lib/admin/page-title.test.ts` :
  - « Suivi mission » sur `/admin/missions/<id>` et `/admin/missions/<id>/cra`
- `src/lib/schemas/mission-phase.test.ts` (ajouts) :
  - bloc `new` sans type refusé ; bloc `existing` sans version refusé ; bloc `none` accepté

### Integration
- `src/server/missions/phase-with-document.integration.test.ts` (base réelle, R2 mocké) :
  - crée la pièce puis la phase qui la pointe
  - phase refusée pour chevauchement : la pièce créée est supprimée avec son objet R2
  - pièce existante signée depuis la phase : la phase quitte « À signer »
  - pièce existante périmée : erreur `stale`, phase inchangée
  - pièce inchangée : aucune écriture sur la pièce

## Edge cases

- **Nom de client long** : tronqué dans le menu comme tout libellé du rail (largeur fixe du rail, DESIGN § Structure de Page).
- **Mission sans phase** : tableau vide avec l'état vide de `TableCard` et le bouton « Nouvelle phase » ; faits Rôle et Rythme depuis l'opportunité, sans phase sous le rôle ; période depuis `startMonth` et la durée.
- **Mission entre deux phases** : en cours selon la spec 01, donc carte Rôle sans précision.
- **Phase modifiée après échec sur la pièce existante** : une pièce modifiée avec succès reste modifiée si la phase est ensuite refusée ; le formulaire le dit par l'erreur de la phase, la pièce à jour se relit à la réouverture.
- **Contrat-cadre partagé** : modifier sa date depuis une phase le modifie pour toutes les missions de Globex.
- **`?mission` d'une opportunité d'un autre client** : `notFound()`.

## Architectural decisions

### Décision : un client avec plusieurs missions

**Options envisagées :**
- **A. Page du client, sélecteur de mission** : une page par client, un sélecteur dans l'en-tête dès deux missions ; menu et sous-entrées par client.
- **B. Une page par mission** : une page par opportunité, l'entrée du menu pointe la mission en cours ; le surlignage du menu demande une règle en plus.
- **C. Missions empilées** : toutes les missions sur la page du client ; cards répétées, onglet CRA mélangé.

**Choix : A**

**Rationale :**
- Le menu a une entrée par client actif, la page en suit le découpage.
- Le cas courant (une mission) garde l'en-tête de la maquette, le sélecteur n'apparaît qu'au besoin.
- Décidé par le propriétaire le 2026-12-08.

### Décision : déposer la pièce depuis le formulaire de phase

**Options envisagées :**
- **A. Bloc dans le même formulaire** : liste des pièces du cocontractant plus « Déposer une nouvelle pièce », bloc de la pièce sous la liste, un seul enregistrement.
- **B. Second dialog** : bouton « Nouvelle pièce » qui ouvre un dialog par-dessus, deux enregistrements.

**Choix : A**

**Rationale :**
- Le cas fréquent, un nouveau bon de commande avec sa phase, tient en un enregistrement ; la signature tardive se saisit au même endroit.
- Reprend le dépôt dans un formulaire d'`AssetUploadDialog` ; aucun écran n'empile deux dialogs.
- Décidé par le propriétaire le 2026-12-08.

### Décision : card Pièces contractuelles sur la page

**Options envisagées :**
- **A. Card sous les phases** : pièces des entreprises de la mission, ajout, modification, suppression, fichier ouvrable.
- **B. Pas de card** : pièces visibles seulement à travers les phases.

**Choix : A**

**Rationale :**
- Seul endroit pour un contrat-cadre partagé ou un accord de confidentialité sans phase, avant la bibliothèque (Feature 12).
- Applique l'arbitrage « Pièces contractuelles d'une régie » : visibles depuis la mission.
- Décidé par le propriétaire le 2026-12-08.
