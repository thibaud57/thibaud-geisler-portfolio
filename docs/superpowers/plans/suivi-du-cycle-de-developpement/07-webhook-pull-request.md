# Cartes et pull requests : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** recevoir de la GitHub App l'état des pull requests des dépôts suivis, le montrer sur les cartes concernées et passer celles-ci à « Fait » au merge.

**Architecture:** route publique signée, qui réduit l'événement à un fait typé ; règles pures (branche vers cartes, statut qui suit) ; une seule fonction d'écriture, `recordPullRequest`, partagée par le webhook et la fin d'un run.

**Tech Stack:** Next.js 16 (Route Handler), `node:crypto`, Prisma 7, Zod 4, Vitest.

**Spec:** `docs/superpowers/specs/suivi-du-cycle-de-developpement/07-webhook-pull-request-design.md`. Maquette, copie locale `.design-sync/maquette/` du checkout principal : `kbColumnsOf`, journal des cartes, `kbDetail`.

## Global Constraints

- **Route** : `POST /api/webhooks/github`. Réponses sans corps : 401, 413, 429, 400, 204.
- **Débit** : 120 requêtes par minute et par IP, `rateLimiter`, clé `github-webhook:<ip>`. Corps : 1 Mio au plus.
- **Secret** : `GITHUB_WEBHOOK_SECRET`, 32 caractères au moins, jamais logué, jamais dans un message d'erreur.
- **Textes** : « #148 » (board et journal), « PR #148 » et « PR #148 · fermée » (fiche), en-tête de colonne « PR ».
- **Hors périmètre** : autres événements, écriture vers GitHub, pull requests des sessions de specs.
- **Données fictives** : `acme/agent-veille`, `feat/alertes`. Aucun corps d'événement réel dans les fixtures. Dépôt public.
- **Aucun commit en cours de plan** ; tests ciblés par `just vitest <fichier>` ; gate de clôture par `/implement-subproject`, `/security-review` compris (surface sensible).
- **Rules** : `nextjs/api-routes.md`, `nextjs/configuration.md`, `prisma/schema-migrations.md`, `prisma/locking.md`, `zod/validation.md`, `pino/usage.md`, `shadcn-ui/admin.md`.

## Review Focus

- **Corps relu après transformation** : la signature porte sur les octets reçus, jamais sur un JSON reformé → test (Task 2).
- **En-tête de signature de longueur différente** : refus propre, sans exception de `timingSafeEqual` → test (Task 2).
- **Merge reçu pendant qu'un run se solde** : une seule avance de carte, dans n'importe quel ordre → test (Task 1).
- **Deux projets, deux dépôts, même nom de feature** : seules les cartes du bon projet bougent → test (Task 1).
- **Feature au nom préfixe d'une autre** (`alertes` et `alertes-email`) : jamais confondues → test (Task 1).

---

### Task 1 : modèle, règles et écriture

**Files:**
- Modify: `prisma/schema.prisma`, `src/testing/prisma.ts`, `src/testing/test-tables.ts`, `src/server/dev/card-runs.ts`, `src/server/dev/card-runs.integration.test.ts`, `src/server/dev/dev-cards.ts`, `dev-cards.integration.test.ts`, `src/server/mcp/dev/delete-refusals.ts`, `entities/dev-card.ts`, `tools.integration.test.ts`, `src/server/actions/dev-cards.ts`, `dev-cards.types.ts`, `dev-cards.test.ts`
- Create: `prisma/migrations/<horodatage>_dev_pull_requests/migration.sql`, `src/lib/dev/pull-requests.ts`, `src/lib/dev/pull-requests.test.ts`, `src/server/dev/pull-requests.ts`, `src/server/dev/pull-requests.integration.test.ts`

**Interfaces:**
- Produces :
  - `enum DevPullRequestState { OPEN MERGED CLOSED }` ; `DevPullRequest { id uuid(7), projectId, project DevProject @relation(onDelete: Cascade), number Int, url String, branch String, state, eventAt DateTime, cards DevCard[], createdAt, updatedAt, @@unique([projectId, number]) }`, `@@schema("dev_tracking")` ; `DevCard.pullRequestId String?` (`onDelete: SetNull`) ;
  - `src/lib/dev/pull-requests.ts` : `type BranchTarget = { kind: "feature"; featureSlug: string } | { kind: "run"; branch: string } | { kind: "none" }`, `branchTargetOf(branch: string): BranchTarget`, `cardStatusForPullRequest(state: DevPullRequestState, card: DevCardStatus): DevCardStatus`, `takesPullRequest(card: DevCardStatus): boolean` (« En cours » ou « En revue ») ;
  - `interface PullRequestFact { repo: string; number: number; url: string; branch: string; state: DevPullRequestState; eventAt: Date }`, `recordPullRequestIn(tx: Prisma.TransactionClient, fact, source: "webhook" | "run")`, qui suppose le projet déjà verrouillé. Depuis un run, elle crée sans jamais changer un état ; `recordPullRequest(fact: PullRequestFact): Promise<{ kind: "recorded"; cards: number } | { kind: "ignored"; reason: "repo_not_followed" | "no_card" | "outdated" }>` ;
  - carte engagée : `updateDevCard` rend aussi `{ code: "open_pull_request" }`, traduit « La pull request de cette carte est ouverte : son projet et sa référence ne changent pas. » ; `devCardRefusal` (05) gagne `hasPullRequest: boolean` et refuse à un agent une carte qui a une pull request : « This card has a pull request: only the owner deletes it, from the admin. »

- [ ] **Step 1 : tests** : unitaires, `it.each` des deux tableaux de la spec ; `it("does not confuse a feature with a longer one")` ; intégration, `it("links the cards of the feature whose work is in, not the others")` ; `it("moves the linked cards to done at the merge")` ; `it("leaves the cards where they are when closed without merge")` ; `it("ignores an event older than the stored state")` ; `it("changes nothing for the same event received twice")` ; `it("matches the repository whatever its case")` ; `it("touches the cards of the right project only")` ; `it("links the card of a correction by the branch of its run")` ; `it("gives a second pull request of a feature to its unfinished cards only")` ; `it("goes with its project when the project is deleted")` ; `it("does not reopen a merged pull request when a later run ends")` ; `it("refuses to change the project of a card whose pull request is open")` ; `it("refuses to change the reference of a card whose pull request is open")` ; dans `tools.integration.test.ts`, `it("refuses an agent delete of a card with a pull request")` ; dans `dev-cards.test.ts`, `it("explains why a card with an open pull request keeps its reference")` ; dans `card-runs.integration.test.ts`, `it("links the pull request a finished run returns")` et `it("ends in the same state whichever of the run or the merge is read first")`.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/lib/dev/pull-requests.test.ts src/server/dev src/server/mcp/dev src/server/actions/dev-cards.test.ts`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : projet verrouillé par `lockRow` en premier ordre de la transaction ; le numéro d'une pull request rendue par un run se lit dans son adresse, `eventAt` valant la fin du run ; `revalidateAdminPages` à la charge de l'appelant.
- [ ] **Step 4 : constater le succès** : même commande. Expected: PASS.

### Task 2 : route signée

**Files:**
- Create: `src/server/github/webhook-signature.ts`, `webhook-signature.test.ts`, `src/server/github/pull-request-event.ts`, `src/app/api/webhooks/github/route.ts`, `route.test.ts`
- Create: `src/server/http/capped-body.ts`
- Modify: `src/app/api/mcp/uploads/[ticket]/route.ts`, `src/env.ts`, `compose.yaml`, fichier d'exemple des variables

**Interfaces:**
- Consumes : `recordPullRequest` ; `rateLimiter`, `extractClientIp`, `logger`, `env`, `revalidateAdminPages`.
- Produces :
  - `src/server/http/capped-body.ts` : `readCappedBody(body: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<{ kind: "read"; bytes: Uint8Array } | { kind: "too_long" }>`, lecture en flux sans longueur annoncée exigée ; la route de dépôt MCP l'emploie à la place de `readBody` et garde son 411 et son contrôle de longueur exacte ;
  - `isSignedByGithub(body: Uint8Array, header: string | null, secret: string): boolean` ;
  - `readPullRequestEvent(event: string | null, body: unknown): { kind: "fact"; fact: PullRequestFact } | { kind: "ignored" } | { kind: "unreadable" }` : actions `opened`, `reopened`, `closed` ; ignoré quand le dépôt de tête diffère du dépôt de base (fork) ou n'existe plus, ou quand la branche cible n'est ni `develop` ni `main` ; `MERGED` quand `merged` est vrai.

- [ ] **Step 1 : tests** : `it("accepts the example GitHub documents")` (secret `It's a Secret to Everybody`, corps `Hello, World!`, `sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17`) ; `it("refuses a body changed by one byte")` ; `it.each([null, "sha256=", "sha1=abc", "sha256=zz"])("refuses the header %s")` ; route : `it("answers 401 before parsing the body")` ; `it("refuses a body over 1 MiB, announced or not")` (413) ; `it("limits the rate by address")` (429) ; `it("answers 400 to a signed body it cannot read")` ; `it.each(["ping", "push"])("answers 204 to the event %s without writing")` ; `it("records a signed pull request event")` ; `it.each(["another owner", "a deleted fork"])("ignores a pull request that comes from %s")` ; `it("ignores a pull request towards another working branch")`. Le test de route mocke `@/env` avec un secret fictif : la CI n'en pose aucun.
- [ ] **Step 2 : constater l'échec** : Run: `just vitest src/server/github src/app/api/webhooks`. Expected: FAIL.
- [ ] **Step 3 : implémenter** : corps lu par `readCappedBody` ; longueurs comparées avant `timingSafeEqual` ; `revalidateAdminPages` après une écriture ; événements `github_webhook:received|ignored|rejected` ; `rate_limit:exceeded` pour le 429.
- [ ] **Step 4 : constater le succès** : même commande puis `just typecheck`. Expected: PASS, aucune erreur.

### Task 3 : affichage et outils

**Files:**
- Modify: `src/server/queries/dev-cards.ts`, `src/server/mcp/dev/entities/dev-card.ts`, `src/server/mcp/dev/tools.integration.test.ts`, `src/components/features/admin/dev/cards/DevCardsBoard.tsx`, `dev-card-columns.tsx`, `dev-card-table-widths.ts`, `dev-card-detail.tsx`, `use-dev-card-run.tsx`, `src/server/queries/active-runs.ts`, `src/lib/agent-jobs/active-runs.ts`, `active-runs.test.ts`, `src/lib/schemas/active-runs.ts`, `src/components/features/admin/agents/ActiveRunsPanel.tsx` (lien vers la pull request dans le fil)

**Interfaces:**
- Consumes : `signatureOf` (`src/lib/agent-jobs/active-runs.ts`, 06), `OpenDevRun.links` (06), `ExternalUrl` et `externalUrlLine` (`display/ExternalUrl.tsx`).
- Produces : `DevCardRow` et la carte d'`ActiveDevRun` gagnent `pullRequest: { number: number; url: string; state: DevPullRequestState } | null`, que `signatureOf` compte.

- [ ] **Step 1 : tests** : `it("returns the pull request of a card")` ; `it("changes the signature when a pull request arrives")`. Run: `just vitest src/server/mcp/dev src/lib/agent-jobs/active-runs.test.ts`. Expected: FAIL.
- [ ] **Step 2 : implémenter** : pied de la carte à droite, avant l'anneau et le badge du run ; colonne « PR » (64 px) entre Statut et Mise à jour ; ligne « Pull request » après Plan ; liens par `ExternalUrl`. Même commande. Expected: PASS.
- [ ] **Step 3 : vérifier** : Run: `just typecheck`. Expected: aucune erreur ; comparaison à la maquette à 1280 et 390 px.

### Task 4 : docs, recette et réglage

**Files:**
- Modify: `docs/PRODUCTION.md`, `docs/ARCHITECTURE.md`, `.claude/skills/verify/SKILL.md`
- Create: `.claude/skills/verify/scripts/_github-event.mjs`
- Modify (`agent-os`) : `docs/PRODUCTION.md`

- [ ] **Step 1 : docs** : PRODUCTION (skill `production-doc`) : variable, ligne de secret et rotation, ligne de rate limiting, « livraison manquée » (page de l'App, Advanced, Redeliver) ; ARCHITECTURE (skill `architecture-doc`) : route entrante et ses contrôles dans § Protection API, `DevPullRequest`.
- [ ] **Step 2 : recette** (skill `verify-creator`) : sur un projet et des cartes sous préfixe, événements fictifs signés par le secret de dev et envoyés par `_github-event.mjs`, que les sub-projects suivants réemploient : ouverture, merge, signature fausse, dépôt inconnu ; board relu entre chaque.
- [ ] **Step 3 : secret (propriétaire)**, avant le merge vers `main`, sinon le conteneur du site ne démarre pas : posé dans l'environnement du Compose, sur le poste et dans la copie destinée au worker.
- [ ] **Step 4 : GitHub App (propriétaire)**, une fois la version en ligne : URL, même secret et événement « Pull request » ; livraison `ping` en 204. Puis la case « Webhook `pull_request` » de la Checklist Intégration des dépôts pilotés d'`agent-os` cochée avec sa date (`docs/PRODUCTION.md`, skill `production-doc`) ; point de reprise (propriétaire) pour le commit et la PR.
