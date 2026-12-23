---
name: git-ops
description: Opérations git conformes au workflow du projet : branches de travail et hotfix, commits Conventional, PRs, merge en squash, release-please. Jamais d'auto-invocation car effets de bord irréversibles (commit, push, PR, merge).
disable-model-invocation: true
allowed-tools: Bash(git *), Bash(gh *)
---

# git-ops - Workflow git projet

Ta mission est d'effectuer des opérations git selon le workflow documenté (PRODUCTION.md). Types de commit et nommage des branches : convention Git commune (CLAUDE.md user § Git & intégration).

## Flux

```
<type>/<slug> → develop → main   (flux normal, fin d'epic)
hotfix/<slug> → main             (flux hotfix, bug critique prod)
```

- **Tag et déploiement** : release-please pose le tag `vX.Y.Z` depuis `main`, le tag déclenche le déploiement. Release, checklist et rollback : PRODUCTION.md.
- **Resync de `develop`** : après chaque tag ou promotion sans release : PRODUCTION.md § Flux Release.

## Opérations

### Créer une branche de travail

1. Vérifier la branche courante : `git branch --show-current`
2. Se positionner sur develop + pull : `git checkout develop && git pull origin develop`
3. Créer : `git checkout -b <type>/<slug>`

### Créer une branche hotfix

1. Se positionner sur main + pull : `git checkout main && git pull origin main`
2. Créer : `git checkout -b hotfix/<slug>`

### Commit

1. Lire `git diff --staged` pour comprendre les changements
2. `git commit -m "type(scope): description"`

### PR de travail vers develop

1. Push : `git push -u origin <type>/<slug>`
2. `gh pr create --base develop --title "..." --body "..."`
3. Body : Summary (1-3 bullets) + Test plan (checklist)

### PR vers main (promotion develop ou hotfix)

Cf. PRODUCTION.md § Convention Commits.

### Merge

PR de travail et hotfix : `gh pr merge <n> --squash --body "" --delete-branch`.
