---
paths:
  - "next.config.ts"
  - "Dockerfile"
  - ".github/workflows/*.yml"
  - ".env*"
---

# Sentry : build, source maps et CSP

## À faire
- Appliquer `withSentryConfig` en **dernier**, donc en wrapper le plus externe : `withSentryConfig(withNextIntl(config), options)`. La doc l'impose pour que les source maps reflètent les transformations des autres plugins
- Passer `SENTRY_AUTH_TOKEN` au seul stage de build, via un secret BuildKit monté à la commande, jamais un `ARG` qui persiste dans une couche d'image. Il est saisi dans l'onglet Environment Dokploy et monté par `secrets:` de `compose.yaml` (`build.secrets`). Le job `sentry-release` de `release-please.yml` lit le secret GitHub du même nom. Sans token en local, l'upload est sauté
- Garder le host d'ingestion dans `connect-src` de la CSP (`next.config.ts`) : sans lui, rien ne remonte du navigateur et le silence ressemble à une absence d'erreurs
- Lire le host d'ingestion dans Project Settings puis SDK Setup puis Client Keys : il contient l'identifiant d'organisation et n'est pas devinable

## À éviter
- Passer `SENTRY_AUTH_TOKEN` au container (`environment:` ou `env_file` de `compose.yaml`) : c'est un secret de build, pas de runtime
- Committer `.env.sentry-build-plugin`, généré par le wizard et porteur du token
- Désactiver `sourcemaps.deleteSourcemapsAfterUpload` : des source maps servies publiquement exposent le code source
- Confondre `connect-src` et `report-uri` : le premier autorise l'envoi des events, le second fait de Sentry un collecteur de violations CSP. Deux mécanismes indépendants, le second est optionnel
- Laisser `silent` à sa valeur par défaut en local : le build devient verbeux sans bénéfice, préférer `silent: !process.env.CI`

## Gotchas
- Le build de production est en **Turbopack** depuis le retrait de l'opt-out `--webpack` (3 septembre 2026, voir `docs/VERSIONS.md` § Prisma ORM). Conséquence pour Sentry : en Turbopack l'upload des source maps est **toujours post-build**, via le hook Next `runAfterProductionCompile`. L'option `useRunAfterProductionCompileHook` de `withSentryConfig` vaut `true` par défaut sous Turbopack : rien à poser. Les options `webpack.*` n'ont aucun effet dans ce mode
- Le host d'ingestion d'une organisation européenne (Francfort) porte le segment de région **`de`**, pas `eu` : le lire dans le DSN ou par `sentry org view <org> --json`, champ `links.regionUrl`

## Exemples
```typescript
// ✅ Sentry en wrapper le plus externe
export default withSentryConfig(
  withNextIntl(nextConfig),
  { org, project, authToken: process.env.SENTRY_AUTH_TOKEN, silent: !process.env.CI },
)

// ❌ Sentry à l'intérieur : les source maps ne reflètent pas les transformations suivantes
export default withNextIntl(withSentryConfig(nextConfig, { ... }))
```

```dockerfile
# ✅ Le token vit dans le stage de build, pas dans l'image
RUN --mount=type=secret,id=sentry_auth_token \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token)" pnpm build

# ❌ ARG : la valeur reste inspectable dans l'historique de l'image
ARG SENTRY_AUTH_TOKEN
```
