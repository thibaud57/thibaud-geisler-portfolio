// Hors d'un module `"use client"`, dont un composant serveur ne lirait qu'une référence.
export const TILE_SIZE_CLASSES = {
  sm: "size-4 rounded-sm",
  md: "size-7 rounded-md",
  // Hauteur du titre et du sous-titre réunis dans l'en-tête d'une vue détail.
  lg: "size-12 rounded-lg",
} as const
