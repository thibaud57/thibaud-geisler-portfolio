import { AreaTrendChart, type AreaSeries } from "@/components/features/admin/display/AreaTrendChart"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatKiloEuros } from "@/lib/currency"
import { formatMonthYear, formatShortMonth } from "@/lib/date-time"
import { projectionNote } from "@/lib/finances/forecast-views"
import { capitalize } from "@/lib/text"
import type { ForecastYear } from "@/server/queries/forecast"

// Deux natures dans un même tracé : la teinte les sépare.
const SERIES: readonly AreaSeries<"producedCents" | "collectedCents">[] = [
  { key: "producedCents", label: "Produit", color: "var(--primary)" },
  { key: "collectedCents", label: "Encaissé", color: "var(--info)" },
]

export function CumulativeChart({ year }: { year: ForecastYear }) {
  const points = year.cumulative.map(({ month, producedCents, collectedCents }) => ({
    x: month.getTime(),
    producedCents,
    collectedCents,
  }))
  const note = projectionNote(year.months)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Produit et encaissé, en cumulé</CardTitle>
        <CardDescription>
          L&apos;écart entre les deux courbes est le travail fait et pas encore payé.
          {note ? ` ${note}` : null}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AreaTrendChart
          series={SERIES}
          points={points}
          formatValue={formatKiloEuros}
          formatAxisValue={formatKiloEuros}
          formatX={(month) => formatShortMonth(new Date(month))}
          formatTitle={(month) => capitalize(formatMonthYear(new Date(month)))}
          rightMargin={16}
        />
      </CardContent>
    </Card>
  )
}
