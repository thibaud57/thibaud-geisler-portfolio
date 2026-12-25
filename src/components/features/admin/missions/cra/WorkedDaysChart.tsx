"use client"

import { useMemo } from "react"

import { AreaTrendChart, type AreaSeries } from "@/components/features/admin/display/AreaTrendChart"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDays } from "@/lib/crm/opportunities"
import { formatMonthYear, TIME_ZONE } from "@/lib/date-time"
import type { ClientMissionReport } from "@/server/queries/missions"

// Une seule série, de même nature d'un mois à l'autre : la première rampe des graphiques.
const SERIES: readonly AreaSeries<"workedDays">[] = [
  { key: "workedDays", label: "Jours travaillés", color: "var(--chart-1)" },
]

const MONTH_TICK = new Intl.DateTimeFormat("fr-FR", {
  month: "short",
  year: "2-digit",
  timeZone: TIME_ZONE,
})

interface Props {
  reports: readonly ClientMissionReport[]
}

/** Jours travaillés par mois, d'après les CRA de la mission, du plus ancien au plus récent. */
export function WorkedDaysChart({ reports }: Props) {
  // Le mois en horodatage : l'axe et l'infobulle le formatent chacun à leur longueur.
  const data = useMemo(
    () =>
      reports
        .toSorted((a, b) => a.month.getTime() - b.month.getTime())
        .map((report) => ({ x: report.month.getTime(), workedDays: report.workedDays })),
    [reports],
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Jours travaillés</CardTitle>
        <CardDescription>Par mois, d&apos;après les CRA.</CardDescription>
      </CardHeader>
      <CardContent>
        <AreaTrendChart
          series={SERIES}
          points={data}
          formatValue={formatDays}
          formatX={(month) => MONTH_TICK.format(month)}
          formatTitle={(month) => formatMonthYear(new Date(month))}
          wholeNumbers
        />
      </CardContent>
    </Card>
  )
}
