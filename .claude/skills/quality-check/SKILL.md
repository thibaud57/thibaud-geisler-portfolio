---
name: quality-check
description: Lance les gates qualité du code (lint, typage, tests, build, audit des dépendances) et rapporte les résultats. À invoquer après modification de code, avant commit/PR, ou sur demande ("lance les tests", "check le code", "valide le build", "audit les deps").
allowed-tools: Bash(just lint), Bash(just lint-workflows), Bash(just format), Bash(just typecheck), Bash(just test), Bash(just test-unit), Bash(just test-integration), Bash(just test-watch), Bash(just vitest *), Bash(just build), Bash(just audit)
---

# quality-check - Vérifications qualité

Ta mission est de lancer les vérifications qualité du projet et reporter les résultats.

## Input

Optionnel : l'utilisateur précise un check (une recette Quality de `just --list`) ou un niveau. Sinon, jouer le niveau qui convient de § Niveaux de vérification.

## Niveaux de vérification

Niveaux définis dans le CLAUDE.md user § Tests. Recettes de ce projet :

| Niveau | Recettes |
|--------|----------|
| Ciblé | `just vitest <fichier, dossier ou -t motif>` |
| Léger | `just lint`, `just typecheck`, puis `just vitest` sur les dossiers `src/` des domaines modifiés ; `just build` si une page, un layout ou la config Next change |
| Complet | `just lint`, `just typecheck`, `just test`, `just build` |

Prérequis des tests d'intégration (`test`, `test-integration`, `vitest` sur un fichier `.integration.test.*`) : `just db` (PostgreSQL et migrations). Il n'est pas dans les `allowed-tools` : il applique les migrations à la base de dev.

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

- Stopper au premier échec, afficher l'output brut sans troncature
- `test-watch` toujours en background
- `audit` hors de l'enchaînement par défaut : il **sort en code 1 dès qu'une vulnérabilité est trouvée**, ce qui déclencherait le « stopper au premier échec » sur des CVE que la CI elle-même ne bloque pas (`continue-on-error`). Le rapporter comme une information à lire, pas comme un échec : préciser la sévérité, le paquet concerné, et si ce paquet est une dépendance de développement ou un transitif jamais chargé en production
- Si `lint` échoue sur le formatage (`pnpm format:check`) → `just format` pour corriger, puis relancer `lint`
