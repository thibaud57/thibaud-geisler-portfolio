# syntax=docker/dockerfile:1.7

# =============================================================================
# Base — Node alpine (tag = devEngines.runtime) + pnpm 12 par npm : devEngines de package.json impose ensuite la
# version exacte de pnpm (onFail: download). Pas de Corepack, retiré de Node à partir de la 25.
# Pas de libc6-compat : sharp et les moteurs Prisma publient des binaires musl.
# =============================================================================
FROM node:26.13.0-alpine AS base
WORKDIR /app
RUN npm install -g pnpm@12


# =============================================================================
# Stage: deps — Install full (deps + devDeps) + génération client Prisma et types agent-os
# Cache mount sur le store pnpm : profite aux builds locaux. Le runner GHA du job deploy repart
# à froid, seul son cache de couches (`cache-from: type=gha`) évite de réinstaller.
# =============================================================================
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# Le postinstall génère aussi les types et schémas Zod du contrat agent-os (src/generated/agent-os).
COPY openapi-ts.config.ts ./
COPY src/server/agent-os/openapi.json ./src/server/agent-os/openapi.json
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile


# =============================================================================
# Stage: builder — Build Next.js (standalone)
# =============================================================================
FROM base AS builder

# --- Env de build ----------------------------------------------------------
# Vars server runtime (SMTP_*, MAIL_TO, IP_HASH_SALT) injectées par Dokploy
# au runtime, absentes au build → bypass validation t3-env.
ENV SKIP_ENV_VALIDATION=true

# NEXT_PUBLIC_* inlinées dans le bundle JS au build (sans ARG → undefined dans
# sitemap/canonicals/OG). Propagées via le workflow GitHub Actions au build CI.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_CALENDLY_URL_FR
ARG NEXT_PUBLIC_CALENDLY_URL_EN
ARG NEXT_PUBLIC_SENTRY_DSN
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_CALENDLY_URL_FR=$NEXT_PUBLIC_CALENDLY_URL_FR
ENV NEXT_PUBLIC_CALENDLY_URL_EN=$NEXT_PUBLIC_CALENDLY_URL_EN
ENV NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN

# --- Sources + node_modules ------------------------------------------------
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Prisma 7 et openapi-ts génèrent dans src/generated/ (gitignored), non ramené par `COPY . .`.
COPY --from=deps /app/src/generated ./src/generated

# --- Build Next.js ---------------------------------------------------------
# Turbopack (défaut Next 16). L'opt-out `--webpack` posé pour l'issue WASM
# Prisma 7 (query_compiler_fast_bg.postgresql.mjs) a été retiré. Build et runtime se
# revérifient à chaque montée de Next ou de Prisma (dernier relevé : docs/VERSIONS.md § Prisma ORM).
RUN --mount=type=secret,id=sentry_auth_token \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null || true)" \
    pnpm exec next build


# =============================================================================
# Stage: deploy-prisma — Extraction des deps runtime en node_modules flat
# `pnpm deploy --legacy --prod` produit un node_modules sans symlinks .pnpm,
# requis pour que le runner standalone puisse lancer `prisma migrate deploy` au startup.
# =============================================================================
FROM base AS deploy-prisma
COPY --from=deps /app/node_modules ./node_modules
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
# `pnpm deploy` rejoue le postinstall du projet : sans config ni contrat, openapi-ts plante (importFileExtension) et casse le stage.
COPY openapi-ts.config.ts ./
COPY src/server/agent-os/openapi.json ./src/server/agent-os/openapi.json
RUN pnpm deploy --legacy --prod --filter=. /prod


# =============================================================================
# Stage: runner — Image finale, user non-root, Next standalone + Prisma
# =============================================================================
FROM base AS runner

# --- Env runtime -----------------------------------------------------------
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

# --- User non-root ---------------------------------------------------------
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# npm n'est jamais exécuté au runtime (la CMD lance node) : le retirer sort ses dépendances des alertes Trivy.
RUN rm -r /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

# --- Artifacts Next.js standalone ------------------------------------------
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# --- Artifacts Prisma (client + adapter en deps prod, schema, migrations) ---
COPY --from=deploy-prisma --chown=nextjs:nodejs /prod/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/prisma.config.ts ./

# --- Run -------------------------------------------------------------------
USER nextjs
EXPOSE 3000
# `exec` : sans lui, sh reste le parent de Node et ne lui relaie pas le SIGTERM de `docker stop`.
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && exec node server.js"]
