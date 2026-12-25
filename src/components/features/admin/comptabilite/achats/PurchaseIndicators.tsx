import type { ReactNode } from "react"
import { CircleCheck, Clock } from "lucide-react"

import { FactCard, FactGrid, TextValue } from "@/components/features/admin/display/FactCard"
import { Skeleton } from "@/components/ui/skeleton"
import type { PurchaseIndicators as Indicators } from "@/lib/comptabilite/purchase-views"
import { formatEuroCents } from "@/lib/currency"
import { PurchaseIcon } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import { tintedIcon } from "@/lib/tinted-icon"

const CARDS = {
  htCents: { label: "Total HT", icon: tintedIcon(PurchaseIcon, "muted") },
  recoveredCents: { label: "TVA récupérée", icon: tintedIcon(CircleCheck, "success") },
  toRecoverCents: { label: "TVA à récupérer", icon: tintedIcon(Clock, "warning") },
} as const satisfies Record<keyof Indicators, unknown>

function IndicatorCards({ value }: { value: (key: keyof Indicators) => ReactNode }) {
  return (
    <FactGrid>
      {keysOf(CARDS).map((key) => (
        <FactCard key={key} {...CARDS[key]}>
          {value(key)}
        </FactCard>
      ))}
    </FactGrid>
  )
}

export function PurchaseIndicators({ indicators }: { indicators: Indicators }) {
  return (
    <IndicatorCards value={(key) => <TextValue>{formatEuroCents(indicators[key])}</TextValue>} />
  )
}

export function PurchaseIndicatorsSkeleton() {
  return <IndicatorCards value={() => <Skeleton className="h-5 w-24" />} />
}
