import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import { assertNever } from "@/lib/assert-never"
import { formatSignedEuros } from "@/lib/currency"
import { formatGainRate, GAIN_UNKNOWN_HINTS, type ShownGain } from "@/lib/finances/placements"

/** Un gain en cellule, le même pour un relevé et pour une année : rendement, montant dessous. */
export function GainCell({ gain }: { gain: ShownGain }) {
  switch (gain.kind) {
    case "empty":
      return <EmptyValue />
    case "unknown": {
      const hint = GAIN_UNKNOWN_HINTS[gain.reason]
      return (
        <FocusableTooltip label={hint} name={`Inconnu : ${hint}`}>
          <span className="text-muted-foreground">Inconnu</span>
        </FocusableTooltip>
      )
    }
    case "known":
      return gain.rate === null ? (
        formatSignedEuros(gain.cents)
      ) : (
        <StackedCell
          primary={formatGainRate(gain.rate)}
          secondary={formatSignedEuros(gain.cents)}
        />
      )
    default:
      return assertNever(gain)
  }
}
