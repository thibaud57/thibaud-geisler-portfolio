import type { VatDeclaration } from "@/generated/prisma/client"
import type { PurchaseId } from "@/lib/ids"
import { dayInPeriod } from "@/lib/missions/phases"
import { sum } from "@/lib/sum"

import { isSameVatPeriod, type VatPeriodKey } from "./declarations"
import { vatPeriodKey, type PeriodKey } from "./period-ids"
import {
  isPurchaseLiable,
  recoverableVatCents,
  selfAssessedVatCents,
  vatDayOf,
  type PurchaseLine,
} from "./purchases"

export interface VatPurchase extends PurchaseLine {
  readonly id: PurchaseId
  readonly label: string
  readonly vatDeclarationId: string | null
}

// Une période dérivée n'a pas de fiche : `recordId` est nul.
export interface TrackedVatPeriod extends VatPeriodKey {
  readonly recordId: string | null
  readonly declaredOn: Date | null
}

const lengthOf = ({ periodStart, periodEnd }: VatPeriodKey) =>
  periodEnd.getTime() - periodStart.getTime()

const holds = ({ periodStart, periodEnd }: VatPeriodKey, day: Date) =>
  dayInPeriod(day, { startDate: periodStart, endDate: periodEnd })

const shortestFirst = (a: VatPeriodKey, b: VatPeriodKey) => lengthOf(a) - lengthOf(b)

const earliestFirst = (a: VatPeriodKey, b: VatPeriodKey) =>
  a.periodStart.getTime() - b.periodStart.getTime() || shortestFirst(a, b)

// La plus courte qui contient le jour (les fréquences se chevauchent après un changement), à défaut la première qui commence après.
function openPeriodOf(day: Date, open: readonly TrackedVatPeriod[]): TrackedVatPeriod | undefined {
  const [containing] = open.filter((period) => holds(period, day)).toSorted(shortestFirst)
  return (
    containing ?? open.filter(({ periodStart }) => periodStart > day).toSorted(earliestFirst)[0]
  )
}

export function assignPurchases<P extends VatPurchase>(
  purchases: readonly P[],
  periods: readonly TrackedVatPeriod[],
  vatLiableSince: Date | null,
): ReadonlyMap<PeriodKey, readonly P[]> {
  const open = periods.filter(
    ({ kind, declaredOn }) => kind !== "ACOMPTE_3514" && declaredOn === null,
  )

  // Rattaché, un achat ne bouge plus, quoi qu'on change ensuite sur lui ou sur le régime.
  const periodOf = (purchase: P): TrackedVatPeriod | undefined => {
    if (purchase.vatDeclarationId !== null) {
      return periods.find(({ recordId }) => recordId === purchase.vatDeclarationId)
    }
    const bringsVat = selfAssessedVatCents(purchase) > 0 || recoverableVatCents(purchase) > 0
    const day = vatDayOf(purchase)
    return isPurchaseLiable(purchase, vatLiableSince) && bringsVat && day !== null
      ? openPeriodOf(day, open)
      : undefined
  }

  const placed = purchases.flatMap((purchase) => {
    const period = periodOf(purchase)
    if (period === undefined) return []
    return [{ key: vatPeriodKey(period), purchase }]
  })
  return new Map(
    [...Map.groupBy(placed, ({ key }) => key)].map(([key, entries]) => [
      key,
      entries.map(({ purchase }) => purchase),
    ]),
  )
}

type VatRecord = Pick<VatDeclaration, "id" | "kind" | "periodStart" | "declaredOn">

export function assignVatPurchases<P extends VatPurchase>(
  purchases: readonly P[],
  periods: readonly VatPeriodKey[],
  records: readonly VatRecord[],
  vatLiableSince: Date | null,
): ReadonlyMap<PeriodKey, readonly P[]> {
  // Chaque période porte sa fiche, déduites comprises : sans elle une période déclarée passerait pour ouverte et perdrait ses achats.
  const tracked: TrackedVatPeriod[] = periods.map((period) => {
    const record = records.find((stored) => isSameVatPeriod(stored, period))
    return { ...period, recordId: record?.id ?? null, declaredOn: record?.declaredOn ?? null }
  })
  return assignPurchases(purchases, tracked, vatLiableSince)
}

export interface PurchaseVat {
  readonly selfAssessedBaseCents: number
  readonly selfAssessedCents: number
  // Total. La CA3 le répartit sans recoupement : lignes 19 et 21, le reste en ligne 20.
  readonly recoverableCents: number
  // Immobilisations hors rattrapage (ligne 19).
  readonly equipmentCents: number
  // Achats antérieurs à la période, immobilisations comprises : une TVA omise va en ligne 21.
  readonly lateCents: number
}

const recoverableOf = (purchases: readonly VatPurchase[]) => sum(purchases.map(recoverableVatCents))

// `purchases` : ceux que `assignPurchases` a placés dans la période.
export function purchaseVatOf(
  period: VatPeriodKey,
  purchases: readonly VatPurchase[],
): PurchaseVat {
  const selfAssessed = purchases.filter((purchase) => selfAssessedVatCents(purchase) > 0)
  const isLate = (purchase: VatPurchase) => {
    const day = vatDayOf(purchase)
    return day !== null && day < period.periodStart
  }
  // Un achat rattaché dont le paiement est repoussé ou vidé reste du matériel de sa fiche.
  const equipment = purchases.filter(
    (purchase) => purchase.category === "MATERIEL" && !isLate(purchase),
  )
  return {
    selfAssessedBaseCents: sum(selfAssessed.map(({ htCents }) => htCents)),
    selfAssessedCents: sum(selfAssessed.map(selfAssessedVatCents)),
    recoverableCents: recoverableOf(purchases),
    equipmentCents: recoverableOf(equipment),
    lateCents: recoverableOf(purchases.filter(isLate)),
  }
}
