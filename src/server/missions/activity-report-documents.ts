import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { activityReportDocumentKey } from "@/lib/asset-keys"
import {
  activityReportDocumentIdSchema,
  type ActivityReportDocumentId,
  type ActivityReportId,
  type CompanyToolId,
} from "@/lib/ids"
import { missionClientIdOf } from "@/lib/missions/missions"
import { prisma } from "@/lib/prisma"
import { isPrismaError } from "@/lib/server-utils"
import { lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

import { discardMissionFile, withStoredMissionFile, type MissionFileError } from "./storage"

export type ActivityReportDocumentError =
  | { code: "report_not_found" }
  | { code: "tool_not_expected" }
  | { code: "not_found" }
  | MissionFileError

type DepositRefusal = Extract<
  ActivityReportDocumentError,
  { code: "report_not_found" | "tool_not_expected" }
>

export const ACTIVITY_REPORT_DOCUMENT_ORPHAN_EVENT = "activity_report_document:orphan_file"

const discardFile = (fileKey: string) =>
  discardMissionFile(fileKey, ACTIVITY_REPORT_DOCUMENT_ORPHAN_EVENT)

// Outils attendus d'un CRA : ceux du client de la mission et ceux du prestataire de la phase.
async function expectedTool(
  db: Prisma.TransactionClient,
  reportId: ActivityReportId,
  toolId: CompanyToolId,
): Promise<DomainResult<{ toolName: string }, DepositRefusal>> {
  const report = await db.activityReport.findUnique({
    where: { id: reportId },
    select: {
      opportunity: { select: { clientId: true, intermediaryId: true } },
      phase: { select: { contractorId: true } },
    },
  })
  if (!report) return fail({ code: "report_not_found" })

  const clientId = missionClientIdOf(report.opportunity)
  const tools = await db.companyTool.findMany({
    where: { companyId: { in: [clientId, report.phase.contractorId].filter((id) => id !== null) } },
    select: { id: true, name: true },
  })
  const expected = tools.find((tool) => tool.id === toolId)
  return expected ? ok({ toolName: expected.name }) : fail({ code: "tool_not_expected" })
}

export async function depositActivityReportDocument(
  reportId: ActivityReportId,
  toolId: CompanyToolId,
  file: File,
): Promise<DomainResult<{ id: ActivityReportDocumentId }, ActivityReportDocumentError>> {
  // Hors transaction : un refus évident ne téléverse rien. L'écriture revérifie sous verrou, un CRA ou un outil ayant pu disparaître entre-temps.
  const early = await expectedTool(prisma, reportId, toolId)
  if (!early.ok) return early

  const result = await withStoredMissionFile(
    file,
    (token, extension) => activityReportDocumentKey(reportId, token, extension),
    ACTIVITY_REPORT_DOCUMENT_ORPHAN_EVENT,
    (stored) =>
      prisma.$transaction(
        async (
          tx,
        ): Promise<
          DomainResult<
            { id: ActivityReportDocumentId; previousFileKey: string | null },
            ActivityReportDocumentError
          >
        > => {
          await lockRow(tx, "ActivityReport", reportId)
          const tool = await expectedTool(tx, reportId, toolId)
          if (!tool.ok) return tool

          const data = { ...stored, toolName: tool.value.toolName }
          const current = await tx.activityReportDocument.findFirst({
            where: { reportId, toolId },
            select: { id: true, fileKey: true },
          })
          const written = current
            ? await tx.activityReportDocument.update({
                where: { id: current.id },
                data,
                select: { id: true },
              })
            : await tx.activityReportDocument.create({
                data: { ...data, reportId, toolId },
                select: { id: true },
              })
          return ok({
            id: activityReportDocumentIdSchema.parse(written.id),
            previousFileKey: current?.fileKey ?? null,
          })
        },
      ),
  )
  if (!result.ok) return result

  // Après le commit seulement : un remplacement annulé garde son ancien objet.
  const { id, previousFileKey } = result.value
  if (previousFileKey !== null) await discardFile(previousFileKey)
  return ok({ id })
}

export async function removeActivityReportDocument(
  id: ActivityReportDocumentId,
): Promise<DomainResult<true, Extract<ActivityReportDocumentError, { code: "not_found" }>>> {
  try {
    const deleted = await prisma.activityReportDocument.delete({
      where: { id },
      select: { fileKey: true },
    })
    await discardFile(deleted.fileKey)
    return ok(true)
  } catch (err) {
    if (isPrismaError(err, "P2025")) return fail({ code: "not_found" })
    throw err
  }
}
