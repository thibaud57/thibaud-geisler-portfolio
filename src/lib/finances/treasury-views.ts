import { assertNever } from "@/lib/assert-never"
import {
  formatBalanceCents,
  formatBasisPoints,
  formatExactEuros,
  formatWholeEuros,
} from "@/lib/currency"
import { formatDayMonthYear, formatMonth, formatMonthYear } from "@/lib/date-time"
import type { IconComponent } from "@/lib/icons"
import type { PlacementId } from "@/lib/ids"
import { sum } from "@/lib/sum"
import { capitalize, compareNames, countOf, formatList } from "@/lib/text"
import type { CompanyRef } from "@/server/queries/company-ref"
import type { AdminBankAccount, AdminPlacement } from "@/server/queries/finances"

import {
  BANK_ACCOUNT_KIND_ICONS,
  BANK_ACCOUNT_KIND_LABELS,
  BANK_ACCOUNT_KINDS,
} from "./bank-accounts"
import { openPlacements } from "./placement-views"
import { latestStatement, PLACEMENT_CATEGORY_ICONS, PLACEMENT_CATEGORY_LABELS } from "./placements"
import {
  formatRunway,
  LATE_MAX_DAYS,
  RUNWAY_MIN_MONTHS,
  type SetAside,
  type SetAsideGap,
  type Threshold,
  type ThresholdKey,
} from "./treasury"

// Un placement d'épargne : il se lit ici et se modifie dans Investissement.
export interface SavingsRow {
  readonly kind: "EPARGNE"
  readonly id: PlacementId
  readonly name: string
  readonly company: CompanyRef
  // Ceux de son dernier relevé.
  readonly balanceCents: number
  readonly balanceOn: Date
}

export type TreasuryRow = AdminBankAccount | SavingsRow

export const TREASURY_KIND_LABELS: Record<TreasuryRow["kind"], string> = {
  ...BANK_ACCOUNT_KIND_LABELS,
  EPARGNE: PLACEMENT_CATEGORY_LABELS.EPARGNE,
}

export const TREASURY_KIND_ICONS: Record<TreasuryRow["kind"], IconComponent> = {
  ...BANK_ACCOUNT_KIND_ICONS,
  EPARGNE: PLACEMENT_CATEGORY_ICONS.EPARGNE,
}

export const isBankAccount = (row: TreasuryRow): row is AdminBankAccount => row.kind !== "EPARGNE"

export type TreasuryGroup = "accounts" | "savings"

// Dans l'ordre d'affichage des groupes.
export const TREASURY_GROUP_LABELS: Record<TreasuryGroup, string> = {
  accounts: "Comptes",
  savings: "Épargne de sécurité",
}

export const treasuryGroup = (row: TreasuryRow): TreasuryGroup =>
  isBankAccount(row) ? "accounts" : "savings"

const kindRank = ({ kind }: AdminBankAccount) => BANK_ACCOUNT_KINDS.indexOf(kind)

export function treasuryRows(
  accounts: readonly AdminBankAccount[],
  placements: readonly AdminPlacement[],
): readonly TreasuryRow[] {
  const accountRows = accounts.toSorted((a, b) => kindRank(a) - kindRank(b) || compareNames(a, b))
  const savingsRows = openPlacements(placements)
    .filter(({ category }) => category === "EPARGNE")
    .toSorted(compareNames)
    .flatMap((placement): readonly SavingsRow[] => {
      const latest = latestStatement(placement)
      if (latest === null) return []
      const { id, name, company } = placement
      const { valueCents: balanceCents, on: balanceOn } = latest
      return [{ kind: "EPARGNE", id, name, company, balanceCents, balanceOn }]
    })
  return [...accountRows, ...savingsRows]
}

const totalCents = (rows: readonly TreasuryRow[]): number =>
  sum(rows.map(({ balanceCents }) => balanceCents))

export function treasuryTotals(rows: readonly TreasuryRow[]) {
  const kindCents = (wanted: AdminBankAccount["kind"]) =>
    totalCents(rows.filter(({ kind }) => kind === wanted))
  return {
    // Le solde total : comptes et épargne.
    balanceCents: totalCents(rows),
    proCents: kindCents("PRO"),
    provisionCents: kindCents("PROVISION"),
  }
}

export function treasuryGroupMeta(rows: readonly TreasuryRow[]): string {
  const total = formatBalanceCents(totalCents(rows))
  return rows.every(isBankAccount) ? total : `${total} · suivie dans Investissement`
}

const SET_ASIDE_GAP_TEXTS: Record<SetAsideGap, string> = {
  tax_rate: "Montant partiel : taux de provision manquant pour au moins une facture encaissée.",
  urssaf_rate: "Montant partiel : taux de cotisations manquant pour au moins un mois.",
  vat_regime:
    "Montant partiel : périodicité des CA3 manquante. Renseignez-la avec le régime de TVA, sur la fiche de votre entreprise.",
}

export interface SetAsideLine {
  readonly label: string
  // Nul quand aucune base ne se calcule faute de taux : le manque signalé parle seul.
  readonly basis: string | null
  readonly cents: number
  readonly gap: string | null
}

function taxBasis({ taxBaseCents, taxRateBp, gaps }: SetAside, year: number): string | null {
  if (taxBaseCents === 0) {
    return gaps.includes("tax_rate") ? null : `Aucun encaissement en ${year}`
  }
  const paid = `${formatWholeEuros(taxBaseCents)} encaissés en ${year}`
  return taxRateBp === null ? `sur ${paid}` : `${formatBasisPoints(taxRateBp)} des ${paid}`
}

function urssafBasis({ urssafMonths, urssafCurrentMonth }: SetAside, year: number): string {
  const months = urssafMonths.map((month) =>
    month.getUTCFullYear() === year ? formatMonth(month) : formatMonthYear(month),
  )
  const owed = urssafCurrentMonth ? [...months, "le mois en cours"] : months
  if (owed.length === 0) return "Aucune cotisation à isoler"
  const list = formatList(owed)
  if (urssafCurrentMonth) return capitalize(list)
  return `${months.length > 1 ? "Mois non prélevés" : "Mois non prélevé"} : ${list}`
}

// Sans périodicité ni période comptée, « Aucune TVA » contredirait le montant partiel.
function vatBasis({ vatPeriodCount, gaps }: SetAside): string | null {
  if (vatPeriodCount > 0) return countOf(vatPeriodCount, "période")
  return gaps.includes("vat_regime") ? null : "Aucune TVA à reverser"
}

export function setAsideLines(setAside: SetAside, year: number): readonly SetAsideLine[] {
  const gapText = (gap: SetAsideGap) =>
    setAside.gaps.includes(gap) ? SET_ASIDE_GAP_TEXTS[gap] : null
  return [
    {
      label: "Impôt sur le revenu",
      basis: taxBasis(setAside, year),
      cents: setAside.taxCents,
      gap: gapText("tax_rate"),
    },
    {
      label: "URSSAF",
      basis: urssafBasis(setAside, year),
      cents: setAside.urssafCents,
      gap: gapText("urssaf_rate"),
    },
    {
      label: "TVA à reverser",
      basis: vatBasis(setAside),
      cents: setAside.vatCents,
      gap: gapText("vat_regime"),
    },
  ]
}

interface ThresholdTexts {
  // La ligne de la carte, tenue ou non.
  readonly label: string
  readonly measure: string
  // L'alerte du seuil franchi.
  readonly title: string
  readonly action: string
}

function thresholdTexts(threshold: Threshold): ThresholdTexts {
  switch (threshold.key) {
    case "runway":
      return {
        label: `${RUNWAY_MIN_MONTHS} mois d'avance au moins`,
        measure:
          threshold.months === null
            ? "Sans minimum vital, rien à mesurer"
            : `${formatRunway(threshold.months)} de minimum vital`,
        title: `Moins de ${RUNWAY_MIN_MONTHS} mois d'avance`,
        action: "Réduisez les versements et relancez la prospection.",
      }
    case "provision": {
      // Au centime s'il le faut : quelques centimes manquants ne s'écrivent ni « 0 € » ni « 5 960 € sur 5 960 € ».
      const held = formatExactEuros(threshold.heldCents)
      const due = formatExactEuros(threshold.dueCents)
      return {
        label: "Impôt, cotisations et TVA mis de côté",
        measure: `${held} sur ${due} à isoler`,
        title: `${formatExactEuros(threshold.missingCents)} à mettre de côté`,
        action: `Virez cette somme sur un compte de provision : ${held} sont mis de côté, pour ${due} d'impôt, de cotisations et de TVA.`,
      }
    }
    case "late_invoice":
      return {
        label: `Aucun retard de plus de ${LATE_MAX_DAYS} jours`,
        measure:
          threshold.lateDays > 0
            ? `Retard de ${countOf(threshold.lateDays, "jour")}`
            : "Aucun retard",
        title: `Une facture a plus de ${LATE_MAX_DAYS} jours de retard`,
        action: "Relancez le client.",
      }
    case "signed_mission": {
      const { signedUntil, ahead } = threshold
      return {
        label: "Une mission signée à deux mois",
        measure:
          signedUntil === null
            ? `Aucune phase signée au ${formatDayMonthYear(ahead)}`
            : `Phase signée jusqu'en ${formatMonthYear(signedUntil)}`,
        title: "Aucune mission signée à deux mois",
        action: "Relancez la prospection.",
      }
    }
    default:
      return assertNever(threshold)
  }
}

export interface ThresholdView extends ThresholdTexts {
  readonly key: ThresholdKey
  readonly ok: boolean
}

export const thresholdViews = (thresholds: readonly Threshold[]): readonly ThresholdView[] =>
  thresholds.map((threshold) => ({
    key: threshold.key,
    ok: threshold.ok,
    ...thresholdTexts(threshold),
  }))
