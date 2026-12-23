---
paths:
  - "vitest.*.ts"
  - "__mocks__/**/*.ts"
  - "src/testing/**/*.ts"
  - "src/**/*.test.{ts,tsx}"
---

# Vitest : configuration et environnements

## À faire
- **Choisir le projet par le nom du fichier** : `dom` (les `*.test.tsx` et les hooks `use-*.test.ts`), `server` (`src/server/**`, `src/app/api/**`, les `src/app/**/route.test.ts` et `og-fonts.test.tsx`), `integration` (`*.integration.test.*`), `node` (le reste des `*.test.ts`). Un fichier sans base ne s'appelle jamais `*.integration.test.*`
- **Importer les helpers de test partagés** de `src/testing/` (un fichier par domaine) plutôt que les recopier, un `vi.mock` d'une ligne reste dans chaque fichier (hoisting)
- Colocaliser les fichiers `.test.ts(x)` et `.integration.test.ts(x)` **strictement à plat** à côté du fichier testé (ex: `foo.ts` + `foo.test.ts` dans le même dossier). Convention projet : pas de dossier `__tests__/`, pas de dossier `tests/` à la racine, pas de structure miroir
- **Base de test** : `vitest.global-setup.ts` la prépare, `vitest.test-database.ts` la choisit avant l'import du client Prisma, tout DROP ou reset passe par `assertTestDatabase` (`src/testing/test-database.ts`), `resetDatabase(tables)` (`src/testing/prisma.ts`) reçoit les tables écrites par le fichier

## Gotchas
- Les projects inline héritent de la config racine par défaut (`extends: true`) depuis Vitest 5, l'`extends: true` explicite du projet reste valide
- **`poolOptions` aplani depuis Vitest 4** : `pool`, `maxWorkers`, `isolate`, `fileParallelism` sont des options **top-level** (dans `test:` ou dans `projects[].test:`). Plus de `poolOptions: { forks: { singleFork: true } }` (typage refuse), voir le [migration guide](https://vitest.dev/guide/migration/)
- **Le `globalSetup` crée autant de bases que `maxWorkers`**
- **`server-only` n'a pas d'implémentation hors du bundler Next** : `resolve.alias` de `vitest.config.ts` le remplace par `__mocks__/server-only.ts`, un module vide. Sans cet alias, tout test qui importe une Server Action ou un module protégé échoue dès l'import
