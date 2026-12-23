import type { ReactNode } from "react"
import { CircleCheck, Clock } from "lucide-react"

import { FactCard, FactGrid, TextValue } from "@/components/features/admin/display/FactCard"
import { Skeleton } from "@/components/ui/skeleton"
import type { InvoiceIndicators as Indicators } from "@/lib/comptabilite/invoices"
import { formatEuroCents } from "@/lib/currency"
import { BillingIcon } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import { tintedIcon } from "@/lib/tinted-icon"

const CARDS = {
  billedCents: { label: "Total HT", icon: tintedIcon(BillingIcon, "muted") },
  collectedCents: { label: "Encaissé", icon: tintedIcon(CircleCheck, "success") },
  pendingCents: { label: "En attente", icon: tintedIcon(Clock, "warning") },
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

export function InvoiceIndicators({ indicators }: { indicators: Indicators }) {
  return (
    <IndicatorCards value={(key) => <TextValue>{formatEuroCents(indicators[key])}</TextValue>} />
  )
}

export function InvoiceIndicatorsSkeleton() {
  return <IndicatorCards value={() => <Skeleton className="h-5 w-24" />} />
}
