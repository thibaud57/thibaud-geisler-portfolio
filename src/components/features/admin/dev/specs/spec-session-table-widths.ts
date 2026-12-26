// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

export const SPEC_SESSION_COLUMN_WIDTHS = {
  session: 256,
  project: 144,
  type: 128,
  updatedAt: 120,
  status: 120,
  result: 104,
} as const

// Aucune colonne d'actions : `skeletonWidths` en poserait une.
export const SPEC_SESSION_SKELETON_WIDTHS: readonly number[] = Object.values(
  SPEC_SESSION_COLUMN_WIDTHS,
)
