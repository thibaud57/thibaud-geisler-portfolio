import { INITIAL_FORM_STATE, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { ForecastAdjustmentFormInput, ForecastScenarioInput } from "@/lib/schemas/forecast"

export type ForecastAdjustmentFormMessage = "month_not_adjustable" | "unknown_error"

export type ForecastAdjustmentFormValues = Record<keyof ForecastAdjustmentFormInput, string>

export type ForecastAdjustmentFormState = FormActionState<
  ForecastAdjustmentFormValues,
  ForecastAdjustmentFormMessage
>

export const initialForecastAdjustmentFormState: ForecastAdjustmentFormState = INITIAL_FORM_STATE

export type ForecastScenarioFormMessage =
  "forecast_scenario_not_found" | RecordStaleMessage | "unknown_error"

export type ForecastScenarioFormValues = Record<keyof ForecastScenarioInput, string>

export type ForecastScenarioFormState = FormActionState<
  ForecastScenarioFormValues,
  ForecastScenarioFormMessage
>

export const initialForecastScenarioFormState: ForecastScenarioFormState = INITIAL_FORM_STATE
