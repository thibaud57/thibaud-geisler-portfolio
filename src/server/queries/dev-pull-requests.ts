import "server-only"

import type { Prisma } from "@/generated/prisma/client"

// Dans leur module : les lectures des cartes importent celles des sessions, qui ne peuvent pas les importer en retour,
// un select lu au chargement du module ne supportant pas ce cycle.
export const devPullRequestSelect = {
  number: true,
  url: true,
  state: true,
} as const satisfies Prisma.DevPullRequestSelect

/** Celle d'une session de specs : ses liens se tirent aussi du dépôt de la pull request. */
export const devSpecPullRequestSelect = {
  ...devPullRequestSelect,
  repo: true,
} as const satisfies Prisma.DevPullRequestSelect
