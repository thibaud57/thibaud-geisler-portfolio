"use client"

import { AreaTrendChart, type AreaSeries } from "@/components/features/admin/display/AreaTrendChart"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
  // L'année en texte : l'infobulle la reprend telle quelle en titre.
  const data = points.map(({ year, balanceCents }) => ({ x: String(year), balanceCents }))

  return (
    <Card>
      <CardHeader>
        <CardTitle>Restant dû en fin d&apos;année</CardTitle>
        <CardDescription>Le capital restant à rembourser, tous prêts confondus.</CardDescription>
      </CardHeader>
      <CardContent>
        {points.length === 0 ? (
          <div className="flex h-56">
            <EmptyNote>Aucun emprunt en cours</EmptyNote>
          </div>
        ) : (
          <AreaTrendChart
            series={SERIES}
            points={data}
            formatValue={formatKiloEuros}
            formatAxisValue={formatKiloEuros}
            rightMargin={16}
          />
        )}
      </CardContent>
    </Card>
  )
}
