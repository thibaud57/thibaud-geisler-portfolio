// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, skeletonWidths } from "@/lib/admin/table-widths"

export const DEV_PROJECT_COLUMN_WIDTHS = {
  project: 224,
  status: 120,
  publicProjects: 192,
  journal: 96,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export const DEV_PROJECT_SKELETON_WIDTHS: readonly number[] = skeletonWidths(
  DEV_PROJECT_COLUMN_WIDTHS,
  ["project"],
  ["status", "publicProjects", "journal"],
)
