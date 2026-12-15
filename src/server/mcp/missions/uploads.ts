import "server-only"

import { assertNever } from "@/lib/assert-never"
import {
  activityReportIdSchema,
  contractDocumentIdSchema,
  workstreamDeliverableIdSchema,
  type ActivityReportId,
  type ContractDocumentId,
  type WorkstreamDeliverableId,
} from "@/lib/ids"
import { contractDocumentLabel } from "@/lib/missions/mission-view"
import { toolLabelOf } from "@/lib/missions/activity-report-content"
import { fileCascade } from "@/server/mcp/entity-definition"
import { notFoundMessage } from "@/server/mcp/results"
import { resolvedOrThrow } from "@/server/mcp/upload/attach"
import {
  IMAGE_UPLOAD_EXTENSIONS,
  type DomainUploads,
  type StoredUpload,
  type UploadExtension,
  type UploadStoreError,
  type UploadTarget,
} from "@/server/mcp/upload/targets"
import { depositActivityReportDocument } from "@/server/missions/activity-report-documents"
import { attachContractDocumentFile } from "@/server/missions/contract-documents"
import type { MissionFileError } from "@/server/missions/storage"
import { attachDeliverableFile } from "@/server/missions/workstream-deliverables"
import { findContractDocumentForAdmin, findMissionReportForAdmin } from "@/server/queries/missions"
import {
  findDeliverableFileForAdmin,
  findWorkstreamItemForAdmin,
} from "@/server/queries/workstreams"
import { fail, ok, type DomainResult } from "@/server/result"

import { revalidateMissionPages } from "./invalidate"

const EXTENSIONS = [...IMAGE_UPLOAD_EXTENSIONS, "pdf"] as const satisfies readonly UploadExtension[]

const DOCS = `Targets: { entity: "workstream-deliverable", id, slot: "file" } gives the deliverable this file as its location (its address and its reference are cleared, the previous file is deleted). { entity: "contract-document", id, slot: "file" } replaces the file of an existing contract document (its id is in the document of a phase read with missions_fetch, entity phase): a new document is created in the admin. { entity: "activity-report", id, slot: "document", name } deposits the report tool "name", one of the tools the report expects (missions_fetch on the report lists them), and replaces the document of that tool. The answer of the upload gives the key of the stored file and the one it replaced.`

type Resolution =
  | { message: string }
  | { kind: "deliverable"; id: WorkstreamDeliverableId }
  | { kind: "document"; id: ContractDocumentId }
  | { kind: "report-document"; id: ActivityReportId; name: string }

const wrongSlot = (noun: string, slot: string): string => `A ${noun} takes the slot "${slot}".`

function resolveTarget(target: UploadTarget): Resolution {
  if (target.kind === "file") {
    return {
      message:
        'The missions domain has no fixed file to replace. Pass entity "workstream-deliverable", "contract-document" or "activity-report", with id and slot.',
    }
  }
  switch (target.entity) {
    case "workstream-deliverable": {
      if (target.slot !== "file") return { message: wrongSlot("deliverable", "file") }
      if (target.name !== undefined)
        return { message: "A deliverable file takes no name: leave name out." }
      const id = workstreamDeliverableIdSchema.safeParse(target.id)
      return id.success
        ? { kind: "deliverable", id: id.data }
        : { message: notFoundMessage("missions", "deliverable") }
    }
    case "contract-document": {
      if (target.slot !== "file") return { message: wrongSlot("contract document", "file") }
      if (target.name !== undefined)
        return { message: "A contract document file takes no name: leave name out." }
      const id = contractDocumentIdSchema.safeParse(target.id)
      return id.success
        ? { kind: "document", id: id.data }
        : { message: notFoundMessage("missions", "contract document") }
    }
    case "activity-report": {
      if (target.slot !== "document") return { message: wrongSlot("report", "document") }
      if (target.name === undefined) {
        return {
          message:
            "A report document needs name: the name of one of the tools the report expects. Call missions_fetch on the report to list them.",
        }
      }
      const id = activityReportIdSchema.safeParse(target.id)
      return id.success
        ? { kind: "report-document", id: id.data, name: target.name }
        : { message: notFoundMessage("missions", "report") }
    }
    default:
      return { message: `Unknown entity "${target.entity}" for the missions domain.` }
  }
}

type ReportRead = NonNullable<Awaited<ReturnType<typeof findMissionReportForAdmin>>>

// Le nom désigne un outil attendu du CRA, un seul : deux homonymes (client et cocontractant) se refusent avec la liste.
function expectedToolNamed(
  report: ReportRead,
  name: string,
): { tool: ReportRead["expectedTools"][number] } | { message: string } {
  const matches = report.expectedTools.filter((tool) => tool.name === name)
  const [tool] = matches
  if (tool !== undefined && matches.length === 1) return { tool }

  const labelOf = toolLabelOf(report.expectedTools)
  const expected = report.expectedTools.map(labelOf).join(", ")
  return {
    message:
      tool === undefined
        ? `The report does not expect a tool named "${name}". Expected tools: ${expected || "none"}. Call missions_upload again with one of these names.`
        : `Several expected tools of the report are named "${name}" (${matches.map(labelOf).join(", ")}). The report has two tools of the same name: deposit this one in the admin.`,
  }
}

async function checkRecord(resolution: Exclude<Resolution, { message: string }>) {
  switch (resolution.kind) {
    case "deliverable":
      return (await findWorkstreamItemForAdmin("workstream-deliverable", resolution.id)) === null
        ? "No deliverable has this id. Read the deliverables of a workstream with missions_fetch (entity workstream), then call missions_upload again."
        : null
    case "document":
      return (await findContractDocumentForAdmin(resolution.id)) === null
        ? "No contract document has this id. Read the id in the document of a phase with missions_fetch (entity phase), then call missions_upload again."
        : null
    case "report-document": {
      const report = await findMissionReportForAdmin(resolution.id, new Date())
      if (report === null) return notFoundMessage("missions", "report")
      const named = expectedToolNamed(report, resolution.name)
      return "message" in named ? named.message : null
    }
    default:
      return assertNever(resolution)
  }
}

// Le nom affiché du fichier : la fiche et l'extension du type, sans les caractères qu'un nom de fichier refuse.
const fileNameOf = (label: string, extension: UploadExtension): string =>
  `${label.replace(/[\\/:*?"<>|]/g, "-")}.${extension}`

const fileOf = (name: string, bytes: Uint8Array): File => new File([new Uint8Array(bytes)], name)

function rejection(error: { code: "not_found" } | MissionFileError): UploadStoreError {
  switch (error.code) {
    case "not_found":
      return { code: "target_gone" }
    case "file_empty":
      return { code: "file_rejected", reason: "The file is empty. Send a file with content." }
    case "file_too_large":
      return { code: "file_rejected", reason: "The file is too large. Send a smaller file." }
    case "file_type_mismatch":
      return {
        code: "file_rejected",
        reason:
          "The content of the file does not match its type. Send a real PNG, JPG, WebP or PDF.",
      }
    case "file_type_not_allowed":
      return { code: "file_rejected", reason: "This file type is not accepted for this target." }
    default:
      return assertNever(error)
  }
}

// `previous` : la clé qu'un remplacement retire, lue avant le dépôt ; elle n'est rendue que si le fichier a changé.
function stored(
  key: string,
  previous: string | null,
): DomainResult<StoredUpload, UploadStoreError> {
  revalidateMissionPages()
  return ok({
    key,
    path: null,
    cascade: fileCascade(previous === null || previous === key ? [] : [previous]),
  })
}

const keyOrThrow = (key: string | null | undefined): string => {
  if (key === null || key === undefined) throw new Error("The stored file has no key")
  return key
}

export const missionsUploads: DomainUploads = {
  docs: DOCS,
  entities: ["workstream-deliverable", "contract-document", "activity-report"],
  slots: { file: EXTENSIONS, document: EXTENSIONS },
  files: {},
  async check(target) {
    const resolution = resolveTarget(target)
    if ("message" in resolution) return resolution.message
    return checkRecord(resolution)
  },
  async store(target, { bytes, extension }) {
    const resolution = resolvedOrThrow(resolveTarget(target))
    switch (resolution.kind) {
      case "deliverable": {
        // Relue au PUT : le livrable a pu disparaître depuis l'émission du ticket.
        const item = await findWorkstreamItemForAdmin("workstream-deliverable", resolution.id)
        if (item === null) return fail({ code: "target_gone" })

        const previous = (await findDeliverableFileForAdmin(resolution.id))?.fileKey ?? null
        const attached = await attachDeliverableFile(
          resolution.id,
          fileOf(fileNameOf(item.label, extension), bytes),
        )
        if (!attached.ok) return fail(rejection(attached.error))
        const current = await findDeliverableFileForAdmin(resolution.id)
        return stored(keyOrThrow(current?.fileKey), previous)
      }
      case "document": {
        const document = await findContractDocumentForAdmin(resolution.id)
        if (document === null) return fail({ code: "target_gone" })

        const attached = await attachContractDocumentFile(
          resolution.id,
          fileOf(fileNameOf(contractDocumentLabel(document), extension), bytes),
        )
        if (!attached.ok) return fail(rejection(attached.error))
        const current = await findContractDocumentForAdmin(resolution.id)
        return stored(keyOrThrow(current?.fileKey), document.fileKey)
      }
      case "report-document": {
        const report = await findMissionReportForAdmin(resolution.id, new Date())
        if (report === null) return fail({ code: "target_gone" })

        const named = expectedToolNamed(report, resolution.name)
        if ("message" in named) return fail({ code: "target_gone" })

        const { tool } = named
        const previous = report.documents.find((document) => document.toolId === tool.id)
        const deposited = await depositActivityReportDocument(
          resolution.id,
          tool.id,
          fileOf(fileNameOf(tool.name, extension), bytes),
        )
        if (!deposited.ok) {
          const { error } = deposited
          return fail(
            error.code === "report_not_found" || error.code === "tool_not_expected"
              ? { code: "target_gone" }
              : rejection(error),
          )
        }
        const after = await findMissionReportForAdmin(resolution.id, new Date())
        const document = after?.documents.find((candidate) => candidate.id === deposited.value.id)
        return stored(keyOrThrow(document?.fileKey), previous?.fileKey ?? null)
      }
      default:
        return assertNever(resolution)
    }
  },
}
