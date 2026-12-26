# Cartes du Kanban de Dev, données et outils : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** poser le modèle et la logique des cartes du Kanban de Dev, rattachées à un projet et à ce qu'elles font avancer (sub-project ou issue Sentry) et les ouvrir aux outils MCP du domaine `dev`.

**Architecture:** `DevCard` dans `dev_tracking`, à côté de `DevProject` ; règles pures dans `src/lib/dev/`, écritures sous verrou dans `src/server/dev/dev-cards.ts`, communes aux futurs écrans et aux outils ; entité `dev-card` sur le socle MCP commun.

**Tech Stack:** Prisma 7, Zod 4, SDK MCP TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/02-cartes-donnees-mcp-design.md`.

## Global Constraints

- **Valeurs** : types `FEATURE`, `BUG`, `AUDIT`, `DETTE`, `DOCS` ; priorités `HAUTE`, `MOYENNE`, `BASSE` ; statuts `BACKLOG`, `PRET`, `EN_COURS`, `EN_REVUE`, `FAIT` ; origines `ADMIN`, `CLAUDE_CODE`.
- **Limites et formats** : titre 200 caractères ; sub-project `^[a-z0-9]+(?:-[a-z0-9]+)*/[0-9]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$` ; issue Sentry `^[A-Z0-9][A-Z0-9_-]*-[A-Z0-9]+$`, 60 caractères (format de `corrections.py` d'`agent-os`).
- **Hors périmètre** : libellés, glyphes, écrans, Server Actions des cartes, run, pull request. Aucune colonne réservée pour eux.
- **Données fictives** : « Agent de veille », `alertes/01-schema`, `ACME-WEB-16`. Dépôt public.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`.
- **Rules** : `prisma/schema-migrations.md`, `prisma/data-modeling.md`, `prisma/locking.md`, `zod/schemas.md`, `modelcontextprotocol-server/*.md`, `typescript/conventions.md`.

## Review Focus

- **Deux créations simultanées du même sub-project** : la seconde reçoit `subproject_taken`, jamais une erreur interne → test d'intégration (Task 2).
- **Carte créée pendant la suppression de son projet** : l'une des deux échoue proprement, sans carte orpheline → `Restrict` traduit en `has_cards` ou `project_not_found`, test (Task 2).
- **Recherche « 22 »** : trouve C-22 sans noyer les titres qui contiennent 22 → le numéro exact d'abord, test (Task 3).
- **Carte déplacée** vers un projet qui porte déjà son sub-project : refusée, rien n'est écrit → test (Task 2).
- **Agent qui envoie `origin`** : refusé par le schéma strict → test (Task 3).

---

### Task 1 : modèle, règles pures et saisie

**Files:**
- Modify: `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/ids.ts`, `src/testing/prisma.ts`, `src/testing/test-tables.ts`
- Create: `prisma/migrations/<horodatage>_dev_cards/migration.sql`, `src/lib/dev/dev-cards.ts`, `src/lib/dev/dev-cards.test.ts`, `src/lib/dev/subproject-ref.ts`, `src/lib/dev/subproject-ref.test.ts`, `src/lib/schemas/dev-card.ts`, `src/lib/schemas/dev-card.test.ts`

**Interfaces:**
- Produces :
  - `DevCard { id uuid(7), number Int @unique @default(autoincrement()), projectId, project DevProject @relation(onDelete: Restrict), title, type DevCardType, priority DevCardPriority, status DevCardStatus @default(BACKLOG), subproject String?, sentryIssue String?, origin DevCardOrigin, notes String?, createdAt, updatedAt, @@unique([projectId, subproject]), @@index([status]) }`, `@@schema("dev_tracking")` ; `cards DevCard[]` sur `DevProject` ;
  - `devCardIdSchema`, `DevCardId` ;
  - `src/lib/dev/dev-cards.ts` : `devCardRef(number: number): string` (« C-22 »), `parseDevCardRef(query: string): number | null`, `compareDevCards(a, b: { priority: DevCardPriority; updatedAt: Date }): number` ;
  - `src/lib/dev/subproject-ref.ts` : `SUBPROJECT_REF_PATTERN`, `parseSubprojectRef(ref: string): { featureSlug: string; number: string; slug: string; specPath: string; planPath: string }` (`docs/superpowers/specs/<feature>/<NN>-<slug>-design.md`, `docs/superpowers/plans/<feature>/<NN>-<slug>.md`) ;
  - `src/lib/schemas/dev-card.ts` : `DEV_CARD_TITLE_MAX_LENGTH`, `devCardInputSchema`, `DevCardInput = { projectId: DevProjectId; title: string; type: DevCardType; priority: DevCardPriority; status: DevCardStatus; subproject: string | null; sentryIssue: string | null; notes: string | null }` ;
  - `seedDevCard(data: { projectId: string } & Partial<Prisma.DevCardUncheckedCreateInput>)`.

- [ ] **Step 1 : tests** : `it("sorts cards by priority, then by latest change")` ; `it.each(["C-22", "c-22", " 22 "])("reads the card number of %s")` rend 22 ; `it.each(["C-22a", "alertes", ""])("reads no card number in %s")` rend `null` ; `it("splits a sub-project reference into its feature, number and paths")` sur `alertes/01-schema` ; `it.each(["alertes", "alertes/schema", "Alertes/01-schema", "docs/superpowers/plans/alertes/01-schema.md"])("refuses the sub-project %s")` ; `it("accepts a Sentry short id")` (`ACME-WEB-16`) ; `it.each(["acme-web-16", "https://acme.sentry.io/issues/16"])("refuses the Sentry issue %s")` ; `it("turns empty references into null")` ; `it("brings a title back to one line")` ; `it("accepts notes longer than 200 characters")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev src/lib/schemas/dev-card.test.ts`. Expected: FAIL.
- [ ] **Step 3 : modèle** : `pnpm prisma migrate dev --create-only --name dev_cards` ; relire le SQL (`RESTRICT` vers `DevProject`, unicité `(projectId, subproject)`, séquence sur `number`) ; `just db-migrate dev_cards`. Seed : cinq cartes, une par statut, réparties sur les deux projets, dont une avec sub-project et une avec issue Sentry.
- [ ] **Step 4 : règles et schéma** : champs facultatifs par `optionalTextField` (`src/lib/schemas/fields.ts`), jamais `notesField` pour `notes` (200 caractères) ; retours à la ligne du titre ramenés à une espace avant de mesurer ; messages « Référence attendue au format feature/01-sub-project » et « Identifiant court attendu, par exemple ACME-WEB-16 ».
- [ ] **Step 5 : constater le succès** : même commande. Expected: PASS.

### Task 2 : écritures et suppression d'un projet

**Files:**
- Create: `src/server/dev/dev-cards.ts`, `src/server/dev/dev-cards.integration.test.ts`
- Modify: `src/server/record-version.ts`, `src/server/dev/dev-projects.ts`, `src/server/dev/dev-projects.integration.test.ts`, `src/server/actions/dev-projects.ts`, `src/server/actions/dev-projects.types.ts`, `src/server/actions/dev-projects.test.ts`, `src/components/features/admin/dev/projects/DeleteDevProjectDialog.tsx`

**Interfaces:**
- Consumes : Task 1 ; `lockRow`, `checkRowVersion`, `violatedConstraint`, `ok`, `fail`, `NotFound`, `StaleError`.
- Produces :
  - `type DevCardWriteError = NotFound | StaleError | { code: "project_not_found" } | { code: "subproject_taken"; number: number }` ;
  - `createDevCard(input: DevCardInput, origin: DevCardOrigin): Promise<DomainResult<{ id: DevCardId; number: number }, DevCardWriteError>>` ;
  - `createDevCardIn(tx: Prisma.TransactionClient, input, origin)` : la même écriture dans la transaction de l'appelant, qui tient déjà le verrou du projet ; `createDevCard` la compose. Les audits et les sessions s'en servent ;
  - `updateDevCard(id: DevCardId, patch: Partial<DevCardInput>, expectedVersion?: string): Promise<DomainResult<{ id: DevCardId }, DevCardWriteError>>` ;
  - `setDevCardStatus(id: DevCardId, status: DevCardStatus): Promise<DomainResult<{ id: DevCardId }, NotFound>>` ;
  - `deleteDevCard(id: DevCardId): Promise<DomainResult<{ id: DevCardId }, NotFound>>` ;
  - `deleteDevProject` rend aussi `{ code: "has_cards"; count: number }` ; `deleteDevProjectAction` rend le message `has_cards`, que `DeleteDevProjectDialog` traduit par `denials={{ has_cards: "Ce projet a des cartes : archivez-le." }}`.

- [ ] **Step 1 : tests** : `it("creates a card in the backlog with its own number")` ; `it("never reuses the number of a deleted card")` ; `it("refuses an unknown project")` ; `it("refuses a sub-project already carried in the project and names its card")` ; `it("accepts the same sub-project in another project")` ; `it("refuses to move a card to a project that carries its sub-project")` ; `it("names the first card when two creations race on a sub-project")` ; `it("refuses a stale version")` ; `it("changes the status alone")` ; dans `dev-projects.integration.test.ts`, `it("refuses to delete a project that has a card, even done")` ; dans `dev-projects.test.ts`, `it("reports a project that has cards")` (`has_cards`).
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/dev src/server/actions/dev-projects.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : le projet se verrouille avant l'insertion d'une carte et avant sa propre suppression, ce qui range les deux dans un ordre ; `subproject_taken` relit le numéro de la carte qui porte la référence.
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.

### Task 3 : lectures et entité MCP

**Files:**
- Create: `src/server/queries/dev-cards.ts`, `src/server/mcp/dev/entities/dev-card.ts`
- Modify: `src/server/mcp/domain-tools.ts`, `src/server/mcp/entity-definition.ts`, `src/server/mcp/dev/registry.ts`, `domain.ts`, `delete-refusals.ts`, `entities/dev-project.ts`, `tools.integration.test.ts`, `tools-list.snapshot.json`

**Interfaces:**
- Consumes : Tasks 1 et 2 ; `defineEntity`, `updateSchemaWithoutDetailsOf` (`src/server/mcp/update-input.ts`, une carte n'ayant pas de Détails), `deleteSchemaOf`, `writeRecord`, `deleteRecord`, `pageOf`, `matchesSearch`.
- Produces :
  - `interface DevCardRow { id: DevCardId; number: number; title: string; type: DevCardType; priority: DevCardPriority; status: DevCardStatus; origin: DevCardOrigin; subproject: string | null; sentryIssue: string | null; notes: string | null; project: { id: DevProjectId; name: string; repo: string | null }; updatedAt: Date; version: string }` ;
  - `findDevCards(filters?: { projectId?: DevProjectId; status?: DevCardStatus; type?: DevCardType; open?: boolean }): Promise<DevCardRow[]>` (triées par `compareDevCards`), `findDevCard(id: DevCardId): Promise<DevCardRow | null>` ;
  - `SearchHit` gagne `exact?: readonly string[]` (« C-22 », « 22 »), que `matchRank` compare avec le libellé : le classement commun retrie les résultats de toutes les entités, l'ordre rendu par l'une d'elles ne suffit pas ;
  - `devCardRefusal(status: DevCardStatus): string | null`, `devProjectRefusal(facts: { journal: JournalState; cardCount: number }): string | null`.

- [ ] **Step 1 : tests** (`setupMcpSession("dev")`) : `it("creates a card from its project and marks its origin")` ; `it("finds a card by its number before the titles that contain it")` ; `it("lists the open cards of a project by priority")` ; `it("moves a card on the board with its status alone")` ; `it("refuses an origin sent by the agent")` ; `it("names the card that already carries the sub-project")` ; `it("deletes a card in the backlog and refuses one in review")` ; `it("refuses to delete a project that has cards, with their count")` ; snapshot mis à jour.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/mcp/dev`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : descriptions en anglais ; `create` dit d'appeler `dev_search` pour le projet et `dev_query` avec `open` avant de créer, pour éviter un doublon ; textes de refus : « This card is <status>: only the owner deletes it, from the admin. », « This project has <n> cards, so it cannot be deleted. Set its status to ARCHIVE with dev_update instead. »
- [ ] **Step 4 : constater le succès** : Run: `just vitest src/server/mcp`. Expected: PASS, snapshots des autres domaines inchangés.

### Task 4 : documentation

**Files:**
- Modify: `docs/ARCHITECTURE.md`

- [ ] **Step 1 : `DevCard`** dans « Domaine suivi de développement » de § Approche Modélisation, par le skill `architecture-doc` : une ligne, le rattachement au projet et la référence d'un sub-project.
