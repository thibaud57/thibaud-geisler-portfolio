// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

export const SOURCING_COLUMN_WIDTHS = {
  pick: 48,
  name: 304,
  relevance: 104,
  family: 136,
  freshness: 80,
  zone: 104,
  contact: 176,
  createdAt: 112,
} as const

export const SOURCING_SKELETON_WIDTHS: readonly number[] = Object.values(SOURCING_COLUMN_WIDTHS)
