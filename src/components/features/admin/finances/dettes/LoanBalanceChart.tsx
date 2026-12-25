"use client"

import { useId } from "react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import type { balanceChartPoints } from "@/lib/finances/loan-views"

const CONFIG = {
  balanceCents: { label: "Restant dû", color: "var(--chart-1)" },
} satisfies ChartConfig

const THOUSANDS = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 })

// En milliers d'euros ; les décimales évitent deux graduations de même libellé sur un petit total.
const kilo = (cents: number) => `${THOUSANDS.format(cents / 100_000)} k€`

interface Props {
  // Vide sans emprunt en cours.
  points: ReturnType<typeof balanceChartPoints>
}

export function LoanBalanceChart({ points }: Props) {
  const gradientId = `loan-balance-${useId().replace(/:/g, "")}`
  // L'année en texte : l'infobulle la reprend telle quelle en titre.
  const data = points.map(({ year, balanceCents }) => ({ year: String(year), balanceCents }))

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
          <ChartContainer config={CONFIG} className="aspect-auto h-56 w-full">
            <AreaChart data={data} margin={{ top: 8, right: 16 }} accessibilityLayer>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-balanceCents)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="var(--color-balanceCents)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="year" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis
                width="auto"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tickFormatter={kilo}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value) => (
                      <span className="flex w-full justify-between gap-4">
                        <span className="text-muted-foreground">{CONFIG.balanceCents.label}</span>
                        <span className="font-medium text-foreground tabular-nums">
                          {kilo(Number(value))}
                        </span>
                      </span>
                    )}
                  />
                }
              />
              <Area
                dataKey="balanceCents"
                type="linear"
                stroke="var(--color-balanceCents)"
                strokeWidth={2}
                fill={`url(#${gradientId})`}
              />
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
