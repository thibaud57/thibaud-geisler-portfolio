---
paths:
  - "package.json"
  - "pnpm-workspace.yaml"
---

# pnpm : transitive figée dans le lockfile

## Gotchas
- **Une transitive figée dans le lockfile ne se met à jour par aucune commande de mise à jour** : ni `pnpm update <pkg> --depth Infinity`, ni `pnpm dedupe`, ni `pnpm install --force/--lockfile-only/--fix-lockfile`. Hors `overrides`, seule une re-résolution complète (lockfile supprimé) la débloque, en remontant toutes les autres (vérifié le 2026-09-05 sur `vite@8.0.8`, passé à 8.2.2 en résolution fraîche)
