"use server"

import "server-only"

import { z } from "zod"

import { assertNever } from "@/lib/assert-never"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { dateColumnIsoDay } from "@/lib/date-time"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { requiredDateField } from "@/lib/schemas/fields"
import { urssafDeclarationInputSchema } from "@/lib/schemas/urssaf-declaration"
import {
  vatDeclarationInputSchema,
  vatPeriodSchema,
  type VatDeclarationInput,
  type VatPeriod,
} from "@/lib/schemas/vat-declaration"
import { stringField } from "@/lib/server-utils"
import {
  clearUrssafDeclaration,
  clearVatDeclaration,
  saveUrssafDeclaration,
  saveVatDeclaration,
  type DeclarationWriteError,
  type SaveOptions,
  type SaveResult,
} from "@/server/comptabilite/declarations"
import type { MissionFileError, StoredFileChange } from "@/server/missions/storage"

import { chosenFile, missionFileErrorText } from "./_support/mission-file"
import { withOptionalFormVersion } from "./_support/record-version"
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
  DeclarationFormField,
  DeclarationFormMessage,
  DeclarationFormState,
  DeclarationFormValues,
} from "./declarations.types"

// Tous les champs partent toujours : un champ vide efface.
function collectValues(formData: FormData): DeclarationFormValues {
  return {
    declaredOn: stringField(formData, "declaredOn"),
    debitedOn: stringField(formData, "debitedOn"),
    dueOn: stringField(formData, "dueOn"),
    otherDeductibleCents: stringField(formData, "otherDeductibleCents"),
    depositCents: stringField(formData, "depositCents"),
    notes: stringField(formData, "notes"),
  }
}

const failure = domainFailure<DeclarationFormValues, DeclarationFormMessage, DeclarationFormField>

function mapDomainError(
  error: DeclarationWriteError | MissionFileError,
  values: DeclarationFormValues,
): DomainFailure<DeclarationFormState> {
  const onField = (field: DeclarationFormField, text: string) =>
    failure(values, { [field]: [text] }, null)

  switch (error.code) {
    case "period_not_found":
      return failure(values, {}, "period_not_found", true)
    case "stale":
      return failure(values, {}, "record_stale")
    case "debit_without_declaration":
      return onField(
        "debitedOn",
        "Le prélèvement demande une déclaration, au plus tard le même jour",
      )
    case "deposit_required":
      return onField("depositCents", "Saisissez le montant de l'acompte")
    case "deposit_not_allowed":
      return onField("depositCents", "Seul un acompte 3514 porte ce montant")
    case "deductible_not_allowed":
      return onField(
        "otherDeductibleCents",
        "L'autre TVA déductible ne concerne pas un acompte 3514",
      )
    case "file_empty":
    case "file_too_large":
    case "file_type_not_allowed":
    case "file_type_mismatch":
      return onField("file", missionFileErrorText(error))
    default:
      return assertNever(error)
  }
}

const vatLogKey = ({ kind, periodStart }: VatPeriod) => ({
  kind,
  period: dateColumnIsoDay(periodStart),
})

interface SaveDeclarationConfig<TInput extends Partial<VatDeclarationInput>, TId extends string> {
  actionName: string
  events: ActionEvents
  schema: z.ZodType<TInput>
  write: (data: TInput, file: File | null, options: SaveOptions) => Promise<SaveResult<TId>>
}

function saveDeclaration<TInput extends Partial<VatDeclarationInput>, TId extends string>(
  { actionName, events, schema, write }: SaveDeclarationConfig<TInput, TId>,
  values: DeclarationFormValues,
  formData: FormData,
): Promise<DeclarationFormState> {
  const file = chosenFile(formData)

  return saveEntity<
    TInput,
    DeclarationFormState,
    { id: TId; file: StoredFileChange | null },
    DeclarationWriteError | MissionFileError
  >({
    actionName,
    events,
    schema,
    input: values,
    persist: withOptionalFormVersion(formData, (data: TInput, expectedVersion) =>
      write(data, file, { now: new Date(), expectedVersion }),
    ),
    successLogFields: (_data, written) => ({
      id: written.id,
      ...(written.file && { key: written.file.fileKey }),
    }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<DeclarationFormValues>(values),
  })
}

const periodNotFound = (values: DeclarationFormValues) => () =>
  mapDomainError({ code: "period_not_found" }, values)

export async function saveUrssafDeclarationAction(
  month: string,
  _prevState: DeclarationFormState,
  formData: FormData,
): Promise<DeclarationFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const parsed = parseIdOrNotFound(
    requiredDateField,
    month,
    periodNotFound(values),
    revalidateAdminPages,
  )
  if (!parsed.ok) return parsed.state

  return saveDeclaration(
    {
      actionName: "saveUrssafDeclaration",
      events: { success: "urssaf_declaration:saved", failure: "urssaf_declaration:save_failed" },
      schema: urssafDeclarationInputSchema,
      write: (data, file, options) => saveUrssafDeclaration(parsed.id, data, file, options),
    },
    values,
    formData,
  )
}

export async function saveVatDeclarationAction(
  kind: string,
  periodStart: string,
  _prevState: DeclarationFormState,
  formData: FormData,
): Promise<DeclarationFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const parsed = parseIdOrNotFound(
    vatPeriodSchema,
    { kind, periodStart },
    periodNotFound(values),
    revalidateAdminPages,
  )
  if (!parsed.ok) return parsed.state
  const period = parsed.id

  return saveDeclaration(
    {
      actionName: "saveVatDeclaration",
      events: { success: "vat_declaration:saved", failure: "vat_declaration:save_failed" },
      schema: vatDeclarationInputSchema,
      write: (data, file, options) =>
        saveVatDeclaration(period.kind, period.periodStart, data, file, options),
    },
    values,
    formData,
  )
}

export async function clearUrssafDeclarationAction(month: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, Date, { code: "not_found" }>({
    actionName: "clearUrssafDeclaration",
    events: { success: "urssaf_declaration:cleared", failure: "urssaf_declaration:clear_failed" },
    rawId: month,
    idSchema: requiredDateField,
    successLogFields: (period) => ({ period: dateColumnIsoDay(period) }),
    run: clearUrssafDeclaration,
    ...deleteResult(revalidateAdminPages),
  })
}

export async function clearVatDeclarationAction(
  kind: string,
  periodStart: string,
): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, VatPeriod, { code: "not_found" }>({
    actionName: "clearVatDeclaration",
    events: { success: "vat_declaration:cleared", failure: "vat_declaration:clear_failed" },
    rawId: { kind, periodStart },
    idSchema: vatPeriodSchema,
    successLogFields: vatLogKey,
    run: (period) => clearVatDeclaration(period.kind, period.periodStart),
    ...deleteResult(revalidateAdminPages),
  })
}
