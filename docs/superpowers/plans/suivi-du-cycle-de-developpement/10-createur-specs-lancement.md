# Lancement d'une session de specs : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** lancer depuis l'admin une session de rédaction sur un projet (document, découpage d'une feature, spec rapide), avec sa consigne et ses sources, depuis l'écran « Specs & docs » ou depuis une carte sans spec.

**Architecture:** `DevSpecSession` à côté des audits, dans la même lecture groupée des runs ; règles pures (titre, consigne composée) ; un seul formulaire, ouvert vide ou rempli par une carte ; dépôt de pièces de l'assistant réemployé.

**Tech Stack:** Next.js 16, Prisma 7, client `agent-os` généré du contrat OpenAPI, Zod 4, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/10-createur-specs-lancement-design.md`. Maquette, copie locale `.design-sync/maquette/` du checkout principal : `isSpecs` (`specLaunchView`).

## Global Constraints

- **Route** : `/admin/dev/specs`, entrée « Specs & docs » (`FilePenLine`) entre « Projets » et « Kanban ».
- **Libellés** : sessions « Rédiger un document », « Découper une feature », « Spec rapide » ; types en liste « Document », « Découpage », « Spec rapide » ; champs « Session », « Projet », « Feature », « Nom de la feature », « Document », « Titre », « Consigne », « Sources ». Écran : « Specs & docs », « Rédiger un document, découper une feature ou créer une spec. » Modale : « Nouvelle session », « Lancer une session guidée par ses questions. »
- **Glyphes de type** : `FilePenLine`, `ListTodo`, `Plus`, sans couleur.
- **Bornes d'`agent-os`** : feature 200 caractères sur une ligne ; consigne et adresses 1500 au total ; slug 100 ; 5 pièces de 32 Mio.
- **Forme de la consigne envoyée** : la consigne, une ligne vide, « Sources : », puis une adresse par ligne précédée de « - ». Sans consigne ni adresse, champ omis.
- **Refus traduits** : `pull_request_open` « Une session a déjà produit ces documents : reprenez-la, ou mergez sa pull request », `branch_exists` « La branche de ces documents existe déjà : reprenez sa session, ou supprimez la branche si sa pull request est close », `attachment_unavailable` par `ATTACHMENT_UNAVAILABLE_MESSAGE`, `repo_not_piloted` comme au 05, les autres par `classifyJobError`.
- **Hors périmètre** : page d'une session, pull request, cartes produites, retouche.
- **Données fictives** : « Agent de veille », « Alertes », `https://docs.example.com`. Dépôt public.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `prisma/schema-migrations.md`, `zod/schemas.md`, `nextjs/api-routes.md`, `nextjs/server-actions.md`, `nextjs/server-actions-security.md`, `shadcn-ui/admin.md`, `shadcn-ui/components.md`, `design/claude-design.md`.

## Review Focus

- **Projet changé après le choix d'une feature** : la feature de l'ancien dépôt ne part jamais avec le nouveau → test (Task 3) et contrôle joué (Task 4).
- **Deux réponses de features dans le désordre** (projet changé vite) : seule la dernière demandée s'affiche → contrôle joué (Task 4).
- **Pièce encore en envoi au clic** : le lancement attend ou reste désactivé, jamais une session sans sa pièce → contrôle joué (Task 4).
- **Titre de spec rapide sans lettre latine** : slug vide refusé sous le champ → test (Task 1).
- **Assistant après le déplacement du dépôt de pièces** : inchangé → tests existants et contrôle joué (Task 4).

---

### Task 1 : modèle et règles pures

**Files:**
- Modify: `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/ids.ts`, `src/testing/prisma.ts`, `src/testing/test-tables.ts`
- Create: `prisma/migrations/<horodatage>_dev_spec_sessions/migration.sql`, `src/lib/dev/spec-sessions.ts`, `spec-sessions.test.ts`, `src/lib/schemas/dev-spec-session.ts`, `dev-spec-session.test.ts`

**Interfaces:**
- Produces :
  - `enum DevSpecSessionType { DOCUMENT DECOUPAGE SPEC_RAPIDE }`, `enum DevDocument { BRAINSTORM ARCHITECTURE DESIGN PRODUCTION VERSIONS }` ; `DevSpecSession { id uuid(7), projectId, project DevProject @relation(onDelete: Restrict), type, feature String, newFeature Boolean, document DevDocument?, title String?, slug String?, instructions String?, sourceNames String[], cardId String?, card DevCard? @relation(onDelete: SetNull), runId String @unique, status DevRunStatus, failureReason String?, createdAt, updatedAt, @@index([projectId, createdAt]), @@index([cardId]) }`, contraintes `CHECK` : `document` pour le seul type `DOCUMENT`, `slug` pour le seul type `SPEC_RAPIDE`, `title` permis sur ce seul type et facultatif (une session lancée hors de l'admin n'en a pas) ;
  - `src/lib/dev/spec-sessions.ts` : libellés, glyphes, `sessionTitleOf(session: { type; feature; document; title; slug }): string`, `composeInstructions(instructions: string, urls: readonly string[]): string | null` ;
  - `src/lib/schemas/dev-spec-session.ts` : `specSessionInputSchema`, union discriminée par `type`, `SpecSessionInput`, avec `attachmentIds: string[]`, `urls: string[]`, `cardId: DevCardId | null` ;
  - `seedDevSpecSession`.

- [ ] **Step 1 : tests** : `it.each` de `sessionTitleOf` (`ARCHITECTURE.md`, « Alertes », « Alerte envoyée deux fois », puis `alerte-envoyee-deux-fois` sans titre) ; `it("appends the addresses after the instructions")` ; `it("gives nothing without instructions nor address")` ; `it("requires a document for a document session only")` ; `it("requires a title and instructions for a quick spec")` ; `it("refuses a title that gives no slug")` ; `it("cuts the slug of a long title at 100 characters")` ; `it("counts the addresses in the length of the instructions")` (1500 accepté, 1501 refusé) ; `it("refuses an address without http")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev/spec-sessions.test.ts src/lib/schemas/dev-spec-session.test.ts`. Expected: FAIL.
- [ ] **Step 3 : modèle et règles**, seed d'une session terminée et d'une en échec (jamais un run actif, qu'`agent-os` ne connaîtrait pas), puis même commande. Expected: PASS.

### Task 2 : lancement et lecture des runs

**Files:**
- Create: `src/server/dev/spec-sessions.ts`, `spec-sessions.integration.test.ts`
- Modify: `src/server/agent-os/client.ts`, `client.test.ts`, `src/server/dev/dev-runs.ts`, `src/server/queries/dev-cards.ts`, `src/server/dev/dev-projects.ts`, `dev-projects.integration.test.ts`, `src/server/actions/dev-projects.ts`, `src/server/mcp/dev/delete-refusals.ts`, `src/server/mcp/dev/entities/dev-project.ts`, `src/lib/dev/card-runs.ts`, `card-runs.test.ts`

**Interfaces:**
- Consumes : Task 1 ; `createRun`, `syncDevRuns` (08), `lockRow`.
- Produces :
  - `listFeatures(repo: string): Promise<AgentOsResult<{ section: "mvp" | "post_mvp"; number: number; title: string; slug: string }[]>>` ;
  - `launchSpecSession(input: SpecSessionInput, idempotencyKey: string): Promise<DomainResult<{ id: DevSpecSessionId; runId: string }, { code: "project_not_found" } | { code: "no_repo" } | { code: "card_busy" } | { code: "agent_os"; error: AgentOsError }>>` : requêtes `document`, `specs`, `quick_spec` du contrat, `sources` pour les pièces ;
  - `CardLaunch` gagne `{ kind: "write_spec" }`, pour une carte sans sub-project ni issue Sentry ; `DevCardRow` gagne `session: { id: DevSpecSessionId; runId: string; status: DevRunStatus } | null` (session active de la carte), que `cardLaunchOf` lit pour rendre `{ kind: "none" }` pendant qu'elle tourne ;
  - `deleteDevProject` rend aussi `{ code: "has_sessions"; count: number }` (« Ce projet a des sessions : archivez-le. »).

- [ ] **Step 1 : tests** : `it("records the session with its run")` ; `it("writes nothing when agent-os refuses")` ; `it("refuses a second active session for a card")` ; `it("attaches a session launched outside the admin with its feature, a quick spec without title included")` ; `it("ignores a follow-up run, which belongs to an earlier session")` ; `it("refuses to delete a project that has a session")` ; dans `card-runs.test.ts`, `it("offers to write the spec of a card without reference")` et `it("offers nothing while its session runs")` ; dans `client.test.ts`, 404 `brainstorm_not_found` rendu tel quel.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/dev src/lib/dev/card-runs.test.ts src/server/agent-os/client.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter**, puis même commande et `just vitest src/server/mcp/dev`. Expected: PASS.

### Task 3 : Server Actions, features et panneau des runs

**Files:**
- Create: `src/server/actions/dev-spec-sessions.ts`, `dev-spec-sessions.types.ts`, `dev-spec-sessions.test.ts`, `src/server/queries/dev-spec-sessions.ts`, `src/app/admin/(protected)/api/dev/projects/[id]/features/route.ts`, `route.test.ts`
- Modify: `src/lib/admin/routes.ts`, `src/lib/admin/toasts.ts`, `src/lib/agent-jobs/active-runs.ts`, `active-runs.test.ts`, `src/lib/schemas/active-runs.ts`, `src/server/queries/active-runs.ts`, `src/components/features/admin/agents/ActiveRunsPanel.tsx`

**Interfaces:**
- Produces :
  - `launchSpecSessionAction(prev, formData): Promise<SpecSessionFormState>`, `stopSpecSessionAction(id)`, `retrySpecSessionAction(id)` ;
  - `GET /admin/api/dev/projects/<id>/features` → `{ ok: true; features: { title: string; section: "mvp" | "post_mvp"; hasCards: boolean }[] } | { ok: false; reason: "no_brainstorm" | "unavailable" }` ;
  - `findDevSpecSessions()`, `SpecSessionRow`, `SpecSessionIndicators { waiting: number; last: { at: Date; type: DevSpecSessionType; projectName: string } | null; running: number }` ;
  - `ActiveDevRun` : cible session `{ id: DevSpecSessionId; type; title; projectName }`.

- [ ] **Step 1 : tests** : `it.each` des refus traduits ; `it("keeps the whole form when agent-os refuses")` ; `it("cleans the notes of what agent-os refuses")` (`\r\n` rend `\n`, tabulation et caractère invisible rendent une espace, blancs de tête et de fin retirés, puis coupe à la borne) ; `it("refuses an unauthenticated call before reading its input")` ; route : `it("says the repository has no brainstorm")`, `it("marks the features that already have cards")`, 401 sans session.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/actions/dev-spec-sessions.test.ts "src/app/admin/(protected)/api/dev" src/lib/agent-jobs/active-runs.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : la feature part telle que lue à l'ouverture, la commande tranche si elle a changé ; événements `dev_spec_session:launched|stopped|retried` et leurs `_failed`, sans titre ni consigne. Même commande. Expected: PASS.

### Task 4 : écran, formulaire et carte

**Files:**
- Modify: `src/config/admin-nav-items.ts`, `admin-nav-items.test.ts`, `src/lib/admin/page-title.test.ts`, `src/components/features/admin/form/FileDropZone.tsx`, `src/components/features/admin/assistant/AssistantThread.tsx`, `src/components/features/admin/dev/cards/use-dev-card-run.tsx`, `dev-card-detail.tsx`
- Move: `src/components/features/admin/assistant/use-prompt-attachments.ts` et son test vers `src/hooks/use-attachments.ts`
- Create: `src/app/admin/(protected)/dev/specs/page.tsx`, `loading.tsx`, `src/components/features/admin/dev/specs/SpecSessionsTable.tsx`, `spec-session-table-widths.ts`, `SpecSessionIndicators.tsx`, `NewSpecSessionDialog.tsx`, `SourcesField.tsx`

**Interfaces:**
- Produces :
  - `FileDropZone` accepte `multiple: true` avec `onSelectMany: (files: readonly File[]) => void`, l'usage à un fichier inchangé ;
  - `NewSpecSessionDialog({ projectOptions, preset, open, onOpenChange }: { projectOptions: readonly SingleSelectOption[]; preset: { projectId: DevProjectId; title: string; instructions: string; cardId: DevCardId } | null; … })` ;
  - `SourcesField({ attachments, onAttach, onRemove, urls, onUrlsChange })`.

- [ ] **Step 1 : dépôt commun** : déplacement et `multiple`. Run: `just vitest src/hooks src/lib/assistant src/components/features/admin`. Expected: PASS, avant et après.
- [ ] **Step 2 : menu et liste** : colonnes Session (`TitleCell`, `GlyphTile` du type, feature en sous-titre sauf pour un découpage), Type, Mise à jour, État ; largeurs de départ (256, 128, 120, 120) ; trois indicateurs ; clic qui ouvre le fil, origine « Lancé depuis Specs & docs · <projet> ». Run: `just vitest src/config/admin-nav-items.test.ts src/lib/admin/page-title.test.ts`. Expected: PASS.
- [ ] **Step 3 : formulaire** : projet et feature par `SingleSelectCombobox` (dépôt en second texte), session et document par `SelectField` ; champs selon le type, ordre et textes d'aide de la maquette ; compteur « 1240 / 1500 » sous la consigne, adresses comprises ; « Lancer la session » désactivé pendant un envoi ; toast « Session lancée » avec la description commune des jobs.
- [ ] **Step 4 : carte** : « Rédiger la spec » (`FilePenLine`) dans le pied de la fiche ; pendant la session, ligne « Run » de la carte à l'état de la session, qui ouvre son fil.
- [ ] **Step 5 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; contre le faux `agent-os` : les trois sessions, projet sans BRAINSTORM, projet changé deux fois de suite, pièce refusée, lancement pendant un envoi, depuis une carte ; assistant avec une pièce jointe ; comparaison à la maquette à 1280 et 390 px.

### Task 5 : docs et recette

**Files:**
- Modify: `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`

- [ ] **Step 1 : docs** : ARCHITECTURE (skill `architecture-doc`) : `DevSpecSession`, route des features ; DESIGN (skill `design-doc`) : zone de dépôt à plusieurs fichiers, glyphes de type d'une session.
- [ ] **Step 2 : recette** (skill `verify-creator`) : parcours de la Task 4 contre le faux `agent-os`, dans « Flux par zone ».
