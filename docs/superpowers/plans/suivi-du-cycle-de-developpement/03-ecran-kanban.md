# Écran Kanban de Dev : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** donner aux cartes de Dev leurs écrans : un board par statut où une carte se glisse, un journal de toutes les cartes, la fiche d'une carte et son formulaire.

**Architecture:** deux vues d'une même section, sur les cadres communs (`StatusBoard` pleine hauteur, `DataTable`, `DetailDialog`, `FormDialog`), colonnes du board et de la table définies à part de leur vue ; Server Actions minces au-dessus de `src/server/dev/dev-cards.ts` ; `PriorityGlyph`, `BoardSkeleton` et les valeurs de période sortis des boards existants.

**Tech Stack:** Next.js 16, React 19, shadcn/ui, ReUI Kanban, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/03-ecran-kanban-design.md`. Maquette « Espace admin », copie locale `.design-sync/maquette/` du checkout principal (ignorée par git, donc absente d'un worktree) : écran `isKanban`, fiche `kbDetail`, formulaire `dlgKbForm`.

## Global Constraints

- **Routes** : `/admin/dev/kanban` (journal, reçoit `?detail=`), `/admin/dev/kanban/board` (arrivée).
- **Libellés** (`DEV_CARD_FIELD_LABELS`, les mêmes en board, journal, fiche et formulaire) : « Titre », « Projet », « Statut », « Type », « Priorité », « Origine », « Spec et plan », « Issue Sentry », « Notes », « Mise à jour ». Statuts : « Backlog », « Prêt », « En cours », « En revue », « Fait ». Types : « Feature », « Bug », « Audit », « Dette », « Docs ». Origines : « Admin », « Claude Code ».
- **Titres** : board « Kanban », « Les cartes de tous les projets. » ; journal « Journal des cartes », « Toutes les cartes, la dernière mise à jour en premier. »
- **Glyphes** : statut `CircleDot` muted, `ClipboardList` primary, `CircleDashed` info, `Eye` warning, `CircleCheck` success ; type `Sparkles`, `Bug`, `ShieldCheck`, `Wrench`, `FileText`, sans couleur ; priorité par `WORKSTREAM_PRIORITY_ICONS`.
- **Période** : 7 jours, 30 jours (défaut), toute la période ; elle ne filtre que « Fait », sur `updatedAt`.
- **Réemploi** : aucun composant d'écran nouveau hors de ceux que la spec nomme. Le rendu du pipeline des actions et du board des chantiers ne change pas.
- **Hors périmètre** : run, pull request, Kanban d'un projet. Aucun emplacement réservé à l'écran.
- **Données fictives** : « Agent de veille », `acme/agent-veille`, `alertes/01-schema`, `ACME-WEB-16`. Dépôt public.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `shadcn-ui/admin.md`, `shadcn-ui/admin-textes.md`, `shadcn-ui/components.md`, `nextjs/data-fetching.md`, `nextjs/server-actions-security.md`, `design/claude-design.md`, `typescript/conventions.md`.

## Review Focus

- **Carte ouverte ancienne** : jamais cachée par la période → test (Task 1).
- **Carte supprimée ailleurs pendant un glisser** : toast et board réaligné, pas de carte fantôme → contrôle joué (Task 4).
- **Référence du sub-project refusée** : la saisie entière reste, notes comprises → test de l'action (Task 2).
- **Carte d'un projet archivé** : la modifier sans toucher au projet ne le vide pas → `selectedFallback`, contrôle joué (Task 3).
- **Notes très longues** : tronquées au journal, entières dans la fiche → contrôle visuel (Task 3).

---

### Task 1 : règles d'affichage et composants partagés

**Files:**
- Create: `src/lib/admin/board-period.ts`, `src/lib/sentry-issue.ts`, `src/components/features/admin/board/PriorityGlyph.tsx`, `src/components/features/admin/board/BoardSkeleton.tsx`
- Modify: `src/lib/dev/dev-cards.ts`, `src/lib/dev/dev-cards.test.ts`, `src/lib/dev/dev-projects.ts`, `src/lib/crm/action-board.ts`, `src/components/features/admin/prospecting-actions/ActionsBoard.tsx`, `src/app/admin/(protected)/actions-prospection/pipeline/page.tsx`, `src/components/features/admin/missions/workstreams/WorkstreamsBoard.tsx`, `next.config.ts`

**Interfaces:**
- Produces :
  - `src/lib/admin/board-period.ts` : `BOARD_PERIOD_VALUES`, `BoardPeriod`, `BOARD_PERIOD_LABELS`, déplacés de `action-board.ts` sans réexport ;
  - `src/lib/dev/dev-cards.ts` : `DEV_CARD_STATUSES` (ordre des colonnes), `DEV_CARD_FIELD_LABELS`, `DEV_CARD_STATUS_LABELS`, `DEV_CARD_TYPE_LABELS`, `DEV_CARD_ORIGIN_LABELS`, `DEV_CARD_STATUS_ICONS`, `DEV_CARD_TYPE_ICONS`, `devCardsWithinPeriod<T extends { status: DevCardStatus; updatedAt: Date }>(cards: readonly T[], period: BoardPeriod, now: Date): readonly T[]`, `devBoardColumns<T extends { status: DevCardStatus }>(cards: readonly T[]): { status: DevCardStatus; items: readonly T[] }[]` ;
  - `githubFileUrl(repo: string, path: string): string` (`https://github.com/<repo>/blob/develop/<path>`) ;
  - `SENTRY_ORG`, `sentryIssueUrl(shortId: string): string` (`https://<org>.sentry.io/issues/?query=<id>`), `SENTRY_ORG` lu par `next.config.ts` ;
  - `PriorityGlyph({ priority }: { priority: WorkstreamPriority | DevCardPriority })`, `BoardSkeleton({ columns, toolbar }: { columns: number; toolbar: ReactNode })`.

- [ ] **Step 1 : tests** : `it("drops a done card older than the period")` (31 jours, période 30) ; `it("keeps an open card whatever its age")` ; `it("keeps every column in order, empty ones included")` ; `it("shows every done card on the whole period")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev/dev-cards.test.ts`. Expected: FAIL.
- [ ] **Step 3 : captures avant** : `just dev` : pipeline des actions et board des chantiers, à 1280 et 390 px.
- [ ] **Step 4 : implémenter et extraire** : ancienneté par `isWithinCalendarDays` ; aucune classe changée dans les écrans existants.
- [ ] **Step 5 : constater le succès** : Run: la commande du Step 2, `just vitest src/lib/crm/action-board.test.ts`, `just typecheck`. Expected: PASS, aucune erreur ; captures identiques.

### Task 2 : Server Actions et lectures du formulaire

**Files:**
- Create: `src/server/actions/dev-cards.ts`, `src/server/actions/dev-cards.types.ts`, `src/server/actions/dev-cards.test.ts`
- Modify: `src/server/queries/dev-projects.ts`, `src/lib/admin/routes.ts`, `src/lib/admin/toasts.ts`

**Interfaces:**
- Consumes : `createDevCard`, `updateDevCard`, `setDevCardStatus`, `deleteDevCard`, `devCardInputSchema` ; `saveEntity`, `changeEntity`, `deleteEntity`, `withFormVersion`, `revalidateAdminPages`.
- Produces :
  - `createDevCardAction(prev, formData)`, `updateDevCardAction(id: string, prev, formData): Promise<DevCardFormState>`, `setDevCardStatusAction(id: string, status: string): Promise<DevCardStatusState>`, `deleteDevCardAction(id: string): Promise<DeleteState>` ; la création pose l'origine `ADMIN` ;
  - `findDevProjectOptions(): Promise<{ value: DevProjectId; label: string; secondary?: string }[]>` (non archivés, par nom, dépôt en second texte) ;
  - `ADMIN_DEV_CARDS_PATH`, `ADMIN_DEV_BOARD_PATH` ; `DEV_CARD_GONE_TOAST = "Cette carte n'existe plus"`.

- [ ] **Step 1 : tests** (domaine mocké) : `it("names the card that carries the sub-project under its field and keeps the input")` (« Déjà sur la carte C-12 ») ; `it("refuses an unauthenticated call before reading the form")` ; `it("marks a card created here as coming from the admin")` ; `it("reports a card gone during a move")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/actions/dev-cards.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : événements `dev_card:created|updated|moved|deleted` et leurs `_failed`, sans titre ni notes dans les logs.
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.

### Task 3 : journal, fiche, formulaire et suppression

**Files:**
- Create: `src/app/admin/(protected)/dev/kanban/page.tsx`, `loading.tsx`, `src/components/features/admin/dev/cards/DevCardsTable.tsx`, `dev-card-columns.tsx`, `dev-card-table-widths.ts`, `dev-card-detail.tsx`, `use-dev-card-detail.tsx`, `DevCardFormDialog.tsx`, `NewDevCardButton.tsx`, `DeleteDevCardDialog.tsx`

**Interfaces:**
- Consumes : Tasks 1 et 2 ; `AdminListPage`, `DataTable`, `TitleCell`, `EnumBadge`, `enumFacet`, `dateTimeCell`, `actionsColumn`, `useRowDetail`, `FormDialog`, `SingleSelectCombobox`, `SelectField`, `ConfirmDeleteDialog`.
- Produces : `useDevCardDetail({ cards, projectOptions, inUrl }: { cards: readonly DevCardRow[]; projectOptions: readonly SingleSelectOption[]; inUrl?: boolean }): { openDetail: (card: DevCardRow) => void; dialogs: ReactNode }` ; `DevCardFormDialog({ card, projectOptions, open, onOpenChange, onSaved })` ; `devCardColumns({ onEdit }: { onEdit: (card: DevCardRow) => void })`, les colonnes du journal nommées une à une (`card`, `project`, `type`, `priority`, `status`, `updatedAt`, `notes`, `actions`), sur le patron de `workstream-columns.tsx`, que `DevCardsTable` compose.

- [ ] **Step 1 : fiche** : blocs de la spec dans l'ordre ; « Liens » absent sans lien ; sans dépôt, la référence en texte ; liens externes par `ExternalUrl` (`display/ExternalUrl.tsx`).
- [ ] **Step 2 : formulaire** : champs dans l'ordre de `dlgKbForm`, aides et placeholders de la maquette ; projet hors liste gardé par `selectedFallback` ; toasts « Carte créée », « Carte mise à jour » ; fiche disparue : `DEV_CARD_GONE_TOAST`.
- [ ] **Step 3 : journal** : colonnes, tri et facettes de la spec ; largeurs de départ de la maquette (272, 144, 104, 104, 104, 128, 200, 64), ajustées aux données ; suppression « Cette action est définitive. », toast « Carte supprimée ».
- [ ] **Step 4 : vérifier** : Run: `just typecheck` puis `just vitest src/components/features/admin`. Expected: aucune erreur, PASS ; créer, modifier depuis la fiche et depuis la ligne, référence déjà prise, carte d'un projet archivé, `?detail=<id>` ouvert directement ; comparaison à la maquette à 1280 et 390 px.

### Task 4 : menu, board et déplacement

**Files:**
- Modify: `src/config/admin-nav-items.ts`, `src/config/admin-nav-items.test.ts`, `src/lib/admin/page-title.test.ts`
- Create: `src/app/admin/(protected)/dev/kanban/board/page.tsx`, `board/loading.tsx`, `src/components/features/admin/dev/cards/DevCardsBoard.tsx`, `DevCardsBoardView.tsx`

**Interfaces:**
- Consumes : Tasks 1 à 3 ; `StatusBoard` (`fillHeight`), `ListToolbar`, `FacetFilter`, `useFacetedSearch`, `PeriodSelect`, `EmptyState`, `useDevCardDetail` (Task 3).
- Produces :
  - `DevCardsBoard({ cards, onOpen, showProject, fillHeight }: { cards: readonly DevCardRow[]; onOpen: (card: DevCardRow) => void; showProject: boolean; fillHeight?: boolean })` : les colonnes et le déplacement seuls, sur des cartes déjà filtrées, comme `WorkstreamsBoard` ;
  - `DevCardsBoardView({ cards, projectOptions }: { cards: readonly DevCardRow[]; projectOptions: readonly SingleSelectOption[] })` : propre à la page board, avec barre, facettes, période, état vide et `useDevCardDetail` (`inUrl: false`).

- [ ] **Step 1 : tests** : `it("lists Board then Journal under Kanban and lands on the board")` ; dans `page-title.test.ts`, les deux routes rendent « Kanban ».
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/config/admin-nav-items.test.ts src/lib/admin/page-title.test.ts`. Expected: FAIL.
- [ ] **Step 3 : board** : page à la hauteur de l'écran, comme le pipeline ; vue : recherche sur le titre et le numéro, facettes Projet et Type, `PeriodSelect` dans l'emplacement de fin, période appliquée par `devCardsWithinPeriod` ; board : carte de la spec, nom accessible « titre, priorité, type, projet, numéro » (projet omis sans `showProject`) ; toast « Carte déplacée » ; échec : `resyncKey`, comme `WorkstreamsBoard`.
- [ ] **Step 4 : constater le succès** : Run: la commande du Step 2 puis `just typecheck`. Expected: PASS, aucune erreur ; glisser vérifié, puis sur une carte supprimée dans un second onglet ; filtre Projet et recherche « C-22 », compteurs compris ; carte ouverte au clavier par Entrée puis Espace ; comparaison à la maquette à 1280 et 390 px, thèmes clair et sombre.

### Task 5 : recette et DESIGN.md

**Files:**
- Create: `.claude/skills/verify/scripts/kanban-dev.mjs` ; Modify: `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/SKILL.md`, `docs/DESIGN.md`

- [ ] **Step 1 : DESIGN.md** (skill `design-doc`) : ligne « Tableau kanban » : board de Dev, cinq colonnes, carte ; § Icônes : glyphes du statut et du type d'une carte, exception de couleur d'un niveau étendue à sa priorité ; « Sélecteur de période » : board de Dev, sur « Fait » seulement ; « Barre d'outils de liste » : l'emplacement de fin reçoit aussi ce sélecteur.
- [ ] **Step 2 : scénario** : sous un préfixe de passage : projet semé en SQL, carte créée par l'écran, glissée puis rechargée, référence déjà prise refusée, carte faite vieillie en SQL absente du board et présente au journal, suppression par l'écran ; nettoyage par SQL même après un échec. Ligne dans « Flux par zone » (skill `verify-creator`).
- [ ] **Step 3 : jouer** : Run: `just verify kanban-dev`, `just verify chantiers-mission`, `just verify prospection`. Expected: PASS.
