import type { ReactNode } from "react"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { Card, CardContent } from "@/components/ui/card"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import { weeklyRhythmLines } from "@/lib/crm/opportunities"
import { LABEL_CLASS } from "@/lib/typography"
import type { WorkMode } from "@/generated/prisma/client"

export function FactGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4">{children}</div>
}

export function FactCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-0.5">
        <span className={LABEL_CLASS}>{label}</span>
        {children}
      </CardContent>
    </Card>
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
