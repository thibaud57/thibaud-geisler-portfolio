import type { Route } from "next"

import type { ContractDocumentKind } from "@/generated/prisma/client"
import { formatDayCount } from "@/lib/crm/opportunities"
import { formatDateOnly, formatYear } from "@/lib/date-time"
import type { OpportunityId } from "@/lib/ids"

import { CONTRACT_DOCUMENT_KIND_LABELS, CONTRACT_DOCUMENT_KINDS } from "./contract-documents"
import { viaCompanyOf, type MissionCompany } from "./missions"
import { dayInPeriod, phasesSpan, type PhasePeriod } from "./phases"

interface MissionLike {
  readonly id: string
  readonly ongoing: boolean
  readonly phases: readonly PhasePeriod[]
  readonly startMonth: Date | null
}

export interface MissionDocumentLike {
  readonly companyId: string
  readonly kind: ContractDocumentKind
  readonly reference: string | null
  readonly signedAt: Date | null
  readonly createdAt: Date
}

export function missionStartOf(m: Pick<MissionLike, "phases" | "startMonth">): Date | null {
  return phasesSpan(m.phases)?.startDate ?? m.startMonth
}

const startTimeOf = (m: MissionLike): number =>
  missionStartOf(m)?.getTime() ?? Number.NEGATIVE_INFINITY

// En cours d'abord ; entre deux candidates, la dernière démarrée, la première rencontrée à égalité.
export function defaultMissionOf<T extends MissionLike>(missions: readonly [T, ...T[]]): T {
  const ongoing = missions.filter((m) => m.ongoing)
  const candidates = ongoing.length > 0 ? ongoing : missions
  return candidates.reduce((latest, m) => (startTimeOf(m) > startTimeOf(latest) ? m : latest))
}

// Un paramètre qui n'est la mission d'aucun des siens donne `null` : la page répond 404.
export function selectMission<T extends MissionLike>(
  missions: readonly [T, ...T[]],
  param: string | undefined,
): T | null {
  return param === undefined
    ? defaultMissionOf(missions)
    : (missions.find((m) => m.id === param) ?? null)
}

export function phaseOfDay<T extends PhasePeriod>(phases: readonly T[], today: Date): T | null {
  return phases.find((phase) => dayInPeriod(today, phase)) ?? null
}

export function referencePhaseOf<T extends PhasePeriod>(
  phases: readonly T[],
  today: Date,
): T | null {
  return (
    phaseOfDay(phases, today) ??
    phases.reduce<T | null>(
      (last, phase) => (last === null || phase.endDate > last.endDate ? phase : last),
      null,
    )
  )
}

export function displayedDailyRate(
  phases: readonly (PhasePeriod & { dailyRate: number })[],
  opportunityDailyRate: number | null,
  today: Date,
): number | null {
  return referencePhaseOf(phases, today)?.dailyRate ?? opportunityDailyRate
}

export function contractDocumentLabel(d: {
  kind: ContractDocumentKind
  reference: string | null
}): string {
  const label = CONTRACT_DOCUMENT_KIND_LABELS[d.kind]
  return d.reference === null ? label : `${label} ${d.reference}`
}

// Jours consommés sur jours vendus d'une phase : nom de son anneau.
export function dayProgressLabel(consumed: number, sold: number): string {
  return `${formatDayCount(consumed)} / ${formatDayCount(sold)} j`
}

// L'état de signature d'une pièce : seconde ligne de la colonne Contrat.
export function contractSignatureLabel(d: { signedAt: Date | null }): string {
  return d.signedAt === null ? "à signer" : `signé le ${formatDateOnly(d.signedAt)}`
}

// La pièce et son état de signature, sur une ligne : options du formulaire de phase.
export function contractDocumentSummary(d: {
  kind: ContractDocumentKind
  reference: string | null
  signedAt: Date | null
}): string {
  return `${contractDocumentLabel(d)} · ${contractSignatureLabel(d)}`
}

// Le contrat-cadre signé le plus récent du cocontractant d'abord, puis la pièce de la phase.
export function contractFactLabel(
  phase: {
    contractor: { id: string }
    document: { kind: ContractDocumentKind; reference: string | null } | null
  } | null,
  documents: readonly MissionDocumentLike[],
): string | null {
  if (phase === null) return null
  const framework = documents
    .filter(
      (d) =>
        d.companyId === phase.contractor.id && d.kind === "CONTRAT_CADRE" && d.signedAt !== null,
    )
    .reduce<MissionDocumentLike | null>(
      (latest, d) =>
        latest === null || (d.signedAt?.getTime() ?? 0) > (latest.signedAt?.getTime() ?? 0)
          ? d
          : latest,
      null,
    )
  // La pièce de la phase peut être ce contrat-cadre : un même libellé ne se répète pas.
  const labels = new Set(
    [framework, phase.document].filter((d) => d !== null).map(contractDocumentLabel),
  )
  return labels.size === 0 ? null : [...labels].join(" · ")
}

export function viaLabel(o: {
  client: { name: string } | null
  intermediary: { name: string } | null
}): string | null {
  return viaLabelOf(viaCompanyOf(o)?.name ?? null)
}

export const viaLabelOf = (name: string | null): string | null =>
  name === null ? null : `via ${name}`

export function sortMissionDocuments<T extends MissionDocumentLike>(documents: readonly T[]): T[] {
  const recencyOf = (d: T): number => (d.signedAt ?? d.createdAt).getTime()
  return [...documents].sort(
    (a, b) =>
      CONTRACT_DOCUMENT_KINDS.indexOf(a.kind) - CONTRACT_DOCUMENT_KINDS.indexOf(b.kind) ||
      recencyOf(b) - recencyOf(a),
  )
}

export interface MissionOption {
  id: OpportunityId
  title: string
  meta: string
  href: Route
}

export interface MissionHeaderProps {
  client: MissionCompany
  missions: readonly MissionOption[]
  selectedId: OpportunityId
  selectedTitle: string
  dayPhaseLabel: string | null
  ongoing: boolean
  via: string | null
}

export type HeaderMission = MissionLike & {
  id: OpportunityId
  title: string
  client: { name: string } | null
  intermediary: { name: string } | null
  phases: readonly (PhasePeriod & { label: string })[]
}

function optionMetaOf(m: HeaderMission): string {
  if (m.ongoing) return "en cours"
  const span = phasesSpan(m.phases)
  return span === null ? "sans phase" : formatYear(span.endDate)
}

export function missionHeaderProps(
  page: {
    client: MissionCompany
    missions: readonly HeaderMission[]
    mission: HeaderMission
  },
  hrefOf: (opportunityId: OpportunityId) => Route,
  today: Date,
): MissionHeaderProps {
  return {
    client: page.client,
    missions: page.missions.map((m) => ({
      id: m.id,
      title: m.title,
      meta: optionMetaOf(m),
      href: hrefOf(m.id),
    })),
    selectedId: page.mission.id,
    selectedTitle: page.mission.title,
    dayPhaseLabel: phaseOfDay(page.mission.phases, today)?.label ?? null,
    ongoing: page.mission.ongoing,
    via: viaLabel(page.mission),
  }
}
