"use client"

import { useActionState, useId, useState } from "react"

import { describedBy } from "@/components/features/admin/form/field-aria"
import { DateField } from "@/components/features/admin/form/DateField"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { MarkdownEditorField } from "@/components/features/admin/form/MarkdownEditorField"
import { MultiSelectCombobox } from "@/components/features/admin/form/MultiSelectCombobox"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import { FormField } from "@/components/ui/form-field"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { WorkstreamPriority, WorkstreamStatus, WorkstreamType } from "@/generated/prisma/browser"
import { WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import { dateOnlyToLocal, localToday } from "@/lib/date-time"
import { DETAILS_EDITOR_HELP } from "@/lib/crm/details-templates"
import type { OpportunityId, WorkstreamId } from "@/lib/ids"
import {
  WORKSTREAM_DETAILS_TEMPLATE,
  WORKSTREAM_ESTIMATE_FORM_LABEL,
  WORKSTREAM_FIELD_LABELS as LABELS,
  WORKSTREAM_PRIORITY_ICONS,
  WORKSTREAM_PRIORITY_LABELS,
  WORKSTREAM_STATUS_ICONS,
  WORKSTREAM_STATUS_LABELS,
  WORKSTREAM_TYPE_ICONS,
  WORKSTREAM_TYPE_LABELS,
} from "@/lib/missions/workstreams"
import { createWorkstreamAction, updateWorkstreamAction } from "@/server/actions/workstreams"
import { initialWorkstreamFormState } from "@/server/actions/workstreams.types"
import type { WorkstreamDetail } from "@/server/queries/workstreams"

const STATUSES = Object.values(WorkstreamStatus)
const PRIORITIES = Object.values(WorkstreamPriority)
const TYPE_OPTIONS = Object.values(WorkstreamType).map((value) => ({
  value,
  label: WORKSTREAM_TYPE_LABELS[value],
}))

const TYPES_HELP = "Au moins un type est requis."

interface Props {
  clientName: string
  opportunityId: OpportunityId
  // null : création.
  workstream: WorkstreamDetail | null
  // Les autres chantiers de la mission, à lier.
  others: readonly WorkstreamDetail[]
  open: boolean
  onOpenChange: (open: boolean) => void
  // Appelé après une modification enregistrée seulement : l'action de création ne rend pas l'id.
  onSaved?: (id: WorkstreamId) => void
}

export function WorkstreamFormDialog({ open, onOpenChange, ...form }: Props) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange}>
      {(onDone) => <WorkstreamForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

function WorkstreamForm({
  clientName,
  opportunityId,
  workstream,
  others,
  onSaved,
  onDone,
}: Omit<Props, "open" | "onOpenChange"> & { onDone: () => void }) {
  const formId = useId()
  const typesId = `${formId}-types`
  const formAction = workstream
    ? updateWorkstreamAction.bind(null, workstream.id)
    : createWorkstreamAction.bind(null, opportunityId)
  const [state, submitAction, pending] = useActionState(formAction, initialWorkstreamFormState)
  const handleSubmit = useFormActionSubmit(submitAction)

  const [types, setTypes] = useState<readonly WorkstreamType[]>(workstream?.types ?? [])
  const [knownLinks] = useState<readonly WorkstreamId[]>(
    () => workstream?.links.map((link) => link.id) ?? [],
  )
  const [links, setLinks] = useState(knownLinks)
  const [takenOn, setTakenOn] = useState<Date | undefined>(() =>
    workstream ? dateOnlyToLocal(workstream.takenOn) : localToday(new Date()),
  )
  const [details, setDetails] = useState(
    workstream ? (workstream.details ?? "") : WORKSTREAM_DETAILS_TEMPLATE,
  )

  useSaveFeedback(state, {
    saved: workstream ? "Chantier mis à jour" : "Chantier créé",
    onSaved: () => {
      onDone()
      // `gone` appelle aussi ce rappel : seul un succès rouvre le détail.
      if (workstream && state.ok === true) onSaved?.(workstream.id)
    },
    messages: { opportunity_not_accepted: "Cette opportunité n'est plus acceptée" },
    gone: workstream
      ? { code: "workstream_not_found", toast: WORKSTREAM_GONE_TOAST }
      : { code: "opportunity_not_found", toast: "Cette mission n'existe plus" },
  })

  return (
    <FormDialogForm
      title={workstream ? `Modifier ${workstream.title}` : "Nouveau chantier"}
      description={
        workstream
          ? "Modifier les informations de ce chantier."
          : `Créer un chantier pour ${clientName}.`
      }
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={workstream} />

      <div className="sm:col-span-2">
        <FieldInput
          id={`${formId}-title`}
          name="title"
          label={LABELS.title}
          defaultValue={workstream?.title ?? ""}
          placeholder="Refonte du tunnel de commande"
          errors={state.errors.title}
        />
      </div>
      <SelectField
        id={`${formId}-status`}
        name="status"
        label={LABELS.status}
        options={STATUSES}
        labels={WORKSTREAM_STATUS_LABELS}
        icons={WORKSTREAM_STATUS_ICONS}
        defaultValue={workstream?.status ?? "BACKLOG"}
        errors={state.errors.status}
      />
      <SelectField
        id={`${formId}-priority`}
        name="priority"
        label={LABELS.priority}
        options={PRIORITIES}
        labels={WORKSTREAM_PRIORITY_LABELS}
        icons={WORKSTREAM_PRIORITY_ICONS}
        defaultValue={workstream?.priority ?? "MOYENNE"}
        errors={state.errors.priority}
      />
      <NumberField
        id={`${formId}-estimatedDays`}
        name="estimatedDays"
        label={WORKSTREAM_ESTIMATE_FORM_LABEL}
        decimal
        min={0}
        step={0.5}
        defaultValue={workstream?.estimatedDays ?? undefined}
        placeholder="3"
        errors={state.errors.estimatedDays}
      />
      <DateField
        id={`${formId}-takenOn`}
        name="takenOn"
        label={LABELS.takenOn}
        value={takenOn}
        onChange={setTakenOn}
        placeholder="Choisir une date"
        errors={state.errors.takenOn}
      />
      <div className="sm:col-span-2">
        <FormField id={typesId} label={LABELS.types} errors={state.errors.types} help={TYPES_HELP}>
          <MultiSelectCombobox
            id={typesId}
            name="types"
            options={TYPE_OPTIONS}
            icons={WORKSTREAM_TYPE_ICONS}
            selected={types}
            onChange={setTypes}
            placeholder="Ajouter"
            searchPlaceholder="Rechercher…"
            emptyMessage="Aucune valeur ne correspond."
            ariaInvalid={!!state.errors.types?.length}
            ariaDescribedby={describedBy(typesId, TYPES_HELP)}
          />
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField id={`${formId}-links`} label={LABELS.links}>
          <MultiSelectCombobox
            id={`${formId}-links`}
            name="links"
            options={others.map((row) => ({
              value: row.id,
              label: row.title,
              hint: WORKSTREAM_STATUS_LABELS[row.status],
            }))}
            selected={links}
            onChange={setLinks}
            placeholder="Ajouter un chantier"
            searchPlaceholder="Chercher un chantier"
            emptyMessage="Aucun chantier ne correspond."
          />
          {knownLinks.map((id) => (
            <input key={id} type="hidden" name="knownLinks" value={id} />
          ))}
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <MarkdownEditorField
          id={`${formId}-details`}
          name="details"
          label={LABELS.details}
          value={details}
          onChange={setDetails}
          errors={state.errors.details}
          help={DETAILS_EDITOR_HELP}
        />
      </div>
    </FormDialogForm>
  )
}
