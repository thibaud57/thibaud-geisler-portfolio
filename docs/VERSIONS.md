---
title: "VERSIONS : Thibaud Geisler Portfolio"
description: "Versions de la stack Next.js + Prisma + PostgreSQL du portfolio, contraintes croisées, montées bloquées et technologies post-MVP étudiées."
date: "2026-12-25"
keywords: ["versions", "dependencies", "compatibility", "nextjs", "prisma", "postgresql"]
scope: ["docs", "config"]
technologies: ["Node.js", "pnpm", "TypeScript", "Next.js", "React", "Tailwind CSS", "shadcn/ui", "cn", "@shadcn/react", "dnd-kit", "@date-fns/tz", "motion", "next-intl", "@icons-pack/react-simple-icons", "country-flag-icons", "Zod", "nodemailer", "Pino", "@next/env", "@t3-oss/env-nextjs", "server-only", "react-calendly", "c15t", "react-markdown", "remark-gfm", "remend", "marked", "Sentry", "@aws-sdk/client-s3", "Better Auth", "@better-auth/api-key", "MCP TypeScript SDK", "@hey-api/openapi-ts", "eventsource-parser", "agent-os", "sharp", "@react-pdf/renderer", "@cantoo/pdf-lib", "decode-ico", "Tiptap", "tippy.js", "recharts", "Vitest", "@vitejs/plugin-react", "PostgreSQL", "Prisma", "GitHub Actions"]
---

> **Source** : `pnpm-lock.yaml` (ce qui est résolu, pas les plages de `package.json`), images, actions et outils du `Dockerfile`, des compose, des workflows et du `Justfile`, relevé le **2026-12-25** (contrat d'agent-os excepté, non revérifié). Montée : runtime sur une LTS uniquement, jamais Prisma et Next.js dans la même PR. Plateforme d'hébergement : [PRODUCTION.md](PRODUCTION.md) § Mises à jour > Plateforme d'hébergement.

# Vue d'ensemble

## Runtime & Tooling

| Technologie | Version | Note |
|---|---|---|
| Node.js | `26.14.0` | LTS (§ Node.js) |
| pnpm | `12.15.0` | § pnpm |
| TypeScript | `6.0.3` | TS 7 écarté (§ Montées Bloquées) |
| ESLint | `10.16.0` | Avec `typescript-eslint` `8.74.0` (§ Contraintes croisées) |
| Prettier | `3.10.2` | Avec `eslint-config-prettier` `10.1.9` et `prettier-plugin-tailwindcss` `0.8.1` |
| just | `1.58.0` | Plancher (`set minimum-version`), lu aussi par la CI. Monté à la main |
| tsx | `4.23.15` | |
| @hey-api/openapi-ts | `0.99.0` | Exact : en 0.x les breaking changes tombent en mineure ([fiche](knowledges/hey-api-openapi-ts.md)) |
| @types/node | `26.6.11` | Même majeure que le runtime |

## Framework & UI

| Technologie | Version | Note |
|---|---|---|
| Next.js | `16.5.0` | Plancher de sécurité `16.4.5` (§ Next.js) |
| React | `19.3.1` | Avec `react-dom` à la même version. `@types/react` `19.3.3`, `@types/react-dom` `19.3.0` |
| Tailwind CSS | `4.3.5` | Avec `@tailwindcss/typography` `0.5.20` et `tw-animate-css` `1.4.0` (`tailwindcss-animate` est incompatible v4) |
| shadcn/ui (CLI) | `shadcn@4.24.0` | Sert aussi Magic UI, Aceternity UI et ReUI, sans semver (§ shadcn/ui) |
| cn | `0.5.2` | Pré-1.0 |
| @shadcn/react | `0.3.1` | § @shadcn/react |
| dnd-kit (`core`, `sortable`, `utilities`) | `6.3.1`, `10.0.0`, `3.2.2` | Seul le `Kanban` ReUI les importe : ne pas les monter sans lui. `sortable` exige `core` `^6.3.0` |
| @date-fns/tz | `1.5.0` | Avec `date-fns` `4.4.0`, pour l'`EventCalendar` ReUI |
| motion | `14.14.0` | Aceternity UI exige la v12+ |
| next-intl | `4.16.3` | `localeDetection: false` coupe la détection par `accept-language` et par cookie, `localeCookie: false` seulement le cookie. `use cache` : § Contraintes croisées |
| @icons-pack/react-simple-icons | `13.16.0` | Un export peut disparaître à une majeure : `just typecheck` l'attrape |
| country-flag-icons | `1.6.20` | Pas de type public : `satisfies Record<Locale, typeof FR>` |
| lucide-react | `1.87.0` | Icônes de devise (`*Euro`, `*Dollar`) dépréciées sans remplaçant, le lint casse : `ReceiptText` et `Handshake` à la place |
| radix-ui | `1.8.1` | |
| class-variance-authority | `0.7.1` | |
| cmdk | `1.1.1` | |
| react-day-picker | `10.0.2` | |
| sonner | `2.0.8` | |
| recharts | `3.11.3` | Avec `react-is` `19.3.1` (§ Contraintes croisées) |

## Librairies applicatives

| Technologie | Version | Note |
|---|---|---|
| Zod | `4.6.7` | |
| nodemailer | `10.6.3` | Planchers de version (§ nodemailer) |
| Pino | `10.4.0` | Avec `pino-pretty` `13.2.0` et `thread-stream` `4.2.1` en dépendance directe : Pino ne le résout pas toujours seul sous pnpm strict |
| @next/env | `16.5.0` | Même version exacte que `next` |
| @t3-oss/env-nextjs | `0.13.11` | `0.x` : relire le changelog même en mineure |
| server-only | `0.0.1` | Figé depuis 2022, normal |
| react-calendly | `4.4.0` | |
| c15t | `3.3.0` | § c15t |
| react-markdown | `10.1.0` | Avec `remark-gfm` `4.0.1` (§ react-markdown) |
| remend | `1.5.1` | § remend |
| marked | `17.0.6` | Version que `@tiptap/markdown` épingle (§ Montées Bloquées) |
| pg | `8.23.1` | Avec `@types/pg` `8.23.1` |
| Sentry (`@sentry/nextjs`) | `11.23.0` | § Sentry |
| @aws-sdk/client-s3 | `3.1184.0` | R2 rejette le checksum par défaut du SDK : `requestChecksumCalculation: 'WHEN_REQUIRED'` ([fiche](knowledges/cloudflare-r2.md)) |
| Better Auth | `1.7.29` | Exact (§ Contraintes croisées) |
| @better-auth/api-key | `1.7.29` | § Contraintes croisées |
| MCP TypeScript SDK (`@modelcontextprotocol/server`) | `2.4.0` | Avec `@modelcontextprotocol/client` `2.4.0`, à monter ensemble. Ligne v1 écartée : régression du mode sans état ([typescript-sdk #1994](https://github.com/modelcontextprotocol/typescript-sdk/issues/1994)) |
| eventsource-parser | `4.1.3` | ESM seul, Node >= 22.12 |
| agent-os (contrat OpenAPI) | `1.5.0` | `src/server/agent-os/openapi.json`, identique à l'OpenAPI de la release v1.5.0 (son `info.version` reste `0.1.0` : la release ne se lit qu'ici). Rafraîchir par `just agent-os-contract` |
| sharp | `0.35.6` | Aligné sur Next.js (§ Contraintes croisées) |
| @react-pdf/renderer | `4.9.2` | Peer `react` jusqu'à `^19.0.0`. Dans les `serverExternalPackages` par défaut de Next : rien à redéclarer |
| @cantoo/pdf-lib | `2.11.1` | Sans peer `react`, bundlé par Next (absent des `serverExternalPackages`) |
| decode-ico | `0.4.1` | Dernière publication en 2022 : sur alerte de sécurité sans correctif, le remplacer par un parseur maison (entrées PNG et DIB 32 bits) |
| Tiptap (15 paquets `@tiptap/*`) | `3.35.1` | § Tiptap |
| tippy.js | `6.3.7` | Importé par le menu `/` copié (`slash-command/suggestion.tsx`), pas par Tiptap 3 : reste tant que ce fichier l'importe |

## Tests

| Technologie | Version | Note |
|---|---|---|
| Vitest | `5.1.2` | § Vitest |
| @vitejs/plugin-react | `6.3.1` | Plugin documenté par Next 16 pour Vitest. Peer `vite ^8.0.0` |
| playwright-core | `1.65.2` | Scénarios `/verify` seulement, sans téléchargement de navigateur |

## Base de données

| Technologie | Version | Note |
|---|---|---|
| PostgreSQL | `18.6` | § PostgreSQL |
| Prisma ORM | `7.10.1` | § Prisma ORM |

## CI / CD

| Technologie | Version | Note |
|---|---|---|
| GitHub Actions (runner) | `ubuntu-24.04` | Épinglé : `ubuntu-latest` peut basculer. Runner monté à la main, actions (SHA et commentaire) par Dependabot |
| actionlint | `1.7.12` | Monté à la main, dans `ci.yml` |
| zizmor | `1.32.0` | Monté à la main, en tête du `Justfile` |

# Détails par Technologie

## Runtime & Tooling

### Node.js

**Pourquoi cette version** : ligne LTS uniquement. La 26 (« Lithium ») est en Active LTS jusqu'au 2027-10-20 ([schedule.json](https://github.com/nodejs/Release/blob/main/schedule.json)).

**Pour monter** : `devEngines.runtime` (poste et CI) et le tag `node:<version>-alpine` du `Dockerfile` portent la même version, montés ensemble. Dependabot monte l'image mais pas `devEngines.runtime` (dependabot-core#13722).

### pnpm

**Pourquoi cette version** : `devEngines.packageManager` fixe la version exacte (`onFail: download`). Le `Dockerfile` installe `pnpm@12`, qui télécharge cette version. Pas de Corepack, retiré de Node depuis la 25.

**Breaking changes** :
- `allowBuilds` n'est pris en compte que dans `pnpm-workspace.yaml` (constat projet : sans effet dans `package.json`), un paquet par entrée, sans glob ([pnpm#11171](https://github.com/pnpm/pnpm/issues/11171)). Depuis la 11 (`strictDepBuilds`), une dépendance à scripts de build absente de la liste fait échouer l'install.
- Lockfile à deux documents : `--frozen-lockfile` échoue (`ERR_PNPM_FROZEN_LOCKFILE_WITH_OUTDATED_LOCKFILE`) sans le premier, `packageManagerDependencies`.
- Une clé inconnue de `pnpm-workspace.yaml` fait échouer la commande (`ERR_PNPM_UNRECOGNIZED_WORKSPACE_SETTINGS`) quand le pnpm courant satisfait la version épinglée, sinon un warning.
- `--frozen-lockfile false` n'existe plus : `--no-frozen-lockfile`.

**Pour monter** :
- Changer `devEngines.packageManager`, `pnpm install`, committer le lockfile régénéré. À une majeure, monter aussi le `pnpm@12` du `Dockerfile`.
- Une version plus jeune que `minimumReleaseAge` fait échouer l'install figée ([fiche](knowledges/pnpm.md)).
- Le stage `deploy-prisma` du `Dockerfile` logue « Shared workspace lockfile detected but configuration forces legacy deploy implementation » : attendu, `--legacy` est voulu.

### TypeScript

**Breaking changes** (v5 → v6) :
- Les `@types/*` ne sont plus auto-découverts : `types` se déclare dans `tsconfig.json`.
- `dom.iterable` est intégré à `dom` : `lib` ne le liste pas.

## Framework & UI

### Next.js

**Pourquoi cette version** : plancher `16.4.5`, ne jamais redescendre. Sept advisories modérés, dont quatre sur `use cache` et Cache Components, activés ici. Il inclut le correctif de la RCE d'`ImageResponse` (CVE-2026-94545, corrigée en 16.3.6).

**Breaking changes** (v15 → v16) :
- `middleware.ts` devient `proxy.ts` (export `proxy` ou `default`), runtime `nodejs` seulement.
- Turbopack par défaut pour `next dev` et `next build` (§ Prisma ORM).
- 16.3 : `export const runtime` interdit avec `cacheComponents: true` (constat projet : le build rejette ce segment config, non documenté upstream).
- 16.3 : `next build` lance le `tsc` local (`experimental.useTypeScriptCli`) : tout le projet du `tsconfig.json` est vérifié au build, tests compris.
- 16.4 : strict route matching par défaut, une URL qui ne forme pas un arbre de routes complet est rejetée (échappatoire temporaire `deprecated.looseRouteMatching: true`).

**Pour monter** : `next`, `@next/env` et `eslint-config-next` ensemble, à la même version exacte, avec `sharp` aligné (§ Contraintes croisées).

### shadcn/ui

**Pourquoi cette version** : les paquets npm `shadcn-ui`, `aceternity-ui` et `magicui-cli` sont dépréciés ou abandonnés. Tout passe par le CLI `shadcn` (`@aceternity/<component>` pour Aceternity UI).

**Pour monter** (relire chaque fichier livré, puis `just typecheck` et `just lint`) :
- Magic UI : le CLI au-delà de 2.8.0 peut générer des imports sans alias `@/`.
- `add chart` épingle un `recharts` plus ancien que le dernier stable (3.8.0 relevé le 2026-12-16) et laisse pnpm résoudre son peer `react-is` en 16 ou 17 ([React 19](https://ui.shadcn.com/docs/react-19)) : remonter `recharts` et déclarer `react-is` (§ Contraintes croisées). Le fichier livré échoue au lint du projet (payloads en `any`, `verticalAlign` déprécié depuis Recharts 3.10) : corriger dans le fichier.
- Chat (`message`, `bubble`, `message-scroller`, `marker`, `questionnaire`, `trace`, `item`) : `add` propose d'écraser `button` et `separator`, refuser. Réglage à l'échelle admin : [DESIGN.md](DESIGN.md) § Composants > Conversation.

### @shadcn/react

**Pourquoi cette version** : primitives de `message-scroller` et `questionnaire`. Pré-1.0 : version exacte, changelog à relire à chaque montée.

**Breaking changes** : bug amont shadcn-ui/ui#12596, `Questionnaire.Input` reboucle. Contourné dans `questionnaire.tsx`, à retirer quand une release contient la PR #12299.

**Pour monter** : sous Windows, l'installation par `shadcn add` échoue : faire `pnpm add -E @shadcn/react` avant.

## Librairies applicatives

### nodemailer

**Pourquoi cette version** : planchers `>= 8.0.5` (injection CRLF, [GHSA-vvjj-xcjg-gr5g](https://github.com/advisories/GHSA-vvjj-xcjg-gr5g)) et `>= 10.0.11` (les 10.0.0 à 10.0.10 cassaient l'entrée CommonJS). Types embarqués depuis la 10 : ne pas réinstaller `@types/nodemailer`.

### c15t

**Pourquoi cette version** : le paquet est `c15t`, `@c15t/nextjs` n'exportant pas le transport `local()` dont le provider a besoin ([fiche](knowledges/c15t.md)).

**Breaking changes** (v2 → v3) :
- `mode: 'offline'` devient `local({ policyRules })`. `offline()` est déprécié (le lint casse) et retiré en v4.
- `options.theme` ne génère plus de CSS : les tokens sont rendus par `ConsentTheme` côté serveur.
- Les classes se doublent (spécificité 0,2,0) : un slot de layout demande le suffixe `!`.

**Pour monter** :
- `@c15t/translations` `3.2.2` : version exacte que les paquets tirés par `c15t` déclarent, versionnée à part, à monter avec eux.
- Comparer bannière et modale au rendu de référence de la [fiche](knowledges/c15t.md).
- La v4 rendra `acknowledgeNoRecords: true` obligatoire, que `src/app/providers.tsx` ne pose pas : décider avant elle si `local()`, sans preuve serveur du consentement, reste (l'option seule ne change que le `console.warn` du mode développement).

### react-markdown

**Pour monter** :
- `defaultUrlTransform` neutralise `javascript:` et le HTML brut est désactivé : ni `urlTransform` ni `rehype-raw` sans revalider.
- `remark-gfm` se monte avec lui. Sans lui, un tableau se rend en texte brut.

### remend

**Pourquoi cette version** : répare le markdown incomplet en streaming avant `<ReactMarkdown>` ([ADR-027](adrs/027-composants-chat.md)), avec `linkMode: "text-only"` : le défaut écrit un href que l'`urlTransform` vide.

**Breaking changes** : ne répare ni un marqueur en début d'item (`- **`) ni une fence non fermée.

### Sentry

**Breaking changes** (v10 → v11) :
- `sendDefaultPii` devient `dataCollection` et le défaut s'inverse : absent, le SDK collecte tout. `SENTRY_DATA_COLLECTION` (`src/lib/sentry-scrub.ts`) se passe à chaque `Sentry.init`.
- `enableLogs` et `enableMetrics` supprimés : logs et métriques s'activent dès qu'une API ou une intégration (`pinoIntegration`) est utilisée.
- Bug ouvert : spans des Server Actions absents sous Turbopack (constat en 11.1.0 sur l'image de production, capture d'erreur et tracing des routes et queries inaffectés). Cause : [fiche](knowledges/sentry.md) § Bundler et incidents connus.

**Pour monter** : revalider ce bug et suivre les contrôles de montée de `.claude/rules/sentry/`.

### Tiptap

**Pourquoi cette version** : éditeur « Pages CMS Editor » copié par le CLI shadcn sous `src/components/ui/editor/`, registre sans version : le code copié est maintenu par le projet ([ADR-024](adrs/024-editeur-markdown-admin.md)).

**Breaking changes** :
- `@tiptap/markdown` est une « early release » : commentaires non supportés, cellules de tableau limitées à un nœud enfant.
- Tiptap relit puis réécrit le markdown : la première modification d'un contenu existant peut en changer la forme sans changer le rendu.
- Montage côté client avec `immediatelyRender: false` (erreurs d'hydratation sinon).

**Pour monter** : les 15 paquets ensemble (`@tiptap/react` exige `core` et `pm`), puis relire `src/components/ui/editor/`, lancer `just typecheck` et `just lint`, enregistrer un champ markdown existant.

## Tests

### Vitest

**Breaking changes** (v4 → v5) :
- `clearMocks: true` par défaut, `vi.mock` hors top-level lève.
- `vite` devient une peer obligatoire (>= 6.4, résolue en `8.4.1`).

**Pour monter** : `@vitest/coverage-v8` a pour peer la version exacte de `vitest`, montés ensemble. `@testing-library/jest-dom` `8.0.0` a pour peer `vitest >=5 <6`. Environnement DOM : `jsdom` `31.0.1`.

## Base de données

### PostgreSQL

**Breaking changes** (v17 → v18) : l'image déclare `VOLUME /var/lib/postgresql` et un `PGDATA` versionné (`/var/lib/postgresql/18/docker`) : monter le volume sur `/var/lib/postgresql`, pas `/var/lib/postgresql/data`.

**Pour monter** : le service container de `ci.yml` est épinglé au patch, le Postgres de dev (`compose.override.yaml`) à la ligne (`postgres:18-alpine`), tous deux à la main. L'image de production est déclarée dans Dokploy ([PRODUCTION.md](PRODUCTION.md) § Composants applicatifs).

### Prisma ORM

**Breaking changes** (v6 → v7) :
- ESM-only, provider `prisma-client` avec `output` obligatoire, driver adapter `@prisma/adapter-pg`, `prisma.config.ts` (pas de `url` dans `schema.prisma`).
- `.env` n'est plus chargé (§ Contraintes croisées).
- `migrate dev` ne lance plus `generate` ni le seed (`just db-seed`).
- `@prisma/adapter-pg` reprend les défauts de `pg`, sans timeout de connexion : posé dans `src/lib/prisma.ts`.
- Build séparé du déploiement (prisma#29025) : hash mismatch possible si `prisma generate` est rejoué sur une autre base Node (contournement `transpilePackages: ['@prisma/client', '@prisma/adapter-pg', 'pg']`). À revoir si `.dockerignore` change ou si le build est de nouveau séparé du déploiement.

**Pour monter** : revalider le build d'image à chaque montée de Prisma ou de Next. Une erreur sur le module WASM `query_compiler_fast_bg.postgresql.mjs` imposait `next build --webpack` : non reproduite, aucune issue upstream, le flag reste le repli. Dernier relevé d'une image construite et migrée : Next 16.4.0, le 2026-10-09.

# Contraintes croisées

| Entre | Contrainte | Conduite à tenir |
|---|---|---|
| Next.js et next-intl | `getTranslations()` sous `use cache` est incompatible avec Next 16.0 à 16.2 ([next-intl#1493](https://github.com/amannn/next-intl/issues/1493)), résolu par les root params par défaut de la 16.3. Aucune peer ne l'impose | Next.js >= 16.3 |
| Next.js et sharp | Next tire `sharp` en dépendance optionnelle | Même version exacte, pour une seule copie des binaires natifs : aligner à chaque montée de Next |
| Prisma ORM et @next/env | Prisma 7 ne charge plus `.env` : la CLI tourne sans `DATABASE_URL` (erreur P1010) | `loadEnvConfig` en tête de `prisma.config.ts` et dans `vitest.env-loader.ts`, avant tout import qui lit `process.env` |
| recharts et React | Sans déclaration directe, pnpm résout le peer `react-is` dans une version d'avant React 19 | `react-is` en dépendance directe, à la version de React |
| Better Auth et @better-auth/api-key | Peers `better-auth ^1.7.29` et `better-call ~1.4.5` | Même version exacte, montés ensemble |
| MCP TypeScript SDK et Zod | `zod ^4.2.0` requis : un schéma Zod 3 lève à la conversion JSON Schema | Ne pas descendre sous Zod 4.2 |
| ESLint et eslint-config-next | `eslint-plugin-react`, `-import` et `-jsx-a11y` déclarent ESLint <= 9. `eslint-config-next` les patche (depuis 16.4.0) | `pnpm peers check` les signale sans effet. Revérifier par un fichier sonde à chaque montée d'ESLint ou de Next |
| typescript-eslint et eslint-config-next | Deux copies (la directe exacte et celle que tire `eslint-config-next` en `^8.56.0`) cassent le chargement de la config (`Cannot redefine plugin "@typescript-eslint"`) | Après chaque montée, `pnpm update typescript-eslint --depth Infinity` : `pnpm why typescript-eslint` n'en montre qu'une |

# Montées Bloquées (état au 2026-12-11)

| Paquet | Actuel | Disponible | Blocage | Levée attendue |
|---|---|---|---|---|
| TypeScript | `6.0.3` | `7.0.2` | `typescript-eslint@8.74.0` (et la 8.75.0) déclare `peerDependencies.typescript: >=4.8.4 <6.1.0`. `tsc --noEmit` passe, `eslint` casse au chargement de la config. TS 7 refuse aussi `baseUrl`, que le projet ne pose pas | Un `typescript-eslint` stable supportant TS 7 (seules des alphas), puis retirer l'`ignore` de la majeure dans `dependabot.yml`. Piste : l'alias `typescript@npm:@typescript/typescript6` |
| Prisma | `7.10.1` | `8.0.0-rc.42` | Release candidate, publiée sur le dist-tag `latest` de `prisma` : `pnpm update --latest`, `pnpm add prisma` et `pnpm dlx prisma@latest` la tirent | Publication de la 8.0.0 stable |
| marked | `17.0.6` | `18.4.0` | `@tiptap/markdown@3.35.1` épingle `marked` `17.0.6` exactement : le lockfile garderait deux copies dans le bundle d'admin. La 18.0.0 coupe en outre les lignes vides finales de `token.raw`, que `splitBlocks` de `StreamingMarkdown.tsx` utilise | `@tiptap/markdown` accepte `marked` 18 |

# Post-MVP : technologies non installées

Recherche conservée pour ne pas la refaire, pas un état vérifié : aucun fichier versionné ne la contredit, versions à revalider à l'implémentation.

## pgvector

**Version étudiée** : `0.8.6` (relevée le 2026-09-03)

**Breaking changes** : plancher de sécurité `0.8.2` ([CVE-2026-3172](https://www.postgresql.org/about/news/pgvector-082-released-3245/), buffer overflow des builds HNSW parallèles, versions 0.6.0 à 0.8.1).

**Contraintes** : PostgreSQL 18 supporté depuis 0.8.1, image `pgvector/pgvector:pg18`. Support partiel dans Prisma 7 : `Unsupported("vector")`, migrations SQL manuelles (`CREATE EXTENSION IF NOT EXISTS vector`) et TypedSQL.

## Umami Analytics (self-hosted)

**Version étudiée** : `3.3.1` (relevée le 2026-09-03)

**Breaking changes** : plancher de sécurité `>= 3.0.2` (CVE-2025-66478). La [v3](https://umami.is/blog/umami-v3) supprime MySQL et MariaDB, la migration automatique depuis la v2 peut perdre des event data et les clients v2 de `/metrics/` reçoivent un 400.

**Contraintes** : PostgreSQL 18 non validé upstream (issue #3888 fermée `not_planned`, le compose officiel utilise PG 15) : à valider en staging, sur une base dédiée séparée de celle du portfolio.
