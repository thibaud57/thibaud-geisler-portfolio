// Sans "use client" : la page serveur en tire son squelette, les tables leurs largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, skeletonWidths } from "@/lib/admin/table-widths"

export const AUDIT_COLUMN_WIDTHS = {
  audit: 256,
  project: 144,
  status: 144,
  findings: 112,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export const FINDING_COLUMN_WIDTHS = {
  finding: 336,
  category: 128,
  audit: 128,
  severity: 104,
  state: 128,
  card: 72,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

// Page d'un audit : la colonne « Constat » y perd sa tuile et tient dans la colonne de gauche.
export const AUDIT_PAGE_FINDING_WIDTH = 304

export const AUDIT_SKELETON_WIDTHS: readonly number[] = skeletonWidths(
  AUDIT_COLUMN_WIDTHS,
  ["audit"],
  ["project", "status", "findings"],
)

export const FINDING_SKELETON_WIDTHS: readonly number[] = skeletonWidths(
  FINDING_COLUMN_WIDTHS,
  ["finding"],
  ["category", "audit", "severity", "state", "card"],
)
