---
name: infra-ops
description: Opérations Docker et Database (Prisma/Postgres). Couvre `docker-up/down`, `db` (readiness), `db-migrate LABEL`, `db-reset`, `db-studio`, `db-seed`, `db-dump`, `db-restore`. Jamais d'auto-invocation par Claude, uniquement sur demande explicite, car effets de bord destructifs possibles (db-reset = DROP de la DB dev).
disable-model-invocation: true
allowed-tools: Bash(just docker-up), Bash(just docker-down), Bash(just db), Bash(just db-migrate *), Bash(just db-reset), Bash(just db-studio), Bash(just db-seed), Bash(just db-dump), Bash(just db-restore *)
---

# infra-ops - Opérations Docker + Database

Ta mission est d'exécuter des opérations Docker et Database selon la demande explicite de l'utilisateur.

## Workflow

- **Docker** : `just docker-up` lance le compose complet pour valider l'image, pas pour le dev quotidien. `just docker-down` arrête le profil validation, sans supprimer le volume `portfolio_pgdata` : les données Postgres persistent
- **Readiness** : `just db` est idempotent, safe à relancer
- **Reset** : `just db-reset` drop, recrée et migre, sans données (`just db-seed` ou `just db-restore` ensuite) ; `[confirm]` de Just demande confirmation
- **Seed** : `just db-seed` refuse une base qui porte déjà des projets
- **Dump** : `just db-dump` est non destructif, écrit dans `dumps/`
- **Restore** : `just db-restore <fichier>` sur une base vidée par `db-reset` seulement, `pg_restore` empile sinon

## Règles

- **Jamais d'auto-invocation** : l'utilisateur doit l'avoir demandé explicitement
- **Pas de recette pour la base de test** : la suite d'intégration la recrée et la migre à chaque run (`vitest.global-setup.ts`)
- `db-reset` → confirmer que l'environnement est bien celui ciblé (jamais en prod), rappeler que ça drop tout
- `db-migrate` sans LABEL (snake-case, ex: `add-project-slug`) → demander le label avant de lancer (Prisma bloque interactivement sinon)
- `db-studio` en background uniquement
