// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, skeletonWidths } from "@/lib/admin/table-widths"

export const DEV_CARD_COLUMN_WIDTHS = {
  card: 272,
  project: 144,
  type: 104,
  priority: 104,
  status: 104,
  pullRequest: 64,
  updatedAt: 128,
  notes: 200,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export const DEV_CARD_SKELETON_WIDTHS: readonly number[] = skeletonWidths(
  DEV_CARD_COLUMN_WIDTHS,
  ["card"],
  ["project", "type", "priority", "status", "pullRequest", "updatedAt", "notes"],
)
