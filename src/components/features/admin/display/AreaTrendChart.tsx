"use client"

import { useId } from "react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { ChartEmptyNote } from "@/components/features/admin/display/ChartEmptyNote"
import { ChartTooltipRow } from "@/components/features/admin/display/ChartTooltipRow"
import { SeriesDot } from "@/components/features/admin/display/SeriesDot"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { cn } from "@/lib/utils"

export interface AreaSeries<K extends string> {
  readonly key: K
  readonly label: string
  // Jeton de série du design system, `var(--chart-1)` pour la première.
  readonly color: string
}

interface Props<K extends string, X extends string | number> {
  series: readonly AreaSeries<K>[]
  // Du plus ancien au plus récent.
  points: readonly ({ readonly x: X } & Readonly<Record<K, number>>)[]
  formatValue: (value: number) => string
  formatAxisValue?: (value: number) => string
  formatX?: (x: X) => string
  // Titre de l'infobulle, quand l'axe écrit sa graduation trop court ; omis, `x` tel quel.
  formatTitle?: (x: X) => string
  // Ce qui se lit à la place du tracé quand il n'y a aucun point ; omis, les axes restent seuls.
  empty?: string
  wholeNumbers?: boolean
  // Une dernière graduation large déborde sinon de la card.
  rightMargin?: number
  // Remplit la hauteur d'une card étirée par sa voisine ; la hauteur habituelle reste le minimum.
  fill?: boolean
}

export function AreaTrendChart<K extends string, X extends string | number>({
  series,
  points,
  formatValue,
  formatAxisValue,
  formatX,
  formatTitle = String,
  empty,
  wholeNumbers = false,
  rightMargin = 8,
  fill = false,
}: Props<K, X>) {
  const gradientId = `area-${useId().replace(/:/g, "")}`
  if (empty && points.length === 0) return <ChartEmptyNote fill={fill}>{empty}</ChartEmptyNote>

  const config: ChartConfig = Object.fromEntries(
    series.map(({ key, label, color }) => [key, { label, color }]),
  )
  // La ligne de données relue par l'infobulle, que Recharts type en `any`.
  const titleOf = (row: unknown) => {
    const point = points.find((candidate) => candidate === row)
    return point ? formatTitle(point.x) : null
  }

  const plot = (
    <ChartContainer
      config={config}
      // Hors flux quand il remplit : sa hauteur mesurée retiendrait sinon celle de la card.
      className={cn("aspect-auto w-full", fill ? "absolute inset-0 h-full" : "h-56")}
    >
      <AreaChart data={points} margin={{ top: 8, right: rightMargin }} accessibilityLayer>
        <defs>
          {/* Aire qui s'estompe vers l'axe sous un trait de 2px, convention du design system. */}
          {series.map(({ key }) => (
            <linearGradient key={key} id={`${gradientId}-${key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={`var(--color-${key})`} stopOpacity={0.3} />
              <stop offset="95%" stopColor={`var(--color-${key})`} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="x"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          {...(formatX && { tickFormatter: formatX })}
        />
        <YAxis
          width="auto"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          allowDecimals={!wholeNumbers}
          {...(formatAxisValue && { tickFormatter: formatAxisValue })}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => titleOf(payload[0]?.payload)}
              formatter={(value, name) => (
                <ChartTooltipRow
                  label={series.find(({ key }) => key === name)?.label}
                  value={formatValue(Number(value))}
                />
              )}
            />
          }
        />
        {series.map(({ key }) => (
          <Area
            key={key}
            dataKey={key}
            type="linear"
            stroke={`var(--color-${key})`}
            strokeWidth={2}
            // Un seul point ne trace ni trait ni aire : sa pastille le montre.
            dot={points.length === 1}
            fill={`url(#${gradientId}-${key})`}
          />
        ))}
      </AreaChart>
    </ChartContainer>
  )
  const chart = fill ? <div className="relative min-h-56 flex-1">{plot}</div> : plot

  // Une série seule est nommée par le titre de sa card.
  if (series.length < 2) return chart

  return (
    <div className={cn("flex flex-col gap-2", fill && "flex-1")}>
      <ul className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {series.map(({ key, label, color }) => (
          <li key={key} className="flex items-center gap-1.5">
            <SeriesDot color={color} />
            {label}
          </li>
        ))}
      </ul>
      {chart}
    </div>
  )
}
