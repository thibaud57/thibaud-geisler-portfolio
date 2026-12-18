import type { ReactNode } from "react"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { Card, CardContent } from "@/components/ui/card"
import { WORK_MODE_LABELS } from "@/lib/contract-terms"
import type { StackedLines } from "@/lib/admin/stacked-lines"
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

export function StackedValue({ lines }: { lines: StackedLines | null }) {
  if (lines === null) return <EmptyValue />
  return (
    <>
      <TextValue>{lines.primary}</TextValue>
      {lines.secondary === null ? null : (
        <span className="text-sm text-muted-foreground">{lines.secondary}</span>
      )}
    </>
  )
}

interface RhythmValueProps {
  rhythm: StackedLines | null
  workMode: WorkMode | null
}

export function RhythmValue({ rhythm, workMode }: RhythmValueProps) {
  const lines = [
    rhythm?.primary ?? null,
    rhythm?.secondary ?? null,
    workMode === null ? null : WORK_MODE_LABELS[workMode],
  ].filter((line) => line !== null)
  if (lines.length === 0) return <EmptyValue />
  return (
    <>
      {lines.map((line) => (
        <span key={line} className="text-sm">
          {line}
        </span>
      ))}
    </>
  )
}
