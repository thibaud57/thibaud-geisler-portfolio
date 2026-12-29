"use client"

import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { AreaTrendChart, type AreaSeries } from "@/components/features/admin/display/AreaTrendChart"
import { Card, CardContent } from "@/components/ui/card"
import { formatKiloEuros } from "@/lib/currency"
import { PLACEMENT_GROUP_LABELS, type yearEndValues } from "@/lib/finances/placement-views"

// Deux natures de placements : la teinte les sépare.
const SERIES: readonly AreaSeries<"investedCents" | "savingsCents">[] = [
  { key: "investedCents", label: PLACEMENT_GROUP_LABELS.invested, color: "var(--chart-1)" },
  { key: "savingsCents", label: PLACEMENT_GROUP_LABELS.savings, color: "var(--chart-3)" },
]

interface Props {
  // Vide sans relevé.
  values: ReturnType<typeof yearEndValues>
  year: number
}

export function YearEndValueCard({ values, year }: Props) {
  const points = values.map(({ year: of, investedCents, savingsCents }) => ({
    x: of,
    investedCents,
    savingsCents,
  }))

  return (
    <Card>
      <CardHeading
        title="Valeur en fin d'année"
        description={`Pour ${year}, la dernière valeur relevée.`}
      />
      {/* La card suit la hauteur de sa voisine : la courbe la remplit. */}
      <CardContent className="flex flex-1 flex-col">
        <AreaTrendChart
          series={SERIES}
          points={points}
          formatValue={formatKiloEuros}
          formatAxisValue={formatKiloEuros}
          empty="Aucun relevé"
          rightMargin={16}
          fill
        />
      </CardContent>
    </Card>
  )
}
