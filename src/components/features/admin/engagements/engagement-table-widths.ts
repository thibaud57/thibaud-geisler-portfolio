// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, skeletonWidths } from "@/lib/admin/table-widths"

export const ENGAGEMENT_COLUMN_WIDTHS = {
  engagement: 176,
  contract: 112,
  role: 192,
  period: 168,
  journal: 96,
  tracking: 216,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export const ENGAGEMENT_SKELETON_WIDTHS: readonly number[] = skeletonWidths(
  ENGAGEMENT_COLUMN_WIDTHS,
  ["engagement"],
  ["contract", "role", "period", "journal", "tracking"],
)
