import "server-only"

import { randomUUID } from "node:crypto"

import type { FindingCategory, FindingSeverity } from "@/generated/agent-os/types.gen"
import type { DevFindingSeverity, Prisma } from "@/generated/prisma/client"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import {
  AUDIT_FINDINGS_LOST_REASON,
  cardNotesOf,
  cardPriorityOf,
  cardTitleOf,
  auditTargetKeyOf,
  type DevAuditKind,
} from "@/lib/dev/audits"
import { devRunStatusOf, isActiveRun } from "@/lib/dev/card-runs"
import {
  devAuditIdSchema,
  devProjectIdSchema,
  type DevAuditId,
  type DevCardId,
  type DevFindingId,
  type DevProjectId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { DevFindingInput } from "@/lib/schemas/dev-finding"
import { optionalMultilineTextField } from "@/lib/schemas/fields"
import {
  createRun,
  listFindings,
  type AgentOsFinding,
  type AgentOsRun,
} from "@/server/agent-os/client"
import type { AgentOsError, AgentOsResult } from "@/server/agent-os/errors"
import { LAUNCH_TRANSACTION_TIMEOUT_MS, lockLaunches } from "@/server/agent-os/launch-lock"
import { isRunStillActive } from "@/server/agent-os/read-run"
import { guardedLookup } from "@/server/company-logo/safe-fetch"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { createDevCardIn } from "./dev-cards"
import { sameRepo } from "./repos"

// Un audit sans ses constats se relit. Échoué ou interrompu, il est définitif : agent-os ne le reprend pas.
export const UNSETTLED_DEV_AUDIT = {
  findingsReadAt: null,
  status: { notIn: ["FAILED", "INTERRUPTED"] },
} satisfies Prisma.DevAuditWhereInput

// agent-os ne date pas le départ d'un run : la première tâche commencée le donne, sans l'attente en file.
function startedAtOf({ todo }: AgentOsRun): Date | undefined {
  const starts = (todo ?? []).flatMap(({ started_at: at }) => (at === null ? [] : [Date.parse(at)]))
  return starts.length > 0 ? new Date(Math.min(...starts)) : undefined
}

// La copie d'un run d'audit, `null` pour un autre run.
function auditReadOf(run: AgentOsRun) {
  const { request } = run
  if (request.type !== "audit") return null

  const status = devRunStatusOf(run.status)
  const done = status === "DONE"
  return {
    runId: run.id,
    repo: request.repo,
    site: request.site ?? null,
    done,
    runCreatedAt: new Date(run.created_at),
    copy: {
      // Un audit ne passe `DONE` qu'avec ses constats : d'ici là il reste en cours.
      status: done ? ("RUNNING" as const) : status,
      failureReason: run.failure_reason,
      startedAt: startedAtOf(run),
      finishedAt: isActiveRunStatus(run.status) ? null : new Date(run.updated_at),
    },
  }
}

type AuditRead = NonNullable<ReturnType<typeof auditReadOf>>

// `skipDuplicates` : une lecture et un lancement simultanés voient le même run, aucun des deux n'échoue.
const insertAudits = (
  db: Prisma.TransactionClient,
  audits: readonly (AuditRead & { readonly projectId: string })[],
) =>
  db.devAudit.createMany({
    data: audits.map(({ projectId, runId, site, runCreatedAt, copy }) => ({
      projectId,
      runId,
      site,
      runCreatedAt,
      ...copy,
    })),
    skipDuplicates: true,
  })

// Un audit lancé hors de l'admin sur un dépôt suivi rejoint son projet.
async function attachAudits(reads: readonly AuditRead[]): Promise<void> {
  const where = { runId: { in: reads.map(({ runId }) => runId) } }
  // Les écartés après les audits : une suppression passée entre les deux lectures a déjà écrit sa trace.
  const known = await prisma.devAudit.findMany({ where, select: { runId: true } })
  const ignored = await prisma.devIgnoredRun.findMany({ where, select: { runId: true } })
  const skipped = new Set([...known, ...ignored].map(({ runId }) => runId))
  const unknown = reads.filter(({ runId }) => !skipped.has(runId))
  if (unknown.length === 0) return

  const projects = await prisma.devProject.findMany({
    where: { OR: unknown.map(({ repo }) => ({ repo: sameRepo(repo) })) },
    select: { id: true, repo: true },
  })
  const projectIds = new Map(projects.map(({ id, repo }) => [repo?.toLowerCase(), id]))
  await insertAudits(
    prisma,
    unknown.flatMap((read) => {
      const projectId = projectIds.get(read.repo.toLowerCase())
      return projectId === undefined ? [] : [{ ...read, projectId }]
    }),
  )
}

const FINDING_SEVERITIES: Readonly<Record<FindingSeverity, DevFindingSeverity>> = {
  critical: "CRITIQUE",
  high: "HAUTE",
  medium: "MOYENNE",
  low: "BASSE",
}

const findingRowOf = (
  auditId: string,
  { severity, category, title, detail, path, line, page }: AgentOsFinding,
  position: number,
) => ({
  auditId,
  position,
  severity: FINDING_SEVERITIES[severity],
  category: category.toUpperCase() as Uppercase<FindingCategory>,
  title,
  detail,
  path,
  line,
  page,
})

// Les constats se lisent hors transaction, puis s'écrivent d'un bloc avec l'état qui solde l'audit.
async function recordAuditRun(
  id: string,
  { runId, done, copy }: AuditRead,
  signal: AbortSignal,
): Promise<AgentOsError | null> {
  const findings = done ? await listFindings(runId, signal) : null
  if (!findings?.ok) {
    // Sans le filtre, une lecture plus ancienne encore en vol rouvrirait un audit soldé.
    await prisma.devAudit.updateMany({ where: { id, ...UNSETTLED_DEV_AUDIT }, data: copy })
    return findings?.error ?? null
  }

  await prisma.$transaction(async (tx) => {
    await lockRow(tx, "DevAudit", id)
    // Une lecture simultanée a pu les écrire avant celle-ci.
    if ((await tx.devAudit.count({ where: { id, findingsReadAt: null } })) === 0) return
    await tx.devFinding.createMany({
      data: findings.value.map((finding, position) => findingRowOf(id, finding, position)),
    })
    await tx.devAudit.update({
      where: { id },
      data: { ...copy, status: "DONE", findingsReadAt: new Date() },
    })
  })
  return null
}

/** Recopie les runs d'audit d'une lecture. Rend les constats restés illisibles, leurs audits à relire. */
export async function recordAuditRuns(
  runs: readonly AgentOsRun[],
  signal: AbortSignal,
): Promise<readonly AgentOsError[]> {
  const reads = runs.flatMap((run) => auditReadOf(run) ?? [])
  if (reads.length === 0) return []
  await attachAudits(reads)

  const pending = await prisma.devAudit.findMany({
    where: { runId: { in: reads.map(({ runId }) => runId) }, ...UNSETTLED_DEV_AUDIT },
    select: { id: true, runId: true },
  })
  const pendingIds = new Map(pending.map(({ id, runId }) => [runId, id]))
  const errors = await Promise.all(
    reads.flatMap((read) => {
      const id = pendingIds.get(read.runId)
      return id === undefined ? [] : [recordAuditRun(id, read, signal)]
    }),
  )
  return errors.filter((error) => error !== null)
}

// Purgé par agent-os avant que ses constats soient lus : ils sont perdus.
export async function settlePurgedAudits(runIds: readonly string[]): Promise<void> {
  if (runIds.length === 0) return
  await prisma.devAudit.updateMany({
    where: { runId: { in: [...runIds] }, ...UNSETTLED_DEV_AUDIT },
    data: { status: "FAILED", failureReason: AUDIT_FINDINGS_LOST_REASON },
  })
}

// L'état enregistré peut dater : le dernier audit non soldé du même type se relit avant de refuser.
async function isAuditRunning(
  db: Prisma.TransactionClient,
  projectId: DevProjectId,
  kind: DevAuditKind,
): Promise<AgentOsResult<boolean>> {
  const pending = await db.devAudit.findFirst({
    where: { projectId, site: kind === "SITE" ? { not: null } : null, ...UNSETTLED_DEV_AUDIT },
    orderBy: { runCreatedAt: "desc" },
    select: { runId: true },
  })
  return pending === null ? ok(false) : isRunStillActive(pending.runId)
}

export type AuditLaunchError =
  | { code: "project_not_found" }
  | { code: "no_repo" }
  | { code: "no_site" }
  | { code: "site_blocked" }
  | { code: "site_changed" }
  | { code: "audit_active" }
  | { code: "agent_os"; error: AgentOsError }

interface AuditTarget {
  readonly repo: string
  /** `null` pour un audit du dépôt. */
  readonly site: string | null
}

async function findAuditTarget(
  db: Prisma.TransactionClient,
  projectId: DevProjectId,
  kind: DevAuditKind,
): Promise<
  DomainResult<
    AuditTarget,
    Extract<AuditLaunchError, { code: "project_not_found" | "no_repo" | "no_site" }>
  >
> {
  const project = await db.devProject.findUnique({
    where: { id: projectId },
    select: { repo: true, siteUrl: true },
  })
  if (project === null) return fail({ code: "project_not_found" })
  if (project.repo === null) return fail({ code: "no_repo" })

  switch (kind) {
    case "DEPOT":
      return ok({ repo: project.repo, site: null })
    case "SITE":
      return project.siteUrl === null
        ? fail({ code: "no_site" })
        : ok({ repo: project.repo, site: project.siteUrl })
    default:
      return assertNever(kind)
  }
}

// La session d'un audit de site tourne sur le réseau du serveur : une adresse interne ou introuvable ne part pas.
const resolvesPublicly = (site: string): Promise<boolean> =>
  new Promise((resolve) => {
    guardedLookup(new URL(site).hostname, {}, (error) => {
      resolve(error === null)
    })
  })

// Un envoi dont la réponse s'est perdue garde sa clé chez l'appelant : rejouée après la fin du run, elle rendrait
// l'ancien audit au lieu d'en lancer un.
async function createAuditRun({ repo, site }: AuditTarget, idempotencyKey: string) {
  const request = { type: "audit", repo, ...(site === null ? {} : { site }) } as const
  const created = await createRun(request, idempotencyKey)
  const spent = created.ok && !created.value.created && !isActiveRunStatus(created.value.run.status)
  return spent ? createRun(request, randomUUID()) : created
}

type AuditLaunch = DomainResult<{ id: DevAuditId; runId: string }, AuditLaunchError>

/** agent-os ne refuse pas un second audit : un seul à la fois par projet et par type, sous verrou. */
export async function launchAudit(
  projectId: DevProjectId,
  kind: DevAuditKind,
  idempotencyKey: string,
): Promise<AuditLaunch> {
  // La résolution DNS se fait avant la transaction : elle ne retient ni verrou ni connexion.
  const checked = await findAuditTarget(prisma, projectId, kind)
  if (!checked.ok) return checked
  const { site: checkedSite } = checked.value
  if (checkedSite !== null && !(await resolvesPublicly(checkedSite))) {
    return fail({ code: "site_blocked" })
  }

  return prisma.$transaction(
    async (tx): Promise<AuditLaunch> => {
      await lockLaunches(tx, `audit:${auditTargetKeyOf(projectId, kind)}`)
      const target = await findAuditTarget(tx, projectId, kind)
      if (!target.ok) return target
      // Changée depuis sa vérification, l'adresse ne part pas : un nouveau lancement la vérifie.
      if (target.value.site !== checkedSite) return fail({ code: "site_changed" })

      const running = await isAuditRunning(tx, projectId, kind)
      if (!running.ok) return fail({ code: "agent_os", error: running.error })
      if (running.value) return fail({ code: "audit_active" })

      const created = await createAuditRun(target.value, idempotencyKey)
      if (!created.ok) return fail({ code: "agent_os", error: created.error })
      const read = auditReadOf(created.value.run)
      if (read === null) throw new Error("agent-os answered an audit with another type of run")

      await insertAudits(tx, [{ ...read, projectId }])
      const { id } = await tx.devAudit.findUniqueOrThrow({
        where: { runId: read.runId },
        select: { id: true },
      })
      return ok({ id: devAuditIdSchema.parse(id), runId: read.runId })
    },
    { timeout: LAUNCH_TRANSACTION_TIMEOUT_MS },
  )
}

export type FindingCardError = NotFound | { code: "card_exists"; number: number }

type FindingCard = DomainResult<{ cardId: DevCardId; number: number }, FindingCardError>

export async function createFindingCard(id: DevFindingId): Promise<FindingCard> {
  // Lu avant les verrous, le projet se prend le premier : un audit n'en change jamais.
  const owner = await prisma.devFinding.findUnique({
    where: { id },
    select: { audit: { select: { projectId: true } } },
  })
  if (owner === null) return fail({ code: "not_found" })
  const projectId = devProjectIdSchema.parse(owner.audit.projectId)

  return prisma.$transaction(async (tx): Promise<FindingCard> => {
    await lockRow(tx, "DevProject", projectId)
    await lockRow(tx, "DevFinding", id)
    const finding = await tx.devFinding.findUnique({
      where: { id },
      select: {
        title: true,
        detail: true,
        path: true,
        line: true,
        page: true,
        severity: true,
        card: { select: { number: true } },
      },
    })
    if (finding === null) return fail({ code: "not_found" })
    if (finding.card !== null) return fail({ code: "card_exists", number: finding.card.number })

    const created = await createDevCardIn(
      tx,
      {
        projectId,
        title: cardTitleOf(finding.title),
        type: "AUDIT",
        priority: cardPriorityOf(finding.severity),
        status: "BACKLOG",
        subproject: null,
        sentryIssue: null,
        notes: optionalMultilineTextField.parse(cardNotesOf(finding)),
      },
      "AUDIT",
    )
    // Sans sub-project et sous le verrou de son projet, rien ne refuse cette carte.
    if (!created.ok) throw new Error(`finding card refused: ${created.error.code}`)

    // « Ouvert » est l'état que le constat retrouve si sa carte est supprimée.
    const { id: cardId, number } = created.value
    await tx.devFinding.update({ where: { id }, data: { cardId, state: "OUVERT" } })
    return ok({ cardId, number })
  })
}

type FindingWrite = DomainResult<{ id: DevFindingId }, NotFound | StaleError>

export function updateFinding(
  id: DevFindingId,
  patch: DevFindingInput,
  expectedVersion?: string,
): Promise<FindingWrite> {
  return prisma.$transaction(async (tx): Promise<FindingWrite> => {
    await lockRow(tx, "DevFinding", id)
    const current = await tx.devFinding.findUnique({
      where: { id },
      select: { cardId: true, updatedAt: true },
    })
    const version = checkRowVersion(current, expectedVersion)
    if (!version.ok) return version
    if (current === null) return fail({ code: "not_found" })

    // Un constat qui a une carte tire son état d'elle.
    const state = current.cardId === null ? patch.state : undefined
    await tx.devFinding.update({ where: { id }, data: { severity: patch.severity, state } })
    return ok({ id })
  })
}

export async function deleteFinding(
  id: DevFindingId,
): Promise<DomainResult<{ id: DevFindingId }, NotFound>> {
  const { count } = await prisma.devFinding.deleteMany({ where: { id } })
  return count === 0 ? fail({ code: "not_found" }) : ok({ id })
}

type AuditRemoval = DomainResult<{ id: DevAuditId }, NotFound | { code: "run_active" }>

// Ses constats partent en cascade, leurs cartes restent. Son run, gardé par agent-os, est écarté.
export function deleteAudit(id: DevAuditId): Promise<AuditRemoval> {
  return prisma.$transaction(async (tx): Promise<AuditRemoval> => {
    await lockRow(tx, "DevAudit", id)
    const audit = await tx.devAudit.findUnique({
      where: { id },
      select: { runId: true, status: true },
    })
    if (audit === null) return fail({ code: "not_found" })
    if (isActiveRun(audit)) return fail({ code: "run_active" })

    await tx.devAudit.delete({ where: { id } })
    await tx.devIgnoredRun.create({ data: { runId: audit.runId } })
    return ok({ id })
  })
}
