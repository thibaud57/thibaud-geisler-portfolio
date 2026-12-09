---
paths:
  - "vitest.*.ts"
  - "__mocks__/**/*.ts"
  - "src/testing/**/*.ts"
  - "src/**/*.test.{ts,tsx}"
---

# Vitest : configuration et environnements

## À faire
- Configurer `vitest.config.ts` avec le plugin **`@vitejs/plugin-react`** et résoudre les alias `@/*` par **`resolve.tsconfigPaths: true`**, option de Vite (défaut `false`) et non de Vitest : elle dépend du Vite installé, peer de Vitest. Le plugin `vite-tsconfig-paths` a été retiré du projet le 2026-09-03, il ne servait plus
- **Séparer les environnements via `projects`**, routés par motif de fichier, jamais par une directive `// @vitest-environment` : `dom` (jsdom, les `*.test.tsx` et les hooks `use-*.test.ts`, seul projet à charger `vitest.setup.ts`), `node` (logique pure, le reste des `*.test.ts`), `server` (node, `src/server/**`, `src/app/api/**`, les `src/app/**/route.test.ts` et `og-fonts.test.tsx` : actions, requêtes et route handlers tournent avec le `FormData`, le `File` et le `fetch` de Node) et `integration` (node, base PostgreSQL par worker, voir Gotchas). Un fichier sans base ne s'appelle jamais `*.integration.test.*`. Un nouveau test de composant ou de hook entre dans `dom` par son nom, un test qui n'a besoin ni du DOM ni de la base dans `node`. `just test-unit` lance `dom`, `node` et `server`
- **Helpers de test partagés** dans `src/testing/`, un fichier par domaine (`prisma.ts` : client et remise à zéro de la base de test, `prisma-mock.ts`, `mcp.ts`, `matchers.ts` : `objectMatch`, `constraintViolation` à la forme réelle d'une erreur Prisma 7 ; `agent-os.ts` : faux service `agent-os` sur un port local, ses réponses et flux d'événements scriptés, `agent-os-fixtures.ts` : runs et réponses types ; `assistant.ts` : conversations et tours de l'assistant en base, `assistant-fixtures.ts` : identifiants partagés des tests de l'assistant ; `agent-jobs.ts` : candidats et runs de sourcing), exclu de la couverture. Les importer plutôt que recopier ; un `vi.mock` d'une ligne reste dans chaque fichier (hoisting)
- **Inliner `next-intl` côté project dom** via **`server.deps.inline: ['next-intl']`** : next-intl est ESM-only et importe `next/navigation` sans extension `.js` (workaround Next.js [#77200](https://github.com/vercel/next.js/issues/77200), pas fixé en Next 16). Sans inline, Node ESM strict refuse la résolution. Solution officielle [next-intl.dev/docs/environments/testing](https://next-intl.dev/docs/environments/testing). Préférer cette option à `vi.mock('next/navigation')` (insuffisant car le bug est à la résolution, avant `vi.mock`)
- Colocaliser les fichiers `.test.ts(x)` et `.integration.test.ts(x)` **strictement à plat** à côté du fichier testé (ex: `foo.ts` + `foo.test.ts` dans le même dossier). Convention projet : pas de dossier `__tests__/`, pas de dossier `tests/` à la racine, pas de structure miroir
- **Base de test** : `<base de DATABASE_URL>_test_<hash du checkout>_<template|n>`, une par worker (`VITEST_POOL_ID`, de 1 à `maxWorkers`) copiée d'un modèle migré une fois par `vitest.global-setup.ts`, choisie par `vitest.test-database.ts` avant l'import du client Prisma. Les bases restent entre deux runs et sont recréées au démarrage : un `DROP DATABASE` en fin de run force un checkpoint (100 à 200 s par base sur un PostgreSQL durable). Jamais un fichier d'env de test sourcé : une variable exportée le masquerait. Tout DROP ou reset passe par `assertTestDatabase` (`src/testing/test-database.ts`), qui exige le motif complet. `resetDatabase(tables)` ne vide que les tables écrites par le fichier (liste complète par défaut), les autres sont vidées au début de chaque fichier

## Gotchas
- Les projects inline héritent de la config racine par défaut (`extends: true`) depuis Vitest 5, l'`extends: true` explicite du projet reste valide
- **`poolOptions` aplani depuis Vitest 4** : `pool`, `maxWorkers`, `minWorkers`, `isolate`, `fileParallelism` sont des options **top-level** (dans `test:` ou dans `projects[].test:`). Plus de `poolOptions: { forks: { singleFork: true } }` (typage refuse), voir le [migration guide](https://vitest.dev/guide/migration/)
- **Tests d'intégration en parallèle** : une base par worker, jamais une base partagée (truncate et insert concurrents). `pool: 'forks'` reste obligatoire (Prisma et les modules natifs en threads). Le nombre de workers vient de la recette (`--maxWorkers={{ TEST_WORKERS }}`), pas de la config : le `globalSetup` crée autant de bases que `maxWorkers`
- **`server-only` n'a pas d'implémentation hors du bundler Next** : `resolve.alias` de `vitest.config.ts` le remplace par `__mocks__/server-only.ts`, un module vide. Sans cet alias, tout test qui importe une Server Action ou un module protégé échoue dès l'import

## Exemples
```typescript
// ✅ Projects par environnement : dom en jsdom, integration sur une base par worker
export default defineConfig({
  resolve: { tsconfigPaths: true, alias: { 'server-only': './__mocks__/server-only.ts' } },
  test: {
    projects: [
      { extends: true, test: { name: 'dom', environment: 'jsdom', include: ['src/**/*.test.tsx'], server: { deps: { inline: ['next-intl'] } } } },
      { extends: true, test: { name: 'integration', environment: 'node', pool: 'forks' } },
    ],
  },
})

// ❌ Ancienne forme Vitest 3, refusée au typage
test: { poolOptions: { forks: { singleFork: true } } }
```
