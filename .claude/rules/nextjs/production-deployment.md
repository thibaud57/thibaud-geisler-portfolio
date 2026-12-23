---
paths:
  - "Dockerfile"
  - "next.config.ts"
  - "src/instrumentation.ts"
  - "src/app/api/health/route.ts"
---

# Next.js : production et déploiement

## À faire
- Activer `output: 'standalone'` dans `next.config.ts` pour un bundle Node.js minimal
- Copier manuellement `.next/static` et `public/` dans le stage `runner` du Dockerfile (non inclus dans standalone)
- Lancer le serveur avec `node server.js` en mode standalone (pas `next start`)
- Définir `HOSTNAME="0.0.0.0"` dans le container Docker pour écouter sur toutes les interfaces
- Exposer `GET /api/health` exécuté à chaque requête par `await connection()`, avec `Cache-Control: no-cache, no-store, must-revalidate`, exclu du matcher du proxy. Sans lecture runtime, `cacheComponents` le prérend au build (`○` au rapport) et le health check renvoie un fichier figé
- Analyser le bundle par **`next analyze`** (ou `next build --analyze`), branché sur le module graph de Turbopack : `@next/bundle-analyzer` ne sert qu'un build Webpack
- Fournir les secrets par les variables Dokploy

## À éviter
- Cacher la réponse de `/api/health` : un cache qui garde un 200 enverrait du trafic vers une instance morte

## Gotchas
- Next 16 : Turbopack est le bundler **par défaut en dev ET build**, y compris dans le Dockerfile. L'opt-out `next build --webpack` ne se pose pas sans erreur reproduite : dev et prod cesseraient d'utiliser le même bundler
- Le build Docker tourne sur le VPS (Dokploy) sans aucune base : le rendu public ne lit rien au build (ADR-022). Il n'a lieu qu'à la release, un changement du `Dockerfile` ou du bloc `build:` de `compose.yaml` se valide donc par `just docker-up` (profile `validation`). L'issue Prisma #29025 (hash mismatch) impose la même version Prisma et la même image Node entre build et runtime
- Logging : `pino/logger.md`. Instrumentation : `sentry/instrumentation.md`. `sharp` sur Alpine : `nextjs/images.md`. En-tête `X-Forwarded-Host` des Server Actions : `nextjs/server-actions-security.md`

## Exemples
```typescript
// ✅ /api/health : connection() le sort du prerender, Cache-Control no-cache
export async function GET() {
  await connection()
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' } })
}

// ❌ export const dynamic = 'force-dynamic' : incompatible avec cacheComponents, throw au build
```
