"use server"

import "server-only"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { toMonthValue } from "@/lib/crm/opportunities"
import { zonedToday } from "@/lib/date-time"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { MONTH_NOT_ADJUSTABLE_MESSAGE } from "@/lib/finances/forecast-views"
import { forecastScenarioIdSchema, type ForecastScenarioId } from "@/lib/ids"
import {
  forecastAdjustmentFormSchema,
  forecastMonthSchema,
  forecastScenarioSchema,
  type ForecastAdjustmentFormInput,
  type ForecastScenarioInput,
} from "@/lib/schemas/forecast"
import { stringField } from "@/lib/server-utils"
import {
  createForecastScenario,
  deleteForecastAdjustment,
  deleteForecastScenario,
  saveForecastAdjustment,
  updateForecastScenario,
  type ForecastAdjustmentError,
  type ForecastScenarioError,
} from "@/server/finances/forecast"
import type { DomainResult, NotFound } from "@/server/result"

import { withFormVersion } from "./_support/record-version"
import {
  type ActionEvents,
  deleteEntity,
  deleteResult,
  domainFailure,
  type DomainFailure,
  formStateHandlers,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import type {
  ForecastAdjustmentFormMessage,
  ForecastAdjustmentFormState,
  ForecastAdjustmentFormValues,
  ForecastScenarioFormMessage,
  ForecastScenarioFormState,
  ForecastScenarioFormValues,
} from "./forecast.types"

export async function saveForecastAdjustmentAction(
  _prevState: ForecastAdjustmentFormState,
  formData: FormData,
): Promise<ForecastAdjustmentFormState> {
  await getCurrentUser()

  const values: ForecastAdjustmentFormValues = {
    month: stringField(formData, "month"),
    days: stringField(formData, "days"),
    dailyRate: stringField(formData, "dailyRate"),
    notes: stringField(formData, "notes"),
  }
  const handlers = formStateHandlers<ForecastAdjustmentFormValues>(values)

  return saveEntity<
    ForecastAdjustmentFormInput,
    ForecastAdjustmentFormState,
    true,
    ForecastAdjustmentError
  >({
    actionName: "saveForecastAdjustment",
    events: {
      success: "forecast:adjustment_saved",
      failure: "forecast:adjustment_save_failed",
    },
    schema: forecastAdjustmentFormSchema,
    input: values,
    persist: ({ month, ...input }) => saveForecastAdjustment(month, input, zonedToday(new Date())),
    successLogFields: ({ month }) => ({ month: toMonthValue(month) }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: () =>
      domainFailure<ForecastAdjustmentFormValues, ForecastAdjustmentFormMessage>(
        values,
        { month: [MONTH_NOT_ADJUSTABLE_MESSAGE] },
        "month_not_adjustable",
        true,
      ),
    ...handlers,
    // Un mois s'écrit sans version : `saveEntity` exige pourtant ce rendu.
    onStale: () => handlers.onUnknownError(),
  })
}

export async function deleteForecastAdjustmentAction(month: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, Date, NotFound>({
    actionName: "deleteForecastAdjustment",
    events: {
      success: "forecast:adjustment_deleted",
      failure: "forecast:adjustment_delete_failed",
    },
    rawId: month,
    idSchema: forecastMonthSchema,
    successLogFields: (day) => ({ month: toMonthValue(day) }),
    run: deleteForecastAdjustment,
    ...deleteResult(revalidateAdminPages),
  })
}

function collectScenarioValues(formData: FormData): ForecastScenarioFormValues {
  return {
    name: stringField(formData, "name"),
    daysPerWeek: stringField(formData, "daysPerWeek"),
    dailyRate: stringField(formData, "dailyRate"),
    workingDays: stringField(formData, "workingDays"),
    leaveDays: stringField(formData, "leaveDays"),
    notes: stringField(formData, "notes"),
  }
}

// Le seul refus d'un scénario, `stale` à part.
const scenarioNotFound = (
  values: ForecastScenarioFormValues,
): DomainFailure<ForecastScenarioFormState> =>
  domainFailure<ForecastScenarioFormValues, ForecastScenarioFormMessage>(
    values,
    {},
    "forecast_scenario_not_found",
    true,
  )

function saveScenario(
  actionName: string,
  events: ActionEvents,
  values: ForecastScenarioFormValues,
  persist: (
    data: ForecastScenarioInput,
  ) => Promise<DomainResult<{ id: ForecastScenarioId }, ForecastScenarioError>>,
): Promise<ForecastScenarioFormState> {
  return saveEntity<
    ForecastScenarioInput,
    ForecastScenarioFormState,
    { id: ForecastScenarioId },
    ForecastScenarioError
  >({
    actionName,
    events,
    schema: forecastScenarioSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => ({ id: written.id }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: () => scenarioNotFound(values),
    ...formStateHandlers<ForecastScenarioFormValues>(values),
  })
}

export async function createForecastScenarioAction(
  _prevState: ForecastScenarioFormState,
  formData: FormData,
): Promise<ForecastScenarioFormState> {
  await getCurrentUser()

  return saveScenario(
    "createForecastScenario",
    { success: "forecast:scenario_created", failure: "forecast:scenario_create_failed" },
    collectScenarioValues(formData),
    createForecastScenario,
  )
}

export async function updateForecastScenarioAction(
  _prevState: ForecastScenarioFormState,
  formData: FormData,
): Promise<ForecastScenarioFormState> {
  await getCurrentUser()

  const values = collectScenarioValues(formData)
  const parsedId = parseIdOrNotFound(
    forecastScenarioIdSchema,
    stringField(formData, "id"),
    () => scenarioNotFound(values),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const scenarioId = parsedId.id

  return saveScenario(
    "updateForecastScenario",
    { success: "forecast:scenario_updated", failure: "forecast:scenario_update_failed" },
    values,
    withFormVersion(formData, (data: ForecastScenarioInput, version) =>
      updateForecastScenario(scenarioId, data, version),
    ),
  )
}

export async function deleteForecastScenarioAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, ForecastScenarioId, NotFound>({
    actionName: "deleteForecastScenario",
    events: {
      success: "forecast:scenario_deleted",
      failure: "forecast:scenario_delete_failed",
    },
    rawId: id,
    idSchema: forecastScenarioIdSchema,
    successLogFields: (scenarioId) => ({ id: scenarioId }),
    run: deleteForecastScenario,
    ...deleteResult(revalidateAdminPages),
  })
}
