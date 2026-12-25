import "server-only"

import type {
  DevFindingCategory,
  DevFindingSeverity,
  DevFindingState,
  DevRunStatus,
  Prisma,
} from "@/generated/prisma/client"
import {
  auditKindOf,
  compareFindings,
  isOpenFinding,
  openFindings,
  shownFindingState,
  type DevAuditKind,
  type ShownFindingState,
} from "@/lib/dev/audits"
import { isActiveRun } from "@/lib/dev/card-runs"
import {
  devAuditIdSchema,
  devCardIdSchema,
  devFindingIdSchema,
  devProjectIdSchema,
  type DevAuditId,
  type DevCardId,
  type DevFindingId,
  type DevProjectId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import type { RunTask } from "@/lib/dev/run-progress"

import type { TasksByRun } from "./dev-cards"

/** Ce que la liste, la page et le fil savent d'un audit. */
export interface AuditRunRow {
  readonly id: DevAuditId
  readonly runId: string
  readonly project: { readonly id: DevProjectId; readonly name: string }
  readonly kind: DevAuditKind
  readonly status: DevRunStatus
  readonly failureReason: string | null
  /** Date du run chez agent-os, celle qui décide du dernier audit. */
  readonly runCreatedAt: Date
  readonly startedAt: Date | null
  readonly finishedAt: Date | null
}

export interface FindingRow {
  readonly id: DevFindingId
  readonly severity: DevFindingSeverity
  readonly category: DevFindingCategory
  readonly title: string
  readonly detail: string
  readonly path: string | null
  readonly line: number | null
  readonly page: string | null
  /** L'état enregistré, celui du formulaire. */
  readonly state: DevFindingState
  readonly shownState: ShownFindingState
  readonly card: { readonly id: DevCardId; readonly number: number } | null
  readonly audit: Pick<AuditRunRow, "id" | "kind" | "runCreatedAt">
  readonly project: AuditRunRow["project"]
  readonly version: string
}

export interface AuditRow extends AuditRunRow {
  readonly findingCount: number
  /** Ses constats à traiter encore ouverts, carte créée comprise. */
  readonly openCount: number
  readonly topSeverity: { readonly severity: DevFindingSeverity; readonly count: number } | null
  /** La liste que tient sa session, lue chez agent-os, `null` sans elle. */
  readonly tasks: readonly RunTask[] | null
}

export interface AuditPageData extends AuditRunRow {
  readonly findings: readonly FindingRow[]
}

export interface AuditIndicatorsData {
  readonly open: number
  readonly critical: number
  readonly last: {
    readonly at: Date
    readonly kind: DevAuditKind
    readonly projectName: string
  } | null
  readonly running: number
  readonly projects: number
}

/** Ce que les deux listes et leurs indicateurs montrent, d'une seule lecture des audits. */
export interface DevAuditLists {
  readonly audits: readonly AuditRow[]
  /** Les constats à traiter, ceux de l'audit le plus récent d'abord, du plus grave au moins grave. */
  readonly findings: readonly FindingRow[]
  readonly indicators: AuditIndicatorsData
}

const NO_TASKS: TasksByRun = new Map()

const auditSelect = {
  id: true,
  runId: true,
  site: true,
  status: true,
  failureReason: true,
  runCreatedAt: true,
  startedAt: true,
  finishedAt: true,
  project: { select: { id: true, name: true } },
  findings: {
    select: {
      id: true,
      position: true,
      severity: true,
      category: true,
      title: true,
      detail: true,
      path: true,
      line: true,
      page: true,
      state: true,
      updatedAt: true,
      card: { select: { id: true, number: true, status: true } },
    },
  },
} as const satisfies Prisma.DevAuditSelect

type AuditQueryRow = Prisma.DevAuditGetPayload<{ select: typeof auditSelect }>

function toAuditRunRow(row: AuditQueryRow): AuditRunRow {
  const { id, runId, site, status, failureReason, runCreatedAt, startedAt, finishedAt, project } =
    row
  return {
    id: devAuditIdSchema.parse(id),
    runId,
    project: { id: devProjectIdSchema.parse(project.id), name: project.name },
    kind: auditKindOf({ site }),
    status,
    failureReason,
    runCreatedAt,
    startedAt,
    finishedAt,
  }
}

const toFindingRow = (
  { card, state, updatedAt, ...finding }: AuditQueryRow["findings"][number],
  { id, kind, runCreatedAt, project }: AuditRunRow,
): FindingRow => ({
  id: devFindingIdSchema.parse(finding.id),
  severity: finding.severity,
  category: finding.category,
  title: finding.title,
  detail: finding.detail,
  path: finding.path,
  line: finding.line,
  page: finding.page,
  state,
  shownState: shownFindingState({ state, card }),
  card: card && { id: devCardIdSchema.parse(card.id), number: card.number },
  audit: { id, kind, runCreatedAt },
  project,
  version: recordVersion([updatedAt]),
})

const bySeverity = (findings: AuditQueryRow["findings"]) => findings.toSorted(compareFindings)

// Les audits, d'un projet ou de tous (le plus récent d'abord), avec ceux de leurs constats qui restent à traiter.
async function readAudits(projectId?: DevProjectId) {
  const rows = await prisma.devAudit.findMany({
    where: { projectId },
    select: auditSelect,
    orderBy: { runCreatedAt: "desc" },
  })
  const audits = rows.map((row) => ({
    run: toAuditRunRow(row),
    findings: bySeverity(row.findings),
  }))
  const toTreat = openFindings(
    audits.flatMap(({ run, findings }) => findings.map((finding) => toFindingRow(finding, run))),
    audits.map(({ run }) => run),
  )

  return { audits, toTreat }
}

const openOnes = (findings: readonly FindingRow[]) =>
  findings.filter(({ shownState }) => isOpenFinding(shownState))

export async function findDevAuditLists(tasks: TasksByRun = NO_TASKS): Promise<DevAuditLists> {
  const [{ audits, toTreat }, projects] = await Promise.all([
    readAudits(),
    prisma.devProject.count({ where: { repo: { not: null } } }),
  ])
  const open = openOnes(toTreat)
  const openByAudit = Map.groupBy(open, ({ audit }) => audit.id)
  const [last] = audits

  return {
    audits: audits.map(({ run, findings }) => {
      const [top] = findings
      return {
        ...run,
        findingCount: findings.length,
        openCount: openByAudit.get(run.id)?.length ?? 0,
        topSeverity: top
          ? {
              severity: top.severity,
              count: findings.filter(({ severity }) => severity === top.severity).length,
            }
          : null,
        tasks: tasks.get(run.runId) ?? null,
      }
    }),
    findings: toTreat,
    indicators: {
      open: open.length,
      critical: open.filter(({ severity }) => severity === "CRITIQUE").length,
      last: last
        ? {
            at: last.run.runCreatedAt,
            kind: last.run.kind,
            projectName: last.run.project.name,
          }
        : null,
      running: audits.filter(({ run }) => isActiveRun(run)).length,
      projects,
    },
  }
}

export interface ProjectAuditSummary {
  readonly lastAudit: { readonly at: Date; readonly status: DevRunStatus } | null
  /** Les constats à traiter encore ouverts, carte créée comprise. */
  readonly openFindings: number
  readonly auditCount: number
}

export async function findProjectAuditSummary(
  projectId: DevProjectId,
): Promise<ProjectAuditSummary> {
  const { audits, toTreat } = await readAudits(projectId)
  const [last] = audits

  return {
    lastAudit: last ? { at: last.run.runCreatedAt, status: last.run.status } : null,
    openFindings: openOnes(toTreat).length,
    auditCount: audits.length,
  }
}

export function countDevAudits(projectId: DevProjectId): Promise<number> {
  return prisma.devAudit.count({ where: { projectId } })
}

export async function findDevAuditRunId(id: DevAuditId): Promise<string | null> {
  const row = await prisma.devAudit.findUnique({ where: { id }, select: { runId: true } })
  return row?.runId ?? null
}

export async function findDevAudit(id: DevAuditId): Promise<AuditPageData | null> {
  const row = await prisma.devAudit.findUnique({ where: { id }, select: auditSelect })
  if (row === null) return null

  const run = toAuditRunRow(row)
  return {
    ...run,
    findings: bySeverity(row.findings).map((finding) => toFindingRow(finding, run)),
  }
}
