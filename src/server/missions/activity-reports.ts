import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import {
  activityReportIdSchema,
  missionPhaseIdSchema,
  personIdSchema,
  type ActivityReportId,
  type MissionPhaseId,
  type OpportunityId,
  type PersonId,
} from "@/lib/ids"
import { recipientCandidateCompanyIds } from "@/lib/missions/activity-reports"
import { coversMonth } from "@/lib/missions/phases"
import {
  replaceReportSection,
  type ReportSection,
  type ReportSectionError,
} from "@/lib/missions/report-sections"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { ActivityReportInput } from "@/lib/schemas/activity-report"
import { isPrismaError } from "@/lib/server-utils"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

import { ACTIVITY_REPORT_DOCUMENT_ORPHAN_EVENT } from "./activity-report-documents"
import { lockAcceptedOpportunity, lockOwnedRow, readOwnerOpportunityId } from "./locks"
import { discarderOf } from "./storage"
import { notFoundOnMissing } from "./workstream-writes"

export type ActivityReportError =
  | { code: "not_found" }
  | { code: "opportunity_not_accepted" }
  | { code: "month_taken" }
  | { code: "month_invoiced" }
  | { code: "phase_not_in_mission" }
  | { code: "phase_outside_month" }
  | { code: "recipient_not_candidate" }
  | StaleError

type ReportResult<T> = DomainResult<T, ActivityReportError>

// Contacts des entreprises de la mission, hors opposés : un lead sans rôle contact n'est pas destinataire. `null` : mission absente.
export async function recipientCandidatesWhere(
  db: Prisma.TransactionClient | typeof prisma,
  opportunityId: OpportunityId,
): Promise<Prisma.PersonWhereInput | null> {
  const mission = await db.opportunity.findUnique({
    where: { id: opportunityId },
    select: {
      clientId: true,
      intermediaryId: true,
      phases: { select: { contractorId: true } },
    },
  })
  if (!mission) return null

  return {
    optedOutAt: null,
    contact: { isNot: null },
    companyId: {
      in: recipientCandidateCompanyIds({
        clientId: mission.clientId,
        intermediaryId: mission.intermediaryId,
        contractorIds: mission.phases.map((phase) => phase.contractorId),
      }),
    },
  }
}

export async function findRecipientCandidateIds(
  tx: Prisma.TransactionClient,
  opportunityId: OpportunityId,
): Promise<PersonId[]> {
  const where = await recipientCandidatesWhere(tx, opportunityId)
  if (!where) return []

  const people = await tx.person.findMany({ where, select: { id: true } })
  return people.map((person) => personIdSchema.parse(person.id))
}

// TODO (2026-12-10) : registre Traitement 7 (Conservation), les destinataires d'une mission terminée se purgent à sa fin ; pas encore automatisé.
// Écriture des destinataires commune à la création, à la modification et au remplacement seul : `null` quand un destinataire ajouté n'est pas candidat, avant toute écriture. Un destinataire déjà dans la liste reste accepté même s'il n'est plus candidat.
async function recipientsWrite(
  tx: Prisma.TransactionClient,
  opportunityId: OpportunityId,
  personIds: readonly PersonId[],
  current: ReadonlySet<PersonId> = new Set(),
): Promise<{ id: PersonId }[] | null> {
  const added = personIds.filter((id) => !current.has(id))
  if (added.length > 0) {
    const candidates = new Set(await findRecipientCandidateIds(tx, opportunityId))
    if (!added.every((id) => candidates.has(id))) return null
  }
  return personIds.map((id) => ({ id }))
}

// `@updatedAt` ne bouge que sur une écriture scalaire : sans elle, un changement de destinataires laisserait la version du CRA intacte.
const bumpedVersion = () => ({ updatedAt: new Date() })

const replacingRecipients = (recipients: { id: PersonId }[]) => ({
  recipients: { set: recipients },
  ...bumpedVersion(),
})

// Opposition : à poser AVANT `lockPerson` (ordre Opportunité, CRA, personne de l'écriture des destinataires) pour ne pas s'inter-bloquer. Un CRA envoyé garde sa liste : elle atteste à qui il est parti.
export async function detachPersonFromUnsentReports(
  tx: Prisma.TransactionClient,
  personId: PersonId,
): Promise<void> {
  const reports = await tx.activityReport.findMany({
    where: {
      sentAt: null,
      recipients: { some: { id: personId } },
    },
    select: { id: true, opportunityId: true },
    orderBy: { id: "asc" },
  })
  for (const opportunityId of [...new Set(reports.map((report) => report.opportunityId))].sort()) {
    await lockRow(tx, "Opportunity", opportunityId)
  }
  for (const report of reports) await lockRow(tx, "ActivityReport", report.id)

  for (const { id } of reports) {
    await tx.activityReport.update({
      where: { id },
      data: { recipients: { disconnect: { id: personId } }, ...bumpedVersion() },
    })
  }
}

// Reprise du CRA le plus récent de la mission : une personne opposée, sortie de ses entreprises ou sans rôle contact n'est plus candidate.
async function previousRecipients(
  tx: Prisma.TransactionClient,
  opportunityId: OpportunityId,
): Promise<{ id: PersonId }[]> {
  const previous = await tx.activityReport.findFirst({
    where: { opportunityId },
    orderBy: { month: "desc" },
    select: { recipients: { select: { id: true } } },
  })
  const candidates = new Set(await findRecipientCandidateIds(tx, opportunityId))
  return (previous?.recipients ?? [])
    .map((person) => personIdSchema.parse(person.id))
    .filter((id) => candidates.has(id))
    .map((id) => ({ id }))
}

async function phaseRefusal(
  tx: Prisma.TransactionClient,
  opportunityId: OpportunityId,
  phaseId: MissionPhaseId,
  month: Date,
): Promise<ActivityReportError | null> {
  const phase = await tx.missionPhase.findUnique({
    where: { id: phaseId },
    select: { opportunityId: true, startDate: true, endDate: true },
  })
  if (phase?.opportunityId !== opportunityId) return { code: "phase_not_in_mission" }
  return coversMonth(phase, month) ? null : { code: "phase_outside_month" }
}

// La facture suit son CRA par la mission et le mois : le déplacer le rendrait « À établir » une seconde fois.
async function leavesInvoicedMonth(
  tx: Prisma.TransactionClient,
  opportunityId: OpportunityId,
  stored: Date,
  month: Date | undefined,
): Promise<boolean> {
  if (month === undefined || month.getTime() === stored.getTime()) return false
  return (await tx.invoice.count({ where: { opportunityId, month: stored } })) > 0
}

export async function createActivityReport(
  opportunityId: OpportunityId,
  input: ActivityReportInput,
  recipientIds?: readonly PersonId[],
): Promise<ReportResult<{ id: ActivityReportId }>> {
  try {
    return await prisma.$transaction(
      async (tx): Promise<ReportResult<{ id: ActivityReportId }>> => {
        const notAccepted = await lockAcceptedOpportunity(tx, opportunityId)
        if (notAccepted) return fail(notAccepted)

        const refusal = await phaseRefusal(tx, opportunityId, input.phaseId, input.month)
        if (refusal) return fail(refusal)

        const recipients =
          recipientIds === undefined
            ? await previousRecipients(tx, opportunityId)
            : await recipientsWrite(tx, opportunityId, recipientIds)
        if (recipients === null) return fail({ code: "recipient_not_candidate" })

        const created = await tx.activityReport.create({
          data: { ...input, opportunityId, recipients: { connect: recipients } },
          select: { id: true },
        })
        return ok({ id: activityReportIdSchema.parse(created.id) })
      },
    )
  } catch (err) {
    // `(opportunityId, month)` est la seule unicité de la table : le mois a déjà son CRA.
    if (isPrismaError(err, "P2002")) return fail({ code: "month_taken" })
    throw err
  }
}

export async function updateActivityReport(
  id: ActivityReportId,
  patch: Partial<ActivityReportInput>,
  expectedVersion?: string,
  recipientIds?: readonly PersonId[],
): Promise<ReportResult<{ id: ActivityReportId }>> {
  const opportunityId = await readOwnerOpportunityId("ActivityReport", id)
  if (!opportunityId) return fail({ code: "not_found" })

  try {
    return await prisma.$transaction(
      async (tx): Promise<ReportResult<{ id: ActivityReportId }>> => {
        await lockOwnedRow(tx, opportunityId, "ActivityReport", id)
        const stored = await tx.activityReport.findUnique({
          where: { id },
          select: {
            updatedAt: true,
            month: true,
            phaseId: true,
            recipients: { select: { id: true } },
          },
        })
        const version = checkRowVersion(stored, expectedVersion)
        if (!version.ok) return version
        if (!stored) return fail({ code: "not_found" })

        if (await leavesInvoicedMonth(tx, opportunityId, stored.month, patch.month)) {
          return fail({ code: "month_invoiced" })
        }

        // Le patch est déjà parsé : seule la règle de la phase fusionnée se revérifie, quand le mois ou la phase change.
        if (patch.month !== undefined || patch.phaseId !== undefined) {
          const refusal = await phaseRefusal(
            tx,
            opportunityId,
            patch.phaseId ?? missionPhaseIdSchema.parse(stored.phaseId),
            patch.month ?? stored.month,
          )
          if (refusal) return fail(refusal)
        }

        const recipients =
          recipientIds === undefined
            ? undefined
            : await recipientsWrite(
                tx,
                opportunityId,
                recipientIds,
                new Set(stored.recipients.map((person) => personIdSchema.parse(person.id))),
              )
        if (recipients === null) return fail({ code: "recipient_not_candidate" })

        await tx.activityReport.update({
          where: { id },
          data: { ...patch, ...(recipients && replacingRecipients(recipients)) },
        })
        return ok({ id })
      },
    )
  } catch (err) {
    if (isPrismaError(err, "P2002")) return fail({ code: "month_taken" })
    throw err
  }
}

// Une écriture d'agent, sans version : lecture, remplacement et écriture sous le même verrou.
export async function replaceActivityReportSection(
  id: ActivityReportId,
  section: ReportSection,
): Promise<
  DomainResult<true, Extract<ActivityReportError, { code: "not_found" }> | ReportSectionError>
> {
  const opportunityId = await readOwnerOpportunityId("ActivityReport", id)
  if (!opportunityId) return fail({ code: "not_found" })

  return prisma.$transaction(async (tx) => {
    await lockOwnedRow(tx, opportunityId, "ActivityReport", id)
    const stored = await tx.activityReport.findUnique({
      where: { id },
      select: { month: true, content: true },
    })
    if (!stored) return fail({ code: "not_found" as const })

    const replaced = replaceReportSection(stored.content, section, stored.month)
    if (!replaced.ok) return replaced

    await tx.activityReport.update({ where: { id }, data: { content: replaced.value } })
    return ok(true as const)
  })
}

const discardActivityReportDocumentFile = discarderOf(ACTIVITY_REPORT_DOCUMENT_ORPHAN_EVENT)

// Les clés des fichiers retirés sont rendues : l'agent les lit dans la cascade de la suppression.
export async function deleteActivityReport(
  id: ActivityReportId,
): Promise<
  DomainResult<
    { removedFiles: readonly string[] },
    Extract<ActivityReportError, { code: "not_found" }>
  >
> {
  const opportunityId = await readOwnerOpportunityId("ActivityReport", id)
  if (!opportunityId) return fail({ code: "not_found" })

  const deleted = await notFoundOnMissing(() =>
    prisma.$transaction(async (tx) => {
      await lockOwnedRow(tx, opportunityId, "ActivityReport", id)
      // Les documents partent par cascade : leurs clés se lisent avant, dans la même suppression.
      return tx.activityReport.delete({
        where: { id },
        select: { documents: { select: { fileKey: true } } },
      })
    }),
  )
  if (!deleted.ok) return deleted

  const removedFiles = deleted.value.documents.map((document) => document.fileKey)
  // Après le commit seulement : une suppression annulée garde ses objets.
  await Promise.all(removedFiles.map(discardActivityReportDocumentFile))
  return ok({ removedFiles })
}
