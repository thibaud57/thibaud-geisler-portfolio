# Suivi des missions sur l'accueil : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** remplacer l'emplacement réservé « Suivi mission » de l'accueil admin par une carte par mission en cours et ajouter les événements de mission à l'agenda.

**Architecture:**
- **Lecture** : une lecture serveur rend les missions acceptées et leurs agrégats.
- **Règles** : pures, dans `src/lib/missions/home.ts`, elles calculent l'état du CRA du mois et les événements d'agenda en lignes sérialisables.
- **Affichage** : la section serveur rend les cartes ; `HomeBoard` (client) ajoute les événements à l'agenda et navigue au clic.

**Tech Stack:** Next.js 16 (App Router), React 19, shadcn/ui (`progress`), ReUI `EventCalendar`, Vitest.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/06-accueil-suivi-missions-design.md`. Il s'appuie sur les interfaces des plans du même dossier :
- `01` : `isMissionOngoing`, `missionClientIdOf`, `consumedDays`, `coversMonth`, `expectedTools` ;
- `03` : `missionPagePath`, `viaLabel`, `phaseOfDay`, `formatDayCount` ;
- `05` : `missionReportsPath`, `reportToolRows`.

## Global Constraints

- **Maquette et design system** : écran `isHome` de la maquette (section « Suivi mission - `<année>` », agenda, données `activeClients`). Lignes de `docs/DESIGN.md` : « Accueil admin » et « Progression ». Arbitrage « Badge via ESN ».
- **Libellés** :
  - « Suivi mission - `<année>` », « Aucune mission en cours. », « Aucune phase en cours » ;
  - « `<consommés>` / `<vendus>` j consommés », « `<n>` chantier(s) en cours », « `<n>` point(s) ouvert(s) » ;
  - « CRA `<mois>` : à créer », « brouillon · `<n>` relevé(s) manquant(s) », « envoyé le `<date>` ».
- **Événements de l'agenda** :
  - « CRA `<mois>` · `<client>` » à `sentAt`, couleur `var(--color-primary)` ou `var(--color-info)` en alternance par mission ;
  - « CRA `<mois>` à envoyer · `<client>` » au dernier jour ouvré, `var(--color-warning)` ;
  - « Fin `<phase>` · `<client>` » à `endDate`, `var(--color-muted-foreground)`.
- **Jours consommés** : tous les CRA de la phase, brouillons compris (spec 01).
- **Tests** : AAA, noms en anglais au présent, données fictives (Acme, Globex).
- **Commit** : aucun `git commit` pendant l'exécution.

## Review Focus

- **Jours consommés au-delà des jours vendus** : barre pleine, texte réel « 62 / 60 j consommés ». Test en Task 1 (`progressPercent`).
- **Mois sans phase qui le couvre** : aucune ligne CRA sur la carte, aucun « à envoyer » dans l'agenda. Test en Task 1.
- **Deux missions du même client** : deux cartes distinctes, le titre de la mission sous le rôle. Contrôle en Task 3.
- **Mission terminée** : ni carte ni « à envoyer », mais ses CRA envoyés et ses fins de phase restent dans l'agenda. Test en Task 1.
- **Mission sans client ni intermédiaire** : absente de la lecture. Test en Task 2.

---

### Task 1 : règles de l'accueil

**Files:**
- Create: `src/lib/missions/home.ts`
- Test: `src/lib/missions/home.test.ts`

**Interfaces:**
- Consumes : `reportToolRows` (`05`), `coversMonth`, `PhasePeriod` (`01`), `formatMonthYear` (`src/lib/date-time.ts`), `missionPagePath` (`03`), `missionReportsPath` (`05`)
- Produces :
  - `HomeMission` (type de la ligne que rend `findHomeMissionsForAdmin`, Task 2) : `{ opportunityId: OpportunityId; title: string; role: string | null; daysPerWeek: number | null; workMode: WorkMode | null; ongoing: boolean; company: { id: CompanyId; name: string; logoFilename: string | null }; client: { name: string } | null; intermediary: { name: string } | null; phases: readonly { id: MissionPhaseId; label: string; startDate: Date; endDate: Date; soldDays: number; consumedDays: number }[]; inProgressWorkstreams: number; openPoints: number; reports: readonly HomeReport[] }` : `company` est l'entreprise affichée (celle de `missionClientIdOf`), `client` et `intermediary` restent bruts pour `viaLabel`
  - `type MonthReportState = { kind: "to_create" } | { kind: "draft"; missing: number } | { kind: "sent"; sentAt: Date }`
  - `monthReportState(reports: readonly HomeReport[], month: Date): MonthReportState`, avec `HomeReport = { month: Date; sentAt: Date | null; expectedTools: readonly { id: string; name: string; companyName: string }[]; documents: readonly { id: string; toolId: string | null; toolName: string; fileKey: string; fileName: string; size: number }[] }`
  - `progressPercent(consumed: number, sold: number): number` (0 à 100, arrondi)
  - `lastWorkingDayOfMonth(month: Date): Date`
  - `interface MissionAgendaRow { id: string; date: Date; title: string; color: string; href: Route }`
  - `missionAgendaEvents(missions: readonly HomeMission[], today: Date): MissionAgendaRow[]`

- [ ] **Step 1 : écrire les tests** (project `unit`)
  - `it("tells the state of the month report")` : aucun CRA de mars donne `to_create` ; brouillon avec un outil attendu sans document donne `{ kind: "draft", missing: 1 }` ; CRA envoyé le 2027-04-02 donne `sent`
  - `it("caps the progress at 100")` : `progressPercent(39.5, 60)` vaut 66, `progressPercent(62, 60)` vaut 100 (Review Focus)
  - `it("finds the last working day of a month")` : mars 2027 donne le 2027-03-31, juillet 2027 le 2027-07-30
  - `it("places sent reports, reports to send and phase ends")` :
    - Acme en cours, phase BDC T1 du 2027-01-04 au 2027-03-31 ;
    - CRA de janvier et février envoyés (février le 2027-03-03), mars non créé ;
    - attendus : « CRA février · Acme » le 2027-03-03, « CRA mars à envoyer · Acme » le 2027-03-31, aucun « à envoyer » pour janvier ni février, « Fin BDC T1 · Acme » le 2027-03-31.
  - `it("keeps the history of a finished mission without reports to send")` : mission terminée, CRA envoyé présent, aucun « à envoyer » (Review Focus)
  - `it("alternates mission colors")` : deux missions donnent `var(--color-primary)` puis `var(--color-info)`
  - `it("skips a month without covering phase")` : mois entre deux phases sans « à envoyer » (Review Focus)
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/missions/home.test.ts`, FAIL
- [ ] **Step 3 : implémenter** : `href` par `missionReportsPath(company.id, opportunityId)` pour un CRA, `missionPagePath(company.id, opportunityId)` pour une fin de phase ; ids stables (`<opportunityId>:<sorte>:<mois ou phase>`)
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 2 : lecture des missions de l'accueil

**Files:**
- Modify: `src/server/queries/missions.ts`
- Test: `src/server/queries/missions.integration.test.ts` (ajout)

**Interfaces:**
- Consumes : `HomeMission`, `HomeReport` (Task 1), `isMissionOngoing`, `missionClientIdOf`, `consumedDays` (`01`), `seedAcceptedOpportunity`, `seedMissionPhase`, `seedActivityReport`, `seedWorkstream` (`01`, `02`)
- Produces : `findHomeMissionsForAdmin(now: Date): Promise<HomeMission[]>`, triées par nom de `company`. Le type est défini en Task 1 (`src/lib/missions/home.ts`), la lecture le rend : `company` est l'entreprise de `missionClientIdOf`, `client` et `intermediary` les noms bruts.

- [ ] **Step 1 : écrire les tests**
  - `it("returns accepted missions with their home aggregates")` : Acme via Globex, phase et deux CRA, deux chantiers dont un `EN_COURS`, un point ouvert ; `consumedDays` vaut la somme des deux CRA, `inProgressWorkstreams` 1, `openPoints` 1, `ongoing` vrai, `company` Acme, `client` Acme et `intermediary` Globex
  - `it("shows the intermediary as company when it stands alone")` : intermédiaire Globex sans client ; `company` Globex, `client` nul, `intermediary` Globex
  - `it("leaves out a mission without client nor intermediary")` (Review Focus)
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration src/server/queries/missions.integration.test.ts`, FAIL
- [ ] **Step 3 : implémenter** (`select` typés, une requête par entité, valeurs déduites par les fonctions du `01`)
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 3 : section, carte et agenda de l'accueil

**Files:**
- Create: `src/components/ui/progress.tsx`
- Create: `src/components/features/admin/home/MissionsSection.tsx`
- Create: `src/components/features/admin/home/MissionCard.tsx`
- Modify: `src/app/admin/(protected)/page.tsx`
- Modify: `src/components/features/admin/home/HomeBoard.tsx`

**Interfaces:**
- Consumes :
  - Tasks 1 et 2 ;
  - `phaseOfDay`, `viaLabel`, `missionPagePath`, `formatDayCount` (`03`) ;
  - `CompanyLogoTile`, `StatusDot`, `EmptyNote`, `Separator`, `Card`, `formatDays`, `formatDateOnly`, `formatMonthYear`, `WORK_MODE_LABELS`.
- Produces :
  - `MissionsSection(props: { year: number; missions: readonly HomeMission[]; today: Date })` (Server Component) ;
  - `MissionCard(props: { mission: HomeMission; today: Date; showTitle: boolean })` ;
  - `HomeBoard` gagne `missionEvents: readonly MissionAgendaRow[]`.

- [ ] **Step 1 : ajouter le composant** : `pnpm dlx shadcn@latest add progress`, puis le régler dans son thème selon la ligne « Progression » de `docs/DESIGN.md`
- [ ] **Step 2 : écrire la carte et la section** d'après le spec et `isHome` :
  - la carte entière est un lien vers `missionPagePath(company.id, opportunityId)`, le logo et le nom viennent de `company`, le badge de `viaLabel({ client, intermediary })` ;
  - lignes dans l'ordre du spec, « `<consommés>` / `<vendus>` j consommés » par `formatDayCount` ;
  - « Aucune phase en cours » à la place de la phase et de la barre sans phase du jour ;
  - ligne CRA seulement si une phase couvre le mois ;
  - `showTitle` vrai quand le client a plusieurs missions en cours : le titre de la mission passe sous le rôle (Review Focus) ;
  - grille d'une colonne puis deux dès `md`, `EmptyNote` sans mission.
- [ ] **Step 3 : brancher la page et l'agenda** :
  - la page lit `findHomeMissionsForAdmin(now)` avec les lectures existantes ;
  - elle remplace `MissionsPlaceholder` par `MissionsSection` sur les missions en cours ;
  - elle passe `missionAgendaEvents(missions, today)` à `HomeBoard`, qui les ajoute à ses événements (`data: { kind: "mission", href }`) et appelle `router.push(href)` au clic ;
  - le squelette de la section reprend `skelMissionCards` de la maquette (deux cartes).
- [ ] **Step 4 : vérifier** : `just typecheck` et `just lint` verts ; sur `just dev`, scénarios 1 à 3 du spec, à 1280px et à la largeur minimale, en clair et en sombre

---

### Task 4 : gate qualité et état livré

- [ ] **Step 1 : quality gate** : `just lint`, `just typecheck`, `just test`, tout vert
- [ ] **Step 2 : `/verify`**, selon la recette `.claude/skills/verify/SKILL.md` :
  1. L'accueil montre une carte par mission en cours, avec jours consommés, chantiers, points ouverts et état du CRA du mois.
  2. L'agenda montre le CRA à envoyer et la fin de phase.
  3. Un clic sur le CRA à envoyer ouvre l'onglet CRA de la mission.
  4. Un client avec deux missions en cours (Review Focus) affiche deux cartes, distinguées par le titre de leur mission.
