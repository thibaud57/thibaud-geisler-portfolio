import type { ReactNode } from "react"

/** La ligne d'une infobulle de graphique : le `formatter` de `ChartTooltipContent` la remplace en entier. */
export function ChartTooltipRow({ label, value }: { label: ReactNode; value: string }) {
  return (
    <span className="flex w-full justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground tabular-nums">{value}</span>
    </span>
  )
}
