---
paths:
  - "src/lib/prisma.ts"
  - "src/lib/prisma-client.ts"
  - "src/env.ts"
  - "prisma.config.ts"
  - "scripts/**/*.ts"
---

# Prisma 7 : client setup et instanciation

## À faire
- Instancier `PrismaClient` en **singleton global** pour éviter l'épuisement du pool de connexions pendant le HMR Next.js en dev
- Utiliser `@prisma/adapter-pg` : driver adapter **obligatoire** pour PostgreSQL en Prisma 7. Lui passer un **`connectionTimeoutMillis`** : il reprend les défauts de `pg`, sans timeout de connexion (5 s en Prisma 6) : une base injoignable ferait attendre la requête indéfiniment
- Charger la configuration d'environnement dans `prisma.config.ts` via **`@next/env`** (`loadEnvConfig(process.cwd())` en tête de fichier, avant les autres imports) : recommandation officielle Next.js hors runtime Next, sans dépendance de plus (déjà transitive via `next`)
- Lire `DATABASE_URL` dans `src/lib/prisma-client.ts`, la fabrique que le singleton de `src/lib/prisma.ts` et le seed partagent, via **`env.DATABASE_URL`** importé depuis `@/env` (t3-env + Zod, voir `nextjs/configuration.md`) : Next.js charge déjà la configuration au runtime
- Centraliser la config CLI dans `prisma.config.ts` à la racine (`schema`, `datasource.url` via **`process.env["DATABASE_URL"] ?? ""`**, `migrations.path`). L'**adapter** (`PrismaPg`) n'y est **pas** : il se configure à l'instanciation du `PrismaClient`
- Garder `@prisma/client` et `@prisma/adapter-pg` en dépendances runtime, même si le client s'importe depuis le chemin `output` du generator (cf. `typescript/conventions.md`)

## À éviter
- Instancier `new PrismaClient()` dans chaque module : multiplie les pools de connexions, épuise Postgres
- Compter sur le chargement automatique de la configuration au runtime de la CLI : supprimé en Prisma 7, d'où `@next/env` dans `prisma.config.ts`
- Importer `dotenv/config` dans un module runtime Next.js : redondant avec le chargement de Next et incohérent avec `@/env`. Réservé aux scripts standalone hors Next
- Utiliser le helper **`env('DATABASE_URL')`** de `prisma/config` : il throw `PrismaConfigEnvError` au chargement du fichier, ce qui casse toute commande CLI, `prisma generate` compris, quand la variable manque ([issue #28590](https://github.com/prisma/prisma/issues/28590))

## Gotchas
- Prisma 7 + Better Auth + Next 16 : l'erreur P1010 "User was denied access" vient presque toujours d'une `DATABASE_URL` non chargée, pas d'un bug Prisma. Vérifier `loadEnvConfig` dans `prisma.config.ts`, `env.DATABASE_URL` dans `src/lib/prisma-client.ts` puis la variable dans Dokploy en prod. Seconde cause documentée : les défauts SSL de Prisma 7, à régler par `sslmode` dans l'URL
- **Prisma 7 + Turbopack build** : l'erreur WASM `query_compiler_fast_bg.postgresql.mjs` qui avait motivé un opt-out `next build --webpack` ne se reproduit plus (opt-out retiré le 3 septembre 2026, image construite et migrée sur Next 16.4.0 le 9 octobre 2026). Le relancer à chaque montée de Next ou de Prisma
- Le repli `?? ""` de `prisma.config.ts` sert le stage `deps` du Dockerfile, qui génère le client sans `DATABASE_URL`
- Issue CI hash mismatch (#29025) : garder la même version Prisma et la même image Node entre le build CI et le runtime
- Génération **dans le code source** en v7 (plus dans `node_modules`) : le dossier `output` va dans `.gitignore`
- Generator, datasource, migrations et `$extends()` : voir `prisma/schema-migrations.md`

## Exemples
```typescript
// ✅ singleton via globalThis + driver adapter PG + env validé
const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined }
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 5_000 })

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter })
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

// ❌ instanciation directe, ancien chemin v6, sans adapter
import { PrismaClient } from '@prisma/client'
export const prisma = new PrismaClient()
```

```typescript
// ✅ prisma.config.ts : @next/env d'abord, lecture paresseuse de l'URL
import { loadEnvConfig } from '@next/env'
loadEnvConfig(process.cwd())

import { defineConfig } from 'prisma/config'
export default defineConfig({ datasource: { url: process.env["DATABASE_URL"] ?? "" } })

// ❌ env() throw au chargement, casse prisma generate
export default defineConfig({ datasource: { url: env('DATABASE_URL') } })
```
