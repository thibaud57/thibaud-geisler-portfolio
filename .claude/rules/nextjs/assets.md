---
paths:
  - "src/app/**/api/assets/**"
  - "src/server/**/assets.ts"
  - "src/server/assets/**"
  - "src/server/**/storage.ts"
  - "src/lib/**/asset*.ts"
  - "src/lib/r2.ts"
---

# Next.js : assets dynamiques (ADR-011)

## À faire
- Servir tous les assets publics (images de projets, captures, CV, branding) via la route catch-all `GET /api/assets/[...path]` qui lit le bucket Cloudflare R2 `portfolio-assets` (ou `portfolio-assets-dev` en développement) via `GetObjectCommand` du SDK S3
- **Deux buckets, jamais servis par la même route** : `portfolio-assets` (vitrine, lu par `/api/assets`) et `portfolio-admin` (back-office, logos d'entreprise sous `freelance/crm/entreprises/<slug>/logo.png`, 5 segments, que la route publique ne sert que pour cette seule exception, voir ci-dessous). Le critère qui les sépare n'est pas qui édite le fichier (l'espace admin écrit dans les deux) mais **qui a le droit de le lire** : `portfolio-assets` porte ce que `/api/assets/[...path]` sert sans authentification, `portfolio-admin` ce qui n'est lu que par l'espace admin, derrière sa propre route gardée. Chacun a son token restreint, aucun ne lit l'autre bucket
- **Une seule exception, le logo d'entreprise** : il reste dans `portfolio-admin` (donnée du CRM) mais s'affiche sur la page publique des projets de l'entreprise, donc `/api/assets/[...path]` sert les clés `freelance/crm/entreprises/**` depuis le bucket admin, sans session et sans cache (`isCompanyLogoKey`), **et seulement si l'entreprise a un projet publié** : le logo d'un prospect du CRM répond 404 sans lire R2, quel que soit le slug deviné. Toute autre clé `freelance/` reste derrière `/admin/api/assets` (`isGuardedAssetKey`), qui décide de l'URL publique (`buildAssetUrl`). L'espace admin, lui, lit tout le bucket admin par la route gardée (`AssetImage` : `buildGuardedAssetUrl` + `unoptimized`), donc aussi le logo d'une entreprise pas encore en ligne
- **Organisation `portfolio-assets`** : `branding/<fichier>` (2 segments, logo, portrait), `documents/cv/<fichier>` (3 segments, CV, un fichier par locale `cv-thibaud-geisler-<locale>.pdf`), `projets/{client,personal}/<slug-projet>/<fichier>` (4 segments, couverture, captures, vidéos du projet, sous **son propre** slug, `Project.slug`, plus le slug de l'entreprise pour un projet client)
- **Déclarer tout nouveau dossier du stockage dans `STORED_FOLDERS`** (`FOLDER_CAPTIONS` de `src/lib/asset-keys.ts`, domaine et libellé). Un fichier stocké sous une clé à jeton déclare aussi son nom d'origine et sa fiche dans `recordFiles` de `loadAssetReferences` : le filtre, la tuile et le refus de suppression de l'écran Assets en découlent. Seuls les dossiers d'`ASSET_FOLDERS` s'ouvrent au dépôt à la main. Un dossier privé n'a rien de plus à déclarer : le chiffrement suit la clé
- **Écrire par `putAsset` et lire côté serveur par `readAssetBytes`** (`src/server/assets/buckets.ts`) : ils chiffrent et déchiffrent toute clé que seule la route gardée sert (`isGuardedAssetKey`, ADR-029), sans geste de l'appelant. `serveAsset` lit par le client que sa route lui passe, puis déchiffre une clé privée
- **L'emplacement choisi au dépôt détermine le bucket, jamais l'inverse** : le dossier sélectionné (`branding`, `documents/cv`, `projets/{client,personal}`, `freelance/crm/entreprises`) fixe à lui seul la destination, aucun autre paramètre ne l'influence
- Valider chaque segment du `path` via un schéma Zod strict (regex `^[a-z0-9][a-z0-9._-]*$` par segment, insensible à la casse) : elle rejette tout séparateur interne (`/`, `\`) ainsi que `.` et `..`, son premier caractère devant être alphanumérique. Le **dernier segment** porte une extension whitelist (png/jpg/jpeg/webp/pdf, sans SVG : servi inline, il exécuterait son script). Profondeur max 5 segments, exactement la plus profonde des structures valides (`freelance/crm/entreprises/<slug>/<fichier>`), clé entière limitée à 1 024 caractères : au-delà, R2 répond `InvalidObjectName`, que la route renverrait en 500 au lieu de 400. Le chemin validé devient directement la clé d'objet R2
- Relayer le corps d'un asset en clair en flux (`object.Body.transformToWebStream()`) plutôt que de le charger en mémoire : le CV en PDF étant le plus lourd, cela évite de le tamponner entièrement à chaque requête. Un fichier privé se lit en entier avant de partir : GCM n'authentifie qu'à la fin, un flux servirait des octets non vérifiés
- Retourner `Cache-Control` selon la famille de clé en production : `public, max-age=31536000, immutable` pour une clé dont le nom change avec le contenu (convention : changer le filename pour invalider, pas le cache), `no-cache` avec l'`ETag` de R2 et `304` sur `If-None-Match` pour une clé fixe (`isHardcodedAssetKey` : `branding/`, `documents/cv/`), seule à se remplacer sur place. En dev, `no-cache, no-store, must-revalidate` partout (sinon Chrome garde 1 an le premier fichier servi localement, pénible au moindre remplacement d'asset)
- Refuser au dépôt l'écrasement d'une clé existante servie avec le cache d'un an : un fichier remplacé sous le même nom y resterait pour les visiteurs déjà venus. Les clés fixes et les logos d'entreprise, servis sans ce cache, s'écrasent. Un dépôt d'agent nomme le fichier d'après le hash de son contenu
- Contrôler tout dépôt par `checkDeposit` (`src/server/file-proof.ts`) avant de l'écrire : taille, puis preuve des octets. Type servi, `nosniff` et `inline` ou `attachment` viennent du catalogue `src/lib/file-types.ts`, posés par `servingHeadersOf` (`src/server/file-serving.ts`). Seul un export à télécharger force `attachment` par son troisième argument (PDF d'un CRA)
- Retourner `NextResponse.json({ error }, { status: 400 })` pour path invalide (avant tout appel R2), `{ status: 404 }` pour clé absente (distinction HTTP standard, pas de `security through obscurity` sur des assets publics par nature)
- Logger warn sur 400 (signal potentiellement hostile), debug sur 404 (bruit normal)
- Configurer le client S3 avec `region: "auto"`, l'endpoint `https://<R2_ACCOUNT_ID>.eu.r2.cloudflarestorage.com` (juridiction `eu` des buckets) et `requestChecksumCalculation: "WHEN_REQUIRED"`
- Pour référencer un asset dans `next/image`, utiliser le **chemin relatif** que construit `buildAssetUrl()`, jamais une URL absolue ni `images.remotePatterns` : voir `nextjs/images.md`

## À éviter
- Stocker les assets dynamiques dans `public/` : couplage au build, pas de hashing, incompatible avec l'upload depuis l'espace admin (ADR-011 contrainte actée, indépendante du choix de stockage)
- Ajouter `export const dynamic` dans la route handler : incompatible avec `cacheComponents: true` (cf. `nextjs/api-routes.md`). Le `Cache-Control` HTTP + comportement dynamic par défaut suffisent
- Introduire une interface `AssetStorage` : une seule implémentation existe, l'écrire directement (YAGNI)
- Employer `PutObjectCommand` ou `GetObjectCommand` hors de `src/server/assets/` : le fichier privé partirait en clair chez Cloudflare, ou reviendrait chiffré
- Appeler `readAssetBytes` dans une route publique : il choisit le bucket d'après la clé et servirait un fichier privé sans session
- Copier ou déplacer un objet privé sous une autre clé d'objet (`CopyObjectCommand`) ou vers un autre environnement : la clé d'objet est authentifiée et chaque environnement a sa clé de chiffrement, l'objet répond 500

## Gotchas
- **Les fonctions de clés vivent dans `src/lib/asset-keys.ts`, sans Zod** : `buildAssetUrl` (`src/lib/assets.ts`) est importé par des composants client des pages publiques. Le faire dépendre de `src/lib/schemas/asset.ts`, qui construit un schéma Zod au chargement, embarque Zod sur toute la vitrine et son test `new Function`, refusé par la CSP (relevé du 2026-09-25). `schemas/asset.ts` ne garde que le schéma d'upload
- L'absence de clé se signale par une erreur `NoSuchKey` du SDK, pas par `ENOENT` : catch spécifique sur `err instanceof NoSuchKey` (classe exportée par `@aws-sdk/client-s3`) pour renvoyer 404, re-throw tout autre erreur pour que Next gère via `error.tsx`. Comparer `err.name` à une chaîne transformerait en 404 n'importe quelle erreur portant ce nom
- Extraire l'extension par `fileExtensionOf` du catalogue `src/lib/file-types.ts`, jamais par `path.extname` : la whitelist Zod dérive du sous-ensemble `ASSET_EXTENSIONS` (`src/lib/asset-extensions.ts`), aucune table de types à côté
- Le `params.path` d'un segment catch-all Next est toujours `string[]`, jamais `string` : pas besoin de split, passer le tableau directement à Zod
- R2 rejette le calcul de checksum CRC32 que le SDK S3 récent active par défaut : sans `requestChecksumCalculation: "WHEN_REQUIRED"`, les opérations échouent avec un message qui n'oriente pas vers la cause (sources : `docs/knowledges/cloudflare-r2.md`)
- **Une image de branding remplacée sur place n'apparaît qu'après le TTL de l'optimiseur** : portrait, logos et favicons passent par `/_next/image`, qui garde sa copie pendant `images.minimumCacheTTL` (valeur dans `nextjs/images.md`), même si la route d'origine se revalide par ETag
- Un fichier privé est servi sans `ETag` et avec la longueur du fichier déchiffré : l'`ETag`, la taille et le type de R2 décrivent l'objet chiffré
- La route gardée de `portfolio-admin` répond toujours `no-cache, no-store, must-revalidate`, comme la route publique pour un logo d'entreprise : le `max-age=31536000, immutable` ne vaut que pour les assets publics dont le nom change avec le contenu
- Le helper `src/server/assets/serve-asset.ts` doit importer `'server-only'` en tête pour empêcher tout import accidentel depuis un Client Component
- Dev et prod pointent des buckets R2 distincts (`portfolio-assets-dev` / `portfolio-assets`), chacun avec son propre token : un défaut propre à R2 se manifeste pendant le développement sans qu'une manipulation locale puisse atteindre les données de production

## Exemples
```typescript
// ✅ Whitelist par segment, extension tirée du catalogue des types
const SEGMENT = /^[a-z0-9][a-z0-9._-]*$/i

export const AssetPathSchema = z.array(z.string().regex(SEGMENT)).min(1).max(5)
// L'extension se contrôle ensuite, dans validateAssetPath : assetExtensionOf(joined) === null refuse le chemin
```

```typescript
// ✅ Client S3 pour R2 : région "auto", endpoint .eu, checksum désactivé
export const r2 = new S3Client({
  region: 'auto',
  endpoint: `https://${env.R2_ACCOUNT_ID}.eu.r2.cloudflarestorage.com`,
  credentials: { accessKeyId, secretAccessKey },
  requestChecksumCalculation: 'WHEN_REQUIRED',
})
```

```typescript
// ✅ Clé absente : 404 sur NoSuchKey, toute autre erreur relancée
try {
  const object = await r2.send(new GetObjectCommand({ Bucket, Key }))
  return new Response(object.Body?.transformToWebStream(), { headers })
} catch (err) {
  if (err instanceof NoSuchKey) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  throw err
}

// ❌ Comparaison par nom : toute erreur portant ce nom devient un 404
if ((err as Error).name === 'NoSuchKey') return notFoundResponse()
```
