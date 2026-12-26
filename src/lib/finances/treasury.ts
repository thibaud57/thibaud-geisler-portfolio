import { isSameVatPeriod } from "@/lib/comptabilite/declarations"
import { receivedCents } from "@/lib/comptabilite/invoice-amounts"
import { addUtcMonths, calendarDaysBetween } from "@/lib/date-time"
import { dayInPeriod, type PhasePeriod } from "@/lib/missions/phases"
import { sum } from "@/lib/sum"
import type {
  AdminInvoice,
  AdminUrssafPeriod,
  AdminVatPeriod,
  CurrentVat,
  UrssafMonth,
} from "@/server/queries/comptabilite"

// Tous les jours sont ceux des colonnes `@db.Date` : minuit UTC.

export interface SetAsideInput {
  readonly invoices: readonly AdminInvoice[]
  readonly urssafPeriods: readonly AdminUrssafPeriod[]
  readonly currentMonth: UrssafMonth
  readonly vatPeriods: readonly AdminVatPeriod[]
  readonly currentVat: CurrentVat | null
  readonly vatRegimeIncomplete: boolean
}

export type SetAsideGap = "tax_rate" | "urssaf_rate" | "vat_regime"

export interface SetAside {
  readonly taxCents: number
  readonly taxBaseCents: number
  // Nul quand plusieurs taux ont valu dans l'année ou qu'aucune facture n'a été comptée.
  readonly taxRateBp: number | null
  readonly urssafCents: number
  readonly urssafMonths: readonly Date[]
  readonly urssafCurrentMonth: boolean
  readonly vatCents: number
  readonly vatPeriodCount: number
  readonly totalCents: number
  readonly gaps: readonly SetAsideGap[]
}

// La provision repart de zéro au 1er janvier : l'impôt encaissé avant et pas encore payé n'est pas suivi.
function taxShare(invoices: readonly AdminInvoice[], year: number) {
  const paid = invoices.filter(({ paidOn }) => paidOn?.getUTCFullYear() === year)
  const counted = paid.flatMap(({ amounts, appliedRate }) =>
    amounts.deductions.kind === "computed" && appliedRate !== null
      ? [
          {
            cents: amounts.deductions.taxProvisionCents,
            baseCents: amounts.htCents,
            rateBp: appliedRate.taxProvisionRateBp,
          },
        ]
      : [],
  )
  const [rateBp = null, ...otherRates] = new Set(counted.map((line) => line.rateBp))
  return {
    taxCents: sum(counted.map(({ cents }) => cents)),
    taxBaseCents: sum(counted.map(({ baseCents }) => baseCents)),
    taxRateBp: otherRates.length === 0 ? rateBp : null,
    rateMissing: counted.length < paid.length,
  }
}

// Un mois sans encaissement ne doit rien, taux connu ou non.
const isOwedMonth = ({ revenueEuros, contributions }: UrssafMonth): boolean =>
  contributions.kind === "computed" ? contributions.euros > 0 : revenueEuros > 0

function urssafShare(periods: readonly AdminUrssafPeriod[], currentMonth: UrssafMonth) {
  const unpaid = periods.filter((period) => period.status !== "PRELEVEE" && isOwedMonth(period))
  const current =
    isOwedMonth(currentMonth) &&
    !periods.some(({ month }) => month.getTime() === currentMonth.month.getTime())
      ? currentMonth
      : null
  const owed: readonly UrssafMonth[] = current === null ? unpaid : [...unpaid, current]
  return {
    urssafCents: sum(
      owed.map(({ contributions }) =>
        contributions.kind === "computed" ? contributions.euros * 100 : 0,
      ),
    ),
    urssafMonths: unpaid.map(({ month }) => month).toSorted((a, b) => a.getTime() - b.getTime()),
    urssafCurrentMonth: current !== null,
    rateMissing: owed.some(({ contributions }) => contributions.kind === "rate_missing"),
  }
}

// Un crédit de TVA ne réduit pas ce qui est dû sur les autres périodes.
function vatShare(
  periods: readonly AdminVatPeriod[],
  currentVat: CurrentVat | null,
): Pick<SetAside, "vatCents" | "vatPeriodCount"> {
  const unpaid = periods.filter(({ status }) => status !== "PRELEVEE")
  const current =
    currentVat !== null && !periods.some((period) => isSameVatPeriod(period, currentVat))
      ? [currentVat]
      : []
  const owed = [...unpaid, ...current]
    .map(({ payableCents }) => payableCents)
    .filter((cents) => cents > 0)
  return { vatCents: sum(owed), vatPeriodCount: owed.length }
}

export function setAside(input: SetAsideInput, today: Date): SetAside {
  const { rateMissing: taxRateMissing, ...tax } = taxShare(input.invoices, today.getUTCFullYear())
  const { rateMissing: urssafRateMissing, ...urssaf } = urssafShare(
    input.urssafPeriods,
    input.currentMonth,
  )
  const vat = vatShare(input.vatPeriods, input.currentVat)
  const gaps: readonly (readonly [SetAsideGap, boolean])[] = [
    ["tax_rate", taxRateMissing],
    ["urssaf_rate", urssafRateMissing],
    ["vat_regime", input.vatRegimeIncomplete],
  ]
  return {
    ...tax,
    ...urssaf,
    ...vat,
    totalCents: tax.taxCents + urssaf.urssafCents + vat.vatCents,
    gaps: gaps.flatMap(([gap, open]) => (open ? [gap] : [])),
  }
}

// Non arrondie : le seuil se juge sur cette valeur.
export const runwayMonths = (disposableCents: number, vitalCents: number): number | null =>
  vitalCents === 0 ? null : Math.max(0, disposableCents / vitalCents)

const RUNWAY = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

export const formatRunway = (months: number): string =>
  `${RUNWAY.format(Math.round(months * 10) / 10)} mois`

export function receivables(invoices: readonly AdminInvoice[], today: Date) {
  const unpaid = invoices.filter(({ paidOn }) => paidOn === null)
  const lateDays = unpaid
    .filter(({ dueOn }) => dueOn < today)
    .map(({ dueOn }) => calendarDaysBetween(dueOn, today))
  const lastPaid = invoices
    .flatMap(({ number, paidOn }) => (paidOn === null ? [] : [{ number, paidOn }]))
    .toSorted((a, b) => b.paidOn.getTime() - a.paidOn.getTime())
    .at(0)
  return {
    count: unpaid.length,
    totalCents: sum(unpaid.map(({ amounts }) => receivedCents(amounts))),
    // La plus ancienne échéance d'abord : le badge montré avant « +N » est la facture à relancer.
    invoices: unpaid
      .toSorted((a, b) => a.dueOn.getTime() - b.dueOn.getTime())
      .map(({ id, number }) => ({ id, number })),
    oldestLateDays: Math.max(0, ...lateDays),
    lastPaid: lastPaid ?? null,
  }
}

export type Threshold =
  | { readonly key: "runway"; readonly ok: boolean; readonly months: number | null }
  | {
      readonly key: "provision"
      readonly ok: boolean
      readonly heldCents: number
      readonly dueCents: number
      readonly missingCents: number
    }
  | { readonly key: "late_invoice"; readonly ok: boolean; readonly lateDays: number }
  | {
      readonly key: "signed_mission"
      readonly ok: boolean
      readonly signedUntil: Date | null
      // Le jour où la signature se cherche.
      readonly ahead: Date
    }

export type ThresholdKey = Threshold["key"]

export const RUNWAY_MIN_MONTHS = 6
export const LATE_MAX_DAYS = 30
const SIGNED_AHEAD_MONTHS = 2

export function thresholds(
  input: {
    readonly runwayMonths: number | null
    readonly provisionCents: number
    readonly setAsideCents: number
    readonly oldestLateDays: number
    readonly signedPhases: readonly PhasePeriod[]
  },
  today: Date,
): readonly Threshold[] {
  const ahead = addUtcMonths(today, SIGNED_AHEAD_MONTHS)
  // La plus lointaine de toutes les phases signées : une phase renouvelée prolonge la mission.
  const signedUntil = input.signedPhases.some((phase) => dayInPeriod(ahead, phase))
    ? new Date(Math.max(...input.signedPhases.map(({ endDate }) => endDate.getTime())))
    : null
  const missingCents = Math.max(0, input.setAsideCents - input.provisionCents)
  return [
    // Sans minimum vital il n'y a rien à mesurer : le seuil est tenu.
    {
      key: "runway",
      ok: input.runwayMonths === null || input.runwayMonths >= RUNWAY_MIN_MONTHS,
      months: input.runwayMonths,
    },
    {
      key: "provision",
      ok: missingCents === 0,
      heldCents: input.provisionCents,
      dueCents: input.setAsideCents,
      missingCents,
    },
    {
      key: "late_invoice",
      ok: input.oldestLateDays <= LATE_MAX_DAYS,
      lateDays: input.oldestLateDays,
    },
    { key: "signed_mission", ok: signedUntil !== null, signedUntil, ahead },
  ]
}
