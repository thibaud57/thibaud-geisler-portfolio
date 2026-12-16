"use client"

import { useId, useMemo } from "react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { formatDays } from "@/lib/crm/opportunities"
import { formatMonthYear, TIME_ZONE } from "@/lib/date-time"
import type { ClientMissionReport } from "@/server/queries/missions"

// Une seule série, de même nature d'un mois à l'autre : la première rampe des graphiques.
const CONFIG = {
  workedDays: { label: "Jours travaillés", color: "var(--chart-1)" },
} satisfies ChartConfig

const MONTH_TICK = new Intl.DateTimeFormat("fr-FR", {
  month: "short",
  year: "2-digit",
  timeZone: TIME_ZONE,
})

// Ligne de données relue par l'infobulle, que Recharts type en `any`.
function monthOf(row: unknown): number | undefined {
  return typeof row === "object" && row !== null && "month" in row && typeof row.month === "number"
    ? row.month
    : undefined
}

interface Props {
  reports: readonly ClientMissionReport[]
}

/** Jours travaillés par mois, d'après les CRA de la mission, du plus ancien au plus récent. */
export function WorkedDaysChart({ reports }: Props) {
  const gradientId = `worked-days-${useId().replace(/:/g, "")}`
  // Le mois en horodatage : l'axe et l'infobulle le formatent chacun à leur longueur.
  const data = useMemo(
    () =>
      reports
        .toSorted((a, b) => a.month.getTime() - b.month.getTime())
        .map((report) => ({ month: report.month.getTime(), workedDays: report.workedDays })),
    [reports],
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Jours travaillés</CardTitle>
        <CardDescription>Par mois, d&apos;après les CRA de la mission.</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={CONFIG} className="aspect-auto h-56 w-full">
          <AreaChart data={data} margin={{ top: 8, right: 8 }} accessibilityLayer>
            <defs>
              {/* Aire qui s'estompe vers l'axe sous un trait de 2px, convention du design system. */}
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--color-workedDays)" stopOpacity={0.3} />
                <stop offset="95%" stopColor="var(--color-workedDays)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey="month"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              tickFormatter={(month: number) => MONTH_TICK.format(month)}
            />
            <YAxis
              width="auto"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              allowDecimals={false}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={(_, payload) => {
                    const month = monthOf(payload[0]?.payload)
                    return month === undefined ? null : formatMonthYear(new Date(month))
                  }}
                  formatter={(value) => (
                    <span className="flex w-full justify-between gap-4">
                      <span className="text-muted-foreground">{CONFIG.workedDays.label}</span>
                      <span className="font-medium text-foreground tabular-nums">
                        {formatDays(Number(value))}
                      </span>
                    </span>
                  )}
                />
              }
            />
            <Area
              dataKey="workedDays"
              type="linear"
              stroke="var(--color-workedDays)"
              strokeWidth={2}
              // Un seul mois ne trace ni trait ni aire : son point le montre.
              dot={data.length === 1}
              fill={`url(#${gradientId})`}
            />
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}
