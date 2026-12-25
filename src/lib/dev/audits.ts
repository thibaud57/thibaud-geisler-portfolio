import {
  CircleCheck,
  CircleDot,
  CircleSlash,
  Columns3,
  FolderGit2,
  Globe,
  Signal,
  SignalHigh,
  SignalLow,
  SignalMedium,
} from "lucide-react"

import type { FailureReason } from "@/generated/agent-os"
import { DevFindingSeverity, type DevCardPriority } from "@/generated/prisma/browser"
import type {
  DevCardStatus,
  DevFindingCategory,
  DevFindingState,
  DevRunStatus,
} from "@/generated/prisma/client"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { standaloneFailureText } from "@/lib/agent-jobs/run-display"
import type { ThreadStatusTexts } from "@/lib/agent-jobs/thread"
import { assertNever } from "@/lib/assert-never"
import { formatShortInstantDate, formatShortTimeOrNull } from "@/lib/date-time"
import { DEV_RUN_QUEUED_TEXT, DEV_RUN_STOP_REQUESTED_TOAST } from "@/lib/dev/card-runs"
import { formatRunDuration } from "@/lib/dev/run-progress"
import type { IconComponent } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import { toSingleLine } from "@/lib/schemas/fields"
import { capitalize, countOf } from "@/lib/text"
import { tintedIcons } from "@/lib/tinted-icon"

export type DevAuditKind = "DEPOT" | "SITE"

export const AUDIT_KIND_LABELS: Record<DevAuditKind, string> = { DEPOT: "Dépôt", SITE: "Site" }

export const DEV_AUDIT_KINDS = keysOf(AUDIT_KIND_LABELS)

export const AUDIT_KIND_ICONS: Record<DevAuditKind, IconComponent> = {
  DEPOT: FolderGit2,
  SITE: Globe,
}

// Aucun type n'est enregistré : un audit qui a visité une adresse porte sur elle, les autres sur le dépôt.
export const auditKindOf = ({ site }: { readonly site: string | null }): DevAuditKind =>
  site === null ? "DEPOT" : "SITE"

// Ce qu'un audit vise : « un seul à la fois » et « dernier terminé » valent par projet et par type.
export const auditTargetKeyOf = (projectId: string, kind: DevAuditKind): string =>
  `${projectId}:${kind}`

// Le nom d'un audit partout dans l'admin, sa date s'affiche dessous.
export const AUDIT_NAMES: Record<DevAuditKind, string> = {
  DEPOT: "Audit du dépôt",
  SITE: "Audit du site",
}

export const auditNameOf = (kind: DevAuditKind, projectName: string | null): string =>
  joinParts(AUDIT_NAMES[kind], projectName)

export const LAUNCH_AUDIT_LABEL = "Lancer un audit"

// Le même audit, là où la place manque : panneau des runs et titre du fil.
export const AUDIT_RUN_LABEL = "Audit"

// Raison d'échec posée par l'app, pas par agent-os : le run a été purgé avant la lecture de ses constats.
export const AUDIT_FINDINGS_LOST_REASON = "findings_lost"
const AUDIT_FINDINGS_LOST_TEXT = "Constats perdus : relancez l'audit."

const PENDING_FINDINGS_TEXT = "Les constats arrivent d'un bloc à la fin de l'audit."
const STOPPED_CLAUSE = "l'audit s'est arrêté avant de rendre ses constats"

// La raison ouvre la phrase. « Constats perdus » dit déjà que rien n'a été rendu : il se lit seul.
function stoppedText(reason: string | null): string {
  if (reason === null) return `${capitalize(STOPPED_CLAUSE)}.`
  if (reason === AUDIT_FINDINGS_LOST_REASON) return AUDIT_FINDINGS_LOST_TEXT
  return `${standaloneFailureText(reason, null)} : ${STOPPED_CLAUSE}.`
}

// Un site injoignable ne laisse aucun fichier de constats : agent-os n'a alors rien de plus précis à en dire.
const isSilentSiteFailure = (kind: DevAuditKind, reason: string | null): boolean =>
  kind === "SITE" && (reason === null || reason === ("findings_unreadable" satisfies FailureReason))

/** Ce que la page d'un audit sans constat dit à leur place. */
export function auditEmptyStateOf(audit: {
  readonly status: DevRunStatus
  readonly failureReason: string | null
  readonly kind: DevAuditKind
  /** `false` : agent-os a purgé le run, il n'a plus de fil à lire. */
  readonly runKept: boolean
}): { readonly title: string; readonly description: string } {
  switch (audit.status) {
    case "QUEUED":
      return { title: "Audit en file", description: PENDING_FINDINGS_TEXT }
    case "RUNNING":
    case "WAITING":
      return { title: "Audit en cours", description: PENDING_FINDINGS_TEXT }
    case "DONE":
      return { title: "Aucun constat", description: "L'audit n'a rien relevé." }
    case "FAILED":
      return {
        title: "Audit en échec",
        description:
          audit.runKept && isSilentSiteFailure(audit.kind, audit.failureReason)
            ? "Aucun constat rendu : voir le fil du run."
            : stoppedText(audit.failureReason),
      }
    case "INTERRUPTED":
      return { title: "Audit interrompu", description: stoppedText(audit.failureReason) }
    default:
      return assertNever(audit.status)
  }
}

interface RunSpan {
  readonly startedAt: Date | null
  readonly finishedAt: Date | null
}

const durationOf = ({ startedAt, finishedAt }: RunSpan): string | null =>
  startedAt === null || finishedAt === null
    ? null
    : formatRunDuration(finishedAt.getTime() - startedAt.getTime())

/** Où en est le run, au-dessus de la liste de ses tâches. */
export function auditProgressText(audit: RunSpan & { readonly status: DevRunStatus }): string {
  switch (audit.status) {
    case "QUEUED":
      return "Démarre dès qu'une place se libère."
    case "RUNNING":
    case "WAITING":
      return "Audit en cours."
    case "DONE": {
      const duration = durationOf(audit)
      return duration === null ? "Audit terminé." : `Audit terminé en ${duration}.`
    }
    case "FAILED":
      return "Audit en échec."
    case "INTERRUPTED":
      return "Audit interrompu."
    default:
      return assertNever(audit.status)
  }
}

/** Les comptes d'un audit, `null` quand il n'y a rien à compter. */
export function auditResultOf(
  findings: readonly { readonly severity: DevFindingSeverity; readonly card: object | null }[],
): { readonly findings: string | null; readonly cards: string | null } {
  const bySeverity = DEV_FINDING_SEVERITIES.flatMap((severity) => {
    const count = findings.filter((finding) => finding.severity === severity).length
    const label = DEV_FINDING_SEVERITY_LABELS[severity].toLowerCase()
    return count === 0 ? [] : [countOf(count, label)]
  })
  const cards = findings.filter(({ card }) => card !== null).length

  return {
    findings:
      findings.length === 0
        ? null
        : `${countOf(findings.length, "constat")} : ${bySeverity.join(", ")}`,
    cards: cards === 0 ? null : `${countOf(cards, "carte")} créée${cards > 1 ? "s" : ""}`,
  }
}

/** Date, heure et durée d'un audit, la durée seulement une fois fini. */
export function auditDateLabel({
  runCreatedAt,
  startedAt,
  finishedAt,
}: RunSpan & { readonly runCreatedAt: Date }): string {
  return joinParts(
    formatShortInstantDate(runCreatedAt),
    formatShortTimeOrNull(runCreatedAt),
    durationOf({ startedAt, finishedAt }),
  )
}

export const AUDIT_FIELD_LABELS = {
  audit: "Audit",
  kind: "Type",
  status: "État",
  findings: "Constats",
} as const

export const DEV_FINDING_FIELD_LABELS = {
  finding: "Constat",
  category: "Catégorie",
  audit: "Audit",
  severity: "Gravité",
  state: "État",
  card: "Carte",
  recordedOn: "Relevé le",
  page: "Page",
  path: "Chemin",
  detail: "Détail",
} as const

// L'ordre de l'enum, du plus grave au moins grave.
export const DEV_FINDING_SEVERITIES: readonly DevFindingSeverity[] =
  Object.values(DevFindingSeverity)

export const DEV_FINDING_SEVERITY_LABELS: Record<DevFindingSeverity, string> = {
  CRITIQUE: "Critique",
  HAUTE: "Haute",
  MOYENNE: "Moyenne",
  BASSE: "Basse",
}

export const DEV_FINDING_CATEGORY_LABELS: Record<DevFindingCategory, string> = {
  SECURITY: "Sécurité",
  DEPENDENCY: "Dépendances",
  QUALITY: "Qualité",
  TESTS: "Tests",
  DOCS: "Docs",
  FEATURE: "Features",
  SEO: "SEO",
  PERFORMANCE: "Vitesse",
  ACCESSIBILITY: "Accessibilité",
}

/** L'état d'un constat tel qu'il s'affiche : « Carte créée » se déduit de sa carte, rien ne l'enregistre. */
export type ShownFindingState = DevFindingState | "CARTE_CREEE"

export const SHOWN_FINDING_STATE_LABELS: Record<ShownFindingState, string> = {
  OUVERT: "Ouvert",
  CARTE_CREEE: "Carte créée",
  CORRIGE: "Corrigé",
  ACCEPTE: "Accepté",
}

export const DEV_FINDING_SEVERITY_ICONS: Record<DevFindingSeverity, IconComponent> = tintedIcons({
  CRITIQUE: [Signal, "destructive"],
  HAUTE: [SignalHigh, "destructive"],
  MOYENNE: [SignalMedium, "warning"],
  BASSE: [SignalLow, "info"],
})

export const SHOWN_FINDING_STATE_ICONS: Record<ShownFindingState, IconComponent> = tintedIcons({
  OUVERT: [CircleDot, "muted"],
  CARTE_CREEE: [Columns3, "info"],
  CORRIGE: [CircleCheck, "success"],
  ACCEPTE: [CircleSlash, "muted"],
})

interface FindingCard {
  readonly card: { readonly status: DevCardStatus } | null
}

export function shownFindingState({
  state,
  card,
}: FindingCard & { readonly state: DevFindingState }): ShownFindingState {
  if (card === null) return state
  return card.status === "FAIT" ? "CORRIGE" : "CARTE_CREEE"
}

/** Ouvert au sens large : sa carte n'est pas encore faite. */
export const isOpenFinding = (shown: ShownFindingState): boolean =>
  shown === "OUVERT" || shown === "CARTE_CREEE"

export const openFindingsText = (open: number): string =>
  open > 1 ? `${open} constats ouverts` : `${open} constat ouvert`

/** Méta d'un groupe de la liste des audits : « 2 audits · 5 constats ouverts ». */
export function auditGroupMeta(audits: readonly { readonly openCount: number }[]): string {
  const open = audits.reduce((total, { openCount }) => total + openCount, 0)
  return joinParts(countOf(audits.length, "audit"), open > 0 ? openFindingsText(open) : null)
}

/** Méta d'un groupe de la liste des constats : « 7 constats · 5 ouverts ». */
export function findingGroupMeta(
  findings: readonly { readonly shownState: ShownFindingState }[],
): string {
  const open = findings.filter(({ shownState }) => isOpenFinding(shownState)).length

  return joinParts(countOf(findings.length, "constat"), open > 0 ? countOf(open, "ouvert") : null)
}

/** Le compte des constats d'un audit puis, dessous, ceux de sa gravité la plus haute. */
export function auditFindingsSummary({
  status,
  findingCount,
  topSeverity,
}: {
  readonly status: DevRunStatus
  readonly findingCount: number
  readonly topSeverity: { readonly severity: DevFindingSeverity; readonly count: number } | null
}): StackedLines | null {
  if (topSeverity === null) return status === "DONE" ? { primary: "Aucun", secondary: null } : null

  const severity = DEV_FINDING_SEVERITY_LABELS[topSeverity.severity].toLowerCase()
  return {
    primary: countOf(findingCount, "constat"),
    secondary: `dont ${countOf(topSeverity.count, severity)}`,
  }
}

export function auditDeleteDescription(findingCount: number): string {
  if (findingCount === 0) return "Aucun constat n'y est rattaché."
  if (findingCount === 1)
    return "Son constat part avec lui ; sa carte, s'il en a une, reste dans le Kanban."
  return `Ses ${findingCount} constats partent avec lui ; leurs cartes restent dans le Kanban.`
}

interface ListedAudit {
  readonly id: string
  readonly project: { readonly id: string }
  readonly kind: DevAuditKind
  readonly status: DevRunStatus
  readonly runCreatedAt: Date
}

interface ListedFinding {
  readonly audit: { readonly id: string }
  readonly shownState: ShownFindingState
}

// Chaque audit relit tout ce qu'il vise : les constats d'un audit plus ancien du même type ne restent à traiter
// que par leur carte ouverte.
export function openFindings<T extends ListedFinding>(
  findings: readonly T[],
  audits: readonly ListedAudit[],
): T[] {
  // Le dernier posé l'emporte : il reste l'audit le plus récent de chaque projet et de chaque type.
  const lastByTarget = new Map(
    audits
      .filter(({ status }) => status === "DONE")
      .toSorted((a, b) => a.runCreatedAt.getTime() - b.runCreatedAt.getTime())
      .map(({ project, kind, id }) => [auditTargetKeyOf(project.id, kind), id]),
  )
  const lastAudits = new Set(lastByTarget.values())

  return findings.filter(
    ({ audit, shownState }) => lastAudits.has(audit.id) || shownState === "CARTE_CREEE",
  )
}

interface SortableFinding {
  readonly severity: DevFindingSeverity
  readonly position: number
}

export function compareFindings(a: SortableFinding, b: SortableFinding): number {
  return (
    DEV_FINDING_SEVERITIES.indexOf(a.severity) - DEV_FINDING_SEVERITIES.indexOf(b.severity) ||
    a.position - b.position
  )
}

const CARD_PRIORITIES: Readonly<Record<DevFindingSeverity, DevCardPriority>> = {
  CRITIQUE: "HAUTE",
  HAUTE: "HAUTE",
  MOYENNE: "MOYENNE",
  BASSE: "BASSE",
}

export const cardPriorityOf = (severity: DevFindingSeverity): DevCardPriority =>
  CARD_PRIORITIES[severity]

interface FindingPlace {
  readonly path: string | null
  readonly line: number | null
}

/** `chemin:ligne`, le chemin seul sans ligne, `null` sans chemin. */
export const findingLocationOf = ({ path, line }: FindingPlace): string | null =>
  path === null || line === null ? path : `${path}:${line}`

/** Le détail, puis où corriger : la page visitée avant le fichier. */
export function cardNotesOf({
  detail,
  page,
  ...place
}: FindingPlace & { readonly detail: string; readonly page: string | null }): string {
  const places = [page, findingLocationOf(place)].filter((part) => part !== null)
  return places.length === 0 ? detail : `${detail}\n\n${places.join("\n")}`
}

export const cardTitleOf = (title: string): string => toSingleLine(title)

/** Lignes d'état d'un run d'audit : un audit ne se reprend pas, il se relance. */
export const AUDIT_STATUS_TEXTS: ThreadStatusTexts = {
  queued: DEV_RUN_QUEUED_TEXT,
  failed: (failedText) => `${failedText} · relancez depuis l'audit`,
  interrupted: "Arrêté depuis l'admin · relancez depuis l'audit",
}

export const AUDIT_STOP_TEXTS = {
  description: "Le run s'interrompt tout de suite, sans rendre de constats.",
  requestedToast: DEV_RUN_STOP_REQUESTED_TOAST,
} as const
