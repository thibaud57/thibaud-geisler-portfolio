import "server-only"

import { toMonthValue } from "@/lib/crm/opportunities"
import { reportRowsOf } from "@/lib/missions/activity-report-content"
import { withDays } from "@/server/mcp/day-fields"
import type { ClientMissionPhase, ClientMissionReport } from "@/server/queries/missions"
import type { WorkstreamDetail } from "@/server/queries/workstreams"

// Ce que les outils rendent d'une phase : jours en AAAA-MM-JJ, jamais la clé de fichier ni la version de l'écran.
export function phaseView(phase: ClientMissionPhase) {
  const { document } = phase
  return {
    ...withDays(
      {
        id: phase.id,
        label: phase.label,
        startDate: phase.startDate,
        endDate: phase.endDate,
        dailyRate: phase.dailyRate,
        soldDays: phase.soldDays,
        amount: phase.amount,
        consumedDays: phase.consumedDays,
        status: phase.status,
      },
      ["startDate", "endDate"],
    ),
    contractor: { id: phase.contractor.id, name: phase.contractor.name },
    document:
      document &&
      withDays(
        {
          id: document.id,
          kind: document.kind,
          reference: document.reference,
          signedAt: document.signedAt,
          fileName: document.fileName,
        },
        ["signedAt"],
      ),
  }
}

export const reportSummaryView = (report: ClientMissionReport) => ({
  ...withDays(
    {
      id: report.id,
      phaseId: report.phaseId,
      workedDays: report.workedDays,
      sentAt: report.sentAt,
    },
    ["sentAt"],
  ),
  month: toMonthValue(report.month),
})

// Les relevés attendus du CRA : déposés (avec leur fichier) ou manquants tant qu'il n'est pas envoyé.
export function reportView(report: ClientMissionReport) {
  return {
    ...reportSummaryView(report),
    content: report.content,
    // Une personne opposée n'est connue d'un agent que par son id : son nom affiché retombe sur son email ou son LinkedIn.
    recipients: report.recipients.map(({ id, name, companyName, optedOut }) =>
      optedOut ? { id, name: null, optedOut: true as const } : { id, name, companyName },
    ),
    tools: reportRowsOf(report).map((row) =>
      row.kind === "deposited"
        ? {
            state: "deposited" as const,
            label: row.label,
            toolId: row.toolId,
            documentId: row.documentId,
            fileName: row.fileName,
            size: row.size,
          }
        : { state: "missing" as const, label: row.label, toolId: row.toolId },
    ),
  }
}

export const taskView = <T extends { doneOn: Date | null }>(task: T) => withDays(task, ["doneOn"])

export const deliverableView = <T extends { statusChangedOn: Date }>(deliverable: T) =>
  withDays(deliverable, ["statusChangedOn"])

export const openPointView = <T extends { openedOn: Date; resolvedOn: Date | null }>(point: T) =>
  withDays(point, ["openedOn", "resolvedOn"])

export const noteView = <T extends { date: Date }>(note: T) => withDays(note, ["date"])

// La fiche d'un chantier pour un agent : éléments à plat avec leur groupe, jours en AAAA-MM-JJ, sans version.
export function workstreamView(workstream: WorkstreamDetail) {
  return {
    ...withDays(
      {
        id: workstream.id,
        title: workstream.title,
        status: workstream.status,
        priority: workstream.priority,
        types: workstream.types,
        estimatedDays: workstream.estimatedDays,
        takenOn: workstream.takenOn,
        taskProgress: workstream.taskProgress,
        openPointsCount: workstream.openPointsCount,
      },
      ["takenOn"],
    ),
    missionId: workstream.opportunityId,
    details: workstream.details,
    tasks: workstream.taskGroups.flatMap(({ items }) => items).map(taskView),
    deliverables: workstream.deliverableGroups.flatMap(({ items }) => items).map(deliverableView),
    openPoints: workstream.openPoints.map(openPointView),
    resolvedPoints: workstream.resolvedPoints.map(openPointView),
    notes: workstream.notes.map(noteView),
    links: workstream.links,
  }
}
