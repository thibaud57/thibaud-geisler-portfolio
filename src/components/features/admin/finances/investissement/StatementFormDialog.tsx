"use client"

import { useActionState, useId, useState, type ReactNode } from "react"

import { DateField } from "@/components/features/admin/form/DateField"
import { FileDropZone } from "@/components/features/admin/form/FileDropZone"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { acceptAttribute, acceptedFilesHint } from "@/lib/accepted-files"
import { formatExactEuros } from "@/lib/currency"
import { dateOnlyToLocal, localToDateOnly } from "@/lib/date-time"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { PLACEMENT_REPORT_EXTENSIONS } from "@/lib/finances/placement-files"
import {
  PLACEMENT_FIELD_LABELS,
  proposedPaidIn,
  STATEMENT_FIELD_LABELS as LABELS,
} from "@/lib/finances/placements"
import { editableEuros, hundredths } from "@/lib/schemas/fields"
import { countOf } from "@/lib/text"
import { saveStatementAction } from "@/server/actions/placements"
import { initialStatementFormState } from "@/server/actions/placements.types"
import type { AdminPlacement } from "@/server/queries/finances"

const ACCEPT = acceptAttribute(PLACEMENT_REPORT_EXTENSIONS)
const HINT = acceptedFilesHint(PLACEMENT_REPORT_EXTENSIONS, MAX_FILE_BYTES)

interface Props {
  placements: readonly AdminPlacement[]
  // Placement déjà choisi à l'ajout, figé à la modification ; null : à choisir.
  placement: AdminPlacement | null
  // null : création.
  statement: AdminPlacement["statements"][number] | null
  today: Date
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onSaved?: () => void
  trigger?: ReactNode
}

export function StatementFormDialog({ open, onOpenChange, trigger, ...form }: Props) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} trigger={trigger}>
      {(onDone) => <StatementForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

type FormProps = Omit<Props, "open" | "onOpenChange" | "trigger"> & { onDone: () => void }

function StatementForm({ placements, placement, statement, today, onSaved, onDone }: FormProps) {
  const formId = useId()
  const [placementId, setPlacementId] = useState<string | null>(placement?.id ?? null)
  const [on, setOn] = useState(() => dateOnlyToLocal(statement?.on ?? today))
  // null tant que le versé n'a pas été saisi à la main : il suit alors le placement et la date.
  const [typedPaidIn, setTypedPaidIn] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [state, submitAction, pending] = useActionState(
    saveStatementAction.bind(null, statement?.id ?? null),
    initialStatementFormState,
  )

  useSaveFeedback(state, {
    saved: statement ? "Relevé mis à jour" : "Relevé créé",
    onSaved: () => {
      onSaved?.()
      onDone()
    },
    gone: statement
      ? { code: "statement_not_found", toast: "Ce relevé a été supprimé" }
      : { code: "placement_not_found", toast: "Ce placement a été supprimé" },
  })

  // L'input file n'a pas de name : le fichier de l'état React est posé ici.
  const handleSubmit = useFormActionSubmit(submitAction, (formData) => {
    if (file) formData.set("file", file)
    return true
  })

  const chosen = placements.find((candidate) => candidate.id === placementId) ?? null
  const proposal = chosen && proposedPaidIn(chosen, localToDateOnly(on), statement?.id)
  // Un premier relevé n'a pas de versé ; un versé déjà enregistré repart alors tel quel, caché.
  const first = chosen !== null && proposal === null
  const storedPaidIn = statement?.paidInCents ?? null

  return (
    <FormDialogForm
      title={statement ? "Modifier le relevé" : "Nouveau relevé"}
      description="Relever la valeur d'un placement à une date."
      pending={pending}
      onSubmit={handleSubmit}
    >
      {/* La clé reprend la version du placement choisi. */}
      <RecordVersionField key={chosen?.id} record={chosen} />
      <div className="sm:col-span-2">
        <SelectField
          id={`${formId}-placementId`}
          name="placementId"
          label={PLACEMENT_FIELD_LABELS.placement}
          options={placements.map(({ id }) => id)}
          labels={Object.fromEntries(placements.map(({ id, name }) => [id, name]))}
          placeholder="Choisir un placement"
          value={placementId}
          onValueChange={setPlacementId}
          disabled={statement !== null}
          errors={state.errors.placementId}
        />
      </div>
      <NumberField
        id={`${formId}-valueCents`}
        name="valueCents"
        label={LABELS.value}
        decimal
        min={0}
        step={0.01}
        placeholder="14200"
        defaultValue={hundredths(statement?.valueCents ?? null)}
        errors={state.errors.valueCents}
      />
      <DateField
        id={`${formId}-on`}
        name="on"
        label={LABELS.on}
        value={on}
        onChange={(date) => {
          if (date) setOn(date)
        }}
        required
        errors={state.errors.on}
      />
      {first ? (
        storedPaidIn === null ? null : (
          <input type="hidden" name="paidInCents" value={hundredths(storedPaidIn)} />
        )
      ) : (
        <div className="sm:col-span-2">
          <NumberField
            id={`${formId}-paidInCents`}
            name="paidInCents"
            label={LABELS.paidIn}
            signed
            placeholder="3600"
            value={
              typedPaidIn ?? editableEuros(statement ? storedPaidIn : (proposal?.cents ?? null))
            }
            onChange={(event) => {
              setTypedPaidIn(event.target.value)
            }}
            help={
              chosen && proposal
                ? `Proposé : ${countOf(proposal.payments, "versement")} de ${formatExactEuros(chosen.monthlyPaymentCents)}`
                : "Proposé une fois le placement choisi"
            }
            errors={state.errors.paidInCents}
          />
        </div>
      )}
      <div className="sm:col-span-2">
        <FileDropZone
          id={`${formId}-file`}
          accept={ACCEPT}
          hint={HINT}
          currentFileName={statement?.file?.fileName}
          file={file}
          onSelect={setFile}
          errors={state.errors.file}
        />
      </div>
    </FormDialogForm>
  )
}
