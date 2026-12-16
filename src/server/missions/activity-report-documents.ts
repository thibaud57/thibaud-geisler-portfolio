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
import { lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

import {
  discarderOf,
  withStoredMissionFile,
  type MissionFileError,
  type StoredFileChange,
} from "./storage"
import { notFoundOnMissing } from "./workstream-writes"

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

const discardFile = discarderOf(ACTIVITY_REPORT_DOCUMENT_ORPHAN_EVENT)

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
): Promise<
  DomainResult<StoredFileChange & { id: ActivityReportDocumentId }, ActivityReportDocumentError>
> {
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
            StoredFileChange & { id: ActivityReportDocumentId },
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
            fileKey: stored.fileKey,
            previousFileKey: current?.fileKey ?? null,
          })
        },
      ),
  )
  if (!result.ok) return result

  // Après le commit seulement : un remplacement annulé garde son ancien objet.
  const { previousFileKey } = result.value
  if (previousFileKey !== null) await discardFile(previousFileKey)
  return result
}

export async function removeActivityReportDocument(
  id: ActivityReportDocumentId,
): Promise<DomainResult<true, Extract<ActivityReportDocumentError, { code: "not_found" }>>> {
  const deleted = await notFoundOnMissing(() =>
    prisma.activityReportDocument.delete({ where: { id }, select: { fileKey: true } }),
  )
  if (!deleted.ok) return deleted

  await discardFile(deleted.value.fileKey)
  return ok(true)
}
