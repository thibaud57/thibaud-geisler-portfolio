import {
  FactCard,
  FactGrid,
  RhythmValue,
  StackedValue,
} from "@/components/features/admin/display/FactCard"
import type { WorkMode } from "@/generated/prisma/client"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import { ENGAGEMENT_FIELD_LABELS } from "@/lib/crm/engagements"
import { OPPORTUNITY_FIELD_LABELS as LABELS } from "@/lib/crm/opportunities"
import { formatEuros } from "@/lib/currency"

interface Props {
  role: string | null
  // Libellé de la phase en cours, `null` hors de toute phase.
  phaseLabel: string | null
  period: StackedLines
  dailyRate: number | null
  // Total facturé à ce jour, `null` tant qu'aucun CRA n'est envoyé.
  billed: number | null
  daysPerWeek: number | null
  workMode: WorkMode | null
  onSiteDays: number | null
}

export function MissionFacts({
  role,
  phaseLabel,
  period,
  dailyRate,
  billed,
  daysPerWeek,
  workMode,
  onSiteDays,
}: Props) {
  return (
    <FactGrid>
      <FactCard label={LABELS.role}>
        <StackedValue lines={{ primary: role, secondary: phaseLabel }} />
      </FactCard>
      <FactCard label={ENGAGEMENT_FIELD_LABELS.period}>
        <StackedValue lines={period} />
      </FactCard>
      <FactCard label={LABELS.dailyRate}>
        <StackedValue
          lines={{
            primary: dailyRate === null ? null : formatEuros(dailyRate),
            secondary: billed === null ? null : `${formatEuros(billed)} facturés`,
          }}
        />
      </FactCard>
      <FactCard label={LABELS.rhythm}>
        <RhythmValue daysPerWeek={daysPerWeek} workMode={workMode} onSiteDays={onSiteDays} />
      </FactCard>
    </FactGrid>
  )
}
