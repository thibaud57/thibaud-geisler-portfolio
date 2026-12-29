import type { ReactNode } from "react"

import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import { WarningLabel } from "@/components/features/admin/display/WarningLabel"
import { formatWholeEuros } from "@/lib/currency"
import { EXPECTED_HINT } from "@/lib/finances/forecast-views"

// Fonctions et non composants : DataTable et DetailDialog ne posent EmptyValue que sur un null reçu.

// Un montant nul se lit comme une case vide.
export const euros = (cents: number): string | null =>
  cents === 0 ? null : formatWholeEuros(cents)

export function expectedAmount(cents: number) {
  const amount = formatWholeEuros(cents)
  return (
    <FocusableTooltip
      label={EXPECTED_HINT}
      name={`${amount}, ${EXPECTED_HINT.toLowerCase()}`}
      className="rounded-sm text-muted-foreground"
    >
      {amount}
    </FocusableTooltip>
  )
}

// Une facture encaissée sans taux manque aux retenues et au net : le montant le dit.
export function partialAmount(amount: ReactNode, partial: boolean): ReactNode {
  if (!partial) return amount
  return (
    <span className="inline-flex flex-col">
      {amount}
      <span className="text-xs">
        <WarningLabel>partiel</WarningLabel>
      </span>
    </span>
  )
}
