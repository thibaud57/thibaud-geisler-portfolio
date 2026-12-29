"use client"

import { useActionState, useId, useState } from "react"

import {
  PlacementFields,
  placementValueOf,
} from "@/components/features/admin/finances/investissement/PlacementFields"
import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { COMPANY_GONE_TOAST } from "@/lib/admin/toasts"
import { createPlacementAction, updatePlacementAction } from "@/server/actions/placements"
import { initialPlacementFormState } from "@/server/actions/placements.types"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminPlacement } from "@/server/queries/finances"

interface Props {
  // null : création.
  placement: AdminPlacement | null
  companies: readonly CompanyOption[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onSaved?: () => void
}

export function PlacementFormDialog({ open, onOpenChange, ...form }: Props) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      trigger={<CreateButton label="Nouveau placement" />}
    >
      {(onDone) => <PlacementForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

type FormProps = Pick<Props, "placement" | "companies" | "onSaved"> & { onDone: () => void }

function PlacementForm({ placement, companies, onSaved, onDone }: FormProps) {
  const formId = useId()
  const [value, setValue] = useState(() => placementValueOf(placement))
  const [state, submitAction, pending] = useActionState(
    placement ? updatePlacementAction : createPlacementAction,
    initialPlacementFormState,
  )

  useSaveFeedback(state, {
    saved: placement ? "Placement mis à jour" : "Placement créé",
    onSaved: () => {
      onSaved?.()
      onDone()
    },
    messages: { company_not_found: COMPANY_GONE_TOAST },
    gone: { code: "placement_not_found", toast: "Ce placement a été supprimé" },
  })

  const handleSubmit = useFormActionSubmit(submitAction)

  return (
    <FormDialogForm
      title={placement ? `Modifier ${placement.name}` : "Nouveau placement"}
      description={placement ? "Modifier ce placement." : "Ajouter un placement à suivre."}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={placement} />
      {placement ? <input type="hidden" name="id" value={placement.id} /> : null}
      <PlacementFields
        idPrefix={formId}
        placement={placement}
        companies={companies}
        value={value}
        onChange={setValue}
        errors={state.errors}
      />
    </FormDialogForm>
  )
}
