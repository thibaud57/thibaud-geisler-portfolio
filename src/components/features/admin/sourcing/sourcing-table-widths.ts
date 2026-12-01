// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

export const SOURCING_COLUMN_WIDTHS = {
  pick: 48,
  name: 296,
  run: 120,
  relevance: 120,
  family: 168,
  freshness: 128,
  zone: 128,
  contact: 176,
  createdAt: 112,
} as const

export const SOURCING_SKELETON_WIDTHS: readonly number[] = Object.values(SOURCING_COLUMN_WIDTHS)
