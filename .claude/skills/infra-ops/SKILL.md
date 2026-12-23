---
name: infra-ops
description: Opérations Docker et base de données locale (Prisma, PostgreSQL) : compose, readiness, migrations, seed, dump et restore. Jamais d'auto-invocation par Claude, uniquement sur demande explicite, car effets de bord destructifs possibles (drop de la base de dev).
disable-model-invocation: true
allowed-tools: Bash(just docker-up), Bash(just docker-down), Bash(just db), Bash(just db-migrate *), Bash(just db-reset), Bash(just db-studio), Bash(just db-seed), Bash(just db-dump), Bash(just db-restore *)
---

# infra-ops - Opérations Docker + Database

Ta mission est d'exécuter des opérations Docker et Database selon la demande explicite de l'utilisateur.

## Docker

- **`just docker-up`** : lance le compose complet pour valider l'image, pas pour le dev quotidien
- **`just docker-down`** : arrête le profil validation, sans supprimer le volume `portfolio_pgdata` : les données Postgres persistent

## Base locale

- **`just db`** : Postgres prêt et migrations appliquées, idempotent, safe à relancer
- **`just db-migrate <label>`** : crée et applique une migration
- **`just db-reset`** : drop, recrée et migre, sans données (`db-seed` ou `db-restore` ensuite) ; `[confirm]` de Just demande confirmation
- **`just db-seed`** : refuse une base qui porte déjà des projets
- **`just db-dump`** : non destructif, écrit dans `dumps/`
- **`just db-restore <fichier>`** : sur une base vidée par `db-reset`, refuse une base qui porte déjà des entreprises ou des projets
- **`just db-studio`** : en background uniquement

## Règles

- **Jamais d'auto-invocation** : l'utilisateur doit l'avoir demandé explicitement
- **`db-reset`** : confirmer que l'environnement est bien celui ciblé (jamais en prod) et rappeler que ça drop tout
- **`db-migrate` sans label** : demander le label (snake-case, ex : `add-project-slug`) avant de lancer, Prisma bloque en interactif sinon
- **Pas de recette pour la base de test** : la suite d'intégration la recrée et la migre à chaque run (`vitest.global-setup.ts`)
