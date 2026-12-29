"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deleteForecastScenarioAction } from "@/server/actions/forecast"
import type { AdminForecastScenario } from "@/server/queries/forecast"

export function DeleteScenarioDialog({ scenario }: { scenario: AdminForecastScenario }) {
  return (
    <ConfirmDeleteDialog
      name={scenario.name}
      successMessage="Scénario supprimé"
      onDelete={() => deleteForecastScenarioAction(scenario.id)}
    />
  )
}
