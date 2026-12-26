import type { ReactNode } from "react"
import { CircleCheck, LifeBuoy, Lock, TriangleAlert } from "lucide-react"

import { IndicatorCards, StackedValue } from "@/components/features/admin/display/FactCard"
import { Skeleton } from "@/components/ui/skeleton"
import { formatBalanceCents, formatWholeEuros } from "@/lib/currency"
import { formatRunway } from "@/lib/finances/treasury"
import { TreasuryIcon } from "@/lib/icons"
import { typographicMinus } from "@/lib/text"
import { tintedIcon } from "@/lib/tinted-icon"
import type { TreasuryData } from "@/server/queries/treasury"

type CardKey = "total" | "setAside" | "available" | "runway"

const CARDS = {
  total: { label: "Solde total", icon: tintedIcon(TreasuryIcon, "muted") },
  setAside: { label: "À isoler", icon: tintedIcon(Lock, "warning") },
  available: { label: "Disponible", icon: tintedIcon(CircleCheck, "success") },
  runway: { label: "Durée d'avance", icon: tintedIcon(LifeBuoy, "info") },
} as const satisfies Record<CardKey, unknown>

// Un disponible négatif ne se lit pas sous une coche verte.
const SHORT_CARDS = {
  ...CARDS,
  available: { ...CARDS.available, icon: tintedIcon(TriangleAlert, "warning") },
} as const

type Props = Pick<
  TreasuryData,
  "totals" | "setAside" | "availableCents" | "vitalCents" | "runwayMonths"
>

export function TreasuryIndicators({
  totals,
  setAside,
  availableCents,
  vitalCents,
  runwayMonths,
}: Props) {
  const partial = setAside.gaps.length > 0 ? " · partiel" : ""
  const short = availableCents < 0
  const values: Record<CardKey, ReactNode> = {
    total: (
      <StackedValue
        lines={{
          primary: formatBalanceCents(totals.balanceCents),
          secondary: `dont ${typographicMinus(formatWholeEuros(totals.proCents))} sur le compte pro`,
        }}
      />
    ),
    setAside: (
      <StackedValue
        lines={{
          primary: formatBalanceCents(setAside.totalCents),
          secondary: `impôt, URSSAF et TVA${partial}`,
        }}
      />
    ),
    available: (
      <StackedValue
        lines={{
          primary: formatBalanceCents(availableCents),
          secondary: short
            ? "les soldes ne couvrent pas ce qui est dû"
            : "ce qui n'est dû à personne",
        }}
      />
    ),
    runway: (
      <StackedValue
        lines={{
          primary: runwayMonths === null ? null : formatRunway(runwayMonths),
          secondary:
            vitalCents === 0
              ? "aucun minimum vital dans Budget"
              : `pour ${formatWholeEuros(vitalCents)} de minimum vital`,
        }}
      />
    ),
  }
  return <IndicatorCards cards={short ? SHORT_CARDS : CARDS} value={(key) => values[key]} />
}

export function TreasuryIndicatorsSkeleton() {
  return <IndicatorCards cards={CARDS} value={() => <Skeleton className="h-9 w-32" />} />
}
