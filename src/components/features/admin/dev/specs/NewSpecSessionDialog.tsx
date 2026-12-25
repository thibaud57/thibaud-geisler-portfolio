"use client"

import { Plus, Rocket } from "lucide-react"
import { useActionState, useId, useRef, useState } from "react"
import { toast } from "sonner"

import { useActiveRuns } from "@/components/features/admin/agents/ActiveRunsProvider"
import { SourcesField } from "@/components/features/admin/dev/specs/SourcesField"
import {
  useProjectFeatures,
  type ProjectChoice,
} from "@/components/features/admin/dev/specs/use-project-features"
import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormError, revealInView } from "@/components/features/admin/form/FormError"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { SelectField } from "@/components/features/admin/form/SelectField"
import {
  SingleSelectCombobox,
  type SingleSelectOption,
} from "@/components/features/admin/form/SingleSelectCombobox"
import { TextareaField } from "@/components/features/admin/form/TextareaField"
import type { DevDocument, DevSpecSessionType } from "@/generated/prisma/browser"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { usePromptAttachments } from "@/hooks/use-prompt-attachments"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import {
  DEV_SPEC_SESSION_LAUNCHED_DESCRIPTION,
  DEV_SPEC_SESSION_LAUNCHED_TOAST,
} from "@/lib/admin/toasts"
import { createIdempotencyKeys, type IdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { UNREAD_FEATURES_MESSAGE } from "@/lib/dev/features"
import { DEV_NO_REPO_PROJECT_MESSAGE } from "@/lib/dev/run-refusals"
import {
  defaultFeatureOf,
  DEV_DOCUMENT_LABELS,
  DEV_DOCUMENTS,
  instructionsLengthOf,
  NEW_SPEC_SESSION_DIALOG,
  normaliseInstructions,
  presetInstructionsOf,
  SPEC_SESSION_FIELD_LABELS as LABELS,
  SPEC_SESSION_ICONS,
  SPEC_SESSION_LABELS,
  SPEC_SESSION_TYPES,
  type FeatureChoice,
} from "@/lib/dev/spec-sessions"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import {
  devProjectIdSchema,
  type DevCardId,
  type DevProjectId,
  type DevSpecSessionId,
} from "@/lib/ids"
import { FOLLOW_UP_MAX_LENGTH } from "@/lib/schemas/agent-job"
import { cn } from "@/lib/utils"
import { launchSpecSessionAction } from "@/server/actions/dev-spec-sessions"
import type { SpecSessionFormState } from "@/server/actions/dev-spec-sessions.types"

// Une carte ouvre le formulaire sur sa spec rapide.
export interface QuickSpecPreset {
  readonly kind: "quick_spec"
  readonly projectId: DevProjectId
  readonly title: string
  readonly notes: string | null
  readonly cardId: DevCardId
}

// La page d'un projet l'ouvre sur un découpage.
export interface SplitPreset {
  readonly kind: "split"
  readonly projectId: DevProjectId
  // `null` : une nouvelle feature.
  readonly feature: string | null
}

type SpecSessionPreset = QuickSpecPreset | SplitPreset

const PRESET_TYPES: Readonly<Record<SpecSessionPreset["kind"], DevSpecSessionType>> = {
  quick_spec: "SPEC_RAPIDE",
  split: "DECOUPAGE",
}

function imposedFeatureOf(preset: SpecSessionPreset | null): FeatureChoice | null {
  if (preset?.kind !== "split") return null
  return preset.feature === null ? { kind: "new" } : { kind: "listed", title: preset.feature }
}

const INSTRUCTION_PLACEHOLDERS: Readonly<Record<DevSpecSessionType, string>> = {
  DOCUMENT: "Ce que le document doit couvrir, ce qui est déjà tranché…",
  DECOUPAGE: "La feature à découper, son périmètre, ce qui est hors scope…",
  SPEC_RAPIDE: "Le besoin en quelques lignes : il devient une spec, son plan et une carte.",
}

// La valeur d'une feature listée est son titre : celle-ci n'en est pas un.
const NEW_FEATURE_VALUE = "__new-feature__"
const NEW_FEATURE_OPTION: SingleSelectOption = {
  value: NEW_FEATURE_VALUE,
  label: "Nouvelle feature",
  icon: Plus,
}

interface Props {
  // Les seuls projets qui ont un dépôt.
  projectOptions: readonly SingleSelectOption[]
  preset: SpecSessionPreset | null
  // Après un lancement réussi, la modale fermée.
  onLaunched?: (id: DevSpecSessionId) => void
  // Sans `open`, le formulaire porte son bouton « Nouvelle session ».
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function NewSpecSessionDialog({
  projectOptions,
  preset,
  onLaunched,
  open,
  onOpenChange,
}: Props) {
  // Hors du formulaire, remonté à chaque ouverture : une réponse perdue se rejoue sous la même clé.
  const [launchKeys] = useState(createIdempotencyKeys)
  const surface =
    open === undefined
      ? { trigger: <CreateButton label={NEW_SPEC_SESSION_DIALOG.title} /> }
      : { open, ...(onOpenChange && { onOpenChange }) }

  return (
    <FormDialog {...surface}>
      {(onDone) => (
        <NewSpecSessionForm
          projectOptions={projectOptions}
          preset={preset}
          {...(onLaunched && { onLaunched })}
          launchKeys={launchKeys}
          onDone={onDone}
        />
      )}
    </FormDialog>
  )
}

interface FormProps extends Pick<Props, "projectOptions" | "preset" | "onLaunched"> {
  launchKeys: IdempotencyKeys
  onDone: () => void
}

function NewSpecSessionForm({
  projectOptions,
  preset: openedWith,
  onLaunched,
  launchKeys,
  onDone,
}: FormProps) {
  const id = useId()
  const { refresh } = useActiveRuns()
  // Celui de l'ouverture : la modale qui se ferme ne change pas de formulaire.
  const [preset] = useState(openedWith)
  const card = preset?.kind === "quick_spec" ? preset : null
  const [notes] = useState(() => presetInstructionsOf(card?.notes ?? null))

  const [type, setType] = useState<DevSpecSessionType>(
    preset ? PRESET_TYPES[preset.kind] : "DOCUMENT",
  )
  const [project, setProject] = useState<ProjectChoice>(() => {
    // Le projet imposé peut ne pas être proposé (archivé) : aucun autre ne prend sa place.
    const offered = preset
      ? projectOptions.find(({ value }) => value === preset.projectId)
      : projectOptions[0]
    return { id: offered ? devProjectIdSchema.parse(offered.value) : null }
  })
  const [pickedFeature, setPickedFeature] = useState(() => imposedFeatureOf(preset))
  const [newName, setNewName] = useState("")
  const [document, setDocument] = useState<DevDocument>("ARCHITECTURE")
  const [title, setTitle] = useState(card?.title ?? "")
  const [instructions, setInstructions] = useState(notes.text)
  const [urls, setUrls] = useState<readonly string[]>([])
  const attachments = usePromptAttachments()
  const uploading = attachments.items.some((item) => item.state === "uploading")

  const features = useProjectFeatures(project)
  const listed = features.ok === true ? features.features : []
  const unread = features.ok === false && features.reason === "unavailable"
  // Sans BRAINSTORM, seule une nouvelle feature se propose. Pas de réponse, pas de choix.
  const selectable = features.ok !== null && !unread
  // Une feature imposée que la BRAINSTORM ne nomme pas : au propriétaire de choisir.
  const unlisted =
    pickedFeature?.kind === "listed" && !listed.some(({ title }) => title === pickedFeature.title)
  const feature =
    !selectable || unlisted
      ? null
      : (pickedFeature ?? defaultFeatureOf(listed, { type, fromCard: card !== null }))
  const isNew = feature?.kind === "new"
  const listedTitle = feature?.kind === "listed" ? feature.title : null
  const featureOptions = selectable
    ? [...listed.map(({ title }) => ({ value: title, label: title })), NEW_FEATURE_OPTION]
    : []
  // La clé du périmètre et les pièces parties avec le dernier envoi.
  const sent = useRef<{ scope: string; pieces: ReadonlySet<string> } | null>(null)
  const [state, submitAction, pending] = useActionState<SpecSessionFormState, FormData>(
    async (previous, formData) => {
      const next = await launchSpecSessionAction(previous, formData)
      // agent-os ne dit pas quelle pièce manque : toutes celles envoyées sont à rejoindre.
      if (next.ok === false && next.message === "attachment_unavailable" && sent.current) {
        attachments.dropSent(sent.current.pieces)
      }
      return next
    },
    INITIAL_FORM_STATE,
  )

  const handleSubmit = useFormActionSubmit(submitAction, (formData) => {
    const pieces = attachments.items.flatMap((item) => (item.state === "done" ? [item] : []))
    for (const piece of pieces) {
      formData.append("attachmentIds", piece.id)
      formData.append("attachmentNames", piece.name)
    }
    for (const url of urls) formData.append("urls", url)
    const scope = `spec:${card?.cardId ?? ""}:${type}:${project.id ?? ""}`
    sent.current = { scope, pieces: new Set(pieces.map(({ key }) => key)) }
    formData.set("idempotencyKey", launchKeys.keyFor(scope))
    return true
  })

  useSaveFeedback(state, {
    onSaved: () => {
      if (sent.current) launchKeys.forget(sent.current.scope)
      toast.success(DEV_SPEC_SESSION_LAUNCHED_TOAST, {
        description: DEV_SPEC_SESSION_LAUNCHED_DESCRIPTION,
      })
      refresh()
      onDone()
      if (state.ok === true) onLaunched?.(state.id)
    },
  })

  function chooseProject(next: string | null) {
    const chosen = next === null ? null : devProjectIdSchema.parse(next)
    const changed = chosen !== project.id
    // Features illisibles : reprendre le même projet les redemande, sans fermer le formulaire.
    if (changed || unread) setProject({ id: chosen })
    // La feature du projet quitté ne part pas avec le nouveau, le même projet repris garde la sienne.
    if (changed) {
      setPickedFeature(null)
      setNewName("")
    }
  }

  function chooseFeature(value: string | null) {
    if (value === null) return
    setPickedFeature(
      value === NEW_FEATURE_VALUE ? { kind: "new" } : { kind: "listed", title: value },
    )
  }

  return (
    <FormDialogForm
      title={NEW_SPEC_SESSION_DIALOG.title}
      description={NEW_SPEC_SESSION_DIALOG.description}
      pending={pending}
      onSubmit={handleSubmit}
      submit={{
        label: "Lancer la session",
        pendingLabel: "Lancement...",
        icon: Rocket,
        disabled: uploading,
      }}
    >
      <input type="hidden" name="cardId" value={card?.cardId ?? ""} />
      <input type="hidden" name="feature" value={isNew ? newName : (listedTitle ?? "")} />
      <input type="hidden" name="newFeature" value={String(isNew)} />
      <SelectField
        id={`${id}-type`}
        name="type"
        label={LABELS.session}
        options={SPEC_SESSION_TYPES}
        labels={SPEC_SESSION_LABELS}
        icons={SPEC_SESSION_ICONS}
        value={type}
        onValueChange={setType}
        errors={state.errors.type}
      />
      <SingleSelectCombobox
        id={`${id}-projectId`}
        name="projectId"
        label={LABELS.project}
        options={projectOptions.map((option) => ({
          ...option,
          // Le nom ou le dépôt le retrouvent.
          keywords: [option.label, ...(option.secondary ? [option.secondary] : [])],
        }))}
        value={project.id}
        onChange={chooseProject}
        errors={state.errors.projectId}
        modal
        placeholder="Choisir un projet"
        searchPlaceholder="Rechercher un projet"
        emptyMessage="Aucun projet ne correspond."
        help={projectOptions.length === 0 ? DEV_NO_REPO_PROJECT_MESSAGE : undefined}
      />
      {/* Rangée incomplète : le dernier champ court prend les deux colonnes. */}
      <div className={cn("min-w-0", type === "DECOUPAGE" && !isNew && "sm:col-span-2")}>
        <SingleSelectCombobox
          id={`${id}-feature`}
          label={LABELS.feature}
          options={featureOptions}
          value={isNew ? NEW_FEATURE_VALUE : listedTitle}
          onChange={chooseFeature}
          errors={isNew ? undefined : state.errors.feature}
          modal
          placeholder="Choisir une feature"
          searchPlaceholder="Rechercher une feature"
          emptyMessage="Aucune feature ne correspond."
          help={unread ? UNREAD_FEATURES_MESSAGE : undefined}
        />
      </div>
      {type === "DOCUMENT" ? (
        <SelectField
          id={`${id}-document`}
          name="document"
          label={LABELS.document}
          options={DEV_DOCUMENTS}
          labels={DEV_DOCUMENT_LABELS}
          value={document}
          onValueChange={setDocument}
          errors={state.errors.document}
        />
      ) : null}
      {type === "SPEC_RAPIDE" ? (
        <FieldInput
          id={`${id}-title`}
          name="title"
          label={LABELS.title}
          placeholder="Résumé envoyé deux fois"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value)
          }}
          errors={state.errors.title}
        />
      ) : null}
      {isNew ? (
        <div className={cn("min-w-0", type !== "DECOUPAGE" && "sm:col-span-2")}>
          <FieldInput
            id={`${id}-newFeature`}
            label={LABELS.newFeature}
            placeholder="Alertes"
            value={newName}
            onChange={(event) => {
              setNewName(event.target.value)
            }}
            errors={state.errors.feature}
          />
        </div>
      ) : null}
      <div className="min-w-0 sm:col-span-2">
        <TextareaField
          id={`${id}-instructions`}
          name="instructions"
          label={LABELS.instructions}
          placeholder={INSTRUCTION_PLACEHOLDERS[type]}
          rows={3}
          value={instructions}
          onChange={(event) => {
            setInstructions(event.target.value)
          }}
          errors={state.errors.instructions}
          help={
            <span className="tabular-nums">
              {instructionsLengthOf(normaliseInstructions(instructions).trim(), urls)} /{" "}
              {FOLLOW_UP_MAX_LENGTH}
              {notes.truncated ? " · Notes de la carte tronquées" : null}
            </span>
          }
        />
      </div>
      <div className="min-w-0 sm:col-span-2">
        <SourcesField
          attachments={attachments.items}
          onAttach={attachments.onAttach}
          onRemove={attachments.onRemove}
          urls={urls}
          onUrlsChange={setUrls}
          errors={state.errors.attachmentIds}
          urlErrors={state.errors.urls}
          draftErrors={state.errors.urlDraft}
        />
      </div>
      <FormError ref={revealInView} message={state.errors.form?.[0]} />
    </FormDialogForm>
  )
}
