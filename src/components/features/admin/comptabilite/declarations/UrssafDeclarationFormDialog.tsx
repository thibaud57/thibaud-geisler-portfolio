"use client"

import { DeclarationForm } from "@/components/features/admin/comptabilite/declarations/DeclarationForm"
import { FormDialog } from "@/components/features/admin/form/FormDialog"
import { dateColumnIsoDay, formatMonthYear, ofMonthYear } from "@/lib/date-time"
import { saveUrssafDeclarationAction } from "@/server/actions/declarations"
import type { AdminUrssafPeriod } from "@/server/queries/comptabilite"

interface Props {
  period: AdminUrssafPeriod
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function UrssafDeclarationFormDialog({ period, open, onOpenChange }: Props) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange}>
      {(onDone) => (
        <DeclarationForm
          title={`Modifier ${formatMonthYear(period.month)}`}
          description={`Modifier la déclaration URSSAF ${ofMonthYear(period.month)}.`}
          action={saveUrssafDeclarationAction.bind(null, dateColumnIsoDay(period.month))}
          record={period.record}
          dueOn={period.dueOn}
          onDone={onDone}
        />
      )}
    </FormDialog>
  )
}
