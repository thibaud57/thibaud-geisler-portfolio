import { BYTES_PER_MEBIBYTE } from "@/lib/file-limits"
import { type Extension, labelOf } from "@/lib/file-types"

const BYTES_PER_KB = 1024
const sizeFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 })

export const maxSizeMb = (maxBytes: number): number => maxBytes / BYTES_PER_MEBIBYTE

export const sizeLabel = (bytes: number): string =>
  bytes < BYTES_PER_MEBIBYTE
    ? `${Math.max(1, Math.round(bytes / BYTES_PER_KB))} Ko`
    : `${sizeFormat.format(bytes / BYTES_PER_MEBIBYTE)} Mo`

export const acceptAttribute = (extensions: readonly Extension[]): string =>
  extensions.map((extension) => `.${extension}`).join(",")

// `jpg` et `jpeg` partagent un libellé : l'ensemble les fond en un.
export function acceptedFormatsLabel(extensions: readonly Extension[]): string {
  const labels = new Set(extensions.map(labelOf))
  return new Intl.ListFormat("fr", { type: "disjunction" }).format(labels)
}

// `maxCount` : une zone qui prend plusieurs fichiers dit aussi combien.
export function acceptedFilesHint(
  extensions: readonly Extension[],
  maxBytes: number,
  maxCount?: number,
): string {
  const count = maxCount === undefined ? "" : `${maxCount} fichiers au plus, `
  return `${acceptedFormatsLabel(extensions)} · ${count}${maxSizeMb(maxBytes)} Mo maximum`
}
