---
paths:
  - ".github/workflows/*.{yml,yaml}"
---

# GitHub Actions : release et déploiement

## À faire
- **Un workflow par rôle** : `ci.yml` qualité, `release-please.yml` release et déclenchement du déploiement
- **Le déploiement est le job `deploy` de `release-please.yml`**, séparé de `ci.yml` et exécuté quand release-please crée une release (`release_created`) : il ne fait que le curl `api/compose.deploy` vers Dokploy, sans checkout ni build. Dokploy clone `main`, donc le commit de la release, et builde l'image sur le VPS. Voir PRODUCTION.md
- **`cancel-in-progress: false`** sur `release-please.yml` : une release interrompue laisserait un état incomplet
- **`timeout-minutes` dimensionné au job** : court pour `deploy`, qui n'est qu'un appel curl

## À éviter
- Un `GITHUB_TOKEN` intégré pour release-please : la CI de la PR de release ne tournerait pas sans approbation. release-please passe par le token de la GitHub App (PRODUCTION.md § Gestion des Secrets)
- Un `workflow_dispatch` de rollback par tag : Dokploy builde toujours le HEAD de `main`, un tag antérieur ne serait pas déployé. Le rollback est un hotfix puis un nouveau tag (PRODUCTION.md)
- Builder ou pousser l'image depuis un job GitHub : le build vit dans Dokploy

## Gotchas
- **`compose.redeploy` ne reclone pas** : c'est le « Rebuild » du dashboard, qui reconstruit le code du déploiement précédent. Après un merge, seul `compose.deploy` prend le nouveau HEAD de `main` (constaté le 2026-12-04)
- L'appel de déploiement se rejoue trois fois avec un délai croissant : un redémarrage de Dokploy pendant l'appel ne fait pas échouer la release. Ses secrets passent par `env:` du step
- `cancel-in-progress: false` ne met pas tous les runs en file : un groupe garde un seul run `pending`, qu'un nouveau run remplace. Sans effet ici : le run suivant reprend toute PR de release mergée restée sans release
