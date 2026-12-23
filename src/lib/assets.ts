import type { Locale } from "next-intl"

import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { isGuardedAssetKey, storedFolderOf } from "@/lib/asset-keys"
import { fileExtensionOf } from "@/lib/file-types"

// Route gardée par la session admin : tout le bucket admin s'y lit, logos compris.
export function buildGuardedAssetUrl(key: string): string {
  return `/admin/api/assets/${key}`
}

// URL d'un asset pour la vitrine : la route publique, sauf ce que seule la session peut lire.
export function buildAssetUrl(key: string): string {
  return isGuardedAssetKey(key) ? buildGuardedAssetUrl(key) : `/api/assets/${key}`
}

export function nameOfAssetKey(key: string): string {
  return key.split("/").at(-1) ?? key
}

function pathOfAssetKey(key: string): string {
  return key.split("/").slice(0, -1).join("/")
}

// Dernier segment du dossier : sur les clés profondes (freelance/crm/entreprises/<slug>/logo.png),
// c'est lui qui distingue deux fichiers de même nom, quand le début du chemin est commun à tous et
// se ferait tronquer en premier.
export function folderLabelOfAssetKey(key: string): string {
  return pathOfAssetKey(key).split("/").at(-1) ?? ""
}

export function isPdfAssetKey(key: string): boolean {
  return fileExtensionOf(key) === "pdf"
}

export function assetKeyMatchesQuery(key: string, query: string): boolean {
  const normalizedQuery = query.trim().toLowerCase()
  if (!normalizedQuery) return true
  // La clé entière aussi : une vue détail envoie sur l'écran Assets avec le chemin complet du
  // fichier, que ni le nom seul ni le dossier seul ne contiennent.
  return (
    key.toLowerCase().includes(normalizedQuery) ||
    nameOfAssetKey(key).toLowerCase().includes(normalizedQuery) ||
    pathOfAssetKey(key).toLowerCase().includes(normalizedQuery)
  )
}

// Référence stable d'un rendu à l'autre : useFacetedSearch mémoïse son filtrage sur ce prédicat,
// qu'une lambda recréée à chaque rendu invaliderait systématiquement.
export const matchesAssetSearch = (asset: { key: string }, query: string): boolean =>
  assetKeyMatchesQuery(asset.key, query)

export interface AssetTile {
  readonly key: string
  readonly size: number
  // Nom d'origine quand la clé porte un jeton.
  readonly name: string
  readonly usedBy: readonly string[]
}

export function folderLabelOfAsset(key: string): string {
  return storedFolderOf(key)?.label ?? pathOfAssetKey(key)
}

export const matchesAssetTile = (asset: AssetTile, query: string): boolean => {
  const needle = normalizeForSearch(query.trim())
  return matchesSearch(
    needle,
    asset.key,
    asset.name,
    folderLabelOfAsset(asset.key),
    ...asset.usedBy,
  )
}

// Les sept fichiers que le code du site cite en dur : seules cibles `{ file }` d'un dépôt par agent.
export const FIXED_ASSETS = {
  "cv-fr": "documents/cv/cv-thibaud-geisler-fr.pdf",
  "cv-en": "documents/cv/cv-thibaud-geisler-en.pdf",
  portrait: "branding/portrait.jpg",
  "logo-light": "branding/logo-horizontal-light.png",
  "logo-dark": "branding/logo-horizontal-dark.png",
  "favicon-light": "branding/favicon-light.png",
  "favicon-dark": "branding/favicon-dark.png",
} as const

export type FixedAssetName = keyof typeof FIXED_ASSETS

const CV_KEYS = {
  fr: FIXED_ASSETS["cv-fr"],
  en: FIXED_ASSETS["cv-en"],
} as const satisfies Record<Locale, string>

export const CV_DOWNLOAD_FILENAME = "CV_Thibaud_Geisler.pdf"

export function buildCvUrl(locale: Locale): string {
  return buildAssetUrl(CV_KEYS[locale])
}
