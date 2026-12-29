"use client"

import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { AreaTrendChart, type AreaSeries } from "@/components/features/admin/display/AreaTrendChart"
import { Card, CardContent } from "@/components/ui/card"
import { formatKiloEuros } from "@/lib/currency"
import type { balanceChartPoints } from "@/lib/finances/loan-views"

const SERIES: readonly AreaSeries<"balanceCents">[] = [
  { key: "balanceCents", label: "Restant dû", color: "var(--chart-1)" },
]

interface Props {
  // Vide sans emprunt en cours.
  points: ReturnType<typeof balanceChartPoints>
}

export function LoanBalanceChart({ points }: Props) {
  return (
    <Card>
      <CardHeading
        title="Restant dû en fin d'année"
        description="Le capital restant à rembourser, tous prêts confondus."
      />
      <CardContent>
        <AreaTrendChart
          series={SERIES}
          points={points.map(({ year, balanceCents }) => ({ x: year, balanceCents }))}
          formatValue={formatKiloEuros}
          formatAxisValue={formatKiloEuros}
          empty="Aucun emprunt en cours"
          rightMargin={16}
        />
      </CardContent>
    </Card>
  )
}
