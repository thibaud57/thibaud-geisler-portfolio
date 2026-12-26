---
name: setup-ops
description: Installe et diagnostique l'environnement local. À invoquer au premier clone, après un pull qui change les dépendances, ou pour diagnostiquer un problème d'environnement.
allowed-tools: Bash(just install), Bash(just setup), Bash(just check)
---

# setup-ops - Installation et diagnostics d'environnement

Ta mission est d'installer les dépendances, préparer l'environnement local, ou diagnostiquer son état.

## Recettes

Liste complète : `just --list`.

- **`just check`** : diagnostic seul, jamais d'écriture ; une sortie vide veut dire rien à signaler
- **`just install`** : dépendances seules, après un pull qui change `package.json` ou le lockfile
- **`just setup`** : dépendances puis base prête, idempotent ; au premier clone, à la place de `install`. Les données de dev fictives se posent ensuite par `db-seed` (côté infra)

Sous `CHECKOUT_ISOLATION=true` (worker d'agent-os, sans Docker), `setup` crée la base propre au worktree et `check` la sonde à la place des contrôles Docker.

## Workflow

1. Lancer `just check` (action par défaut), sauf si l'utilisateur demande explicitement `install` ou `setup`
2. Traiter chaque point signalé : dépendances absentes par `just install`, base inaccessible par `just db`
3. Relancer `just check` jusqu'à une sortie vide

## Règles

- **Fichier d'env** : `check` ne le signale jamais (`set dotenv-required` fait échouer toute recette avant), le hook SessionStart le signale. Suggérer `cp .env.example .env` puis remplir les secrets
- **Base** : pour un PostgreSQL inaccessible, `just db`, jamais `just docker-up` (réservé à la validation du compose)
- **Prérequis du poste** : Node et pnpm aux versions de `devEngines` (`package.json`), Docker pour la base
