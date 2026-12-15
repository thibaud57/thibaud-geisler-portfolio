import { type Extension, extensionIn } from "@/lib/file-types"

// Types de l'écran Assets et de la route publique : tout est servi `inline`, sans script possible.
// Le SVG en est absent : servi inline, il exécuterait son script (XSS stocké).
export const ASSET_EXTENSIONS = [
  "png",
  "jpg",
  "jpeg",
  "webp",
  "pdf",
] as const satisfies readonly Extension[]

export type AssetExtension = (typeof ASSET_EXTENSIONS)[number]

export const assetExtensionOf = (filename: string): AssetExtension | null =>
  extensionIn(ASSET_EXTENSIONS, filename)

export const ASSET_EXTENSION_ERROR_MESSAGE = `Extension non autorisée (attendu : ${ASSET_EXTENSIONS.join(", ")})`
