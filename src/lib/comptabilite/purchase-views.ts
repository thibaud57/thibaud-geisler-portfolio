import { formatEuroCents } from "@/lib/currency"
import { sum } from "@/lib/sum"
import { countOf } from "@/lib/text"
import type { AdminPurchase } from "@/server/queries/comptabilite"

export const purchaseYear = ({ issuedOn }: Pick<AdminPurchase, "issuedOn">): number =>
  issuedOn.getUTCFullYear()

export function purchaseVatPeriodHelp({
  attached,
  vatPeriod,
}: Pick<AdminPurchase, "attached" | "vatPeriod">): string | undefined {
  if (vatPeriod === null) return undefined
  return `${attached ? "TVA déclarée" : "TVA à déclarer"} : ${vatPeriod.label}`
}

export function purchaseTotals(purchases: readonly AdminPurchase[]) {
  return {
    htCents: sum(purchases.map(({ htCents }) => htCents)),
    vatCents: sum(purchases.map(({ vatCents }) => vatCents)),
    ttcCents: sum(purchases.map(({ ttcCents }) => ttcCents)),
    recoverableCents: sum(purchases.map(({ recoverableCents }) => recoverableCents)),
  }
}

export function purchaseGroupMeta(purchases: readonly AdminPurchase[]): string {
  const { htCents, recoverableCents } = purchaseTotals(purchases)
  return `${countOf(purchases.length, "achat")} · ${formatEuroCents(htCents)} HT · ${formatEuroCents(recoverableCents)} récupérables`
}

// Une TVA restée à récupérer compte quelle que soit son année.
export function purchaseIndicators(purchases: readonly AdminPurchase[], year: number) {
  const ofYear = purchases.filter((purchase) => purchaseYear(purchase) === year)
  return {
    htCents: purchaseTotals(ofYear).htCents,
    recoveredCents: purchaseTotals(ofYear.filter(({ status }) => status === "RECUPEREE"))
      .recoverableCents,
    toRecoverCents: purchaseTotals(purchases.filter(({ status }) => status === "A_RECUPERER"))
      .recoverableCents,
  }
}

export type PurchaseIndicators = ReturnType<typeof purchaseIndicators>

export function missingInvoicesAlert(
  purchases: readonly AdminPurchase[],
): { title: string; description: string } | null {
  const missing = purchases.filter(({ status }) => status === "SANS_FACTURE")
  if (missing.length === 0) return null

  const plural = missing.length > 1
  const awaitedCents = sum(missing.map((purchase) => purchase.awaitedCents))
  const add = plural ? "Ajoutez-les" : "Ajoutez-la"
  // Une TVA autoliquidée d'une catégorie exclue se déclare sans rien rendre.
  const goal =
    awaitedCents > 0
      ? `récupérer ${formatEuroCents(awaitedCents)} de TVA`
      : `déclarer ${plural ? "leur" : "sa"} TVA`
  return {
    title: plural ? `${missing.length} factures manquantes` : "1 facture manquante",
    description: `${add} pour ${goal} : ${missing.map(({ label }) => label).join(", ")}.`,
  }
}
