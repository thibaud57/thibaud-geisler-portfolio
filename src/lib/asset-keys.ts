import type { InvoiceFileExtension } from "@/lib/comptabilite/invoice-files"
import type { ProjectType } from "@/generated/prisma/client"
import type { ActivityReportId, WorkstreamId } from "@/lib/ids"
import type { DeliverableExtension } from "@/lib/missions/deliverable-files"
import type { MissionDocumentExtension } from "@/lib/missions/document-files"

// Sans Zod, à la différence de `@/lib/schemas/asset` : `buildAssetUrl` s'en sert dans des composants
// client des pages publiques, qui embarqueraient sinon Zod et son test `new Function`, refusé par la CSP.

// Miroir du schema `freelance` (ADR-011) : une clé qui y commence vit sur portfolio-admin.
export function isAdminAssetKey(key: string): boolean {
  return key.startsWith("freelance/")
}

export const COMPANY_LOGO_FOLDER = "freelance/crm/entreprises"

// Seule exception du bucket admin : le logo d'une entreprise s'affiche sur la vitrine, la route
// publique le sert donc sans session, tout en le laissant dans le bucket du CRM.
export function isCompanyLogoKey(key: string): boolean {
  return key.startsWith(`${COMPANY_LOGO_FOLDER}/`)
}

// Servie par la route gardée /admin/api/assets : tout portfolio-admin, moins l'exception ci-dessus.
export function isGuardedAssetKey(key: string): boolean {
  return isAdminAssetKey(key) && !isCompanyLogoKey(key)
}

const PROJECT_FOLDERS = ["projets/client", "projets/personal"] as const

// Un segment de clé : premier caractère alphanumérique, ce qui exclut `.` et `..`, aucun séparateur.
export const ASSET_SEGMENT_PATTERN = /^[a-z0-9][a-z0-9._-]*$/i

// Forme exacte `projets/{client,personal}/<slug>/<fichier>` : un préfixe seul laisserait passer `..`.
export function isProjectAssetKey(key: string): boolean {
  const [root, kind, ...rest] = key.split("/")
  return (
    PROJECT_FOLDERS.some((folder) => folder === `${root}/${kind}`) &&
    rest.length === 2 &&
    rest.every((segment) => ASSET_SEGMENT_PATTERN.test(segment))
  )
}

// Arborescence ADR-011, deux buckets :
//   branding/<fichier>                              → logos et portrait (portfolio-assets)
//   documents/cv/<fichier>                          → CV par locale (portfolio-assets)
//   projets/{client,personal}/<slug>/<fichier>      → couvertures et captures de projets (portfolio-assets)
//   freelance/crm/entreprises/<slug>/<fichier>      → logo d'entreprise (portfolio-admin, lu aussi par la vitrine)
export const FOLDERS_WITH_SLUG = [
  "projets/client",
  "projets/personal",
  COMPANY_LOGO_FOLDER,
] as const
export const FOLDERS_WITHOUT_SLUG = ["branding", "documents/cv"] as const
export const ASSET_FOLDERS = [...FOLDERS_WITH_SLUG, ...FOLDERS_WITHOUT_SLUG] as const

export type FolderWithSlug = (typeof FOLDERS_WITH_SLUG)[number]
export type FolderWithoutSlug = (typeof FOLDERS_WITHOUT_SLUG)[number]
export type AssetFolder = FolderWithSlug | FolderWithoutSlug

export function projectAssetFolder(type: ProjectType): FolderWithSlug {
  return type === "CLIENT" ? "projets/client" : "projets/personal"
}

// Ces dossiers ne vivent dans aucune colonne : leur chemin est écrit en dur dans le code du site
// (logo navbar, portrait à propos, JSON-LD, liens de CV), donc rien ne peut vérifier leur usage.
export function isHardcodedAssetKey(key: string): boolean {
  return (FOLDERS_WITHOUT_SLUG as readonly string[]).some((folder) => key.startsWith(`${folder}/`))
}

// Pièces de mission (bucket admin) : gardées par la route admin, hors `ASSET_FOLDERS` car le jeton
// de la clé, et non un nom saisi, fait le fichier.
export const MISSION_FOLDER = "freelance/missions"

export function contractDocumentKey(token: string, extension: MissionDocumentExtension): string {
  return `${MISSION_FOLDER}/pieces/${token}.${extension}`
}

export function activityReportDocumentKey(
  reportId: ActivityReportId,
  token: string,
  extension: MissionDocumentExtension,
): string {
  return `${MISSION_FOLDER}/cra/${reportId}/${token}.${extension}`
}

export function deliverableFileKey(
  workstreamId: WorkstreamId,
  token: string,
  extension: DeliverableExtension,
): string {
  return `${MISSION_FOLDER}/livrables/${workstreamId}/${token}.${extension}`
}

// Factures (bucket admin), sur le même principe que les pièces de mission.
export const ACCOUNTING_FOLDER = "freelance/comptabilite"

export function invoiceFileKey(token: string, extension: InvoiceFileExtension): string {
  return `${ACCOUNTING_FOLDER}/factures/${token}.${extension}`
}

// Seules les clés servies sans le cache d'un an s'écrasent : clés fixes (revalidées par ETag) et logos d'entreprise (jamais en cache).
export function isOverwritableAssetKey(key: string): boolean {
  return isHardcodedAssetKey(key) || isCompanyLogoKey(key)
}

export type AssetKeyInput =
  | { folder: FolderWithSlug; slug: string; filename: string }
  | { folder: FolderWithoutSlug; slug?: undefined; filename: string }

export function buildAssetKey(input: AssetKeyInput): string {
  return input.slug === undefined
    ? `${input.folder}/${input.filename}`
    : `${input.folder}/${input.slug}/${input.filename}`
}
