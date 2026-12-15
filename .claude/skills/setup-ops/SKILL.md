---
name: setup-ops
description: Installe et diagnostique l'environnement local. À invoquer au premier clone, après un pull qui change les dépendances, ou pour diagnostiquer un problème d'environnement.
allowed-tools: Bash(just install), Bash(just setup), Bash(just check)
---

# setup-ops - Installation et diagnostics d'environnement

Ta mission est d'installer les dépendances, préparer l'environnement local, ou diagnostiquer son état.

## Input

L'utilisateur précise : **install**, **setup**, ou **check**. Par défaut : `check`.

## Règles

- `setup` safe à relancer (install idempotent, db readiness idempotent)
- `check` diagnostique uniquement, jamais d'opération d'écriture
- Sans `.env`, toute recette échoue avant d'atteindre `check` (`set dotenv-required`) : le hook SessionStart signale `⚠️  .env manquant`. Suggérer `cp .env.example .env` + remplir les secrets
- Si `check` signale `⚠️  PostgreSQL non accessible` → suggérer `just db` (Postgres up + migrate deploy). NE PAS suggérer `just docker-up` (réservé validation image).
