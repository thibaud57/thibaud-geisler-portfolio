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

export const maxSizeMb = (maxBytes: number): number => maxBytes / BYTES_PER_MB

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
