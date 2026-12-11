# Suppression et dépôt de fichiers par les agents, domaine portfolio : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** donner aux agents un outil de suppression et un outil de dépôt de fichier génériques par domaine, gardés par une proposition qui nomme la fiche, et les ouvrir sur le domaine portfolio.

**Architecture :** les suppressions de tag et de projet sortent des Server Actions vers `src/server/portfolio/`, avec le nettoyage des fichiers orphelins. Le socle MCP gagne `<domaine>_delete` (libellé comparé avant suppression) et `<domaine>_upload` (ticket en base, route `PUT /api/mcp/uploads/[ticket]`, type réel contrôlé, rattachement à la cible). Les clés fixes passent en revalidation et deviennent les seules que l'admin écrase. La garde du dépôt des skills couvre toute écriture de l'app et exige libellé et identifiant pour une suppression.

**Tech Stack :** Next.js 16.4, Prisma 7, Zod 4, `@modelcontextprotocol/server` 2.4.0, `@aws-sdk/client-s3`, `sharp` 0.35.6, Vitest 5 ; Python 3 et pytest (par `uv run --with pytest`) dans le dépôt des skills.

**Spec :** `docs/superpowers/specs/outils-de-l-app-pour-les-agents/08-suppression-et-depot-portfolio-design.md`

## Global Constraints

- Contrat `crm_*` gelé : `git diff --exit-code src/server/mcp/crm/tools-list.snapshot.json` à chaque gate (le CRM n'a encore ni entité supprimable ni cible de dépôt)
- Projet supprimable par un agent : `DRAFT` ou `ARCHIVED` seulement ; l'admin supprime tout statut
- Libellé : `titleFr` d'un projet, `nameFr` d'un tag (ceux de `portfolio_search`), comparé tel quel après `trim`
- Ligne de Proposition d'une suppression : `- <Entité> : supprimer « <label> » (<id>)`
- Types acceptés au dépôt : `image/png`, `image/jpeg`, `image/webp`, `application/pdf` ; SVG refusé ; 8 Mio au plus (`MAX_ASSET_BYTES`)
- Ticket : 32 octets aléatoires en base64url, SHA-256 seul stocké, 10 minutes (`UPLOAD_TICKET_TTL_MS = 600_000`), consommé au premier PUT, jamais loggé
- Route de dépôt : 30 requêtes par minute et par IP (`mcp-upload:<ip>`), adresse construite sur `NEXT_PUBLIC_SITE_URL`
- Clé fixe = `isHardcodedAssetKey` (`branding/`, `documents/cv/`) : `no-cache` + `ETag` en production, seule écrasable dans l'admin ; toute autre clé publique garde `public, max-age=31536000, immutable`
- `FIXED_ASSETS` : `cv-fr`, `cv-en`, `portrait`, `logo-light`, `logo-dark`, `favicon-light`, `favicon-dark`, seules cibles `{ file }` d'un agent
- Invalidation : `updateTag` dans l'action, `revalidateTagMax` dans l'outil et la route de dépôt
- Messages des outils et de la route en anglais, nommant la correction ; libellés de l'admin en français (ADR-021)
- Données de test fictives : « Acme », « Plateforme data », slugs inventés, `example.com`
- Commandes : `just test-unit` ou `just test-integration` aux étapes, `just lint`, `just typecheck`, `just test` (couverture 80 %) et `just build` au gate final ; aucun commit intermédiaire (discipline du projet, `/implement-subproject` commite à la fin)
- Dépôt des skills : branche `feat/mcp-delete` créée dans le checkout depuis `main`, les modifications non commitées du propriétaire restent non stagées ; seuls les fichiers des tâches 10 et 11 entrent dans la PR

## Review Focus

- **PUT sur un ticket déjà consommé par un fichier refusé** : `404` qui dit de rappeler `portfolio_upload`, jamais un second essai accepté. Test en Task 7
- **Corps plus long que le `Content-Length` annoncé** : la lecture s'arrête au maximum du ticket et répond `413`, rien n'est écrit. Test en Task 7
- **Suppression d'un projet dont l'étude de cas cite un fichier d'un autre projet** : ce fichier reste. Test en Task 2
- **Proposition acceptée de plusieurs lignes, dont la suppression** : passe si le libellé et l'identifiant figurent quelque part dans le texte. Test en Task 10
- **`If-None-Match` sur une clé de projet** : la réponse reste `200` avec le cache d'un an, la revalidation ne valant que pour les clés fixes. Test en Task 8

---

### Task 1 : suppression d'un tag dans le domaine

**Files :**
- Modify : `src/server/portfolio/tags.ts`, `src/server/actions/tags.ts`
- Test : `src/server/portfolio/tags.integration.test.ts`, `src/server/actions/tags.test.ts`

**Interfaces :**
- Produces :
  - `type TagDeleteError = { code: "not_found" } | { code: "tag_in_use"; projects: { id: string; slug: string; titleFr: string; status: ProjectStatus }[] }`
  - `deleteTag(id: string): Promise<DomainResult<{ id: string; slug: string; nameFr: string }, TagDeleteError>>` dans `src/server/portfolio/tags.ts`

- [ ] **Step 1 : tests d'intégration**
  - `it("deletes an unused tag and renumbers its category without gap")` : trois tags d'une catégorie, suppression du deuxième ; `expect(result).toEqual({ ok: true, value: { id, slug, nameFr } })` et ordres `[0, 1]`
  - `it("refuses a tag carried by projects and returns them")` : tag porté par un projet `ARCHIVED` et un `DRAFT` ; `error.code === "tag_in_use"`, `projects` contient les deux (id, slug, titleFr, status) ; le tag existe encore
  - `it("returns not_found for an unknown id")`
- [ ] **Step 2 : `just test-integration`** → FAIL (`deleteTag` absent du domaine)
- [ ] **Step 3 : implémenter `deleteTag`** : lit les projets porteurs avant la transaction (refus sans écrire), puis transaction `tag.delete` + `findCategoryOrders` + `renumberTags` (logique de `deleteTagWithReorder`, qui disparaît de l'action) ; un P2003 concurrent retombe sur `tag_in_use` relu
- [ ] **Step 4 : adapter `deleteTag` de l'action** : `deleteEntity` appelle le domaine ; `not_found` reste un succès idempotent, `tag_in_use` donne `{ ok: false, message: "tag_in_use" }` ; test unitaire de l'action, domaine simulé
- [ ] **Step 5 : `just test-unit` et `just test-integration`** → PASS

### Task 2 : suppression d'un projet et fichiers orphelins

**Files :**
- Create : `src/server/assets/buckets.ts`, `src/server/assets/orphans.ts`
- Modify : `src/server/portfolio/projects.ts`, `src/server/actions/projects.ts`, `src/server/actions/assets.ts` (import de `resolveBucket`)
- Test : `src/server/portfolio/projects.integration.test.ts`, `src/server/actions/projects.test.ts`

**Interfaces :**
- Produces :
  - `resolveBucket(key: string): { client: S3Client; bucket: string }` dans `src/server/assets/buckets.ts` (déplacé de l'action)
  - `assetKeysOf(project: { coverFilename: string | null; caseStudyMarkdownFr: string | null; caseStudyMarkdownEn: string | null }): string[]` dans `src/server/assets/orphans.ts` : couverture plus les clés `projets/{client,personal}/<segment>/<fichier>` citées dans les deux études de cas, sans doublon
  - `discardOrphanAssets(keys: readonly string[]): Promise<string[]>` : après chargement des références (`loadAssetReferences`, `matchAssetUsage`), supprime de R2 chaque clé non fixe que plus rien ne référence, le bucket choisi par `resolveBucket(key)` pour chaque clé (une clé `freelance/` vit sur `portfolio-admin`), rend les clés supprimées ; un échec R2 se logge `warn` (`asset:orphan_delete_failed`, clé seule) et n'est pas rendu
  - `type ProjectDeleteError = { code: "not_found" }`, `interface ProjectDeleted { id: string; slug: string; titleFr: string; status: ProjectStatus; removedFiles: string[] }`
  - `deleteProject(id: string): Promise<DomainResult<ProjectDeleted, ProjectDeleteError>>` dans `src/server/portfolio/projects.ts`

- [ ] **Step 1 : tests d'intégration** (`vi.mock("@/lib/r2")` comme `src/server/actions/assets.test.ts`)
  - `it("deletes a project of any status and renumbers the others")` : trois projets, suppression du `PUBLISHED` du milieu ; ordres `[0, 1]`
  - `it("removes the files only the deleted project referenced")` : couverture et image citée en FR propres au projet, seconde image citée aussi par un autre projet ; `removedFiles` égale les deux premières clés, `DeleteObjectCommand` appelé pour elles seules
  - `it("keeps the deletion when R2 refuses a file")` : `send` rejette ; projet supprimé, `removedFiles` vide
  - `it("returns not_found for an unknown id")`
- [ ] **Step 2 : `just test-integration`** → FAIL
- [ ] **Step 3 : implémenter `buckets.ts`, `orphans.ts` et `deleteProject`** : lecture du projet (clés de `assetKeysOf`), transaction suppression + renumérotation, puis `discardOrphanAssets` après le commit
- [ ] **Step 4 : adapter `deleteProject` de l'action** (idempotence gardée, message `unknown_error` inchangé) et son test unitaire
- [ ] **Step 5 : `just test-unit` et `just test-integration`** → PASS

### Task 3 : socle `_delete` et `portfolio_delete`

**Files :**
- Create : `src/server/mcp/delete-input.ts`
- Modify : `src/server/mcp/entity-definition.ts`, `src/server/mcp/results.ts`, `src/server/mcp/domain-tools.ts`, `src/server/mcp/server.ts`, `src/server/mcp/portfolio/domain.ts`, `src/server/mcp/portfolio/entities/tag.ts`, `src/server/mcp/portfolio/entities/project.ts`, `src/server/mcp/portfolio/tools-list.snapshot.json`
- Test : `src/server/mcp/portfolio/tools.integration.test.ts`

**Interfaces :**
- Consumes : `deleteTag` (Task 1), `deleteProject` (Task 2)
- Produces :
  - `interface CascadeItem { entity: string; ids: readonly string[] }` et `ToolDocs.delete?: string` dans `entity-definition.ts`
  - `EntityDefinition` et `RegisteredEntity` : `deleteSchema?` et `delete?(input, ctx: WriteContext): Promise<CallToolResult>`, parsés par `parsedWith` comme `update`
  - `deleteSchemaOf(entity: z.ZodLiteral<string>, id: z.ZodType)` dans `delete-input.ts` : `z.strictObject({ entity, id, label: z.string().trim().min(1) })`, chaque champ décrit
  - `writeTexts(...)` rend aussi `delete: WriteTexts` (événements `<key>:deleted`, `<key>:delete_failed`)
  - `deleteRecord<V, E extends { code: string }>(options: { prefix: McpDomain; entity: string; id: string; label: string; current: () => Promise<{ label: string; refusal: string | null } | null>; run: () => Promise<DomainResult<V, E>>; ctx: WriteContext; texts: WriteTexts; errorMessage: (error: E) => string; invalidate: () => void; cascade: (value: V) => readonly CascadeItem[] }): Promise<CallToolResult>` dans `results.ts`, dans cet ordre : `current` `null` → `notFoundMessage` ; libellé différent → `The <entity> <id> is named "<current>", not "<label>". Check the id with <prefix>_search, then call <prefix>_delete again with its exact name.` ; `refusal` non nul → ce message ; aucun des trois cas n'appelle `run` ; succès → `{ deleted: { entity, id, label }, cascade }`
  - `DomainToolTexts.delete?: ToolText` ; `domainToolsOf` enregistre `<prefix>_delete` (racine `{ entity: z.enum(<entités supprimables>), id, label }`) seulement si une entité a `delete`, et lève au chargement si `texts.delete` manque alors
- [ ] **Step 1 : tests d'intégration** (`setupMcpSession("portfolio")`, base de test)
  - `tools/list` : `portfolio_delete` présent, enum `entity` = `["tag", "project"]` ; snapshot mis à jour
  - scénario 1 : tag inutilisé supprimé, réponse `{ deleted: { entity: "tag", id, label: "Rust" }, cascade: [] }`, `revalidateTag` appelé avec `("tags", "max")` et `("projects", "max")`
  - scénario 2 : tag porté refusé, message qui liste les projets (titre, statut) et renvoie à `portfolio_update`
  - scénario 3 : projet `PUBLISHED` refusé, message qui dit de l'archiver par `portfolio_update`, projet présent
  - scénario 4 : projet `ARCHIVED` supprimé, `cascade` = `[{ entity: "file", ids: [<clés supprimées>] }]`
  - scénario 5 : `label: "Go"` pour « Rust », message qui rend « Rust », tag présent
  - id inconnu : message de `notFoundMessage("portfolio", "tag")`
- [ ] **Step 2 : `just test-integration`** → FAIL
- [ ] **Step 3 : implémenter le socle** (fichiers du bloc Interfaces) puis les deux entités : le tag traduit `tag_in_use` (liste des projets) et `not_found` par `switch` + `assertNever` ; le `current` du projet rend son `titleFr` et, pour un `PUBLISHED`, le refus « This project is PUBLISHED: archive it first with portfolio_update (status ARCHIVED), then delete it. » ; celui du tag rend `nameFr` sans refus ; texte `delete` du domaine qui dit : appeler `portfolio_search` d'abord, passer le libellé exact, seule une Proposition qui nomme la fiche autorise l'appel ; instructions du serveur inchangées hormis la mention des outils de suppression et de dépôt
- [ ] **Step 4 : `just test-integration`** → PASS ; `git diff --exit-code src/server/mcp/crm/tools-list.snapshot.json`

### Task 4 : tickets de dépôt en base

**Files :**
- Modify : `prisma/schema.prisma`, `src/testing/test-tables.ts`
- Create : `prisma/migrations/<horodatage>_mcp_upload_tickets/migration.sql` (par `just db-migrate mcp_upload_tickets`), `src/server/mcp/upload/targets.ts`, `src/server/mcp/upload/tickets.ts`
- Test : `src/server/mcp/upload/tickets.integration.test.ts`

**Interfaces :**
- Produces :
  - modèle `McpUploadTicket` (schema `public`) : `id String @id @default(uuid(7))`, `tokenHash String @unique`, `domain String`, `target Json`, `contentType String`, `maxBytes Int`, `keyId String?`, `expiresAt DateTime @db.Timestamptz`, `usedAt DateTime? @db.Timestamptz`, `createdAt DateTime @default(now()) @db.Timestamptz`, `@@index([expiresAt])`
  - dans `targets.ts` : `UPLOAD_CONTENT_TYPES` (les quatre types), `type UploadContentType`, `uploadTargetSchema` (Zod, union discriminée `kind`) et `type UploadTarget = { kind: "record"; entity: string; id: string; slot: string; name?: string } | { kind: "file"; file: string }`
  - dans `tickets.ts` : `UPLOAD_TICKET_TTL_MS = 600_000` ; `issueUploadTicket(input: { domain: McpDomain; target: UploadTarget; contentType: UploadContentType; maxBytes: number; keyId: string | undefined }, now?: Date): Promise<{ token: string; expiresAt: Date }>` (purge des expirés puis création) ; `consumeUploadTicket(token: string, now?: Date): Promise<{ domain: McpDomain; target: UploadTarget; contentType: UploadContentType; maxBytes: number; keyId: string | null } | null>` (écriture conditionnelle `usedAt: null`, `expiresAt > now`, puis `target` reparsé par `uploadTargetSchema`)
- [ ] **Step 1 : tests d'intégration**
  - `it("consumes a ticket once")` : second appel `null`
  - `it("refuses an expired ticket")` : `now` après `expiresAt` → `null`
  - `it("stores only the hash of the token")` : aucune colonne ne contient le jeton
  - `it("purges expired tickets when issuing a new one")`
- [ ] **Step 2 : `just test-integration`** → FAIL
- [ ] **Step 3 : modèle, migration (`just db-migrate mcp_upload_tickets`), table dans `TABLE_SCHEMAS`, puis `targets.ts` et `tickets.ts`** (`randomBytes(32).toString("base64url")`, `createHash("sha256")`)
- [ ] **Step 4 : `just test-integration`** → PASS

### Task 5 : type réel d'un fichier

**Files :**
- Create : `src/server/mcp/upload/file-check.ts`
- Test : `src/server/mcp/upload/file-check.test.ts`

**Interfaces :**
- Consumes : `UploadContentType` (Task 4)
- Produces : `detectFileType(bytes: Uint8Array): Promise<UploadContentType | null>` : `application/pdf` sur un préfixe `%PDF-`, sinon `sharp(bytes).metadata()` dont le format `png`, `jpeg` ou `webp` donne le type, tout autre format ou une erreur de décodage donne `null`
- [ ] **Step 1 : tests unitaires** : PNG, JPEG et WebP générés par `sharp` en mémoire reconnus ; `%PDF-1.7` reconnu ; un SVG (`<svg xmlns=...>`) et des octets aléatoires donnent `null`
- [ ] **Step 2 : `just test-unit`** → FAIL
- [ ] **Step 3 : implémenter `detectFileType`**
- [ ] **Step 4 : `just test-unit`** → PASS

### Task 6 : outil `portfolio_upload` et cibles du portfolio

**Files :**
- Create : `src/server/mcp/upload/upload-tool.ts`, `src/server/mcp/upload/registry.ts`, `src/server/mcp/portfolio/uploads.ts`
- Modify : `src/server/mcp/upload/targets.ts` (contrat des cibles), `src/server/mcp/domain-tools.ts` (`DomainToolTexts.upload?`, enregistrement de `_upload` quand `uploadsOf(prefix)` est défini), `src/server/mcp/portfolio/domain.ts`, `src/server/mcp/portfolio/entities/project.ts` (description de `coverFilename`), `src/server/portfolio/projects.ts`, `src/lib/assets.ts`, `src/components/layout/BrandLogo.tsx`, `src/components/layout/BrandMark.tsx`, `src/components/features/public/about/AboutHero.tsx`, `src/app/[locale]/(public)/a-propos/page.tsx`, `src/app/[locale]/(public)/page.tsx`, `src/server/mcp/portfolio/tools-list.snapshot.json`
- Test : `src/server/mcp/portfolio/tools.integration.test.ts`, `src/server/portfolio/projects.integration.test.ts`

**Interfaces :**
- Consumes : `issueUploadTicket`, `UploadTarget`, `UploadContentType` (Task 4), `discardOrphanAssets`, `resolveBucket` (Task 2), `CascadeItem` (Task 3)
- Produces :
  - `FIXED_ASSETS` (`as const`, nom → clé) et `type FixedAssetName` dans `src/lib/assets.ts` ; `CV_FILENAMES` et `buildCvUrl` en dérivent ; les cinq composants et pages lisent leurs clés de `FIXED_ASSETS`
  - `setProjectCover(id: string, key: string): Promise<DomainResult<{ id: string; slug: string; removedFiles: string[] }, { code: "not_found" }>>` dans `src/server/portfolio/projects.ts` (écrit `coverFilename`, puis `discardOrphanAssets([ancienne couverture])` après le commit)
  - dans `targets.ts` : `interface StoredUpload { key: string; path: string | null; cascade: readonly CascadeItem[] }` (`path` nul pour une clé que la route publique ne sert pas à coup sûr, comme un logo d'entreprise) et `interface DomainUploads { docs: string; slots: Record<string, readonly UploadContentType[]>; files: Record<string, UploadContentType>; check(target: UploadTarget, contentType: UploadContentType): Promise<string | null>; store(target: UploadTarget, file: { bytes: Uint8Array; contentType: UploadContentType }): Promise<DomainResult<StoredUpload, { code: "target_gone" } | { code: "file_rejected"; reason: string }>> }` (`file_rejected` sert à une cible qui transforme le fichier, comme le logo du CRM ; le portfolio ne le rend pas)
  - `uploadsOf(domain: McpDomain): DomainUploads | undefined` dans `src/server/mcp/upload/registry.ts` (table `{ portfolio: portfolioUploads }`, seul lieu qui associe un domaine à ses cibles ; `targets.ts` n'importe aucun domaine, ce qui évite le cycle)
  - `portfolioUploads: DomainUploads` dans `src/server/mcp/portfolio/uploads.ts` : slots `cover` et `image` de `project` (images seulement), `files` = `FIXED_ASSETS` avec le type de leur extension ; `store` écrit `cover-<sha256 12>.<ext>` ou `<name normalisé>-<sha256 12>.<ext>` dans `projectAssetFolder(type)/<slug>/`, ou la clé fixe, par `PutObjectCommand` sur `resolveBucket`, puis `setProjectCover` pour `cover` ; `path` = `buildAssetUrl(key)`
  - `registerUploadTool(server, options: { prefix: McpDomain; uploads: DomainUploads; text: ToolText; logger: (ctx: ServerContext) => McpLogger })` dans `upload-tool.ts` : racine `{ entity?, id?, slot?, name?, file?, contentType, size }`, `entity`/`id`/`slot` et `file` exclusifs (`superRefine`), `name` requis pour le slot `image` ; rend `{ uploadUrl: "<NEXT_PUBLIC_SITE_URL>/api/mcp/uploads/<token>", expiresAt, maxBytes, command: 'curl --fail-with-body --upload-file "<chemin du fichier local>" "<uploadUrl>"' }` ; log `mcp:upload_ticket_issued` (domaine, cible, `keyId`, sans jeton ni nom de fichier)
- [ ] **Step 1 : tests d'intégration**
  - `tools/list` : `portfolio_upload` présent (snapshot)
  - ticket émis pour `{ file: "cv-fr", contentType: "application/pdf", size: 2_000_000 }` : `uploadUrl` commence par `NEXT_PUBLIC_SITE_URL`, `command` contient `--upload-file`, une ligne `McpUploadTicket` existe
  - refus sans ticket : projet inconnu, clé fixe inconnue, slot `image` sans `name`, `image/png` sur `cv-fr`, `file` et `entity` ensemble, `size` au-delà de 8 Mio
  - `setProjectCover` : nouvelle couverture posée, ancienne supprimée si orpheline, gardée si un autre projet la référence
- [ ] **Step 2 : `just test-integration`** → FAIL
- [ ] **Step 3 : implémenter** `FIXED_ASSETS` et ses lecteurs, `setProjectCover`, le contrat de `targets.ts`, `portfolioUploads`, le registre `registry.ts`, `registerUploadTool`, puis l'enregistrement par `domainToolsOf` quand `uploadsOf(prefix)` est défini (lève au chargement si `texts.upload` manque alors)
- [ ] **Step 4 : `just test-integration` et `just test-unit`** → PASS ; snapshot CRM inchangé

### Task 7 : route `PUT /api/mcp/uploads/[ticket]`

**Files :**
- Create : `src/app/api/mcp/uploads/[ticket]/route.ts`
- Modify : `docs/PRODUCTION.md` (Taille des requêtes, Rate Limiting, CORS, Logging : `mcp:upload_ticket_issued`, `mcp:upload_stored`, `mcp:upload_rejected` avec `reason`, jeton interdit en log ; smoke test MCP ; rappel en § Backup qu'une suppression par agent est définitive dans R2), `docs/ARCHITECTURE.md` (Protection API : la route de dépôt et son ordre de contrôle)
- Test : `src/app/api/mcp/uploads/[ticket]/route.integration.test.ts`

**Interfaces :**
- Consumes : `consumeUploadTicket` (Task 4), `detectFileType` (Task 5), `uploadsOf` (Task 6)
- Produces : `PUT(request: NextRequest, context: RouteContext<"/api/mcp/uploads/[ticket]">): Promise<Response>` ; `GET`, `POST`, `DELETE` en 405 avec `Allow: PUT`

- [ ] **Step 1 : tests d'intégration** (R2 simulé par `vi.mock("@/lib/r2")`, `next/cache` et `@/lib/logger` simulés)
  - scénario 6 : PDF sur `cv-fr` → `200` avec la clé du CV FR, `PutObjectCommand` sur cette clé ; second PUT → `404`
  - scénario 7 : JPEG sur la couverture → clé `cover-<hash>.jpg`, `coverFilename` mis à jour, ancienne couverture supprimée, `revalidateTag("projects", "max")`
  - scénario 8 : PNG pour un ticket PDF → `415` ; 3 Mo pour un ticket de 2 Mo → `413` ; corps coupé avant son `Content-Length` → `400` ; ticket expiré → `404` ; ticket consommé dans ces quatre cas ; sans `Content-Length` → `411` et 9 Mio annoncés → `413`, ticket encore utilisable ensuite ; aucun objet R2 ni aucune colonne de fiche écrits dans tous les cas
  - ticket consommé par un fichier refusé → second PUT `404` dont le corps dit de rappeler l'outil
  - corps plus long que le `Content-Length` annoncé → `413`, rien écrit
  - image d'étude de cas → réponse avec `path` en `/api/assets/...`, aucune colonne écrite
  - projet supprimé entre l'émission et le PUT → `404` `target_gone`, aucun objet restant
  - `Origin: https://evil.example` → `403` ; 31e requête de la minute → `429` avec `Retry-After`
- [ ] **Step 2 : `just test-integration`** → FAIL
- [ ] **Step 3 : implémenter la route** dans l'ordre : `originValidationResponse` (hostname de `NEXT_PUBLIC_SITE_URL`), `rateLimiter.check("mcp-upload:<ip>", { max: 30, windowMs: 60_000 })`, `contentLengthSchema` (`411`), `413` si la taille annoncée dépasse `MAX_ASSET_BYTES` (ticket intact), `consumeUploadTicket`, `413` si elle dépasse `maxBytes`, lecture en flux plafonnée, `400` si les octets reçus diffèrent du `Content-Length`, `detectFileType` comparé au type du ticket, logs `mcp:upload_stored` et `mcp:upload_rejected` avec `keyId`, `uploadsOf(domain).store` (`target_gone` → `404`, `file_rejected` → `422` avec `reason`, les deux par `switch` exhaustif), en cas d'échec du rattachement suppression de l'objet écrit ; réponses `{ error }` en anglais, `{ key, path, cascade }` au succès
- [ ] **Step 4 : `just test-integration`** → PASS
- [ ] **Step 5 : docs** : PRODUCTION et ARCHITECTURE aux sections du bloc Files, via `Skill[production-doc]` et `Skill[architecture-doc]`

### Task 8 : revalidation des clés fixes et écrasement dans l'admin

**Files :**
- Modify : `src/server/assets/serve-asset.ts`, `src/app/api/assets/[...path]/route.ts`, `src/server/actions/assets.ts`, `src/server/actions/assets.types.ts`, `src/components/features/admin/assets/AssetUploadDialog.tsx`, `docs/ARCHITECTURE.md` (Files / Assets Storage : deux familles de cache)
- Test : `src/app/api/assets/[...path]/route.test.ts`, `src/server/actions/assets.test.ts`

**Interfaces :**
- Produces :
  - `serveAsset(rawPath, options: { client; bucket; cacheControl?; routeLabel; ifNoneMatch?: string | null })` : passe `IfNoneMatch` à `GetObjectCommand`, pose `ETag` au `200`, rend `304` avec `ETag` sur une `S3ServiceException` de statut 304
  - `AssetFormState` : message `file_exists` en plus
- [ ] **Step 1 : tests**
  - route : clé `documents/cv/...` en production → `Cache-Control: no-cache` et `ETag` ; même requête avec `If-None-Match` égal → `304` ; clé `projets/...` → `public, max-age=31536000, immutable` même avec `If-None-Match` (le verrou d'un an existant est remplacé par ces trois cas)
  - action : dépôt sur une clé de projet existante (`HeadObject` résolu) → `{ ok: false, message: "file_exists" }` sans `PutObject` ; clé absente (`NotFound`) → dépôt ; clé `documents/cv/...` existante → dépôt
- [ ] **Step 2 : `just test-unit`** → FAIL
- [ ] **Step 3 : implémenter** `serveAsset`, la route (`isHardcodedAssetKey` choisit `no-cache`, `If-None-Match` transmis seulement pour une clé fixe), le contrôle `HeadObject` de `uploadAsset`, puis le dialogue : « Écraser » proposé seulement pour une clé fixe, sinon message « Un fichier porte déjà ce nom : renomme-le » avant l'envoi et à la réception de `file_exists`
- [ ] **Step 4 : `just test-unit`** → PASS
- [ ] **Step 5 : ARCHITECTURE** (§ Files / Assets Storage) via `Skill[architecture-doc]`

### Task 9 : recette et gate du portfolio

**Files :**
- Modify : `.claude/skills/verify/SKILL.md` (flux : `portfolio_delete` d'un tag fictif et d'un projet archivé, `portfolio_upload` du CV FR puis `curl`, contrôle `304` puis `200` du CV)

- [ ] **Step 1 : recette** : ajouter les flux, écrite directement (exception de la recette `verify`)
- [ ] **Step 2 : gate** : `just lint`, `just typecheck`, `just test`, `just build` → verts ; `git diff --exit-code src/server/mcp/crm/tools-list.snapshot.json`

### Task 10 : garde des écritures du dépôt des skills

Dépôt `C:\Users\thiba\Desktop\work\freelance-toolkit`, branche `feat/mcp-delete` créée par `git switch -c feat/mcp-delete` depuis `main`, sans stager les modifications existantes du propriétaire.

**Files :**
- Modify : `.claude/hooks/app-write-guard.py`, `.claude/settings.json`
- Create : `tests/hooks/test_app_write_guard.py`

**Interfaces :**
- Produces :
  - `APP_TOOL: Final = re.compile(r"^mcp__(?P<server>[a-z0-9-]+)__(?P=server)_(?P<verb>[a-z_]+)$")`, `READ_VERBS: Final = frozenset({"search", "fetch", "query"})`
  - `accepted_proposal_since_last_prompt(entries) -> str | None` : texte de la question de la dernière Proposition répondue `Accepter` depuis le dernier message tapé, `None` sinon (remplace le booléen actuel, mêmes règles : `isMeta` ignoré, refus ou correction qui rebloque)
  - matcher `mcp__.*` dans `.claude/settings.json`, `timeout` 30 et `"onFailure": "block"` gardés
- [ ] **Step 1 : tests** (`subprocess.run([sys.executable, HOOK], input=json.dumps(payload))`, transcript JSONL écrit dans `tmp_path`)
  - `test_lets_app_reads_and_foreign_mcp_tools_pass` : `mcp__portfolio__portfolio_search` et `mcp__claude_ai_Gmail__send_message` → code 0 sans transcript lu
  - `test_blocks_a_write_without_proposal` → code 2, message sur stderr
  - `test_allows_a_write_after_accept` / `test_blocks_after_a_typed_prompt` / `test_blocks_after_a_refusal_following_an_accept`
  - `test_blocks_a_delete_whose_proposal_omits_the_id` et `..._omits_the_label` → code 2, message qui contient `supprimer « <label> » (<id>)`
  - `test_allows_a_delete_named_in_a_multi_line_proposal` : texte de plusieurs lignes contenant `- Tag : supprimer « Rust » (tag-1)` → code 0
  - `test_lets_a_sourcing_deposit_pass` : `mcp__crm__crm_create` sur `sourcing-candidate` → code 0
- [ ] **Step 2 : `uv run --with pytest pytest tests/hooks -q`** → FAIL
- [ ] **Step 3 : implémenter** le tri par nom d'outil avant toute lecture du transcript, l'exigence libellé et identifiant pour le verbe `delete` (message de blocage qui donne la ligne attendue), le matcher
- [ ] **Step 4 : `uv run --with pytest pytest tests/hooks -q`** → PASS

### Task 11 : contrat de la Proposition dans `crm-doc`

**Files :**
- Modify : `.claude/skills/crm-doc/SKILL.md` (dépôt des skills), par `Skill[skill-creator]`

- [ ] **Step 1 : § Proposition d'écriture** : ligne d'une suppression `- <Entité> : supprimer « <libellé> » (<id>)` ; ligne d'un dépôt `- <Entité> : <emplacement> depuis <nom du fichier local>` ; exemple de texte mis à jour avec une suppression
- [ ] **Step 2 : procédure de dépôt** : après Accepter, appeler `<domaine>_upload`, lancer par Bash la commande rendue sur le chemin du fichier, rendre la réponse JSON du PUT ; un `404` du PUT fait rappeler l'outil, jamais relancer la même adresse
- [ ] **Step 3 : relecture** : le skill reste autonome (aucun autre skill ni projet réel nommé), densité de la section inchangée
