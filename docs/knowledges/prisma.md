---
title: "Prisma ORM : Type-safe database toolkit"
version: "7.10.1"
description: "Référence technique pour Prisma 7 : schéma, driver adapter PostgreSQL, migrations et queries type-safe."
date: "2026-10-23"
keywords: ["prisma", "orm", "postgresql", "migrations", "type-safe"]
scope: ["docs"]
technologies: ["PostgreSQL", "Next.js", "TypeScript"]
---

# Description

`Prisma` 7 est l'ORM TypeScript du portfolio, utilisé pour accéder à PostgreSQL (projets, tags, domaine CRM). La v7 rend le client Rust-free (TypeScript pur, 90% plus léger, 3x plus rapide), impose les driver adapters (pour PostgreSQL : `@prisma/adapter-pg`), passe en ESM-only, ne charge plus `.env` automatiquement au runtime, et centralise la config dans `prisma.config.ts`.

---

# Concepts Clés

## Schema Prisma (v7)

### Description

Le fichier `prisma/schema.prisma` définit les modèles, relations et la datasource. En v7, le bloc `generator` utilise `provider = "prisma-client"` (pas `prisma-client-js`) avec un `output` obligatoire. L'URL de connexion n'est plus dans `datasource` : elle est dans `prisma.config.ts`.

### Exemple

Extrait illustratif, volontairement réduit. Le schéma réel du projet est `prisma/schema.prisma`, avec ses champs bilingues et ses relations complètes.

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}

model Project {
  id          String   @id @default(uuid(7))
  slug        String   @unique
  title       String
  description String
  content     String
  githubUrl   String?
  demoUrl     String?
  type        ProjectType
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  coverFilename String?
  tags          ProjectTag[]
}

model Tag {
  id       String       @id @default(uuid(7))
  slug     String       @unique
  projects ProjectTag[]
}

model ProjectTag {
  projectId String
  tagId     String
  project   Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  tag       Tag     @relation(fields: [tagId], references: [id], onDelete: Restrict)

  @@id([projectId, tagId])
}

enum ProjectType {
  CLIENT
  PERSONAL
}
```

### Points Importants

- `provider = "prisma-client"` en v7 (l'ancien `prisma-client-js` déprécié)
- `output` obligatoire : les imports pointent vers `@/generated/prisma`
- L'URL de datasource vient de `prisma.config.ts`, pas du schema
- `@default(uuid(7))` : UUID v7 ordonné temporellement (meilleur pour les index B-tree)

---

## prisma.config.ts

### Description

Nouveau fichier de configuration centralisé en v7, remplace la dispersion des flags CLI et le chargement implicite de `.env`. Définit la datasource, le chemin du schema, les migrations, le seed.

### Exemple

```ts
// prisma.config.ts
import { loadEnvConfig } from '@next/env'
loadEnvConfig(process.cwd())

import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: process.env.DATABASE_URL!,
  },
  migrations: {
    path: 'prisma/migrations',
  },
})
```

### Points Importants

- Charger `.env` via `@next/env` (`loadEnvConfig(process.cwd())`), recommandation officielle Next.js, pas de dep `dotenv` à ajouter (transitif via `next`)
- Utiliser `process.env.DATABASE_URL!` plutôt que le helper `env('DATABASE_URL')` de `prisma/config` : ce dernier throw `PrismaConfigEnvError` au chargement du fichier config et casse `prisma generate` (issue #28590). `process.env.X!` est lu paresseusement
- Les flags `--schema` et `--url` sont supprimés en v7
- `datasource.url` retombe sur `""` quand `DATABASE_URL` est absente : `generate` n'en a pas besoin, mais un throw au chargement du config le casserait, et le stage `deps` du Dockerfile n'a pas cette variable
- Aucune clé `migrations.seed` : ni le build ni la production ne lisent de seed (ADR-022), `prisma/seed.ts` se lance par `just db-seed`

---

## PrismaClient avec driver adapter

### Description

En v7, toute connexion passe par un driver adapter explicite. Pour PostgreSQL : `@prisma/adapter-pg` (basé sur `node-postgres`). Sans adapter, `PrismaClient` lève une erreur au démarrage.

### Exemple

```ts
// src/lib/prisma.ts
import 'server-only'
import { PrismaClient } from '@/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { env } from '@/env'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined }

function createPrismaClient() {
  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 5_000 })
  return new PrismaClient({ adapter, log: ['warn', 'error'] })
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}
```

### Points Importants

- Pattern singleton via `globalThis` pour éviter les multiples instances en dev (hot reload Next.js)
- Importer depuis le chemin `output` du generator (`@/generated/prisma/client`)
- `@prisma/adapter-pg` et `pg` sont des dépendances runtime obligatoires
- Le driver adapter reprend les défauts de `pg`, qui diffèrent de Prisma 6 : aucun timeout de connexion (`0`, contre 5 s en v6) et un idle timeout de 10 s. Sans `connectionTimeoutMillis`, une base injoignable fait attendre la requête indéfiniment (posé à 5 s dans `src/lib/prisma.ts` le 9 octobre 2026)
- Lire `DATABASE_URL` via `env.DATABASE_URL` depuis `@/env` (validation Zod runtime via `@t3-oss/env-nextjs`), Next.js charge `.env*` automatiquement au boot, pas besoin de `dotenv/config` dans le module
- `import 'server-only'` empêche tout import accidentel depuis un Client Component
- En prod (Next.js build), une seule instance est créée par worker

---

## Queries type-safe

### Description

Prisma génère des types TypeScript stricts pour tous les modèles. Les queries (`findMany`, `findUnique`, `create`, `update`, `delete`, `upsert`) sont entièrement typées, y compris le retour avec `include` ou `select`.

### Exemple

```ts
// src/server/queries/projects.ts
import 'server-only'
import { prisma } from '@/lib/prisma'
import type { Prisma } from '@/generated/prisma/client'

export async function findManyPublished() {
  return prisma.project.findMany({
    where: { status: 'PUBLISHED' },
    orderBy: { displayOrder: 'asc' },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      type: true,
    },
  })
}

export async function findPublishedBySlug(slug: string) {
  return prisma.project.findFirst({
    where: { slug, status: 'PUBLISHED' },
    include: { tags: { include: { tag: true } } },
  })
}

// Type avec relations incluses
type ProjectWithTags = Prisma.ProjectGetPayload<{
  include: { tags: { include: { tag: true } } }
}>
```

### Points Importants

- `select` pour limiter les champs retournés (perf + typage)
- `include` pour charger les relations
- `Prisma.ProjectGetPayload<T>` pour les types avec relations
- `Prisma.ProjectCreateInput` pour le type attendu par `create`
- `import 'server-only'` protège l'import côté client

---

## Données de développement

### Description

`prisma/seed.ts` remplit une base neuve de données fictives. Un dump ne sert qu'à sauvegarder une base locale. Il exclut le schéma `auth`, dont les sessions et comptes OAuth n'ont de sens que sur l'instance qui les a émis.

### Exemple

```bash
just db-reset                                  # drop, recreate, migrate, sans données
just db-seed                                   # données fictives, refuse une base qui porte déjà des projets
just db-dump                                   # dumps/portfolio_dev-<horodatage>.dump
just db-restore dumps/portfolio_dev-<...>.dump
```

```bash
# Ce que les recettes exécutent dans le conteneur
pg_dump -U "$POSTGRES_USER" -d portfolio_dev -Fc --data-only --exclude-schema=auth --exclude-table=public._prisma_migrations
pg_restore -U "$POSTGRES_USER" -d portfolio_dev --data-only --disable-triggers
```

### Points Importants

- `--data-only` des deux côtés : le schéma vient des migrations, jamais du dump, sans quoi une restauration réintroduirait un schéma périmé
- `--disable-triggers` à la restauration : les contraintes de clé étrangère rejetteraient les lignes insérées avant leur parent, l'ordre du dump ne suivant pas le graphe des relations
- `--exclude-schema=auth` : restaurer une session ou un compte OAuth d'une autre instance n'a aucun sens, le schéma `auth` se repeuple à la première connexion Google (compte, session), mais pas les clés d'API des agents, absentes du dump : elles se recréent depuis `/admin/cles-api`
- Restaurer sur une base vidée par `just db-reset` : `--data-only` n'efface rien, restaurer par-dessus des données existantes viole les contraintes d'unicité. `just db-restore` refuse une base qui porte des entreprises ou des projets, puis vide les tables que des migrations remplissent
- `dumps/` est ignoré par git : un dump peut porter des données réelles

---

# Commandes Clés

## Initialisation

### Description

Initialisation de Prisma dans un projet existant via `prisma init`. Crée `prisma/schema.prisma` et (en v7) `prisma.config.ts`. La v7.7.0 ajoute `prisma bootstrap` : commande interactive qui orchestre init + link + install deps + migrate + seed en une seule étape, avec templates par framework.

### Syntaxe

```bash
# Init standard pour PostgreSQL (portfolio)
pnpm exec prisma init --datasource-provider postgresql

# Init avec URL de connexion directe (skip .env)
pnpm exec prisma init \
  --datasource-provider postgresql \
  --url "postgresql://user:pass@localhost:5432/portfolio"

# Bootstrap complet Next.js via prisma bootstrap (v7.7.0+)
pnpm dlx prisma@latest bootstrap --template nextjs --yes

# Bootstrap non-interactif pour CI/CD
pnpm dlx prisma@latest bootstrap \
  --api-key "$PRISMA_API_KEY" \
  --database "db_abc123"
```

### Points Importants

- `prisma init` ne touche pas au `package.json` : il faut avoir déjà fait `pnpm add -D prisma` et `pnpm add @prisma/client @prisma/adapter-pg pg`
- `--datasource-provider postgresql` pour le portfolio (pas `prisma+postgres` qui cible le managed Prisma Postgres)
- `prisma bootstrap` (v7.7.0+) est plus complet : scaffolde depuis un template (`nextjs`, `express`, etc.) et orchestre toutes les étapes
- En v7, après `init`, il faut aussi créer `prisma.config.ts` à la racine (la datasource URL n'est plus dans le schema directement)
- Le générateur doit déclarer `output` explicite en v7 (client sort de `node_modules`)

---

## Migrations et génération

### Description

Les commandes principales pour générer le client, créer des migrations en dev, déployer en prod et explorer la base via Prisma Studio.

### Syntaxe

```bash
pnpm exec prisma generate              # génère le client TypeScript
pnpm exec prisma migrate dev -n add_projects  # crée + applique une migration en dev
pnpm exec prisma migrate deploy        # applique les migrations pending en prod
pnpm exec prisma db push               # sync schema sans migration (prototypage)
pnpm exec prisma studio                # GUI web pour explorer la base
```

### Points Importants

- En v7, `migrate dev` et `db push` ne lancent plus `generate` automatiquement
- Toujours appeler `prisma generate` après chaque modification du schema
- `migrate deploy` est idempotent, safe pour la CI/CD
- `db push` uniquement pour le prototypage, pas en prod
- Ajouter `"postinstall": "prisma generate"` dans `package.json` pour les déploiements

---

# Bonnes Pratiques

## ✅ Recommandations

- Utiliser le driver adapter `@prisma/adapter-pg` (obligatoire en v7)
- Charger `.env` via `@next/env` (`loadEnvConfig`) dans `prisma.config.ts` et les scripts standalone (`scripts/dev-login.ts`)
- Lire `DATABASE_URL` via `env.DATABASE_URL` depuis `@/env` (`@t3-oss/env-nextjs` + Zod) dans le code Next.js runtime (`src/lib/prisma.ts`)
- Pattern singleton `globalThis` pour éviter les instances multiples en dev
- Séparer `src/server/queries/` (lecture) et `src/server/actions/` (mutations).
- `import 'server-only'` dans les modules qui accèdent à Prisma
- Relancer `prisma generate` après chaque `migrate dev`

## ❌ Anti-Patterns

- Ne pas instancier `PrismaClient` dans un Client Component
- Ne pas importer `dotenv/config` dans `src/lib/prisma.ts` ou autre module runtime Next.js (redondant : Next.js charge `.env*` au boot, pattern `@/env` t3-env attendu)
- Ne pas utiliser le helper `env('DATABASE_URL')` de `prisma/config` (throw `PrismaConfigEnvError` au load, casse `prisma generate`, issue #28590). Utiliser `process.env.DATABASE_URL!` à la place
- Ne pas utiliser `db push` en production
- Ne pas exécuter `migrate dev` dans une CI/CD (utiliser `migrate deploy`)
- Ne pas compter sur l'ancien provider `prisma-client-js` (déprécié)

---

# 🔗 Ressources

## Documentation Officielle

- [Prisma : Documentation](https://www.prisma.io/docs/orm)
- [Prisma 7 Upgrade Guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7)
- [CRUD Reference](https://www.prisma.io/docs/orm/prisma-client/queries/crud)

## Ressources Complémentaires

- [Prisma + Next.js guide](https://www.prisma.io/docs/guides/frameworks/nextjs)
- [Prisma Config Reference](https://www.prisma.io/docs/orm/reference/prisma-config-reference)
