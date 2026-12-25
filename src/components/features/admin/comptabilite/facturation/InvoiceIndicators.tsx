import { CircleCheck, Clock } from "lucide-react"

import { IndicatorCards, TextValue } from "@/components/features/admin/display/FactCard"
import { Skeleton } from "@/components/ui/skeleton"
import type { InvoiceIndicators as Indicators } from "@/lib/comptabilite/invoices"
import { formatEuroCents } from "@/lib/currency"
import { BillingIcon } from "@/lib/icons"
import { tintedIcon } from "@/lib/tinted-icon"

const CARDS = {
  billedCents: { label: "Total HT", icon: tintedIcon(BillingIcon, "muted") },
  collectedCents: { label: "Encaissé", icon: tintedIcon(CircleCheck, "success") },
  pendingCents: { label: "En attente", icon: tintedIcon(Clock, "warning") },
} as const satisfies Record<keyof Indicators, unknown>

export function InvoiceIndicators({ indicators }: { indicators: Indicators }) {
  return (
    <IndicatorCards
      cards={CARDS}
      value={(key) => <TextValue>{formatEuroCents(indicators[key])}</TextValue>}
    />
  )
}

export function InvoiceIndicatorsSkeleton() {
  return <IndicatorCards cards={CARDS} value={() => <Skeleton className="h-5 w-24" />} />
}
