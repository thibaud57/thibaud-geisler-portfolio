---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "accueil-suivi-missions"
goal: "Remplacer l'emplacement réservé « Suivi mission » de l'accueil admin par une carte par mission en cours et ajouter les événements de mission à l'agenda."
status: "implemented"
complexity: "M"
tdd_scope: "partial"
execution: "inline"
model: "sonnet"
effort: "medium"
depends_on: ["01-phases-cra-donnees-design.md", "02-chantiers-donnees-design.md", "03-ecran-mission-phases-design.md", "05-onglet-cra-design.md"]
date: "2026-12-08"
---

# Suivi des missions sur l'accueil

## Scope

Couvre :
- la section « Suivi mission » de l'accueil admin, une carte par mission en cours ;
- les événements de mission de l'agenda de l'accueil : CRA envoyés, CRA à envoyer, fins de phase.

Exclut :
- la card « Actions du jour » et les événements d'actions et d'entretiens, inchangés.

### État livré

À la fin de ce sub-project, `/verify` montre sur l'accueil :
- une carte par mission en cours, avec ses jours consommés, ses chantiers, ses points ouverts et l'état du CRA du mois ;
- dans l'agenda, le CRA à envoyer et la fin de phase, qui mènent à la mission.

## Dependencies

- `01-phases-cra-donnees-design.md` (statut: draft) : phases, CRA, règles (`isMissionOngoing`, `consumedDays`, `expectedTools`), lectures des missions.
- `02-chantiers-donnees-design.md` (statut: draft) : statuts des chantiers et points ouverts.
- `03-ecran-mission-phases-design.md` (statut: draft) : `missionPagePath`, `viaLabel`, `phaseOfDay`, `formatDayCount`, glyphes et formats.
- `05-onglet-cra-design.md` (statut: draft) : `missionReportsPath`, `reportToolRows`.

## Références de design

- **Maquette** : écran `isHome` (section « Suivi mission - `<année>` », agenda `homeCalendar` et ses `agendaEvents`, données `activeClients` qui préparent la carte).
- **Design system** : Card, CompanyLogoTile, Badge, StatusDot, EmptyNote, EventCalendar, TruncateTooltip, Skeleton.
- **Règle de lecture** : `.claude/rules/design/claude-design.md`. Arbitrage appliqué : « Badge via ESN » (`docs/DESIGN.md` § Arbitrages).

## Files touched

- **À créer** : `src/lib/missions/home.ts` (type `HomeMission`, état du CRA du mois, événements d'agenda)
- **À créer** : `src/lib/missions/home.test.ts`
- **À créer** : `src/components/features/admin/home/MissionsSection.tsx` (titre, grille de cartes, état vide)
- **À créer** : `src/components/features/admin/home/MissionCard.tsx`
- **À créer** : `src/components/ui/progress.tsx` (shadcn `progress`, par la CLI)
- **À modifier** : `src/server/queries/missions.ts` (`findHomeMissionsForAdmin`, qui rend des `HomeMission`)
- **À modifier** : `src/server/queries/missions.integration.test.ts` (lecture de l'accueil)
- **À modifier** : `src/app/admin/(protected)/page.tsx` (section des missions à la place de l'emplacement réservé)
- **À modifier** : `src/components/features/admin/home/HomeBoard.tsx` (événements de mission dans l'agenda et leur clic)

## Architecture approach

- **Lecture** (`findHomeMissionsForAdmin(now)`, sans `'use cache'` comme les autres lectures admin). Pour chaque mission acceptée qui a un client de mission (`missionClientIdOf` non nul), triée par client, avec son drapeau `ongoing`, elle rend :
  - l'entreprise affichée (`company` : id, nom, logo, celle de `missionClientIdOf`, donc le client, à défaut l'intermédiaire) ;
  - le client et l'intermédiaire bruts, chacun `{ name } | null`, que `viaLabel` lit pour le badge ;
  - le rôle, `daysPerWeek` et `workMode` ;
  - les phases (libellé, période, jours vendus, jours consommés au sens du spec 01 : tous les CRA de la phase, brouillons compris) ;
  - le nombre de chantiers `EN_COURS` et de points ouverts ;
  - les CRA de la mission (mois, `sentAt`, outils attendus, documents).
- **Règles pures** (`src/lib/missions/home.ts`, qui définit aussi le type `HomeMission`, ligne de la lecture) :
  - `monthReportState(reports, month)`, chaque CRA portant ses outils attendus : `to_create` (aucun CRA du mois), `draft` avec le nombre de relevés manquants (`reportToolRows`), ou `sent` avec sa date ;
  - `missionAgendaEvents(missions, today)` : les trois sortes d'événements ci-dessous, en lignes sérialisables `{ id, date, title, color, href }` calculées côté serveur et passées à `HomeBoard`, qui les convertit en événements du calendrier et navigue vers `href` au clic ;
  - `lastWorkingDayOfMonth(month)` : dernier jour du lundi au vendredi du mois.
- **Section** (`MissionsSection`, emplacement réservé de `isHome`), sur les seules missions en cours :
  - titre « Suivi mission - `<année>` » au palier section de l'accueil ;
  - une carte seule en pleine largeur, à partir de deux une grille d'une colonne au téléphone et de deux dès `md` ;
  - sans mission en cours : `EmptyNote` « Aucune mission en cours. ».
- **Carte** (`MissionCard`, données `activeClients` de la maquette plus le pied décidé). Toute la carte est un lien vers `missionPagePath(company.id, opportunityId)`, survol de surface cliquable (DESIGN § États). Elle porte :
  - `CompanyLogoTile` `md` et le nom de `company`, puis le badge `secondary` de `viaLabel(client, intermediary)`, rien quand l'intermédiaire est seul ;
  - en `text-xs` muted, le rôle et le rythme (« 4 j / semaine · Remote », `weeklyRhythmLines`) ;
  - `StatusDot` `success`, le libellé de la phase du jour et sa période en mono ;
  - la barre `Progress` des jours consommés sur vendus de cette phase, plafonnée à 100 %, puis « `<consommés>` / `<vendus>` j consommés » (nombres par `formatDayCount`) ;
  - sous un `Separator` :
    - « `<n>` chantier(s) en cours » avec `CircleDashed`, puis « `<n>` point(s) ouvert(s) » au ton `warning` avec `CircleAlert` quand il y en a ;
    - l'état du CRA du mois avec `CalendarCheck` : « CRA `<mois>` : à créer », « brouillon » suivi de « `<n>` relevé(s) manquant(s) » au ton `warning`, ou « envoyé le `<date>` » ; la ligne n'apparaît que si une phase couvre le mois en cours, un CRA hors phase étant refusé (spec 01).
  - Sans phase du jour (mission entre deux phases ou sans phase) : la ligne de phase et la barre laissent place à « Aucune phase en cours » en muted.
- **Agenda** (`HomeBoard`, prop `missionEvents`), événements du `AdminMonthCalendar` :
  - **CRA envoyé** : à `sentAt`, « CRA `<mois>` · `<client>` », couleur de la mission, `primary` et `info` en alternance par ordre des missions (maquette) ; pour toutes les missions, terminées comprises, l'agenda se parcourant aussi dans le passé ;
  - **CRA à envoyer** : pour les missions en cours, au dernier jour ouvré de chaque mois couvert par une phase dont le CRA n'existe pas ou n'est pas envoyé, mois passés compris (un CRA en retard reste visible), « CRA `<mois>` à envoyer · `<client>` », `var(--color-warning)` ;
  - **fin de phase** : à `endDate`, « Fin `<phase>` · `<client>` », `var(--color-muted-foreground)`, pour toutes les missions ;
  - clic : un CRA mène à `missionReportsPath(company.id, opportunityId)`, une fin de phase à `missionPagePath(company.id, opportunityId)`.
- **Progress** : composant shadcn ajouté par la CLI (`pnpm dlx shadcn@latest add progress`), réglé dans son thème plutôt qu'à l'instance (`.claude/rules/shadcn-ui/components.md`), selon sa ligne « Progression » de `docs/DESIGN.md` § Feedback et chargement.
- **Rules** : `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/server-client-components.md`, `.claude/rules/shadcn-ui/components.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/react/components.md`, `.claude/rules/tailwind/conventions.md`, `.claude/rules/typescript/conventions.md`, `.claude/rules/vitest/setup.md`.

## Acceptance criteria

### Scénario 1 : carte d'une mission en cours
**GIVEN** la mission d'Acme via Globex, phase BDC T1 du 2027-01-04 au 2027-03-31, 60 jours vendus, CRA de janvier (19,5 j) et février (20 j) envoyés, CRA de mars en brouillon à 0 jour avec un relevé manquant, trois chantiers en cours, deux points ouverts, le 2027-03-17
**WHEN** l'admin ouvre l'accueil
**THEN** la carte d'Acme montre le badge « via Globex », « BDC T1 », la barre à 66 %, « 39,5 / 60 j consommés », « 3 chantiers en cours », « 2 points ouverts » et « CRA mars : brouillon · 1 relevé manquant »
**AND** un clic sur la carte ouvre la page de la mission

### Scénario 2 : aucune mission en cours
**GIVEN** aucune mission en cours
**WHEN** l'admin ouvre l'accueil
**THEN** la section affiche « Aucune mission en cours. »

### Scénario 3 : événements de l'agenda
**GIVEN** la mission d'Acme, CRA de février envoyé le 2027-03-03, CRA de mars non envoyé
**WHEN** l'admin regarde mars 2027 dans l'agenda
**THEN** il voit « CRA février · Acme » le 3, « CRA mars à envoyer · Acme » le 31, « Fin BDC T1 · Acme » le 31
**AND** un clic sur le CRA à envoyer ouvre l'onglet CRA de la mission

## Tests à écrire

### Unit
- `src/lib/missions/home.test.ts` :
  - état du CRA du mois : à créer, brouillon avec relevés manquants, envoyé
  - dernier jour ouvré : mars 2027 (mercredi 31), juillet 2027 (vendredi 30, le 31 étant un samedi)
  - événements : CRA envoyé à sa date (mission terminée comprise), CRA à envoyer pour chaque mois couvert non envoyé d'une mission en cours, mois passé compris, aucun pour un mois envoyé ni pour une mission terminée, fin de phase à sa date, couleurs alternées par mission

## Edge cases

- **Jours consommés au-delà des jours vendus** : barre pleine, texte réel (« 62 / 60 j consommés »).
- **Deux missions du même client** : deux cartes, chacune avec le titre de sa mission sous le rôle pour les distinguer.
- **Mois à cheval sur deux phases** : un seul événement « CRA à envoyer » pour le mois, le CRA étant unique par mission et par mois (spec 01).
- **Mission sans client ni intermédiaire** : exclue de la lecture, elle n'a ni carte ni événement (elle ne compte pour aucun client actif, spec 01).
- **Mission reprise de Notion** : ses CRA passés arrivent avec leur date d'envoi (sub-project 10), aucun « à envoyer » rétroactif n'apparaît pour eux.

## Architectural decisions

### Décision : contenu de la carte

**Options envisagées :**
- **A. Données de la maquette** : client, rôle, phase, période, jours consommés, chantiers.
- **B. Plus l'état du mois** : A, puis chantiers en cours, points ouverts et état du CRA du mois.

**Choix : B**

**Rationale :**
- L'accueil montre ce qui demande une action ; le CRA du mois et les points ouverts en sont.
- Décidé par le propriétaire le 2026-12-08.

### Décision : événements de mission dans l'agenda

**Options envisagées :**
- **A. CRA envoyés, CRA à envoyer, fins de phase**.
- **B. CRA envoyés seulement** (maquette).

**Choix : A**

**Rationale :**
- L'échéance du CRA et la fin d'un bon de commande se voient avant d'arriver.
- Décidé par le propriétaire le 2026-12-08.
