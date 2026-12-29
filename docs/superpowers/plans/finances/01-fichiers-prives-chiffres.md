# Fichiers privés chiffrés : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** chiffrer tout fichier privé avant son dépôt sur R2, le déchiffrer à la lecture, reprendre les fichiers déjà déposés et ramener la session admin à 24 heures.

**Architecture:** un module pur chiffre et déchiffre (AES-256-GCM, `node:crypto`). Il se branche aux deux seuls endroits qui touchent R2, `buckets.ts` et `serve-asset.ts`, et se déclenche sur la clé d'objet (`isGuardedAssetKey`), jamais sur l'appelant. Une tâche de fond provisoire, lancée au démarrage du serveur, chiffre les fichiers encore en clair.

**Tech Stack:** Node 26 (`node:crypto`), Next.js 16, AWS SDK S3 vers R2, Better Auth 1.7, Prisma 7, Zod 4, Vitest 5.

**Spec:** `docs/superpowers/specs/finances/01-fichiers-prives-chiffres-design.md`

## Global Constraints

- Fichier chiffré : `TGPF` (4 octets ASCII) + `0x01` + nonce (12 octets aléatoires) + contenu chiffré + tag (16 octets), soit 33 octets ajoutés
- Données authentifiées : les 5 premiers octets, puis la clé d'objet en UTF-8
- Clé : `PRIVATE_FILES_KEY`, motif `/^[A-Za-z0-9+/]{43}=$/` (32 octets en base64), lue par `env`, jamais par `process.env`, jamais journalisée
- Est privé ce pour quoi `isGuardedAssetKey(key)` est vrai, sans autre liste
- Type d'un objet chiffré dans R2 : `application/octet-stream`
- `serveAsset` lit toujours par le client que sa route lui passe, jamais par `readAssetBytes`
- Aucun octet ne sort d'un déchiffrement avant `final()`
- Events : `asset:serve_failed` (existant), `private_files:encrypted` (`info`, `encrypted`, `failed`), `private_files:encryption_failed` (`error`, `err`, `key` : la clé d'objet)
- Session : 24 heures depuis la connexion, sans prolongation
- La clé de dev se crée et se pose par le propriétaire dans l'environnement local du checkout, la même dans chaque checkout et worktree, le bucket de dev leur étant commun : la lui demander avant la Task 4, ne jamais lire ni écrire ce fichier. Les tests n'en ont pas besoin
- Tests : AAA, noms en anglais, données fictives ; `just vitest <fichier>`. Depuis un worktree, jamais `just db` ni `docker compose`
- Aucun `git commit` pendant l'exécution
- Code écrit contre `develop` avant l'arrivée de la Feature 9 : relire `src/env.ts`, `.env.example` et `compose.yaml`, qu'elle modifie aussi, avant de commencer

## Review Focus

- **Fichier privé demandé par la route publique, sans session** : 404, bucket admin jamais lu. Test existant `serves no other freelance/ key from the admin bucket`, à garder vert en Task 2
- **Fichier au plafond de 32 Mio** : il se chiffre et s'ouvre. Test en Task 1
- **Capture PNG dans l'écran Assets** : servie en `image/png` et affichable, pas en `octet-stream`. Test en Task 2
- **Fichier absent du bucket** : la route gardée répond toujours 404, pas 500. Test en Task 2
- **Clé d'un autre environnement au démarrage** : un objet déjà marqué n'est ni réécrit ni abîmé. Test en Task 4

---

### Task 1 : clé et module de chiffrement

**Files:**
- Create: `src/server/assets/private-files.ts`
- Modify: `src/env.ts` (section `server` et `runtimeEnv`), `.env.example` (section Sécurité), `compose.yaml` (`environment`), `vitest.env-loader.ts`
- Test: `src/server/assets/private-files.test.ts`

**Interfaces:**
- Produces :
  - `encryptPrivateFile(objectKey: string, bytes: Uint8Array): Uint8Array<ArrayBuffer>`
  - `decryptPrivateFile(objectKey: string, bytes: Uint8Array): Uint8Array<ArrayBuffer>`, lève `PrivateFileError`
  - `isEncryptedPrivateFile(bytes: Uint8Array): boolean` (les 5 premiers octets suffisent)
  - `PRIVATE_FILE_HEADER_BYTES = 5`
  - `class PrivateFileError extends Error { readonly reason: "not_encrypted" | "unreadable" }`, message `Fichier privé <reason> : <clé d'objet>`, `cause` gardée
  - `env.PRIVATE_FILES_KEY`

- [ ] **Step 1 : écrire les tests.** `vi.mock("@/env", () => ({ env: config }))` avec `config` en `vi.hoisted`, clé `BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=` remise en `beforeEach`. Clé d'objet : `freelance/comptabilite/factures/exemple.pdf`, contenu : `pdfBytes()` de `@/testing/files`.

```ts
// Chiffré une fois pour toutes : les fichiers de production sont dans ce format.
const FROZEN = "VEdQRgEDAwMDAwMDAwMDAwMArudFdxlwdXBlZhmkETgusqMuNR9Y2OBWt3cKiQA="
```

- `it("gives back the original bytes")`
- `it("handles a file at the size cap")` : `new Uint8Array(MAX_FILE_BYTES)`
- `it("leaves nothing of the original readable and adds 33 bytes")` : commence par `TGPF`, `Buffer.includes("%PDF")` faux, longueur + 33
- `it("never encrypts the same file twice to the same bytes")`
- `it("opens a file written by an earlier version")` : `FROZEN` → `pdfBytes()`
- `it.each([...])("refuses %s as unreadable")` : un octet du contenu changé, un octet du tag changé, un fichier coupé de 20 octets, un fichier réduit à la marque, une autre clé d'objet, une autre `config.PRIVATE_FILES_KEY`
- `it("refuses a file in clear as not encrypted")` : `pdfBytes()` → `reason: "not_encrypted"`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/assets/private-files.test.ts`
Expected : FAIL, module introuvable.

- [ ] **Step 3 : implémenter.** `import "server-only"`. La clé se décode à l'appel, pas au chargement du module : un import ne doit pas échouer dans un test qui mocke `@/env`. `createDecipheriv` reçoit `{ authTagLength: 16 }`. Un fichier marqué de moins de 33 octets est `unreadable` sans passer par `node:crypto`. Toute erreur de `final()` devient `PrivateFileError("unreadable")` avec sa `cause`. `src/env.ts` : `z.string().regex(/^[A-Za-z0-9+/]{43}=$/)`. `vitest.env-loader.ts` pose la clé de test ci-dessus après le chargement de l'environnement local, comme il le fait pour l'URL du site. `.env.example` : `PRIVATE_FILES_KEY=` avec, en commentaire, « Clé de chiffrement des fichiers privés (openssl rand -base64 32). Perdue, ils sont illisibles ».

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/assets/private-files.test.ts`
Expected : PASS. Puis `just typecheck`.

---

### Task 2 : écriture et lecture

**Files:**
- Create: `src/testing/r2.ts`
- Modify: `src/server/assets/buckets.ts`, `src/server/assets/serve-asset.ts`, `src/server/missions/activity-report-pdf.tsx:155,173-177`
- Test: `src/server/assets/buckets.test.ts` (créer), `src/app/admin/(protected)/api/assets/[...path]/route.test.ts` (créer), `src/server/missions/storage.test.ts:59-76`, `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.integration.test.ts:168-174`

**Interfaces:**
- Consumes : `encryptPrivateFile`, `decryptPrivateFile` (Task 1)
- Produces :
  - `putAsset(key, body, contentType)` : signature inchangée
  - `readAssetBytes(key: string): Promise<Uint8Array>` : remplace `getAssetObject`, supprimé ; lève `Objet R2 sans corps : <key>` sans corps
  - `fakeBucket(initial?: Record<string, Uint8Array>): { objects: Map<string, { body: Uint8Array; contentType?: string }>; writes: string[]; send(command: unknown): Promise<unknown> }` : `ListObjectsV2` (`Prefix`), `GetObject` (`Range`, `NoSuchKey`, `ETag` = MD5 entre guillemets, `Body` avec `transformToByteArray` et `transformToWebStream`), `PutObject` (`IfMatch` faux ou objet absent → `S3ServiceException` 412, `ContentMD5` faux → `S3ServiceException` 400), `DeleteObject`

- [ ] **Step 1 : écrire les tests.** `@/lib/r2` mocké comme dans `route.test.ts` de la route publique, `adminR2.send` branché sur `fakeBucket().send`.

`buckets.test.ts` :
- `it.each(["freelance/comptabilite/factures/a.pdf", "freelance/comptabilite/achats/a.pdf", "freelance/missions/pieces/a.pdf", "freelance/dossier-futur/a.pdf"])("stores %s encrypted")` : objet marqué, `contentType` `application/octet-stream`, `decryptPrivateFile` rend l'original
- `it("stores a company logo and a site asset as they are")` : octets et type inchangés, le logo sur `adminR2`, l'asset sur `r2`
- `it("reads back the original of an encrypted file")` : `readAssetBytes`

Route gardée (`getCurrentUser` mocké) :
- `it("serves the decrypted PDF")` : 200, octets d'origine, `Content-Type: application/pdf`, `Content-Length` de l'original, `ETag` absent, `Cache-Control: no-cache, no-store, must-revalidate`
- `it("serves an encrypted capture as an image")` : `image/png`
- `it("serves a company logo as it is")`
- `it("answers 404 for a missing file")`
- `it.each([un octet changé, un PDF en clair])("rejects %s without serving it")` : `rejects.toMatchObject({ name: "PrivateFileError" })`

Tests existants : `storage.test.ts` attend `application/octet-stream`, `pdfBytes().byteLength + 33` et un objet qui se déchiffre ; le mock du PDF d'un CRA rend `encryptPrivateFile(key, bytes)`.

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/assets "src/app/admin/(protected)/api/assets" src/server/missions/storage.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `putAsset` choisit corps et type d'après `isGuardedAssetKey(key)` ; `ContentLength` est celui du corps écrit. `serveAsset`, après `GetObject` et le contrôle du corps, pour une clé privée : lire en entier, déchiffrer, répondre avec les mêmes en-têtes sauf `ETag`, `Content-Length` étant celui du fichier déchiffré. Le `catch` existant journalise et relance. `activity-report-pdf.tsx` appelle `readAssetBytes`, `readObject` disparaît.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/assets src/app/api/assets src/app/api/mcp/uploads "src/app/admin/(protected)/api" src/server/missions src/server/comptabilite src/server/mcp`
Expected : PASS, dont `serves no other freelance/ key from the admin bucket`. Puis `just typecheck` et `grep -rn "getAssetObject\|new GetObjectCommand\|new PutObjectCommand" src --include=*.ts --include=*.tsx`, qui ne rend hors tests que `src/server/assets/`.

---

### Task 3 : session de 24 heures

**Files:**
- Modify: `src/lib/auth.ts`
- Create: `prisma/migrations/<horodatage>_close_admin_sessions/migration.sql`

**Interfaces:**
- Produces : `session: { expiresIn: SESSION_SECONDS, disableSessionRefresh: true }`, `const SESSION_SECONDS = 24 * 60 * 60`

Réglage d'une librairie : aucun test automatique, contrôle sur l'app lancée.

- [ ] **Step 1 : régler la session** dans `betterAuth({ … })`, avec un commentaire d'une ligne sur `disableSessionRefresh` : la prolongation ne renouvelle le cookie que depuis une action ou une route, sa durée serait imprévisible.

- [ ] **Step 2 : créer la migration** : `pnpm prisma migrate dev --create-only --name close_admin_sessions`, contenu `DELETE FROM "auth"."session";` sous un commentaire d'une ligne (une session garde l'échéance fixée à sa création, 7 jours avant cette version), puis `pnpm prisma migrate deploy`. Prisma qui propose de réinitialiser la base : refuser et s'arrêter.

- [ ] **Step 3 : contrôler**

Run : `just typecheck`, puis `just dev-login <dossier temporaire>/admin.jar`, puis en SQL `select round(extract(epoch from "expiresAt" - "createdAt") / 3600) from auth."session"`
Expected : `24`. Supprimer le jar et la ligne créée.

---

### Task 4 : reprise des fichiers en clair au démarrage

La clé de dev est posée dans l'environnement local avant cette tâche : le premier `just dev` qui la contient réécrit le bucket de dev.

**Files:**
- Create: `src/server/assets/encrypt-existing-files.ts`
- Modify: `src/instrumentation.ts`
- Test: `src/server/assets/encrypt-existing-files.test.ts`

**Interfaces:**
- Consumes : `encryptPrivateFile`, `decryptPrivateFile`, `isEncryptedPrivateFile`, `PRIVATE_FILE_HEADER_BYTES` (Task 1) ; `fakeBucket` (Task 2) ; `resolveBucket` de `buckets.ts` et `listAdminAssets(prefix)` de `@/server/queries/assets`, existants
- Produces : `encryptExistingFiles(): Promise<void>`, qui ne rejette jamais

- [ ] **Step 1 : écrire les tests** sur `fakeBucket`, `@/lib/logger` mocké.
- `it("encrypts the files in clear and leaves the logos and the encrypted ones")` : trois en clair, un chiffré, un logo → trois écritures, chacun se déchiffre, log `private_files:encrypted` `{ encrypted: 3, failed: 0 }`
- `it("writes nothing on a second run")` : aucune écriture, aucun log
- `it("goes on after a file that fails")` : `PutObject` du deuxième refusé → `{ encrypted: 2, failed: 1 }`, le fichier refusé garde ses octets d'origine, log `private_files:encryption_failed` avec sa clé d'objet
- `it("does not bring back a file deleted meanwhile")` : objet retiré entre lecture et écriture → absent à la fin, `failed: 1`
- `it("leaves a file encrypted with another key untouched")`
- `it("does not throw when the bucket is unreachable")` : `ListObjectsV2` rejette → promesse tenue, log `private_files:encryption_failed`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/assets/encrypt-existing-files.test.ts`
Expected : FAIL, module introuvable.

- [ ] **Step 3 : implémenter.** Clés : `listAdminAssets("freelance/")` filtrées par `isGuardedAssetKey`. Un fichier à la fois, jamais en parallèle : deux copies de 32 Mio par fichier tiennent dans la mémoire du container. Par fichier : `GetObject` avec `Range: bytes=0-4`, suivant s'il est marqué ; `GetObject` entier ; chiffrer ; déchiffrer et comparer à l'original, erreur s'il diffère ; `PutObject` avec `ContentType: application/octet-stream`, `ContentLength`, `ContentMD5` (MD5 du fichier chiffré en base64) et `IfMatch` sur l'`ETag` lu. En tête du module, `TODO` : à retirer avec `finances/08-reprise-gel-notion-finances`, la production reprise.

`src/instrumentation.ts`, à la fin de la branche `nodejs` de `register()` :

```ts
const { encryptExistingFiles } = await import("./server/assets/encrypt-existing-files")
// Sans await : le serveur répond pendant la reprise.
void encryptExistingFiles()
```

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/assets`
Expected : PASS. Puis `just typecheck` et `just build`, dont la sortie ne porte aucun `private_files:` : la tâche ne tourne qu'au démarrage du serveur.

- [ ] **Step 5 : contrôler sur l'app lancée.** Déposer d'abord un PDF fictif sur une facture d'essai depuis `develop` ou le poser en clair dans le bucket de dev, puis `just dev` : `private_files:encrypted` dans `just logs`, la facture s'ouvre, son objet brut commence par `TGPF`, un second `just dev` n'écrit aucun log. Supprimer la facture d'essai.

---

### Task 5 : règles, docs et recette

Chaque doc par son skill (`rules-doc`, `architecture-doc`, `production-doc`, `verify-creator`), en remplaçant ce qui devient faux. L'ADR-029 et sa ligne d'index sont déjà écrits.

**Files:**
- Modify: `.claude/rules/nextjs/assets.md`, `.claude/rules/nextjs/auth.md`, `docs/ARCHITECTURE.md`, `docs/PRODUCTION.md`, `.claude/skills/verify/SKILL.md`, `docs/registre-traitements.md` (hors dépôt, ignoré par git)

- [ ] **Step 1 : `.claude/rules/nextjs/assets.md`**
- À faire : écrire par `putAsset` et lire côté serveur par `readAssetBytes`, qui chiffrent et déchiffrent toute clé que seule la route gardée sert (ADR-029) ; `serveAsset` lit par le client de sa route, puis déchiffre
- La puce « Relayer le corps de la réponse en flux » se limite aux assets en clair ; un fichier privé se lit en entier, GCM n'authentifiant qu'à la fin
- À éviter : `PutObjectCommand` ou `GetObjectCommand` hors de `src/server/assets/` ; `readAssetBytes` dans une route publique, qui servirait un fichier privé sans session ; copier un objet privé d'un environnement à l'autre, illisible sous l'autre clé
- Gotchas : un fichier privé n'a pas d'`ETag` ; ajouter un dossier privé ne demande rien de plus que `STORED_FOLDERS`

- [ ] **Step 2 : `.claude/rules/nextjs/auth.md`** : session de 24 heures sans prolongation, et pourquoi (`disableSessionRefresh`).

- [ ] **Step 3 : `docs/ARCHITECTURE.md`** : ligne « Repos » de § Protection Données (fichiers privés chiffrés par l'app avant R2, ADR-029 ; textes et montants en clair en base) ; § Files / Assets Storage (une phrase et le renvoi) ; § Route handlers (`/admin/api/assets` déchiffre) ; § Authentification (24 heures depuis la connexion).

- [ ] **Step 4 : `docs/PRODUCTION.md`**
- § Variables Secrets et § Gestion des Secrets : `PRIVATE_FILES_KEY`, 44 caractères, `openssl rand -base64 32`
- § Rotation : en cas de compromission, régénérer d'abord le token R2 du bucket admin, la clé seule ne lit rien ; la remplacer rend illisibles les fichiers déjà déposés, aucun outil ne les rechiffre
- § Règles Logging : la clé dans la liste des secrets jamais journalisés
- § Niveaux : `private_files:encrypted` en `info`, `private_files:encryption_failed` en `error`
- § Rollback : le chiffrement des fichiers privés ne s'annule pas par `git revert`, il servirait des fichiers illisibles et remettrait les dépôts en clair ; il se corrige par un commit suivant
- § Perte VPS Totale : reposer `PRIVATE_FILES_KEY` à l'identique ; l'étape 6 (« rien à restaurer côté assets ») le rappelle

- [ ] **Step 5 : `.claude/skills/verify/SKILL.md`** : ligne de `Flux par zone` pour `server/assets/private-files.ts`, `server/assets/buckets.ts` et `encrypt-existing-files.ts` (déposer un PDF fictif sur une facture d'essai, l'ouvrir, lire l'objet brut du bucket de dev : marque `TGPF` ; exporter le PDF d'un CRA ; logo d'une entreprise publiée affiché sur le site ; second démarrage sans `private_files:`) ; § Image de production, attendus sans secrets : `private_files:encryption_failed`.

- [ ] **Step 6 : registre** : Traitement 6, Conservation (sessions de 24 heures) ; Traitement 7, Sécurité (fichiers de mission et de facturation chiffrés par l'app avant leur dépôt chez Cloudflare).

- [ ] **Step 6 bis : rappel de mise en production** : les deux listes « Mise en production, une seule fois » du spec (avant le tag, après le déploiement) se jouent à la release qui porte ce sub-project, pas pendant son implémentation ; les recopier dans le Test plan de la PR de l'epic.

- [ ] **Step 7 : contrôler** : `grep -rn "7 jours" docs/ARCHITECTURE.md docs/PRODUCTION.md .claude/rules/nextjs/auth.md`, qui ne parle plus de la session, et `just lint-code`.
