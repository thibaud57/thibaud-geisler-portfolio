const BYTES_PER_MB = 1024 * 1024

// Capitalisation d'affichage seulement : une extension oubliée ici retombe sur sa forme majuscule brute.
const EXTENSION_LABELS: Readonly<Record<string, string>> = {
  png: "PNG",
  jpg: "JPG",
  jpeg: "JPG",
  webp: "WebP",
  svg: "SVG",
  pdf: "PDF",
}

const BYTES_PER_KB = 1024
const sizeFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 })

export const maxSizeMb = (maxBytes: number): number => maxBytes / BYTES_PER_MB

export const sizeLabel = (bytes: number): string =>
  bytes < BYTES_PER_MB
    ? `${Math.max(1, Math.round(bytes / BYTES_PER_KB))} Ko`
    : `${sizeFormat.format(bytes / BYTES_PER_MB)} Mo`

export const acceptAttribute = (extensions: readonly string[]): string =>
  extensions.map((extension) => `.${extension}`).join(",")

// `jpg` et `jpeg` partagent un libellé : l'ensemble les fond en un.
export function acceptedFormatsLabel(extensions: readonly string[]): string {
  const labels = new Set(
    extensions.map((extension) => EXTENSION_LABELS[extension] ?? extension.toUpperCase()),
  )
  return new Intl.ListFormat("fr", { type: "disjunction" }).format(labels)
}

export const acceptedFilesHint = (extensions: readonly string[], maxBytes: number): string =>
  `${acceptedFormatsLabel(extensions)} · ${maxSizeMb(maxBytes)} Mo maximum`
