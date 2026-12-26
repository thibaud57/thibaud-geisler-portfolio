import type { PlacementCategory } from "@/generated/prisma/client"
import { formatSignedEuros, formatWholeEuros } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import type { PlacementId, PlacementStatementId } from "@/lib/ids"
import { sum, sumOrNull } from "@/lib/sum"
import { compareNames, countOf } from "@/lib/text"
import type { AdminPlacement } from "@/server/queries/finances"

import {
  formatGainRate,
  gainRate,
  isFed,
  isInvested,
  latestStatement,
  statementGain,
  yearFigures,
  type Gain,
} from "./placements"

export type PlacementView = "placements" | "annees"

export type PlacementGroup = "invested" | "savings"

// Dans l'ordre d'affichage des groupes.
export const PLACEMENT_GROUP_LABELS: Record<PlacementGroup, string> = {
  invested: "Investis",
  savings: "Épargne et retraite",
}

export const placementGroup = (placement: AdminPlacement): PlacementGroup =>
  isInvested(placement) ? "invested" : "savings"

const latestValueCents = (placements: readonly AdminPlacement[]) =>
  sum(placements.flatMap((placement) => latestStatement(placement)?.valueCents ?? []))

export const openPlacements = (placements: readonly AdminPlacement[]) =>
  placements.filter((placement) => placement.status !== "CLOTURE")

export const TARGET_SUM_RULE =
  "La somme des cibles des placements investis doit être égale à 100 %."

// La répartition visée, relevé ou non : `null` sans placement investi.
export const targetShareSum = (placements: readonly AdminPlacement[]): number | null =>
  sumOrNull(
    openPlacements(placements)
      .filter(isInvested)
      .flatMap(({ targetShare }) => targetShare ?? []),
  )

// Ceux qu'un versement alimente, lus par le pied comme par les indicateurs.
function monthlyFeed(placements: readonly AdminPlacement[]) {
  const fed = placements.filter(isFed)
  return {
    monthlyPaymentCents: sum(fed.map(({ monthlyPaymentCents }) => monthlyPaymentCents)),
    fedCount: fed.length,
  }
}

// La table ouvre sur la plus grosse valeur : les placements sans relevé ensuite, les clôturés en bas.
export function placementRows(placements: readonly AdminPlacement[]): readonly AdminPlacement[] {
  const closed = ({ status }: AdminPlacement) => Number(status === "CLOTURE")
  // Une valeur n'est jamais négative : un placement vidé passe avant un placement sans relevé.
  const cents = (placement: AdminPlacement) => latestStatement(placement)?.valueCents ?? -1
  return placements.toSorted(
    (a, b) => closed(a) - closed(b) || cents(b) - cents(a) || compareNames(a, b),
  )
}

export const placementGroupMeta = (rows: readonly AdminPlacement[]): string =>
  `${countOf(rows.length, "placement")} · ${formatWholeEuros(latestValueCents(openPlacements(rows)))}`

interface GainPart {
  readonly gainCents: number
  readonly baseCents: number
}

const gainCentsOf = ({ gainCents }: GainPart) => gainCents

// Un gain sans capital auquel le rapporter compte dans le montant, pas dans le taux.
function totalGain(parts: readonly GainPart[]) {
  const rated = parts.filter(({ gainCents, baseCents }) => gainRate(gainCents, baseCents) !== null)
  return {
    cents: sum(parts.map(gainCentsOf)),
    rate: gainRate(sum(rated.map(gainCentsOf)), sum(rated.map(({ baseCents }) => baseCents))),
  }
}

function yearGainParts(placement: AdminPlacement, year: number): readonly GainPart[] {
  const figures = yearFigures(placement, year)
  const last = placement.statements.find(({ on }) => on.getUTCFullYear() === year)
  if (figures.kind !== "known" || last === undefined) return []
  return [{ gainCents: figures.gainCents, baseCents: last.valueCents - figures.gainCents }]
}

export function yearPaidInCents(placement: AdminPlacement, year: number): number | null {
  const figures = yearFigures(placement, year)
  return figures.kind === "empty" ? null : figures.paidInCents
}

export function placementFooter(rows: readonly AdminPlacement[], year: number) {
  const open = openPlacements(rows)
  return {
    monthlyPaymentCents: monthlyFeed(open).monthlyPaymentCents,
    valueCents: latestValueCents(open),
    paidInCents: sumOrNull(open.flatMap((placement) => yearPaidInCents(placement, year) ?? [])),
    gainCents: sumOrNull(
      open.flatMap((placement) => yearGainParts(placement, year)).map(gainCentsOf),
    ),
  }
}

export interface AllocationRow {
  readonly id: PlacementId
  readonly name: string
  readonly category: PlacementCategory
  readonly valueCents: number
  // Part et écart en points de pourcentage, non arrondis.
  readonly share: number
  readonly target: number
  readonly gap: number
}

export function allocation(placements: readonly AdminPlacement[]): readonly AllocationRow[] {
  const held = placements.flatMap((placement) => {
    const { id, name, category, status, targetShare: target } = placement
    const latest = latestStatement(placement)
    return target === null || status === "CLOTURE" || latest === null
      ? []
      : [{ id, name, category, target, valueCents: latest.valueCents }]
  })
  const totalCents = sum(held.map(({ valueCents }) => valueCents))
  if (totalCents === 0) return []
  return held
    .toSorted((a, b) => b.valueCents - a.valueCents)
    .map((row) => ({
      ...row,
      share: (row.valueCents * 100) / totalCents,
      // Numérateur entier : deux écarts opposés restent égaux en valeur absolue.
      gap: (row.valueCents * 100 - row.target * totalCents) / totalCents,
    }))
}

// L'anneau n'a que cinq couleurs.
const MAX_SLICES = 5

export interface AllocationSlice {
  readonly label: string
  readonly valueCents: number
}

// Attend les lignes d'`allocation`, les plus grosses en tête.
export function allocationSlices(rows: readonly AllocationRow[]): readonly AllocationSlice[] {
  const slices = rows.map(({ name, valueCents }) => ({ label: name, valueCents }))
  if (slices.length <= MAX_SLICES) return slices
  const tail = slices.slice(MAX_SLICES - 1)
  return [
    ...slices.slice(0, MAX_SLICES - 1),
    {
      label: "Autres",
      valueCents: sum(tail.map(({ valueCents }) => valueCents)),
    },
  ]
}

export function placementIndicators(placements: readonly AdminPlacement[], today: Date) {
  const open = openPlacements(placements)
  const year = today.getUTCFullYear()
  const gains = open.flatMap((placement) => yearGainParts(placement, year))
  const widest = allocation(open)
    .toSorted((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
    .at(0)
  return {
    valueCents: latestValueCents(open),
    investedCents: latestValueCents(open.filter(isInvested)),
    gain: {
      rate: totalGain(gains).rate,
      cents: sumOrNull(gains.map(gainCentsOf)),
      unknown: open
        .filter((placement) => yearFigures(placement, year).kind === "unknown")
        .map(({ name }) => name),
    },
    ...monthlyFeed(open),
    widestGap: widest ? { name: widest.name, points: widest.gap } : null,
  }
}

// Sans rendement, le montant prend sa place ; les gains inconnus se nomment même quand aucun n'est connu.
export function yearGainLines({
  rate,
  cents,
  unknown,
}: ReturnType<typeof placementIndicators>["gain"]) {
  const amount = cents === null ? null : formatSignedEuros(cents)
  const primary = rate === null ? amount : formatGainRate(rate)
  const details = [
    ...(amount === null ? [] : [rate === null ? null : amount, "versements déduits"]),
    unknown.length > 0 ? `sans ${unknown.join(", ")}` : null,
  ].filter((part) => part !== null)
  const secondary = details.length > 0 ? details.join(", ") : null
  return primary === null && secondary === null ? null : { primary, secondary }
}

export interface StatementRow {
  readonly id: PlacementStatementId
  readonly placement: AdminPlacement
  readonly statement: AdminPlacement["statements"][number]
  readonly year: number
  // Portée par la ligne : un groupe ne reçoit que ses propres lignes filtrées.
  readonly previousValueCents: number | null
  // Nul sur un premier relevé, même s'il en reste un d'enregistré.
  readonly paidInCents: number | null
  readonly gain: Gain
}

export const statementName = ({
  placement,
  statement,
}: Pick<StatementRow, "placement" | "statement">) =>
  `${placement.name} au ${formatDateOnly(statement.on)}`

// Les plus récents d'abord, puis par nom : l'ordre que reçoit chaque groupe d'année.
export function statementRows(placements: readonly AdminPlacement[]): readonly StatementRow[] {
  const rows = placements.flatMap((placement) =>
    placement.statements.map((statement, index) => {
      const previous = placement.statements[index + 1] ?? null
      return {
        id: statement.id,
        placement,
        statement,
        year: statement.on.getUTCFullYear(),
        previousValueCents: previous?.valueCents ?? null,
        paidInCents: previous === null ? null : statement.paidInCents,
        gain: statementGain(statement, previous),
      }
    }),
  )
  return rows.toSorted(
    (a, b) =>
      b.statement.on.getTime() - a.statement.on.getTime() || compareNames(a.placement, b.placement),
  )
}

const knownGainCents = (rows: readonly StatementRow[]) =>
  rows.flatMap(({ gain }) => (gain.kind === "known" ? [gain.cents] : []))

// Un seul capital par placement : la valeur d'où partent ses relevés connus, puis leurs versés.
function groupGainPart(datedRows: readonly StatementRow[]): GainPart | null {
  const known = datedRows.flatMap(({ previousValueCents, paidInCents, gain }) =>
    gain.kind === "known" && previousValueCents !== null && paidInCents !== null
      ? [{ previousValueCents, paidInCents, gainCents: gain.cents }]
      : [],
  )
  const [first] = known
  if (first === undefined) return null
  return {
    gainCents: sum(known.map(({ gainCents }) => gainCents)),
    baseCents: first.previousValueCents + sum(known.map(({ paidInCents }) => paidInCents)),
  }
}

export function yearGroupMeta(rows: readonly StatementRow[]): string {
  // La table peut trier un groupe : chaque placement retrouve ses relevés par date.
  const byPlacement = [...Map.groupBy(rows, ({ placement }) => placement.id).values()].map((own) =>
    own.toSorted((a, b) => a.statement.on.getTime() - b.statement.on.getTime()),
  )
  const valueCents = sum(byPlacement.flatMap((own) => own.at(-1)?.statement.valueCents ?? []))
  const meta = `${countOf(rows.length, "relevé")} · ${formatWholeEuros(valueCents)}`
  const parts = byPlacement.flatMap((own) => groupGainPart(own) ?? [])
  if (parts.length === 0) return meta
  const { cents, rate } = totalGain(parts)
  const amount = formatSignedEuros(cents)
  return `${meta} · gain ${rate === null ? amount : `${formatGainRate(rate)} (${amount})`}`
}

export function statementFooter(rows: readonly StatementRow[]) {
  return {
    paidInCents: sumOrNull(rows.flatMap(({ paidInCents }) => paidInCents ?? [])),
    gainCents: sumOrNull(knownGainCents(rows)),
  }
}

const CHART_YEARS = 7

// Clôturé, le placement ne compte plus après l'année de son dernier relevé.
function yearEndCents(placement: AdminPlacement, year: number): number | null {
  const latest = latestStatement(placement)
  if (placement.status === "CLOTURE" && latest !== null && latest.on.getUTCFullYear() < year) {
    return null
  }
  return placement.statements.find(({ on }) => on.getUTCFullYear() <= year)?.valueCents ?? null
}

export function yearEndValues(placements: readonly AdminPlacement[], today: Date) {
  const firstYears = placements.flatMap(
    ({ statements }) => statements.at(-1)?.on.getUTCFullYear() ?? [],
  )
  if (firstYears.length === 0) return []
  const currentYear = today.getUTCFullYear()
  const first = Math.max(Math.min(...firstYears), currentYear - CHART_YEARS + 1)
  return Array.from({ length: currentYear - first + 1 }, (_, index) => {
    const year = first + index
    const totalCents = (group: PlacementGroup) =>
      sum(
        placements
          .filter((placement) => placementGroup(placement) === group)
          .flatMap((placement) => yearEndCents(placement, year) ?? []),
      )
    return { year, investedCents: totalCents("invested"), savingsCents: totalCents("savings") }
  })
}
