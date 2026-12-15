---
name: quality-check
description: Lance les vérifications qualité du code (lint, format, typecheck, tests, build, audit des dépendances). Appelle `just lint`, `just lint-workflows` pour les seuls workflows GitHub Actions, `just format` en cas d'échec de formatage, `just typecheck`, `just test` (ou granulaires `just test-unit`, `just test-integration`, `just test-watch`, ou ciblé `just vitest <chemin>`), `just build` pour vérifier que le bundle Next.js compile, et `just audit` pour les vulnérabilités des dépendances. À invoquer après modification de code, avant commit/PR, ou sur demande ("lance les tests", "check le code", "valide le build", "audit les deps").
allowed-tools: Bash(just lint), Bash(just lint-workflows), Bash(just format), Bash(just typecheck), Bash(just test), Bash(just test-unit), Bash(just test-integration), Bash(just test-watch), Bash(just vitest *), Bash(just build), Bash(just audit)
---

# quality-check - Vérifications qualité

Ta mission est de lancer les vérifications qualité du projet et reporter les résultats.

## Input

Optionnel : l'utilisateur peut préciser quel check (`lint`, `lint-workflows`, `format`, `typecheck`, `test`, `test-unit`, `test-integration`, `test-watch`, `vitest <chemin>`, `build`, `audit`). Sinon, enchaîner les 3 principaux (`lint` + `typecheck` + `test`). `format`, `build` et `audit` ne font PAS partie du workflow par défaut : à lancer à la demande ou avant PR sur `main`.

## Workflow

### Par défaut (tout enchaîner)

1. `just lint` : ESLint sur `src/`, Prettier en vérification, `prisma validate` sur le schéma, `actionlint` et zizmor sur `.github/`
2. `just typecheck` : `tsc --noEmit`
3. `just test` : unit + server + integration avec le plancher de couverture

Stopper au premier échec, afficher l'erreur brute sans troncature.

### Check ciblé

| Commande | Recette |
|---|---|
| lint | `just lint` (ESLint, Prettier en vérification, `prisma validate`, `actionlint`, zizmor ; ne corrige rien) |
| lint-workflows | `just lint-workflows` (`actionlint` puis zizmor sur `.github/`, déjà inclus dans `lint`) |
| format | `just format` (Prettier et `prisma format` réécrivent, à lancer si `lint` échoue sur le formatage) |
| typecheck | `just typecheck` |
| test | `just test` |
| test-unit | `just test-unit` (exclut `.integration.test.*`) |
| test-integration | `just test-integration` (uniquement `.integration.test.*`) |
| test-watch | `just test-watch` (background) |
| vitest | `just vitest <fichier, dossier ou option Vitest>` (`--project <nom>`, `-t <motif>`), sans couverture |
| build | `just build` (pas enchaîné par défaut, lourd) |
| audit | `just audit` (`pnpm audit --audit-level=high`, pas enchaîné par défaut) |

## Niveaux de vérification

Niveaux définis dans le CLAUDE.md user § Tests. Recettes de ce projet :

| Niveau | Recettes |
|--------|----------|
| Ciblé | `just vitest <fichier, dossier ou -t motif>` |
| Léger | `just lint`, `just typecheck`, puis `just vitest` sur les dossiers `src/` des domaines modifiés ; `just build` si une page, un layout ou la config Next change ; `just db` avant tout test d'intégration (PostgreSQL requis) |
| Complet | `just lint`, `just typecheck`, `just test`, `just build` |

## Surfaces partagées

- `prisma/schema.prisma` et `prisma/migrations/` : modèles et base de test de toute la suite d'intégration
- `src/lib/` et `src/server/` : code commun aux pages, actions, routes API et outils MCP
- `src/components/ui/` et `src/components/layout/` : composants de tous les écrans
- `src/testing/` : base de test, mocks Prisma et fixtures de tous les domaines
- `vitest.config.ts`, `vitest.*.ts` et `__mocks__/` : projets, setup et mocks de la suite
- `src/env.ts`, `src/proxy.ts`, `next.config.ts` et `tsconfig.json` : environnement, middleware et config de build
- `package.json`, `pnpm-lock.yaml` et `eslint.config.mjs` : dépendances et config lint
- `messages/` : catalogues FR et EN lus par toutes les pages
- `Justfile` et `.github/` : recettes et CI

## Règles

- Stopper au premier échec, afficher l'output brut
- `test-watch` toujours en background
- `build` à ne pas enchaîner automatiquement dans le workflow par défaut (lourd, utile avant PR `main` ou pour vérifier un bundle)
- `audit` à ne pas enchaîner automatiquement non plus : il **sort en code 1 dès qu'une vulnérabilité est trouvée**, ce qui déclencherait le « stopper au premier échec » sur des CVE que la CI elle-même ne bloque pas (`continue-on-error`). Le rapporter comme une information à lire, pas comme un échec : préciser la sévérité, le paquet concerné, et si ce paquet est une dépendance de développement ou un transitif jamais chargé en production
- Si `typecheck` échoue sur `PageProps` / `LayoutProps` → suggérer `pnpm exec next typegen` pour régénérer les types Next
- Si `lint` échoue sur le formatage (`pnpm format:check`) → suggérer `just format` pour corriger, puis relancer `lint`
