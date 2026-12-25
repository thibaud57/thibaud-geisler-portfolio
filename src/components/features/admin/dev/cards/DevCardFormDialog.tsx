"use client"

import { useActionState, useId, useState } from "react"

import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormError } from "@/components/features/admin/form/FormError"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import {
  SingleSelectCombobox,
  type SingleSelectOption,
} from "@/components/features/admin/form/SingleSelectCombobox"
import { TextareaField } from "@/components/features/admin/form/TextareaField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import {
  DEV_CARD_ENGAGED_TOAST,
  DEV_CARD_GONE_TOAST,
  DEV_CARD_OPEN_PULL_REQUEST_TOAST,
} from "@/lib/admin/toasts"
import {
  DEV_CARD_FIELD_LABELS as LABELS,
  DEV_CARD_PRIORITIES,
  DEV_CARD_STATUS_ICONS,
  DEV_CARD_STATUS_LABELS,
  DEV_CARD_STATUSES,
  DEV_CARD_TYPE_ICONS,
  DEV_CARD_TYPE_LABELS,
  DEV_CARD_TYPES,
} from "@/lib/dev/dev-cards"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import type { DevProjectId } from "@/lib/ids"
import { WORKSTREAM_PRIORITY_ICONS, WORKSTREAM_PRIORITY_LABELS } from "@/lib/missions/workstreams"
import { createDevCardAction, updateDevCardAction } from "@/server/actions/dev-cards"
import type { DevCardFormMessage, DevCardFormState } from "@/server/actions/dev-cards.types"
import type { DevCardRow } from "@/server/queries/dev-cards"

const NO_PROJECT_MESSAGE = "Aucun projet. Créez-en un d'abord."

// Un refus qu'aucun champ ne porte à lui seul se lit en bas du formulaire.
const ENGAGED_REFUSALS: Readonly<Partial<Record<DevCardFormMessage, string>>> = {
  run_not_settled: DEV_CARD_ENGAGED_TOAST,
  open_pull_request: DEV_CARD_OPEN_PULL_REQUEST_TOAST,
}

interface BaseProps {
  projectOptions: readonly SingleSelectOption[]
  onOpenChange?: (open: boolean) => void
  // Après un enregistrement réussi seulement.
  onSaved?: () => void
}

// `card: null` : création, où `open` omis fait porter à la modale son propre bouton « Nouvelle carte ».
// `defaultProjectId` : le projet déjà choisi d'une création ouverte depuis sa page.
type Props = BaseProps &
  (
    | { card: null; open?: boolean; defaultProjectId?: DevProjectId | null }
    | { card: DevCardRow; open: boolean; defaultProjectId?: never }
  )

export function DevCardFormDialog({ open, onOpenChange, ...form }: Props) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      trigger={open === undefined ? <CreateButton label="Nouvelle carte" /> : undefined}
    >
      {(onDone) => <DevCardForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

function DevCardForm({
  card,
  defaultProjectId = null,
  projectOptions,
  onSaved,
  onDone,
}: Pick<BaseProps, "projectOptions" | "onSaved"> & {
  card: DevCardRow | null
  defaultProjectId?: DevProjectId | null
  onDone: () => void
}) {
  const formId = useId()
  const formAction = card ? updateDevCardAction.bind(null, card.id) : createDevCardAction
  const [state, submitAction, pending] = useActionState<DevCardFormState, FormData>(
    formAction,
    INITIAL_FORM_STATE,
  )
  const handleSubmit = useFormActionSubmit(submitAction)

  const [projectId, setProjectId] = useState<string | null>(card?.project.id ?? defaultProjectId)
  // Le projet de la carte reste proposé, même archivé.
  const options =
    card === null || projectOptions.some(({ value }) => value === card.project.id)
      ? projectOptions
      : [
          ...projectOptions,
          {
            value: card.project.id,
            label: card.project.name,
            secondary: card.project.repo ?? undefined,
          },
        ]

  // Le refus vaut pour la saisie envoyée : retoucher un champ que retient un run ou une pull request l'efface.
  const [dismissed, setDismissed] = useState<DevCardFormState | null>(null)
  const dismissRefusal = () => {
    setDismissed(state)
  }

  const refusal = state.message && dismissed !== state ? ENGAGED_REFUSALS[state.message] : undefined

  useSaveFeedback(state, {
    saved: card ? "Carte mise à jour" : "Carte créée",
    onSaved: () => {
      onDone()
      // `gone` appelle aussi ce rappel : seul un succès rouvre la fiche.
      if (state.ok === true) onSaved?.()
    },
    gone: { code: "dev_card_not_found", toast: DEV_CARD_GONE_TOAST },
  })

  return (
    <FormDialogForm
      title={card ? `Modifier ${card.title}` : "Nouvelle carte"}
      description={
        card ? "Modifier les informations de cette carte." : "Créer une carte dans le Kanban."
      }
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={card} />

      <div className="sm:col-span-2">
        <FieldInput
          id={`${formId}-title`}
          name="title"
          label={LABELS.title}
          defaultValue={card?.title ?? ""}
          placeholder="Seuil de garde sur le quota restant"
          errors={state.errors.title}
        />
      </div>
      <SingleSelectCombobox
        id={`${formId}-projectId`}
        name="projectId"
        label={LABELS.projectId}
        options={options}
        value={projectId}
        onChange={(next) => {
          setProjectId(next)
          dismissRefusal()
        }}
        errors={state.errors.projectId}
        modal
        placeholder="Choisir un projet"
        searchPlaceholder="Rechercher un projet"
        emptyMessage="Aucun projet ne correspond."
        help={options.length === 0 ? NO_PROJECT_MESSAGE : undefined}
      />
      <SelectField
        id={`${formId}-status`}
        name="status"
        label={LABELS.status}
        options={DEV_CARD_STATUSES}
        labels={DEV_CARD_STATUS_LABELS}
        icons={DEV_CARD_STATUS_ICONS}
        defaultValue={card?.status ?? "BACKLOG"}
        errors={state.errors.status}
      />
      <SelectField
        id={`${formId}-type`}
        name="type"
        label={LABELS.type}
        options={DEV_CARD_TYPES}
        labels={DEV_CARD_TYPE_LABELS}
        icons={DEV_CARD_TYPE_ICONS}
        defaultValue={card?.type ?? "FEATURE"}
        errors={state.errors.type}
      />
      <SelectField
        id={`${formId}-priority`}
        name="priority"
        label={LABELS.priority}
        options={DEV_CARD_PRIORITIES}
        labels={WORKSTREAM_PRIORITY_LABELS}
        icons={WORKSTREAM_PRIORITY_ICONS}
        defaultValue={card?.priority ?? "MOYENNE"}
        errors={state.errors.priority}
      />
      <FieldInput
        id={`${formId}-subproject`}
        name="subproject"
        label={LABELS.subproject}
        defaultValue={card?.subproject ?? ""}
        placeholder="feature/01-sub-project"
        className="font-mono"
        onChange={dismissRefusal}
        help="Le sub-project à implémenter : sa spec et son plan."
        errors={state.errors.subproject}
      />
      <FieldInput
        id={`${formId}-sentryIssue`}
        name="sentryIssue"
        label={LABELS.sentryIssue}
        defaultValue={card?.sentryIssue ?? ""}
        placeholder="PROJET-16"
        onChange={dismissRefusal}
        help="Identifiant court de l'issue, pour une correction."
        errors={state.errors.sentryIssue}
      />
      <div className="sm:col-span-2">
        <TextareaField
          id={`${formId}-notes`}
          name="notes"
          label={LABELS.notes}
          defaultValue={card?.notes ?? ""}
          placeholder="Contexte, reproduction, critère de fin."
          // Quatre lignes au repos : `field-sizing-content` du Textarea ignore `rows`.
          className="min-h-24"
          errors={state.errors.notes}
        />
      </div>
      <FormError message={refusal} />
    </FormDialogForm>
  )
}
