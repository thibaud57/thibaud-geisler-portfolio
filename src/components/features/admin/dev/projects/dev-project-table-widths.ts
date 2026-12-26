// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, skeletonWidths } from "@/lib/admin/table-widths"

export const DEV_PROJECT_COLUMN_WIDTHS = {
  project: 224,
  status: 120,
  features: 104,
  current: 208,
  publicProjects: 136,
  journal: 88,
  cards: 80,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export const DEV_PROJECT_SKELETON_WIDTHS: readonly number[] = skeletonWidths(
  DEV_PROJECT_COLUMN_WIDTHS,
  ["project"],
  ["status", "features", "current", "publicProjects", "journal", "cards"],
)
