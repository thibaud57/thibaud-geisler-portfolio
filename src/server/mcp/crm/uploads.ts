import "server-only"

import { assertNever } from "@/lib/assert-never"
import { companyIdSchema, type CompanyId } from "@/lib/ids"
import { discardOrphanAssets } from "@/server/assets/orphans"
import { setCompanyLogo } from "@/server/crm/companies"
import { storeCompanyLogo } from "@/server/company-logo/fetch-company-logo"
import {
  MIN_ICON_SIZE,
  normalizeIcon,
  type IconFailure,
} from "@/server/company-logo/normalize-icon"
import { fileCascade } from "@/server/mcp/entity-definition"
import { notFoundMessage } from "@/server/mcp/results"
import {
  IMAGE_UPLOAD_TYPES,
  type DomainUploads,
  type StoredUpload,
  type UploadStoreError,
  type UploadTarget,
} from "@/server/mcp/upload/targets"
import { findCompanySlug } from "@/server/queries/companies"
import { fail, ok, type DomainResult } from "@/server/result"

import { refreshCompanyLogoCaches } from "./entities/company"

const DOCS = `Targets: { entity: "company", id, slot: "logo" } replaces the logo of the company (png, jpeg or webp, at least ${MIN_ICON_SIZE} px on its longer side) and deletes the previous one when no other record references it. The image is converted to a PNG. The company needs no website. The answer of the upload gives the key of the new logo, which is the logoFilename of the company.`

type Resolution = { message: string } | { id: CompanyId }

function resolveTarget(target: UploadTarget): Resolution {
  if (target.kind === "file") {
    return {
      message:
        'The CRM has no fixed file to replace. Pass entity "company", id and slot "logo" for the logo of a company.',
    }
  }
  if (target.slot !== "logo") {
    return { message: `Unknown slot "${target.slot}" for a company: use "logo".` }
  }
  if (target.name !== undefined) return { message: "A logo takes no name: leave name out." }

  const id = companyIdSchema.safeParse(target.id)
  return id.success ? { id: id.data } : { message: notFoundMessage("crm", "company") }
}

// Le ticket n'est émis qu'après `check` : une cible illisible au PUT trahit un bug, pas un cas d'usage.
function companyIdOrThrow(target: UploadTarget): CompanyId {
  const resolution = resolveTarget(target)
  if ("message" in resolution) throw new Error(resolution.message)
  return resolution.id
}

// La raison nomme la correction : la route la rend telle quelle à l'agent.
function rejectionReason(failure: IconFailure): string {
  switch (failure.message) {
    case "icon_too_small":
      return `The logo is too small: its longer side is ${failure.size} px and it needs at least ${MIN_ICON_SIZE} px. Send a larger image.`
    case "icon_unreadable":
      return "The logo could not be read as an image. Send a valid png, jpeg or webp image."
    default:
      return assertNever(failure)
  }
}

// Seul `store` connaît la clé écrite : si l'entreprise a disparu entre-temps, l'objet qu'il vient d'écrire part avec elle.
async function attachLogo(
  id: CompanyId,
  key: string,
): Promise<DomainResult<StoredUpload, UploadStoreError>> {
  const attached = await setCompanyLogo(id, key)
  if (!attached.ok) {
    await discardOrphanAssets([key])
    return fail({ code: "target_gone" })
  }
  refreshCompanyLogoCaches()
  // Sans chemin public : la route ne sert le logo que d'une entreprise à projet publié.
  return ok({ key, path: null, cascade: fileCascade(attached.value.removedFiles) })
}

export const crmUploads: DomainUploads = {
  docs: DOCS,
  entities: ["company"],
  slots: { logo: IMAGE_UPLOAD_TYPES },
  files: {},
  async check(target) {
    const resolution = resolveTarget(target)
    if ("message" in resolution) return resolution.message

    const company = await findCompanySlug(resolution.id)
    return company === null ? notFoundMessage("crm", "company") : null
  },
  async store(target, { bytes }) {
    const id = companyIdOrThrow(target)
    // Relue au PUT : l'entreprise a pu disparaître depuis l'émission du ticket.
    const company = await findCompanySlug(id)
    if (company === null) return fail({ code: "target_gone" })

    const normalized = await normalizeIcon(Buffer.from(bytes))
    if (!normalized.ok) return fail({ code: "file_rejected", reason: rejectionReason(normalized) })

    const key = await storeCompanyLogo(company.slug, normalized.icon.png)
    return attachLogo(id, key)
  },
}
