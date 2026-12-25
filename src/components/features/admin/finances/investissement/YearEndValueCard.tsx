"use client"

import { AreaTrendChart, type AreaSeries } from "@/components/features/admin/display/AreaTrendChart"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
  // L'année en texte : l'infobulle la reprend telle quelle en titre.
  const points = values.map(({ year: of, investedCents, savingsCents }) => ({
    x: String(of),
    investedCents,
    savingsCents,
  }))

  return (
    <Card>
      <CardHeader>
        <CardTitle>Valeur en fin d&apos;année</CardTitle>
        <CardDescription>Pour {year}, la dernière valeur relevée.</CardDescription>
      </CardHeader>
      {/* La card suit la hauteur de sa voisine : la courbe la remplit. */}
      <CardContent className="flex flex-1 flex-col">
        {points.length === 0 ? (
          <div className="flex min-h-56 flex-1">
            <EmptyNote>Aucun relevé</EmptyNote>
          </div>
        ) : (
          <AreaTrendChart
            series={SERIES}
            points={points}
            formatValue={formatKiloEuros}
            formatAxisValue={formatKiloEuros}
            rightMargin={16}
            fill
          />
        )}
      </CardContent>
    </Card>
  )
}
