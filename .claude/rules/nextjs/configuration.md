---
paths:
  - "next.config.ts"
  - "src/env.ts"
  - "tsconfig.json"
---

# Next.js : configuration et next.config.ts

## À faire
- Valider les variables d'environnement avec `@t3-oss/env-nextjs` + Zod dans `src/env.ts`, en séparant `server` (runtime) et `client` (inliné au build)
- Préfixer `NEXT_PUBLIC_*` toute variable exposée au bundle client : elle est inlinée au build, un changement exige un rebuild
- Faire suivre toute variable ajoutée à `src/env.ts` jusqu'au container : `environment:` de `compose.yaml` (aucun `env_file`), ou `build.args` puis `ARG` et `ENV` du `Dockerfile` pour une `NEXT_PUBLIC_*`, et sa ligne dans `PRODUCTION.md` § Variables d'Environnement. Requise et absente du container : 500 à chaque requête
- Activer `poweredByHeader: false` pour retirer l'en-tête `X-Powered-By: Next.js`
- Garder `serverExternalPackages: ['pino', 'pino-pretty', 'thread-stream']` (détail : `pino/logger.md`)
- Activer `cacheComponents: true` et `partialPrefetching: true` (ce qu'ils remplacent et leurs contraintes : `nextjs/rendering-caching.md`)
- Poser `compress: false` derrière un reverse proxy qui compresse déjà : Traefik sert le brotli et ne recompresse pas une réponse qui porte un `Content-Encoding`
- Configurer `tsconfig.json` : `moduleResolution: "bundler"` (Turbopack + Prisma 7), `paths: { "@/*": ["./src/*"] }`, `plugins: [{ "name": "next" }]`, `types` explicites
- Activer `typedRoutes: true` au top-level (plus dans `experimental`) pour typer `<Link href>`, `router.push()`, `redirect()`
- Ignorer `next-env.d.ts` dans Git et le garder dans l'`include` de `tsconfig.json`, sans jamais l'éditer à la main : `next dev`, `next build` et `next typegen` le régénèrent

## À éviter
- `serverRuntimeConfig` / `publicRuntimeConfig` : supprimés en Next 16, passer par `process.env`
- `baseUrl` dans `tsconfig.json` : TypeScript 7 le refuse. Exprimer les `paths` depuis la racine du projet
- Committer un fichier d'environnement de production : les secrets vivent dans Dokploy
- Passer une variable serveur (sans `NEXT_PUBLIC_`) en prop à un Client Component

## Gotchas
- Next 16 : `serverComponentsExternalPackages` renommé `serverExternalPackages`, l'ancien nom provoque un warning
- Next 16 : `next lint` supprimé (ESLint s'appelle par les scripts de `package.json`), AMP retiré, `legacyBehavior` sur `<Link>` supprimé
- **`next build` lance le `tsc` local** depuis Next 16.3 (`experimental.useTypeScriptCli`, actif par défaut) : tout le projet du `tsconfig.json` est vérifié au build, tests compris. C'est aussi ce qui rendra le build compatible avec TypeScript 7
- `.env.local` n'est pas chargé en `NODE_ENV=test` (reproductibilité des tests en CI)
- Déclaration des schémas Zod passés à `createEnv` (`server` / `client`) : voir `zod/schemas.md`

## Exemples
```typescript
// ✅ next.config.ts typé
const nextConfig: NextConfig = {
  cacheComponents: true,
  serverExternalPackages: ['pino', 'pino-pretty', 'thread-stream'],
  poweredByHeader: false,
  typedRoutes: true,
}

// ❌ options supprimées en Next 16
const nextConfig = { serverRuntimeConfig: { ... }, experimental: { ppr: true } }
```

```typescript
// ✅ env.ts : server et client séparés, validation contournable au build
export const env = createEnv({
  server: { DATABASE_URL: z.url() },
  client: { NEXT_PUBLIC_SITE_URL: z.url() },
  runtimeEnv: { DATABASE_URL: process.env["DATABASE_URL"], NEXT_PUBLIC_SITE_URL: process.env["NEXT_PUBLIC_SITE_URL"] },
  emptyStringAsUndefined: true,
  skipValidation: !!process.env["SKIP_ENV_VALIDATION"],
})
```
