import "server-only"
import { createHash } from "node:crypto"

import type { ProjectType } from "@/generated/prisma/client"
import { normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { buildAssetKey, projectAssetFolder } from "@/lib/asset-keys"
import { buildAssetUrl, FIXED_ASSETS, type FixedAssetName } from "@/lib/assets"
import { projectIdSchema, type ProjectId } from "@/lib/ids"
import { keysOf } from "@/lib/keys-of"
import { putAsset } from "@/server/assets/buckets"
import { discardOrphanAssets } from "@/server/assets/orphans"
import { getContentType } from "@/server/assets/serve-asset"
import { fileCascade } from "@/server/mcp/entity-definition"
import { notFoundMessage, revalidateTagMax } from "@/server/mcp/results"
import {
  EXTENSION_OF_TYPE,
  IMAGE_UPLOAD_TYPES,
  uploadContentTypeOf,
  type DomainUploads,
  type StoredUpload,
  type UploadContentType,
  type UploadStoreError,
  type UploadTarget,
} from "@/server/mcp/upload/targets"
import { invalidateProjectCaches, setProjectCover } from "@/server/portfolio/projects"
import { findProjectAssetFolder } from "@/server/queries/projects"
import { fail, ok, type DomainResult } from "@/server/result"

const HASH_LENGTH = 12
// Le nom entre dans la clé : borné, la clé entière ne dépasse pas 1 024 caractères.
const NAME_MAX_LENGTH = 60

const FIXED_FILE_TYPES: Record<string, UploadContentType> = Object.fromEntries(
  keysOf(FIXED_ASSETS).map((name) => {
    const type = uploadContentTypeOf(getContentType(FIXED_ASSETS[name]))
    if (type === undefined) throw new Error(`The fixed asset ${name} has no uploadable type`)
    return [name, type]
  }),
)

const isFixedAsset = (file: string): file is FixedAssetName => Object.hasOwn(FIXED_ASSETS, file)

const FIXED_FILE_NAMES = keysOf(FIXED_ASSETS)

const DOCS = `Targets: { entity: "project", id, slot: "cover" } replaces the cover of the project (png, jpeg or webp) and deletes the previous one when no other record references it; a published project changes online at once. { entity: "project", id, slot: "image", name } adds an image (png, jpeg or webp) to the folder of the project and writes no field: name is a short label that becomes part of the file name, and the answer of the upload gives the path to cite in a case study with portfolio_update. { file } replaces a fixed file of the site, whose type its extension sets: ${Object.entries(
  FIXED_FILE_TYPES,
)
  .map(([name, type]) => `${name} (${EXTENSION_OF_TYPE[type]})`)
  .join(", ")}.`

interface UploadFile {
  bytes: Uint8Array
  contentType: UploadContentType
}

type PortfolioTarget =
  | { kind: "cover"; id: ProjectId }
  | { kind: "image"; id: ProjectId; name: string }
  | { kind: "file"; file: FixedAssetName }

type Resolution = { message: string } | { target: PortfolioTarget }

const normalizedName = (name: string): string =>
  normalizeForSearch(name)
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, NAME_MAX_LENGTH)
    .replace(/^-+|-+$/g, "")

// Un id vide ne désigne aucun projet : même réponse qu'un projet absent.
function projectTarget(rawId: string, build: (id: ProjectId) => PortfolioTarget): Resolution {
  const id = projectIdSchema.safeParse(rawId)
  return id.success
    ? { target: build(id.data) }
    : { message: notFoundMessage("portfolio", "project") }
}

function resolveRecord(target: Extract<UploadTarget, { kind: "record" }>): Resolution {
  if (target.entity !== "project") {
    return {
      message: `Unknown entity "${target.entity}": only "project" takes a file here. Pass entity "project", or file for a fixed file of the site.`,
    }
  }
  switch (target.slot) {
    case "cover":
      return target.name === undefined
        ? projectTarget(target.id, (id) => ({ kind: "cover", id }))
        : { message: "A cover takes no name: leave name out." }
    case "image": {
      const name = normalizedName(target.name ?? "")
      return name === ""
        ? {
            message:
              'A case study image needs a name made of letters or digits (e.g. "architecture"): pass name.',
          }
        : projectTarget(target.id, (id) => ({ kind: "image", id, name }))
    }
    default:
      return {
        message: `Unknown slot "${target.slot}" for a project: use "cover" or "image".`,
      }
  }
}

function resolveTarget(target: UploadTarget): Resolution {
  if (target.kind === "record") return resolveRecord(target)
  return isFixedAsset(target.file)
    ? { target: { kind: "file", file: target.file } }
    : {
        message: `Unknown file "${target.file}": use one of ${FIXED_FILE_NAMES.join(", ")}.`,
      }
}

// Le ticket n'est émis qu'après `check` : une cible illisible au PUT trahit un bug, pas un cas d'usage.
function resolvedOrThrow(target: UploadTarget): PortfolioTarget {
  const resolution = resolveTarget(target)
  if ("message" in resolution) throw new Error(resolution.message)
  return resolution.target
}

const stored = (key: string, removedFiles: readonly string[] = []): StoredUpload => ({
  key,
  path: buildAssetUrl(key),
  cascade: fileCascade(removedFiles),
})

// Le hash du contenu dans le nom : le cache d'un an reste juste, et un même fichier retombe sur la même clé.
function contentKey(
  project: { slug: string; type: ProjectType },
  stem: string,
  { bytes, contentType }: UploadFile,
): string {
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, HASH_LENGTH)
  return buildAssetKey({
    folder: projectAssetFolder(project.type),
    slug: project.slug,
    filename: `${stem}-${hash}.${EXTENSION_OF_TYPE[contentType]}`,
  })
}

// Seul `store` connaît la clé écrite : si la fiche a disparu entre-temps, l'objet qu'il vient d'écrire part avec elle.
async function attachCover(
  id: ProjectId,
  key: string,
): Promise<DomainResult<StoredUpload, UploadStoreError>> {
  const attached = await setProjectCover(id, key)
  if (!attached.ok) {
    await discardOrphanAssets([key])
    return fail({ code: "target_gone" })
  }
  invalidateProjectCaches(revalidateTagMax)
  return ok(stored(key, attached.value.removedFiles))
}

// `attach` rattache l'objet écrit à la fiche : seul l'emplacement sait comment.
async function storeInProject(
  id: ProjectId,
  stem: string,
  attach: (key: string) => Promise<DomainResult<StoredUpload, UploadStoreError>>,
  file: UploadFile,
): Promise<DomainResult<StoredUpload, UploadStoreError>> {
  // Relue au PUT : la fiche a pu disparaître depuis l'émission du ticket.
  const project = await findProjectAssetFolder(id)
  if (project === null) return fail({ code: "target_gone" })

  const key = contentKey(project, stem, file)
  await putAsset(key, file.bytes, file.contentType)
  return attach(key)
}

export const portfolioUploads: DomainUploads = {
  docs: DOCS,
  slots: { cover: IMAGE_UPLOAD_TYPES, image: IMAGE_UPLOAD_TYPES },
  files: FIXED_FILE_TYPES,
  async check(target) {
    const resolution = resolveTarget(target)
    if ("message" in resolution) return resolution.message
    if (resolution.target.kind === "file") return null

    const project = await findProjectAssetFolder(resolution.target.id)
    return project === null ? notFoundMessage("portfolio", "project") : null
  },
  async store(target, file) {
    const resolved = resolvedOrThrow(target)
    switch (resolved.kind) {
      case "file": {
        const key = FIXED_ASSETS[resolved.file]
        await putAsset(key, file.bytes, file.contentType)
        return ok(stored(key))
      }
      case "cover":
        return storeInProject(resolved.id, "cover", (key) => attachCover(resolved.id, key), file)
      case "image":
        return storeInProject(
          resolved.id,
          resolved.name,
          (key) => Promise.resolve(ok(stored(key))),
          file,
        )
      default:
        return assertNever(resolved)
    }
  },
}
