"use client"

import { Plus } from "lucide-react"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { ItemLine, RowActions, useDeleteItem } from "@/components/features/admin/display/ItemRow"
import { TitledBlock } from "@/components/features/admin/display/TitledBlock"
import { Button } from "@/components/ui/button"
import { formatEuroCents, formatExactEuros } from "@/lib/currency"
import { formatShortMonthYear, ofMonthYear } from "@/lib/date-time"
import {
  currentPhase,
  formatLoanRate,
  LOAN_PHASE_NATURE_ICONS,
  LOAN_PHASE_NATURE_LABELS,
} from "@/lib/finances/loans"
import type { LoanId } from "@/lib/ids"
import { countOf } from "@/lib/text"
import { cn } from "@/lib/utils"
import { deleteLoanPhaseAction } from "@/server/actions/loans"
import type { AdminLoan } from "@/server/queries/finances"

type Phase = AdminLoan["phases"][number]

interface Props {
  loan: AdminLoan
  today: Date
  onAdd: () => void
  onEdit: (phase: Phase) => void
}

export function LoanPhasesBlock({ loan, today, onAdd, onEdit }: Props) {
  const { phases } = loan
  // La phase du jour ressort.
  const currentId = currentPhase(loan, today)?.id

  return (
    <TitledBlock
      title="Phases"
      meta={countOf(phases.length, "phase")}
      action={
        <Button type="button" variant="outline" size="sm" onClick={onAdd}>
          <Plus aria-hidden data-icon="inline-start" />
          Nouvelle phase
        </Button>
      }
      count={1}
    >
      <div className="min-w-0 text-sm">
        {phases.length === 0 ? (
          <EmptyValue />
        ) : (
          <ul className="flex flex-col gap-1">
            {phases.map((phase) => (
              <PhaseRow
                key={phase.id}
                loanId={loan.id}
                phase={phase}
                current={phase.id === currentId}
                onEdit={onEdit}
              />
            ))}
          </ul>
        )}
      </div>
    </TitledBlock>
  )
}

function phaseText({ nature, paymentCents, insuranceCents, rateBp }: Phase): string {
  const suspended = nature === "SUSPENSION"
  const label = LOAN_PHASE_NATURE_LABELS[nature]
  return [
    suspended ? label : `${label} · ${formatEuroCents(paymentCents)} par mois`,
    insuranceCents ? `${formatExactEuros(insuranceCents)} d'assurance` : null,
    rateBp && !suspended ? formatLoanRate(rateBp) : null,
  ]
    .filter((part) => part !== null)
    .join(" · ")
}

const phasePeriod = ({ startsOn, endsOn }: Phase): string =>
  endsOn
    ? `${formatShortMonthYear(startsOn)} à ${formatShortMonthYear(endsOn)}`
    : `depuis ${formatShortMonthYear(startsOn)}`

interface RowProps extends Pick<Props, "onEdit"> {
  loanId: LoanId
  phase: Phase
  current: boolean
}

function PhaseRow({ loanId, phase, current, onEdit }: RowProps) {
  const { deleting, remove } = useDeleteItem(
    () => deleteLoanPhaseAction(loanId, phase.id),
    "Phase supprimée",
  )
  const Icon = LOAN_PHASE_NATURE_ICONS[phase.nature]

  return (
    <ItemLine
      leading={<Icon aria-hidden className="size-4 text-muted-foreground" />}
      end={<span className="text-xs text-muted-foreground tabular-nums">{phasePeriod(phase)}</span>}
      actions={
        <RowActions
          subject={`la phase ${ofMonthYear(phase.startsOn)}`}
          confirmMessage="Supprimer cette phase ?"
          deleting={deleting}
          onEdit={() => {
            onEdit(phase)
          }}
          onDelete={remove}
        />
      }
    >
      <span className={cn(current && "font-medium")}>{phaseText(phase)}</span>
    </ItemLine>
  )
}
