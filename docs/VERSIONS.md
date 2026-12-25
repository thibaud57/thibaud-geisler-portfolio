---
title: "VERSIONS : Thibaud Geisler Portfolio"
description: "Matrice de compatibilité, versions recommandées et configuration pour la stack Next.js + Prisma + PostgreSQL du portfolio (MVP + post-MVP)."
date: "2026-12-16"
keywords: ["versions", "dependencies", "compatibility", "setup", "nextjs", "prisma", "postgresql", "docker", "dokploy"]
scope: ["docs", "config", "setup"]
technologies: ["Node.js", "pnpm", "TypeScript", "Next.js", "React", "Tailwind CSS", "shadcn/ui", "cn", "@shadcn/react", "dnd-kit", "@date-fns/tz", "motion", "next-intl", "@icons-pack/react-simple-icons", "country-flag-icons", "Zod", "nodemailer", "Pino", "@next/env", "@t3-oss/env-nextjs", "server-only", "react-calendly", "c15t", "react-markdown", "remark-gfm", "remend", "marked", "Sentry", "@aws-sdk/client-s3", "Better Auth", "@better-auth/api-key", "MCP TypeScript SDK", "@hey-api/openapi-ts", "eventsource-parser", "agent-os", "sharp", "@react-pdf/renderer", "@cantoo/pdf-lib", "decode-ico", "Tiptap", "tippy.js", "recharts", "Vitest", "@vitejs/plugin-react", "PostgreSQL", "Prisma", "GitHub Actions"]
---

> **Périmètre : ce que le dépôt déclare.** Versions npm lues dans `pnpm-lock.yaml` (ce qui est résolu, pas les plages de `package.json`), images et actions lues dans le `Dockerfile`, les compose et les workflows. Relevé le **2026-12-11**. Les technos post-MVP sont en annexe, hors tableaux.

> **La plateforme d'hébergement est hors périmètre.** Docker Engine, Docker Compose, Dokploy et Cloudflare R2 ne sont déclarés par aucun fichier versionné : voir [PRODUCTION.md](PRODUCTION.md) § Mises à jour > Plateforme d'hébergement.

---

# Vue d'ensemble

## Runtime & Tooling

| Technologie | Version Recommandée | Statut Production | Notes Critiques |
|---|---|---|---|
| Node.js | `26.14.0` | ✅ LTS Active | Patch épinglé, monté à la main (§ Node.js). |
| pnpm | `12.15.0` | ⚠️ | Épinglé par `devEngines.packageManager` (§ pnpm). |
| TypeScript | `6.0.3` | ✅ | **TS 7 bloqué** par `typescript-eslint` (§ Montées Bloquées). |
| ESLint | `10.16.0` | ✅ | `typescript-eslint` `8.74.0` direct et exact, `strictTypeChecked` + `stylisticTypeChecked`, `projectService: true`. `unbound-method` désactivée sur `**/*.test.ts(x)` seulement (`vi.mocked()` la déclenche). Peers : § Conflits Potentiels. |
| Prettier | `3.10.2` | ✅ | `eslint-config-prettier` `10.1.9` en dernier bloc de la flat config. `prettier-plugin-tailwindcss` `0.8.1` trie les classes. |
| just | `1.58.0` (plancher) | ✅ | `set minimum-version` du `Justfile`, que la composite `.github/actions/setup-just` lit pour installer cette version en CI. |
| tsx | `4.23.15` | ✅ | Scripts TypeScript hors Next. |
| @hey-api/openapi-ts | `0.99.0` | ⚠️ | Génère types et schémas Zod du contrat OpenAPI d'agent-os (`postinstall`, sortie ignorée par git). Épinglé sans `^` : en 0.x les breaking changes tombent en mineure. Détail : [knowledges/hey-api-openapi-ts.md](knowledges/hey-api-openapi-ts.md). |
| @types/node | `26.6.11` | ✅ | Même majeure que le runtime. |

## Framework & UI

| Technologie | Version Recommandée | Statut Production | Notes Critiques |
|---|---|---|---|
| Next.js | `16.5.0` | ✅ | Plancher de sécurité **16.4.5**. `next`, `@next/env` et `eslint-config-next` se montent ensemble. Détail : § Next.js. |
| React | `19.3.1` | ✅ | Bundlé avec Next.js. `@types/react` `19.3.3`, `@types/react-dom` `19.3.0`. |
| Tailwind CSS | `4.3.5` | ✅ | `@tailwindcss/typography` `0.5.20` (classe `prose` du markdown rendu), `tw-animate-css` `1.4.0` (`tailwindcss-animate` est incompatible v4). |
| shadcn/ui (CLI) | `shadcn@4.24.0` | ✅ | Composants copiés, style `radix-nova`. Magic UI, Aceternity UI et ReUI s'ajoutent par ce CLI (copy-paste, sans semver) : § shadcn/ui et registries. |
| cn | `0.5.2` | ⚠️ | Merge des classes Tailwind, remplace `clsx` + `tailwind-merge`. Pré-1.0. `src/lib/utils.ts` le réexporte. |
| @shadcn/react | `0.3.1` | ✅ | Primitives de `message-scroller` et `questionnaire`. Pré-1.0 : épinglée sans `^`, relire le changelog à chaque montée. **Bug amont** shadcn-ui/ui#12596 : `Questionnaire.Input` reboucle, contourné dans `questionnaire.tsx`, à retirer quand une release contient la PR #12299. |
| dnd-kit (`core`, `sortable`, `utilities`) | `6.3.1`, `10.0.0`, `3.2.2` | ✅ | Seul le `Kanban` ReUI les importe : ne pas les monter isolément du composant. `sortable` 10.0.0 exige `core` `^6.3.0`. |
| @date-fns/tz | `1.5.0` | ✅ | Fuseaux de l'`EventCalendar` ReUI, avec `date-fns` `4.4.0`. |
| motion | `14.14.0` | ✅ | `motion/react` pour Magic UI et Aceternity (v12+ requise, jamais `framer-motion`). |
| next-intl | `4.16.3` | ✅ | `use cache` exige Next.js >= 16.3. `alternateLinks: false` (§ next-intl). |
| @icons-pack/react-simple-icons | `13.16.0` | ✅ | Logos techs/marques (imports nommés dans `src/lib/icons.tsx`). Un export peut disparaître à une majeure : `tsc --noEmit` l'attrape. |
| country-flag-icons | `1.6.20` | ✅ | Pas de type public : `satisfies Record<Locale, typeof FR>`. |
| lucide-react | `1.87.0` | ✅ | Icônes de l'UI, ne pas mélanger avec Simple Icons sur un même rôle. Les icônes de devise (`*Euro`, `*Dollar`) sont dépréciées sans remplaçant et `@typescript-eslint/no-deprecated` casse le lint : `ReceiptText` et `Handshake` les remplacent. |
| radix-ui | `1.8.1` | ✅ | Primitives des composants `radix-nova`. |
| class-variance-authority | `0.7.1` | ✅ | `cva` des composants shadcn. |
| cmdk | `1.1.1` | ✅ | Composant shadcn `command`. |
| react-day-picker | `10.0.2` | ✅ | Composant shadcn `calendar`. |
| sonner | `2.0.8` | ✅ | Composant shadcn `sonner`. |
| recharts | `3.11.3` | ✅ | Composant shadcn `chart`. `react-is` `19.3.1` déclaré en direct, à la version de React : § shadcn/ui et registries. |

## Librairies applicatives

| Technologie | Version Recommandée | Statut Production | Notes Critiques |
|---|---|---|---|
| Zod | `4.6.7` | ✅ | Validateurs string en top-level (`z.email()`). |
| nodemailer | `10.6.3` | ✅ | Planchers **>= 8.0.5** (CRLF, GHSA-vvjj-xcjg-gr5g) et **>= 10.0.11** (10.0.0 à 10.0.10 cassaient l'entrée CommonJS). Types embarqués : ne pas réinstaller `@types/nodemailer`. |
| Pino | `10.4.0` | ✅ | `pino-pretty` `13.2.0`. `thread-stream` `4.2.1` en direct : Pino ne le résout pas toujours seul sous pnpm strict. `serverExternalPackages` : § next.config.ts. |
| @next/env | `16.5.0` | ✅ | Même version exacte que Next. Charge `.env` hors runtime Next (§ Prisma ORM). |
| @t3-oss/env-nextjs | `0.13.11` | ✅ | Validation des env vars (`src/env.ts`). `0.x` : relire le changelog même en mineure. La CI pose `SKIP_ENV_VALIDATION: 'true'`, sinon `just build` échoue. |
| server-only | `0.0.1` | ✅ | Alias Vitest vers `__mocks__/server-only.ts`, sans quoi tout test d'un module protégé échoue. Figé depuis 2022, normal. |
| react-calendly | `4.4.0` | ✅ | Iframe : la CSP doit l'autoriser ([PRODUCTION.md](PRODUCTION.md) § Sécurité & Configuration > Security Headers). Monté seulement avec le consentement marketing (§ c15t). |
| c15t | `3.3.0` | ✅ | CMP de consentement. Détail : § c15t. |
| react-markdown | `10.1.0` | ✅ | `defaultUrlTransform` neutralise `javascript:`, HTML brut désactivé : **ni `urlTransform` ni `rehype-raw` sans revalider**. `remark-gfm` `4.0.1` à monter avec lui (sans lui, un tableau se rend en texte brut). |
| remend | `1.5.1` | ✅ | Répare le markdown incomplet en streaming avant `<ReactMarkdown>` (ADR-027), avec `linkMode: "text-only"` (le défaut écrit un href que l'`urlTransform` vide). Ne répare ni un marqueur en début d'item (`- **`) ni une fence non fermée. Épinglée sans `^`. |
| marked | `17.0.6` | ✅ | Découpe en blocs le markdown streamé (`StreamingMarkdown.tsx`, ADR-027), aucun rendu. Épinglée à la version que `@tiptap/markdown` résout : une seule copie dans le bundle (§ Montées Bloquées). |
| pg | `8.23.1` | ✅ | Driver de `@prisma/adapter-pg`. `@types/pg` même version. |
| Sentry (`@sentry/nextjs`) | `11.23.0` | ⚠️ | ADR-017. **Un `dataCollection` absent collecte tout.** Détail : § Sentry. |
| @aws-sdk/client-s3 | `3.1184.0` | ✅ | Client Cloudflare R2 (ADR-011). `requestChecksumCalculation: 'WHEN_REQUIRED'` obligatoire, R2 rejette le CRC32 par défaut. Détail : [knowledges/cloudflare-r2.md](knowledges/cloudflare-r2.md). |
| Better Auth | `1.7.29` | ✅ | Admin, Google OAuth seul, aucun Credentials (ADR-002). Épinglé sans `^`, monté avec `@better-auth/api-key`. |
| @better-auth/api-key | `1.7.29` | ✅ | Clés d'API des agents sur la route MCP (ADR-025). Version exacte de `better-auth` (peers `better-auth ^1.7.29`, `better-call ~1.4.5`). |
| MCP TypeScript SDK (`@modelcontextprotocol/server`) | `2.4.0` | ✅ | Route `/api/mcp/[domain]` (ADR-025), `@modelcontextprotocol/client` `2.4.0` en dev, à monter ensemble. Ligne v1 écartée : régression du mode sans état ([typescript-sdk #1994](https://github.com/modelcontextprotocol/typescript-sdk/issues/1994)). Détail : [knowledges/modelcontextprotocol-server.md](knowledges/modelcontextprotocol-server.md). |
| eventsource-parser | `4.1.3` | ✅ | Découpe le flux SSE d'agent-os. ESM seul, Node >= 22.12. Épinglé sans `^`. |
| agent-os (contrat OpenAPI) | `1.7.0` | ⚠️ | Contrat `src/server/agent-os/openapi.json`, copié de `develop` d'agent-os le 2026-12-24 : il dépasse la release v1.7.0 de l'audit d'un site, l'app se livre après la release qui le porte (son `info.version` reste `0.1.0` : la version de release ne se lit qu'ici). Rafraîchir par `just agent-os-contract`. |
| sharp | `0.35.6` | ✅ | Conversion PNG des logos (ADR-023). Même version que la dépendance optionnelle de Next (une seule copie des binaires natifs), épinglée sans `^` : l'aligner sur Next à chaque montée. |
| @react-pdf/renderer | `4.9.2` | ✅ | Rend la page de garde et le contenu du PDF d'un CRA, **côté serveur seulement** (Route Handler `nodejs`), jamais importé d'un composant client. Peer `react` `^19.0.0` : compatible React 19 et Next 16. Déjà dans les `serverExternalPackages` par défaut de Next (rien à redéclarer). Épinglé sans `^`. |
| @cantoo/pdf-lib | `2.11.1` | ✅ | Assemble le PDF d'un CRA (relevés en images ou en PDF, pied de page sur toutes les pages), **côté serveur seulement**. Sans peer `react`, bundlé par Next (absent des `serverExternalPackages`). Épinglé sans `^`. |
| decode-ico | `0.4.1` | ✅ | Extrait la plus grande image d'un ICO, que sharp ne lit pas. Dernière publication en 2022 : sur alerte de sécurité sans correctif, le remplacer par un parseur maison (entrées PNG et DIB 32 bits). Épinglé sans `^`. |
| Tiptap (15 paquets `@tiptap/*`) | `3.35.1` | ⚠️ | Éditeur markdown de l'admin (ADR-024). Épinglés sans `^`, à monter ensemble. Détail : § Tiptap. |
| tippy.js | `6.3.7` | ✅ | Importé par le code copié du menu `/` (`slash-command/suggestion.tsx`), pas par Tiptap 3. Reste tant que ce fichier l'importe. |

## Tests

| Technologie | Version Recommandée | Statut Production | Notes Critiques |
|---|---|---|---|
| Vitest | `5.1.2` | ✅ | `vite` est une peer obligatoire (>= 6.4, résolue en `8.4.1`). `clearMocks: true` par défaut, `vi.mock` hors top-level lève. Async Server Components non testables en unit (E2E Playwright). `@vitest/coverage-v8` a pour peer la version exacte de `vitest` : monter ensemble. `jsdom` `31.0.1`, `@testing-library/jest-dom` `8.0.0` (peer `vitest >=5 <6`). |
| @vitejs/plugin-react | `6.3.1` | ✅ | Plugin documenté par Next 16 pour Vitest, Babel (pas SWC). Peer `vite ^8.0.0`. |
| playwright-core | `1.65.2` | ✅ | Pilote le Chrome du poste (`channel: "chrome"`) ou le Chromium de l'image si `PLAYWRIGHT_BROWSERS_PATH` est posé, sans télécharger de navigateur. Scénarios `/verify`, hors Vitest et hors image de production. |

## Base de données

| Technologie | Version Recommandée | Statut Production | Notes Critiques |
|---|---|---|---|
| PostgreSQL | `18.6` | ✅ | Service container de `ci.yml` en `postgres:18.6-alpine`, dev en `postgres:18-alpine` (§ PostgreSQL). |
| Prisma ORM | `7.10.1` | ✅ | ESM-only, driver adapter obligatoire, `.env` non auto-chargé (§ Prisma ORM). |

## CI / CD

| Technologie | Version Recommandée | Statut Production | Notes Critiques |
|---|---|---|---|
| GitHub Actions (runner) | `ubuntu-24.04` | ✅ | Actions épinglées par SHA (§ GitHub Actions). |
| actionlint | `1.7.12` | ✅ | Absent des runners : `ci.yml` télécharge le script épinglé au commit du tag. Local : `winget install rhysd.actionlint`. |
| zizmor | `1.32.0` | ✅ | `uvx` dans `just lint-workflows`, version en tête du `Justfile`, montée à la main. |

---

# Détails par Technologie

## Runtime & Tooling

### 1. Node.js

**Version actuelle** : `26.14.0` (LTS Active « Lithium »)
**Stabilité** : ✅

**Pièges** : `devEngines.runtime` (poste et CI) et le tag `node:26.14.0-alpine` du Dockerfile se montent ensemble : Dependabot monte l'image (`docker`) mais **pas** `devEngines.runtime` (dependabot-core#13722). Alpine : `sharp` et les moteurs Prisma publient des binaires musl.

**Compatibilité Écosystème** : `engines` de `prisma@7.10.1` = `^20.19 || ^22.12 || >=24.0` (lignes impaires exclues).

**Calendrier** (`schedule.json` de `nodejs/Release`) : Node 20 EOL, 24 en Maintenance, 26 Active LTS jusqu'au 2027-10-20. Une ligne impaire (27) n'est jamais LTS : rester sur une 26.x exacte, ne jamais redescendre sur 20.

### 2. pnpm

**Version actuelle** : `12.15.0` (`devEngines.packageManager`, `onFail: download`, seule déclaration ; pas de Corepack, retiré de Node depuis la 25)
**Stabilité** : ⚠️

**Breaking Changes qui touchent le projet** :
- **`allowBuilds` va dans `pnpm-workspace.yaml`**, seul emplacement pris en compte (constat projet : dans `package.json` il reste sans effet). Chaque paquet y est listé, sans glob ([pnpm#11171](https://github.com/pnpm/pnpm/issues/11171)). `strictDepBuilds` vaut `true` depuis la 11 : une dépendance à scripts de build absente d'`allowBuilds` fait échouer l'install (`esbuild: false`, script déjà ignoré en pnpm 10).
- **Lockfile à deux documents** (dès que `devEngines.packageManager` est déclaré) : le premier porte `packageManagerDependencies`. `--frozen-lockfile` échoue (`ERR_PNPM_FROZEN_LOCKFILE_WITH_OUTDATED_LOCKFILE`) s'il manque, `pnpm install` le régénère à chaque montée.
- Une clé inconnue de `pnpm-workspace.yaml` fait échouer la commande (`ERR_PNPM_UNRECOGNIZED_WORKSPACE_SETTINGS`) quand le pnpm courant satisfait la version épinglée, sinon un warning.
- `--frozen-lockfile false` n'existe plus (`--no-frozen-lockfile`). `.npmrc` ne porte plus que registre et authentification.

**Pièges** :
- `minimumReleaseAge` (valeur : `pnpm-workspace.yaml`) est strict, et `--frozen-lockfile` le réapplique à chaque entrée du lockfile : une version plus jeune que le délai fait échouer l'install. `pnpm add` écrit alors des `minimumReleaseAgeExclude`, à retirer une fois le délai passé.
- Dependabot : son cooldown couvre ce délai pour les mises à jour de version, pas pour les mises à jour de sécurité.
- Le stage `deploy-prisma` du Dockerfile logue « Shared workspace lockfile detected but configuration forces legacy deploy implementation » : attendu, `--legacy` est voulu.

**Recommandation** : montée = changer la version dans `devEngines`, `pnpm install`, committer le lockfile (ADR-008).

## Framework & UI

### 1. Next.js

**Version actuelle** : `16.5.0`
**Stabilité** : ✅

**Breaking Changes qui touchent le projet** :
- **`middleware.ts` devient `proxy.ts`** : export nommé `proxy` ou `export default`, runtime `nodejs` seulement.
- **Turbopack par défaut** pour `next dev` et `next build` (opt-out `--webpack` retiré, § Prisma ORM).
- 16.3 : `export const runtime` interdit avec `cacheComponents: true`. **Constat projet** (le build rejette ce segment config), non documenté upstream : retiré des `opengraph-image.tsx`.
- 16.3 : `next build` lance le `tsc` local (`experimental.useTypeScriptCli`) : tout le `tsconfig.json` est vérifié au build, tests compris.
- 16.4 : **strict route matching par défaut**, une URL qui ne forme pas un arbre de routes complet est rejetée (échappatoire temporaire `deprecated.looseRouteMatching: true`). Un warning réclame `partialPrefetching` à côté de `cacheComponents` (posé, § next.config.ts).

**Pièges** : **plancher 16.4.5** (ne jamais redescendre) : sept advisories modérés dont quatre sur `use cache` et Cache Components, activés ici ; il inclut le correctif de l'`ImageResponse` RCE (CVE-2026-94545, corrigée en 16.3.6).

### 2. shadcn/ui et registries

**Version actuelle** : `shadcn@4.24.0` (CLI) ; Magic UI, Aceternity UI et ReUI sans semver (copy-paste via registry)
**Stabilité** : ✅

**Pièges** :
- `init` choisit la base Base UI par défaut : toujours `-b radix` (non déprécié). Style : `DESIGN.md` § Stack UI. Ne pas installer `shadcn-ui` (déprécié).
- Les composants du registry importent `cn` du paquet npm `cn` : un fichier livré garde son import, le code du projet importe `@/lib/utils` (`.claude/rules/shadcn-ui/setup.md`).
- ReUI : registre `@reui` déclaré dans `components.json`. Le code livré demande `Context.Provider` en `<Context value>` et des lectures indexées sûres pour `noUncheckedIndexedAccess`. Relire le fichier livré, lancer `just typecheck` et `just lint` après chaque ajout.
- Magic UI : le CLI shadcn > 2.8.0 peut générer des imports sans alias `@/`, à vérifier après ajout. `magicui-cli` est dormant, ne pas l'utiliser.
- Aceternity UI : `motion` v12+, jamais `framer-motion`. Le paquet npm `aceternity-ui` est abandonné, syntaxe `@aceternity/<component>`.
- Chart : `add chart` épingle un `recharts` plus ancien que le dernier stable (3.8.0 relevé le 2026-12-16) et laisse pnpm résoudre son peer `react-is` en 16 ou 17, d'avant React 19. Remonter `recharts` après l'ajout et déclarer `react-is` à la version de React (doc shadcn « React 19 »). Le fichier livré échoue au lint du projet (payloads en `any`, `verticalAlign` déprécié depuis Recharts 3.10) : corrigé dans le fichier.
- Chat (`message`, `bubble`, `message-scroller`, `marker`, `questionnaire`, `trace`, `item`) : `shadcn add` propose d'écraser `button` et `separator` : refuser. Son installation de `@shadcn/react` échoue sous Windows : faire `pnpm add -E @shadcn/react` avant. Réglage de l'échelle admin : DESIGN.md § Composants > Conversation.

### 3. next-intl

**Version actuelle** : `4.16.3`
**Stabilité** : ✅

**Pièges** :
- `getTranslations()` sous `use cache` est incompatible avec Next.js 16.0 à 16.2, résolu dès la 16.3 (root params par défaut, [amannn/next-intl#1493](https://github.com/amannn/next-intl/issues/1493)). Aucune peer ne l'impose.
- Le middleware pose par défaut des headers `Link` hreflang sans les métadonnées de la page : `alternateLinks: false` dans `src/i18n/routing.ts`, `alternates.languages` de `seo.ts` reste la seule source.
- `localeDetection: false` coupe la détection par `accept-language` et par cookie, `localeCookie: false` seulement le cookie.

## Librairies applicatives

### 1. c15t

**Version actuelle** : `3.3.0` (avec `@c15t/translations` `3.2.2`, version exacte que `c15t` déclare : versionné à part, à monter ensemble)
**Stabilité** : ✅

**Pièges** :
- Le paquet à installer est `c15t` (`c15t`, `c15t/next`, `c15t/react`) : `@c15t/nextjs` n'exporte pas le transport `local()` dont le provider a besoin. Fiche : [knowledges/c15t.md](knowledges/c15t.md).
- `local({ policyRules })` remplace `mode: 'offline'` (`offline()` est déprécié, `@typescript-eslint/no-deprecated` casse le lint, retiré en v4). La v4 rendra `acknowledgeNoRecords: true` obligatoire, que `src/app/providers.tsx` n'appelle pas : à décider avant la v4 (il ne change que le `console.warn` du mode développement).
- `options.theme` ne génère plus de CSS : tokens rendus par `ConsentTheme` côté serveur. Les classes de c15t 3 se doublent (spécificité 0,2,0) : un slot de layout demande le suffixe `!`. Rendu de référence : [knowledges/c15t.md](knowledges/c15t.md).

### 2. Sentry (`@sentry/nextjs`)

**Version actuelle** : `11.23.0`
**Stabilité** : ⚠️ (spans des Server Actions absents sous Turbopack)

Monitoring cloud, self-hosted exclu par [ADR-017](adrs/017-observabilite-cloud.md). Fiche : [knowledges/sentry.md](knowledges/sentry.md).

**Breaking Changes v10 → v11 qui touchent le projet** :
- **`sendDefaultPii` devient `dataCollection` et le défaut s'inverse** : sans lui, le SDK collecte identité et IP, cookies, en-têtes, corps de requête et de réponse, paramètres d'URL, données des requêtes base et variables locales. `SENTRY_DATA_COLLECTION` (`src/lib/sentry-scrub.ts`) ferme chaque catégorie et se passe aux trois `Sentry.init` ; `beforeSend` et `beforeSendLog` filtrent ce qu'il ne couvre pas (texte des erreurs et des logs Pino).
- `enableLogs` et `enableMetrics` supprimés : logs et métriques s'activent dès qu'une API ou une intégration (`pinoIntegration`) est utilisée.

**Pièges** : spans des Server Actions absents sous Turbopack (constat en 11.1.0 sur l'image de production, capture d'erreur et tracing routes/queries inaffectés). À revalider à chaque montée du SDK. Cause : [knowledges/sentry.md](knowledges/sentry.md) § Bundler et incidents connus.

### 3. Better Auth

**Version actuelle** : `1.7.29`
**Stabilité** : ✅

**Pièges** : les modèles Prisma (`User`, `Session`, `Account`, `Verification`, `@@schema("auth")`, `@@map` vers les tables minuscules) sont écrits à la main : `@better-auth/cli generate` réécrit tout `prisma/schema.prisma` sans émettre `@@schema(...)` sur ses modèles. Le plugin api-key veut un modèle nommé `Apikey`, jamais `ApiKey` (l'adaptateur appelle `prisma.apikey`).

### 4. Tiptap

**Version actuelle** : `3.35.1` sur les 15 paquets `@tiptap/*`
**Stabilité** : ⚠️

Éditeur markdown des champs texte longs de l'admin (ADR-024), « Pages CMS Editor » copié par la CLI shadcn depuis `https://editor.pagescms.org/r/editor.json` sous `src/components/ui/editor/`, sans versioning côté registre (le code copié est maintenu par le projet). Seul `MarkdownEditorField.tsx` l'importe : le site public n'embarque jamais l'éditeur.

**Pièges** :
- Monté côté client avec `immediatelyRender: false` (guide Next.js de Tiptap, erreurs d'hydratation).
- `@tiptap/markdown` est une « early release » : commentaires non supportés, cellules de tableau limitées à un nœud enfant. Le markdown reste le seul format stocké, mais Tiptap le relit puis le réécrit : la première modification d'un contenu existant peut en changer la forme sans changer le rendu (ADR-024).

**Recommandation** : monter les 15 ensemble (`@tiptap/react` exige `core` et `pm`), puis relire `src/components/ui/editor/`, lancer `just typecheck`, `just lint` et l'enregistrement d'un champ markdown existant.

## Base de données

### 1. PostgreSQL

**Version actuelle** : `18.6` (`postgresql.org/versions.json`)
**Stabilité** : ✅

**Breaking Changes qui touchent le projet** : PG18+ déclare `VOLUME /var/lib/postgresql` et un `PGDATA` versionné (`/var/lib/postgresql/18/docker`) : monter le volume sur `/var/lib/postgresql`, pas `/var/lib/postgresql/data`. Checksums activés par défaut dans `initdb`.

**Pièges** : seul le service container de `ci.yml` est épinglé au patch ; le Postgres de dev (`compose.override.yaml`) reste en `postgres:18-alpine`. Topologie, profils, healthcheck : [PRODUCTION.md](PRODUCTION.md) § CI/CD & Déploiement.

### 2. Prisma ORM

**Version actuelle** : `7.10.1`
**Stabilité** : ✅

**Breaking Changes v6 → v7 qui touchent le projet** :
- Provider `prisma-client`, `output` obligatoire dans le `generator`, driver adapter `@prisma/adapter-pg`, `prisma.config.ts` (pas de `url` dans `schema.prisma`).
- **`.env` non chargé** : `@next/env` en tête de `prisma.config.ts`, sans quoi la CLI tourne sans `DATABASE_URL` (erreur P1010). `loadEnvConfig(process.cwd())` passe avant tout import qui lit `process.env` (`prisma.config.ts`, `prisma/seed.ts`, `vitest.env-loader.ts`).
- `prisma migrate dev` ne lance plus `prisma generate`, seeding explicite (`pnpm prisma db seed`).
- `@prisma/adapter-pg` reprend les défauts de `pg`, sans timeout de connexion : `connectionTimeoutMillis: 5_000` dans `src/lib/prisma.ts`.

**Pièges** :
- `postinstall: "prisma generate && openapi-ts"` obligatoire : sans `generate`, le client n'existe pas après un install propre.
- **Build Turbopack + WASM** : une erreur de résolution du module `query_compiler_fast_bg.postgresql.mjs` imposait `next build --webpack`, opt-out retiré du Dockerfile (erreur non reproductible, aucune issue upstream). **À revérifier par un build d'image à chaque montée de Next ou de Prisma** : le workaround tient en un flag.
- Build séparé du déploiement (issue #29025) : hash mismatch possible si `prisma generate` est rejoué sur une autre base Node (workaround `transpilePackages: ['@prisma/client', '@prisma/adapter-pg', 'pg']`). À revoir si `.dockerignore` change ou si le build est de nouveau séparé du déploiement.
- Server Components + `'use cache'` : le build ne lit jamais la base (ADR-022), chaque lecture Prisma du site public est différée à la requête sous `<Suspense>` ; `ci.yml` le prouve en buildant avec une `DATABASE_URL` injoignable. Règle et gotcha `connection()` : `.claude/rules/nextjs/data-fetching.md`.

**Recommandation** : ne pas monter Prisma et Next.js dans la même PR (règle PRODUCTION.md).

## CI / CD

### 1. GitHub Actions

**Version actuelle** : `ubuntu-24.04`
**Stabilité** : ✅

**Pièges** :
- `ubuntu-latest` change de version : épingler le runner.
- `pnpm/setup` sans version : pnpm vient de `devEngines.packageManager`, Node de `devEngines.runtime` (§ Node.js, § pnpm). Le Node du runner n'est pas celui du projet : ne jamais s'y fier.
- Chaque action est épinglée par SHA avec sa version en commentaire (un tag `@vN` est mobile et détournable), les workflows font foi ; Dependabot `github-actions` monte SHA et commentaire ensemble.

---

# Matrice de Compatibilité Croisée

| A | B | Compatibilité | Notes |
|---|---|---|---|
| Next.js 16.5.0 | Prisma 7.10.1 | ✅ | Build Turbopack vérifié en CI (`just build`) et en image Docker |
| Next.js 16.5.0 | next-intl 4.16.3 | ✅ | Next.js >= 16.3 pour `use cache` (root params) |
| Next.js 16.5.0 | ESLint 10.16.0 | ✅ | `eslint-config-next` (depuis 16.4.0) patche les plugins React, import et jsx-a11y |
| Next.js 16.5.0 | Better Auth 1.7.29 | ✅ | `getServerSession` + `use cache` : extraire les cookies par `(await cookies()).toString()` avant le scope cache et les passer en argument (issue #5584, contrainte Next.js) |
| Next.js 16.5.0 | Sentry 11.23.0 | ⚠️ | Spans des Server Actions absents sous Turbopack (§ Sentry) |
| Prisma 7.10.1 | Better Auth 1.7.29 | ✅ | `prisma.config.ts` concerne la CLI Prisma uniquement |
| Better Auth 1.7.29 | @better-auth/api-key 1.7.29 | ✅ | Même version exigée |
| MCP TypeScript SDK 2.4.0 | Zod 4.6.7 | ✅ | `zod ^4.2.0` requis : un schéma Zod 3 lève à la conversion JSON Schema |
| @hey-api/openapi-ts 0.99.0 | Zod 4.6.7 | ✅ | Le plugin `zod` suit le `zod` installé. Plugins explicites `@hey-api/typescript` + `zod` : ni SDK ni client produits |
| @hey-api/openapi-ts 0.99.0 | Dockerfile | ⚠️ | `pnpm deploy --legacy --prod` du stage `deploy-prisma` rejoue le `postinstall` : ce stage copie aussi `openapi-ts.config.ts` et le contrat, sans quoi le build échoue ([knowledges/hey-api-openapi-ts.md](knowledges/hey-api-openapi-ts.md)) |
| pnpm 12.15.0 | TypeScript 6.0.3 | ⚠️ | Ne pas activer `preserveSymlinks: true` (résolution des types cassée) |
| `postgres:18-alpine` | Volume Docker | ⚠️ | PG18+ : monter `/var/lib/postgresql` |
| Vitest 5.1.2 | Vite 8.4.1 | ✅ | Peer obligatoire depuis Vitest 5 (>= 6.4) |
| recharts 3.11.3 | React 19.3.1 | ✅ | Peer `react-is` déclaré en direct à la version de React, sans quoi pnpm en résout une d'avant React 19 |

---

# Conflits Potentiels

| Conflit | Risque | Solution |
|---|---|---|
| nodemailer < 8.0.5 (CRLF) ou 10.0.0 à 10.0.10 (entrée CommonJS cassée) | 🔴 Critique | Rester sur `>= 10.0.11` |
| Prisma 7 `.env` non chargé au runtime | 🟡 Moyen | `@next/env` dans `prisma.config.ts` (§ Prisma ORM) |
| Version plus jeune que `minimumReleaseAge` dans le lockfile | 🟡 Moyen | Install en échec en CI et dans le Dockerfile (§ pnpm) |
| Deux copies de `typescript-eslint` (direct, exact, et celle que tire `eslint-config-next` en `^8.56.0`) | 🟡 Moyen | Le lint échoue au chargement de la config (`Cannot redefine plugin "@typescript-eslint"`). Après chaque montée, `pnpm update typescript-eslint --depth Infinity` : `pnpm why typescript-eslint` doit n'en montrer qu'une |
| Overrides de sécurité de `pnpm-workspace.yaml` (`postcss-selector-parser`, `js-yaml`, `cross-spawn`, `effect`) | 🟢 Faible | Parents qui épinglent une version sous le correctif (outillage de génération et CLI Prisma, hors runtime). GHSA et condition de retrait en commentaire du fichier : retirer chaque override quand le parent relève sa dépendance |
| ESLint 10 + peers des plugins de `eslint-config-next` | 🟢 Faible | `eslint-plugin-react`, `-import`, `-jsx-a11y` déclarent ESLint <= 9 : `pnpm peers check` les signale sans effet, toutes leurs règles se déclenchent. Revérifier par un fichier sonde à chaque montée d'ESLint ou de Next |
| Better Auth : refus levé dans un `databaseHooks` pendant le callback OAuth | 🟢 Faible | Lever `APIError` avec un `code` dans le body : sans `code`, le callback relance l'erreur en 403 JSON au lieu de rediriger vers `onAPIError.errorURL?error=<code>` |
| Better Auth : `advanced.ipAddress.disableIpTracking` | 🟢 Faible | L'option coupe aussi le rate limiting natif, actif par défaut en production. Pour ne pas persister l'IP, la retirer dans `databaseHooks.session.create.before` |

---

# Configuration Recommandée

## package.json

Le fichier réel est la source de vérité. Points imposés par la stack : `"type": "module"` (Prisma 7 ESM-only), `devEngines` (§ Node.js, § pnpm, seule déclaration de ces versions), `postinstall: "prisma generate && openapi-ts"`, `version` bumpée par release-please, jamais à la main.

## prisma.config.ts et schema.prisma

- **L'adapter n'est pas dans `prisma.config.ts`** : `PrismaPg` se configure à l'instanciation du client, dans `src/lib/prisma.ts`.
- **`process.env["DATABASE_URL"] ?? ""`, pas le helper `env()` de `prisma/config`** : il throw `PrismaConfigEnvError` au chargement du fichier et casse toute commande CLI, `prisma generate` compris ([issue #28590](https://github.com/prisma/prisma/issues/28590)). Le repli `?? ""` sert le stage `deps` du Dockerfile, qui génère le client sans `DATABASE_URL`.
- Le `datasource` de `schema.prisma` ne porte pas de `url` (elle vient de `prisma.config.ts`). `schemas = ["public", "freelance", "auth", "dev_tracking"]` ([ADR-018](adrs/018-cloisonnement-donnees.md)), chaque modèle et enum portant son `@@schema(...)`. Generator `prisma-client`, `output = "../src/generated/prisma"`.

## tsconfig.json

- `moduleResolution: "bundler"` (Prisma 7). `lib: ["dom", "esnext"]` : TypeScript 6 intègre `dom.iterable` à `dom`. Pas de `baseUrl` (TypeScript 7 le refuse), les alias passent par `paths`.
- `types` **explicite** : TypeScript 6 a retiré l'auto-discovery des `@types/*`. `react/canary` et `react/experimental` exposent les API absentes des types stables (`experimental_taint*`).
- `jsx: "react-jsx"`, pas le `preserve` du template Next : la valeur ne joue que sur ce que `tsc --noEmit` vérifie, ne pas la « corriger ».

## next.config.ts

- **Ordre des wrappers** : `withNextIntl` au plus près de la config, `withSentryConfig` (de `@sentry/nextjs/config`) en dernier pour que les source maps reflètent les autres plugins.
- `cacheComponents: true` remplace `experimental.ppr` et `experimental.dynamicIO` (supprimés en 16), avec `partialPrefetching: true`. `serverExternalPackages: ['pino', 'pino-pretty', 'thread-stream']` : déjà dans la liste par défaut de Next, redéclarés pour documenter la dépendance.
- `experimental.globalNotFound: true` : le root layout vit sous `[locale]`, sans cela le 404 hors routes n'est pas joignable.
- L'upload des source maps Sentry se fait après la compilation Turbopack sans option (`useRunAfterProductionCompileHook` vaut `true` par défaut). Pas de `@next/bundle-analyzer` (Webpack seulement) : `next analyze` le remplace.

## Post-Install / Setup

```bash
pnpm install
pnpm db:generate && pnpm db:migrate
pnpm typecheck && pnpm lint && pnpm test
```

## Checklist Validation Compatibilité

- [ ] `prisma.config.ts` charge `DATABASE_URL` via `@next/env` et le `generator` définit `output`
- [ ] `src/env.ts` valide les env vars runtime, `skipValidation: !!process.env.SKIP_ENV_VALIDATION` pour tests et build
- [ ] `dataCollection: SENTRY_DATA_COLLECTION` dans chacun des trois `Sentry.init`
- [ ] Image Node égale à `devEngines.runtime` (jamais `node:20-*`), volume Postgres sur `/var/lib/postgresql`
- [ ] `allowBuilds` exhaustif, aucun `minimumReleaseAgeExclude` résiduel une fois le délai passé
- [ ] Runner CI `ubuntu-24.04`, actions épinglées par SHA
- [ ] Build Docker en Turbopack, aucun `--webpack` (§ Prisma ORM)

## Montées Bloquées

Majeures testées puis écartées, ou identifiées et non tentées. Ne pas les rejouer sans que la contrainte listée soit levée.

| Paquet | Actuel | Disponible | Blocage | Levée attendue |
|---|---|---|---|---|
| TypeScript | `6.0.3` | `7.0.2` | `typescript-eslint@8.74.0` (et la `latest` 8.75.0) déclare `peerDependencies.typescript: >=4.8.4 <6.1.0`. `tsc --noEmit` passe, `eslint` casse au chargement de la config | Un `typescript-eslint` stable supportant TS 7 (seules des alphas existent), puis retirer l'`ignore` de la majeure dans `dependabot.yml`. Piste : l'alias `typescript@npm:@typescript/typescript6` |
| Prisma | `7.10.1` | `8.0.0-rc.42` | Release candidate, publiée sur le dist-tag `latest` de `prisma` : `pnpm update --latest`, `pnpm add prisma` et `pnpm dlx prisma@latest` la tirent | Publication de la 8.0.0 stable |
| marked | `17.0.6` | `18.4.0` | `@tiptap/markdown@3.35.1` épingle `marked` `17.0.6` exactement : le lockfile garderait deux copies dans le bundle d'admin. La 18.0.0 coupe en outre les lignes vides finales de `token.raw`, que `splitBlocks` de `StreamingMarkdown.tsx` utilise | `@tiptap/markdown` accepte `marked` 18 |

---

# Recommandation Finale

**Verdict** : stack compatible et production-ready. Les gotchas sont des points de configuration (chargement `.env`, `postinstall prisma generate`, `dataCollection` Sentry), aucun bug bloquant. Les technologies prévues mais non installées sont en annexe Post-MVP.

## Points Critiques

1. **Node.js sur une LTS paire**, image `node:26.14.0-alpine` égale à `devEngines.runtime` : ne jamais suivre une ligne Current (impaire).
2. **Prisma 7 `.env` runtime** : `@next/env` dans `prisma.config.ts`, cause principale de l'erreur P1010.
3. **pnpm 11 et 12** : toute dépendance à scripts de build dans `allowBuilds`, aucune version plus jeune que `minimumReleaseAge` dans le lockfile.

---

# Post-MVP : technologies non installées

Rien de ce qui suit n'existe dans le dépôt : recherche conservée pour ne pas la refaire, **pas un état vérifié**. Aucun fichier versionné ne peut la contredire, versions à **revalider intégralement à l'implémentation**.

## pgvector

**Version étudiée** : `0.8.6` (relevée le 2026-09-03)
**Stabilité** : ✅

- **CVE-2026-3172** : buffer overflow dans les builds HNSW parallèles (0.6.0 à 0.8.1), corrigé en **0.8.2** (plancher de sécurité).
- PostgreSQL 18 supporté depuis 0.8.1, image `pgvector/pgvector:pg18`.
- Prisma 7 : support partiel, `Unsupported("vector")` + migrations SQL manuelles (`CREATE EXTENSION IF NOT EXISTS vector`) + TypedSQL.

## Umami Analytics (self-hosted)

**Version étudiée** : `3.3.1` (relevée le 2026-09-03)
**Stabilité** : ✅

- **Plancher de sécurité >= 3.0.2** (CVE-2025-66478).
- v2 → v3 : MySQL/MariaDB supprimés (PostgreSQL obligatoire), la migration automatique peut perdre des event data, clients v2 de `/metrics/` en 400.
- PostgreSQL 18 non validé upstream (issue #3888 fermée `not_planned`, le compose officiel utilise PG 15) : à valider en staging, **base dédiée**.

## Compatibilité croisée, à revalider

| A | B | Compatibilité | Notes |
|---|---|---|---|
| Prisma 7.10.1 | pgvector 0.8.6 | ⚠️ | `Unsupported("vector")` + SQL manuel |
| PostgreSQL 18.6 | Umami 3.3.1 | ⚠️ | Aucun retour upstream sur PG 18, à valider en staging |

## Conflits à anticiper

| Conflit | Risque | Solution |
|---|---|---|
| pgvector < 0.8.2 (CVE-2026-3172) | 🔴 Critique | 0.8.2 minimum dès l'activation du RAG |
| Umami + PostgreSQL 18 | 🟡 Moyen | Valider en staging, base dédiée séparée de celle du portfolio |

## Checklist au moment de l'implémentation

- [ ] Revalider la version courante et les breaking changes intervenus depuis
- [ ] Créer l'entrée numérotée dans la vue d'ensemble et dans les détails, en fin de sa catégorie
- [ ] Reporter les lignes de compatibilité et de conflit ci-dessus dans les tableaux principaux

## Ressources post-MVP

- [pgvector](https://github.com/pgvector/pgvector) · [pgvector 0.8.2](https://www.postgresql.org/about/news/pgvector-082-released-3245/) · [Umami : Installation](https://docs.umami.is/docs/install) · [Umami v3](https://umami.is/blog/umami-v3)

---

# 🔗 Ressources

## Documentation Officielle

### Runtime & Tooling
- [Node.js : Releases](https://nodejs.org/en/about/previous-releases) · [Node.js : schedule.json](https://github.com/nodejs/Release/blob/main/schedule.json) · [pnpm : Installation](https://pnpm.io/installation) · [pnpm : Migration v10 → v11](https://pnpm.io/migration) · [pnpm : `minimumReleaseAge`](https://pnpm.io/settings/dependency-resolution) · [TypeScript 6.0](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/)

### Framework & UI
- [Next.js : Upgrade v16](https://nextjs.org/docs/app/guides/upgrading/version-16) · [Next.js 16.4](https://nextjs.org/blog/next-16-4) · [React 19.3](https://react.dev/blog/2026/09/09/react-19-3) · [Tailwind CSS : Upgrade v4](https://tailwindcss.com/docs/upgrade-guide)
- [shadcn/ui : Installation Next.js](https://ui.shadcn.com/docs/installation/next) · [shadcn/ui : changelog `cn`](https://ui.shadcn.com/docs/changelog/2026-09-cn) · [cn](https://github.com/shadcn-ui/cn) · [Magic UI](https://magicui.design/docs) · [Aceternity UI](https://ui.aceternity.com/docs/install-nextjs) · [ReUI](https://reui.io) · [shadcn/ui : Chart](https://ui.shadcn.com/docs/components/radix/chart) · [shadcn/ui : React 19](https://ui.shadcn.com/docs/react-19) · [Recharts : releases](https://github.com/recharts/recharts/releases)
- [Motion : migration](https://motion.dev/docs/react-upgrade-guide) · [dnd-kit](https://docs.dndkit.com) · [next-intl 4.0](https://next-intl.dev/blog/next-intl-4-0)

### Librairies applicatives
- [Zod v4](https://zod.dev/v4/changelog) · [nodemailer : CHANGELOG](https://github.com/nodemailer/nodemailer/blob/master/CHANGELOG.md) · [Pino](https://getpino.io) · [sharp](https://sharp.pixelplumbing.com/) · [@react-pdf/renderer](https://react-pdf.org/) · [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) · [decode-ico](https://github.com/LinusU/decode-ico)
- [remend](https://github.com/vercel/streamdown/tree/main/packages/remend) · [Streamdown : terminaison du markdown](https://streamdown.ai/docs/termination)
- [Tiptap : installation avec Next.js](https://tiptap.dev/docs/editor/getting-started/install/nextjs) · [Tiptap : extension Markdown](https://tiptap.dev/docs/editor/markdown) · [Pages CMS Editor](https://github.com/pagescms/editor)
- [Sentry : migration v10 → v11](https://docs.sentry.io/platforms/javascript/guides/nextjs/migration/v10-to-v11/) · [Sentry : options, dont `dataCollection`](https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/)
- [Better Auth : Changelog](https://better-auth.com/changelog) · [Better Auth + Prisma + Next.js](https://www.prisma.io/docs/guides/authentication/better-auth/nextjs) · [Better Auth : plugin API Key](https://better-auth.com/docs/plugins/api-key)
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) · [Hey API : configuration d'openapi-ts](https://heyapi.dev/docs/openapi/typescript/configuration) · [eventsource-parser](https://github.com/rexxars/eventsource-parser)

### Tests
- [Vitest 5.0](https://vitest.dev/blog/vitest-5.html) · [Testing: Vitest | Next.js](https://nextjs.org/docs/app/guides/testing/vitest)

### Base de données
- [PostgreSQL 18 : Release Notes](https://www.postgresql.org/docs/current/release-18.html) · [Prisma : Migration v7](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7) · [Prisma + Next.js](https://www.prisma.io/docs/guides/frameworks/nextjs) · [prisma/nextjs-auth-starter](https://github.com/prisma/nextjs-auth-starter)

### CI / CD
- [GitHub Actions : ubuntu-24.04 runner](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md)

## Ressources Complémentaires
- [endoflife.date : Node.js](https://endoflife.date/nodejs) · [PostgreSQL](https://endoflife.date/postgresql) · [pnpm](https://endoflife.date/pnpm) · [GHSA-vvjj-xcjg-gr5g : nodemailer CRLF](https://github.com/advisories/GHSA-vvjj-xcjg-gr5g)
