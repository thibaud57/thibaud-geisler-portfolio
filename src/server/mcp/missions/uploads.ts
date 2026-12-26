import "server-only"

import { assertNever } from "@/lib/assert-never"
import {
  activityReportIdSchema,
  contractDocumentIdSchema,
  type ActivityReportId,
  type ContractDocumentId,
} from "@/lib/ids"
import { contractDocumentLabel } from "@/lib/missions/mission-view"
import { toolLabelOf } from "@/lib/missions/activity-report-content"
import { notFoundMessage } from "@/server/mcp/results"
import { resolvedOrThrow } from "@/server/mcp/upload/attach"
import { fileOf, rejection, stored } from "@/server/mcp/upload/stored-file"
import {
  IMAGE_UPLOAD_EXTENSIONS,
  type DomainUploads,
  type UploadExtension,
  type UploadTarget,
} from "@/server/mcp/upload/targets"
import { depositActivityReportDocument } from "@/server/missions/activity-report-documents"
import { attachContractDocumentFile } from "@/server/missions/contract-documents"
import { findContractDocumentForAdmin, findMissionReportForAdmin } from "@/server/queries/missions"
import { fail } from "@/server/result"

import { revalidateAdminPages } from "@/lib/admin/revalidate"

import { activityReportRefusal } from "./delete-refusals"

const EXTENSIONS = [...IMAGE_UPLOAD_EXTENSIONS, "pdf"] as const satisfies readonly UploadExtension[]

const DOCS = `Targets: { entity: "contract-document", id, slot: "file" } deposits the file of a contract document, or replaces it: create a new document first with missions_create (entity contract-document), and find an existing one with missions_query. { entity: "activity-report", id, slot: "document", name } deposits the report tool "name", one of the tools the report expects (missions_fetch on the report lists them), and replaces the document of that tool. A sent report is final and refused. The answer of the upload gives the key of the stored file and the one it replaced.`

type Resolution =
  | { message: string }
  | { kind: "document"; id: ContractDocumentId }
  | { kind: "report-document"; id: ActivityReportId; name: string }

const wrongSlot = (noun: string, slot: string): string => `A ${noun} takes the slot "${slot}".`

function resolveTarget(target: UploadTarget): Resolution {
  if (target.kind === "file") {
    return {
      message:
        'The missions domain has no fixed file to replace. Pass entity "contract-document" or "activity-report", with id and slot.',
    }
  }
  switch (target.entity) {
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
function depositableTool(
  report: ReportRead,
  name: string,
): { tool: ReportRead["expectedTools"][number] } | { message: string } {
  const refusal = activityReportRefusal(report)
  if (refusal !== null) return { message: refusal }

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
    case "document":
      return (await findContractDocumentForAdmin(resolution.id)) === null
        ? "No contract document has this id. List the documents of the mission with missions_query (entity contract-document), then call missions_upload again."
        : null
    case "report-document": {
      const report = await findMissionReportForAdmin(resolution.id, new Date())
      if (report === null) return notFoundMessage("missions", "report")
      const named = depositableTool(report, resolution.name)
      return "message" in named ? named.message : null
    }
    default:
      return assertNever(resolution)
  }
}

export const missionsUploads: DomainUploads = {
  docs: DOCS,
  entities: ["contract-document", "activity-report"],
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
      case "document": {
        const document = await findContractDocumentForAdmin(resolution.id)
        if (document === null) return fail({ code: "target_gone" })

        const attached = await attachContractDocumentFile(
          resolution.id,
          fileOf(contractDocumentLabel(document), extension, bytes),
        )
        if (!attached.ok) return fail(rejection(attached.error))
        return stored(attached.value, revalidateAdminPages)
      }
      case "report-document": {
        const report = await findMissionReportForAdmin(resolution.id, new Date())
        if (report === null) return fail({ code: "target_gone" })

        const named = depositableTool(report, resolution.name)
        if ("message" in named) return fail({ code: "file_rejected", reason: named.message })

        const { tool } = named
        const deposited = await depositActivityReportDocument(
          resolution.id,
          tool.id,
          fileOf(tool.name, extension, bytes),
        )
        if (!deposited.ok) {
          const { error } = deposited
          return fail(
            error.code === "report_not_found" || error.code === "tool_not_expected"
              ? { code: "target_gone" }
              : rejection(error),
          )
        }
        return stored(deposited.value, revalidateAdminPages)
      }
      default:
        return assertNever(resolution)
    }
  },
}
