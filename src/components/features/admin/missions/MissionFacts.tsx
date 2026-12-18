import {
  FactCard,
  FactGrid,
  RhythmValue,
  TextValue,
} from "@/components/features/admin/display/FactCard"
import { formatEuros } from "@/lib/currency"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import type { WorkMode } from "@/generated/prisma/client"

interface Props {
  role: string | null
  dailyRate: number | null
  rhythm: StackedLines | null
  workMode: WorkMode | null
  contract: string | null
}

export function MissionFacts({ role, dailyRate, rhythm, workMode, contract }: Props) {
  return (
    <FactGrid>
      <FactCard label="Rôle">
        <TextValue>{role}</TextValue>
      </FactCard>
      <FactCard label="TJM">
        <TextValue>{dailyRate === null ? null : `${formatEuros(dailyRate)} / jour HT`}</TextValue>
      </FactCard>
      <FactCard label="Rythme">
        <RhythmValue rhythm={rhythm} workMode={workMode} />
      </FactCard>
      <FactCard label="Contrat">
        <TextValue>{contract}</TextValue>
      </FactCard>
    </FactGrid>
  )
}
