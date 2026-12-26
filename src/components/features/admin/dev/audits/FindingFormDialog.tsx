"use client"

import { useActionState, useId } from "react"

import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { ReadOnlyField } from "@/components/features/admin/form/ReadOnlyField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import { DevFindingState } from "@/generated/prisma/browser"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { DEV_FINDING_GONE_TOAST } from "@/lib/admin/toasts"
import {
  DEV_FINDING_FIELD_LABELS as LABELS,
  DEV_FINDING_SEVERITIES,
  DEV_FINDING_SEVERITY_ICONS,
  DEV_FINDING_SEVERITY_LABELS,
  SHOWN_FINDING_STATE_ICONS,
  SHOWN_FINDING_STATE_LABELS,
} from "@/lib/dev/audits"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { updateFindingAction } from "@/server/actions/dev-audits"
import type { DevFindingFormState } from "@/server/actions/dev-audits.types"
import type { FindingRow } from "@/server/queries/dev-audits"

interface Props {
  finding: FindingRow
  open: boolean
  onOpenChange: (open: boolean) => void
  // Après un enregistrement réussi seulement.
  onSaved?: () => void
}

export function FindingFormDialog({ open, onOpenChange, ...form }: Props) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange}>
      {(onDone) => <FindingForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

function FindingForm({
  finding,
  onSaved,
  onDone,
}: Pick<Props, "finding" | "onSaved"> & { onDone: () => void }) {
  const id = useId()
  const [state, submitAction, pending] = useActionState<DevFindingFormState, FormData>(
    updateFindingAction.bind(null, finding.id),
    INITIAL_FORM_STATE,
  )
  const handleSubmit = useFormActionSubmit(submitAction)

  useSaveFeedback(state, {
    saved: "Constat mis à jour",
    onSaved: () => {
      onDone()
      // `gone` appelle aussi ce rappel : seul un succès rouvre la fiche.
      if (state.ok === true) onSaved?.()
    },
    gone: { code: "dev_finding_not_found", toast: DEV_FINDING_GONE_TOAST },
  })

  return (
    <FormDialogForm
      title={`Modifier ${finding.title}`}
      description="Modifier la gravité et l'état de ce constat."
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={finding} />

      <SelectField
        id={`${id}-severity`}
        name="severity"
        label={LABELS.severity}
        options={DEV_FINDING_SEVERITIES}
        labels={DEV_FINDING_SEVERITY_LABELS}
        icons={DEV_FINDING_SEVERITY_ICONS}
        defaultValue={finding.severity}
        errors={state.errors.severity}
      />
      {/* Avec une carte, l'état vient d'elle : sans champ nommé, rien n'est soumis. */}
      {finding.card ? (
        <ReadOnlyField
          id={`${id}-state`}
          label={LABELS.state}
          value={SHOWN_FINDING_STATE_LABELS[finding.shownState]}
        />
      ) : (
        <SelectField
          id={`${id}-state`}
          name="state"
          label={LABELS.state}
          options={Object.values(DevFindingState)}
          labels={SHOWN_FINDING_STATE_LABELS}
          icons={SHOWN_FINDING_STATE_ICONS}
          defaultValue={finding.state}
          errors={state.errors.state}
        />
      )}
    </FormDialogForm>
  )
}
