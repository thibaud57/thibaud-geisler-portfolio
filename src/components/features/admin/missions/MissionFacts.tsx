import type { ReactNode } from "react"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { Card, CardContent } from "@/components/ui/card"
import { WORK_MODE_LABELS } from "@/lib/contract-terms"
import { formatEuros } from "@/lib/currency"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import { LABEL_CLASS } from "@/lib/typography"
import type { WorkMode } from "@/generated/prisma/client"

interface Props {
  role: string | null
  dailyRate: number | null
  rhythm: StackedLines | null
  workMode: WorkMode | null
  contract: string | null
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-0.5">
        <span className={LABEL_CLASS}>{label}</span>
        {children}
      </CardContent>
    </Card>
  )
}

function TextValue({ children }: { children: string | null }) {
  return children === null ? <EmptyValue /> : <span className="text-sm">{children}</span>
}

// Jours par semaine, jours sur site, puis mode de travail, au même style que les autres valeurs.
function RhythmValue({ rhythm, workMode }: Pick<Props, "rhythm" | "workMode">) {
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

export function MissionFacts({ role, dailyRate, rhythm, workMode, contract }: Props) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4">
      <Fact label="Rôle">
        <TextValue>{role}</TextValue>
      </Fact>
      <Fact label="TJM">
        <TextValue>{dailyRate === null ? null : `${formatEuros(dailyRate)} / jour HT`}</TextValue>
      </Fact>
      <Fact label="Rythme">
        <RhythmValue rhythm={rhythm} workMode={workMode} />
      </Fact>
      <Fact label="Contrat">
        <TextValue>{contract}</TextValue>
      </Fact>
    </div>
  )
}
