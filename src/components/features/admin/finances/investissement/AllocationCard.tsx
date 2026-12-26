"use client"

import { TriangleAlert } from "lucide-react"
import { Pie, PieChart } from "recharts"

import { ChartTooltipRow } from "@/components/features/admin/display/ChartTooltipRow"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import { SeriesDot } from "@/components/features/admin/display/SeriesDot"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatWholeEuros } from "@/lib/currency"
import {
  allocationSlices,
  TARGET_SUM_RULE,
  type AllocationRow,
  type AllocationSlice,
} from "@/lib/finances/placement-views"
import {
  formatGap,
  formatShare,
  PLACEMENT_CATEGORY_LABELS,
  PLACEMENT_FIELD_LABELS as LABELS,
} from "@/lib/finances/placements"
import { sum } from "@/lib/sum"
import { cn } from "@/lib/utils"

// Parts d'un même total : les cinq rampes dans l'ordre, la dernière fermant sur la queue regroupée.
const SLICE_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const

const TITLE = "Répartition des placements investis"

const CONFIG = { valueCents: { label: LABELS.value } } satisfies ChartConfig

interface Props {
  rows: readonly AllocationRow[]
  // La somme de toutes les cibles, placements sans relevé compris.
  targetSum: number | null
}

export function AllocationCard({ rows, targetSum }: Props) {
  const slices = allocationSlices(rows)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{TITLE}</CardTitle>
        <CardDescription>L&apos;épargne et la retraite n&apos;y entrent pas.</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="flex h-56">
            <EmptyNote>Aucun placement à répartir</EmptyNote>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-4">
            <AllocationDonut slices={slices} />
            {/* Sous cette largeur, la table passe sous l'anneau plutôt que d'écraser les noms. */}
            <div className="min-w-[min(100%,--spacing(96))] flex-1">
              <AllocationTable rows={rows} targetSum={targetSum} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function AllocationDonut({ slices }: { slices: readonly AllocationSlice[] }) {
  const data = slices.map(({ label, valueCents }, index) => ({
    label,
    valueCents,
    fill: SLICE_COLORS[index],
  }))

  return (
    <div className="relative mx-auto size-40 shrink-0">
      {/* Avant le graphique dans le DOM : l'infobulle passe par-dessus. */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs text-muted-foreground">Investis</span>
        <span className="text-sm font-medium tabular-nums">
          {formatWholeEuros(sum(slices.map(({ valueCents }) => valueCents)))}
        </span>
      </div>
      <ChartContainer
        config={CONFIG}
        role="img"
        aria-label={TITLE}
        className="relative aspect-square size-40"
      >
        {/* Une image nommée, sans arrêt au clavier : la table voisine donne chaque valeur. */}
        <PieChart accessibilityLayer={false}>
          <ChartTooltip
            content={
              <ChartTooltipContent
                hideLabel
                formatter={(value, name) => (
                  <ChartTooltipRow label={name} value={formatWholeEuros(Number(value))} />
                )}
              />
            }
          />
          <Pie
            data={data}
            dataKey="valueCents"
            nameKey="label"
            innerRadius="75%"
            outerRadius="100%"
            // La plus grosse part part de midi, dans le sens horaire.
            startAngle={90}
            endAngle={-270}
          />
        </PieChart>
      </ChartContainer>
    </div>
  )
}

const NUMBER_CELL = "text-right tabular-nums"

function TargetSum({ sum: points }: { sum: number }) {
  if (points === 100) return formatShare(points)
  return (
    <span className="inline-flex items-center gap-1 text-warning">
      <FocusableTooltip label={TARGET_SUM_RULE}>
        <TriangleAlert aria-hidden className="size-3.5" />
      </FocusableTooltip>
      {formatShare(points)}
    </span>
  )
}

function AllocationTable({ rows, targetSum }: Props) {
  return (
    // Cellules resserrées au téléphone : les cinq colonnes restent visibles avec leurs noms.
    <Table className="max-sm:[&_:is(th,td)]:px-1">
      <TableHeader>
        <TableRow>
          <TableHead>{LABELS.category}</TableHead>
          <TableHead className="text-right">{LABELS.value}</TableHead>
          <TableHead className="text-right">Part</TableHead>
          <TableHead className="text-right">{LABELS.targetShareColumn}</TableHead>
          <TableHead className="text-right">Écart</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow key={row.id}>
            {/* Largeur nulle et pleine à la fois : la cellule prend le reste, son nom s'y plie. */}
            <TableCell className="w-full max-w-0">
              <div className="flex min-w-0 items-center gap-2">
                {/* Lignes triées comme les parts : au-delà de la dernière couleur, c'est « Autres ». */}
                <SeriesDot color={SLICE_COLORS[Math.min(index, SLICE_COLORS.length - 1)]} />
                <StackedCell
                  primary={PLACEMENT_CATEGORY_LABELS[row.category]}
                  secondary={row.name}
                  wrap="phone"
                />
              </div>
            </TableCell>
            <TableCell className={NUMBER_CELL}>{formatWholeEuros(row.valueCents)}</TableCell>
            <TableCell className={NUMBER_CELL}>{formatShare(row.share)}</TableCell>
            <TableCell className={cn(NUMBER_CELL, "text-muted-foreground")}>
              {formatShare(row.target)}
            </TableCell>
            <TableCell className={NUMBER_CELL}>{formatGap(row.gap)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell>Total</TableCell>
          <TableCell className={NUMBER_CELL}>
            {formatWholeEuros(sum(rows.map(({ valueCents }) => valueCents)))}
          </TableCell>
          <TableCell className={NUMBER_CELL}>{formatShare(100)}</TableCell>
          <TableCell className={NUMBER_CELL}>
            {targetSum === null ? null : <TargetSum sum={targetSum} />}
          </TableCell>
          <TableCell />
        </TableRow>
      </TableFooter>
    </Table>
  )
}
