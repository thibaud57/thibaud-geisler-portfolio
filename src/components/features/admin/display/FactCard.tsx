import type { ReactNode } from "react"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import { weeklyRhythmLines } from "@/lib/crm/opportunities"
import type { IconComponent } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import { LABEL_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"
import type { WorkMode } from "@/generated/prisma/client"

export function FactGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4">{children}</div>
}

interface FactCardProps {
  label: string
  // Glyphe déjà teinté par l'appelant (`tintedIcon`).
  icon?: IconComponent
  children: ReactNode
}

export function FactCard({ label, icon: Icon, children }: FactCardProps) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-0.5">
        <span className={cn(LABEL_CLASS, Icon && "flex items-center gap-1.5")}>
          {Icon ? (
            <span aria-hidden className="shrink-0">
              <Icon size={16} />
            </span>
          ) : null}
          {label}
        </span>
        {children}
      </CardContent>
    </Card>
  )
}

// La hauteur d'une valeur sur deux lignes : la card ne bouge pas à son arrivée.
export function FactValueSkeleton() {
  return <Skeleton className="h-9 w-24" />
}

interface IndicatorCardsProps<K extends string> {
  cards: Record<K, Omit<FactCardProps, "children">>
  // La valeur d'une carte, ou son squelette pendant la lecture.
  value: (key: K) => ReactNode
}

/** Les indicateurs d'un écran de liste : une carte par clé, dans l'ordre de `cards`. */
export function IndicatorCards<K extends string>({ cards, value }: IndicatorCardsProps<K>) {
  return (
    <FactGrid>
      {keysOf(cards).map((key) => (
        <FactCard key={key} {...cards[key]}>
          {value(key)}
        </FactCard>
      ))}
    </FactGrid>
  )
}

export function TextValue({ children }: { children: string | null }) {
  return children === null ? <EmptyValue /> : <span className="text-sm">{children}</span>
}

// Une valeur absente garde sa précision : la phase en cours d'une mission sans rôle reste lisible.
type FactLines = Omit<StackedLines, "primary"> & { primary: string | null }

export function StackedValue({ lines }: { lines: FactLines | null }) {
  if (lines === null) return <EmptyValue />
  return (
    <>
      <TextValue>{lines.primary}</TextValue>
      {lines.secondary === null ? null : (
        <span className="text-xs text-muted-foreground">{lines.secondary}</span>
      )}
    </>
  )
}

interface RhythmValueProps {
  daysPerWeek: number | null
  workMode: WorkMode | null
  onSiteDays: number | null
}

export function RhythmValue({ daysPerWeek, workMode, onSiteDays }: RhythmValueProps) {
  return <StackedValue lines={weeklyRhythmLines(daysPerWeek, workMode, onSiteDays)} />
}
