"use client"

import { useActionState, useId, useRef, useState, useTransition } from "react"
import { Link as LinkIcon, Upload, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { z } from "zod"

import { FileInput } from "@/components/features/admin/missions/FileInput"
import { StoredFileChip } from "@/components/features/admin/missions/StoredFileChip"
import { AddGroupedItemForm } from "@/components/features/admin/missions/workstreams/AddGroupedItemForm"
import {
  EditableRow,
  InlineForm,
  ItemDate,
  ItemFields,
  ItemLine,
  RowActions,
  RowStateButton,
  useDeleteItem,
} from "@/components/features/admin/display/ItemRow"
import {
  GroupedItemFields,
  GroupHeading,
} from "@/components/features/admin/missions/workstreams/GroupedItemFields"
import { OptionSelect } from "@/components/features/admin/form/OptionSelect"
import { Badge } from "@/components/ui/badge"
import { FormField } from "@/components/ui/form-field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { DeliverableStatus } from "@/generated/prisma/browser"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"
import { assertNever } from "@/lib/assert-never"
import type { WorkstreamId } from "@/lib/ids"
import { acceptAttribute } from "@/lib/accepted-files"
import { DELIVERABLE_EXTENSIONS } from "@/lib/missions/deliverable-files"
import {
  deliverableLocation,
  deliverableUploadMessage,
  locationEntry,
} from "@/lib/missions/workstream-view"
import {
  DELIVERABLE_STATUS_ICONS,
  DELIVERABLE_STATUS_LABELS,
  nextDeliverableStatus,
} from "@/lib/missions/workstreams"
import {
  addDeliverableAction,
  advanceDeliverableAction,
  deleteDeliverableAction,
  updateDeliverableAction,
} from "@/server/actions/workstream-items"
import {
  initialDeliverableFormState,
  type DeliverableChangeState,
} from "@/server/actions/workstream-items.types"
import type { WorkstreamDeliverableItem, WorkstreamDetail } from "@/server/queries/workstreams"

const ACCEPT = acceptAttribute(DELIVERABLE_EXTENSIONS)

const DELIVERABLE_STATUSES = Object.values(DeliverableStatus)

const DELIVERABLE_GONE_TOAST = "Ce livrable a été supprimé"

const DELIVERABLE_CHANGE_ERROR_TOASTS = {
  deliverable_not_found: DELIVERABLE_GONE_TOAST,
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<Extract<DeliverableChangeState, { ok: false }>["message"], string>

// Le corps d'un refus de la route de dépôt : `{ code }`.
const uploadRefusalSchema = z.object({ code: z.string() })

const fileUrl = (id: string): string => `/admin/api/deliverables/${id}/file`

interface Props {
  workstreamId: WorkstreamId
  // Groupes déjà employés dans le chantier, proposés au champ de groupe.
  groups: readonly string[]
  deliverableGroups: WorkstreamDetail["deliverableGroups"]
}

export function WorkstreamDeliverablesBlock({ workstreamId, groups, deliverableGroups }: Props) {
  return (
    <div className="flex flex-col gap-3">
      {deliverableGroups.length > 0 ? (
        // Une seule liste, titres compris : une ligne qui change de groupe reste montée, son fichier choisi avec elle.
        <ul className="flex flex-col gap-1">
          {deliverableGroups.flatMap(({ group, items }) => [
            group === null ? null : <GroupHeading key={`group-${group}`} name={group} />,
            ...items.map((deliverable) => (
              <DeliverableRow key={deliverable.id} deliverable={deliverable} groups={groups} />
            )),
          ])}
        </ul>
      ) : null}
      <AddGroupedItemForm
        workstreamId={workstreamId}
        groups={groups}
        action={addDeliverableAction}
        initialState={initialDeliverableFormState}
        copy={{
          ariaLabel: "Nouveau livrable",
          placeholder: "Ajouter un livrable",
          submitLabel: "Ajouter le livrable",
          saved: "Livrable ajouté",
        }}
      />
    </div>
  )
}

function DeliverableRow({
  deliverable,
  groups,
}: {
  deliverable: WorkstreamDeliverableItem
  groups: readonly string[]
}) {
  return (
    <EditableRow
      form={(onDone) => (
        <EditDeliverableForm deliverable={deliverable} groups={groups} onDone={onDone} />
      )}
    >
      {(onEdit) => <DeliverableItem deliverable={deliverable} onEdit={onEdit} />}
    </EditableRow>
  )
}

function DeliverableItem({
  deliverable,
  onEdit,
}: {
  deliverable: WorkstreamDeliverableItem
  onEdit: () => void
}) {
  const [changing, startChange] = useTransition()
  const { deleting, remove } = useDeleteItem(
    () => deleteDeliverableAction(deliverable.id),
    "Livrable supprimé",
  )

  const { status } = deliverable
  const next = nextDeliverableStatus(status)
  const StatusIcon = DELIVERABLE_STATUS_ICONS[status]

  function advance() {
    startChange(async () => {
      const result = await advanceDeliverableAction(deliverable.id).catch(() => null)
      if (!result?.ok)
        toast.error(DELIVERABLE_CHANGE_ERROR_TOASTS[result?.message ?? "unknown_error"])
    })
  }

  return (
    <ItemLine
      leading={
        <RowStateButton
          label={
            next === status
              ? DELIVERABLE_STATUS_LABELS[status]
              : `Passer à ${DELIVERABLE_STATUS_LABELS[next]}`
          }
          disabled={changing || next === status}
          onClick={advance}
        >
          {StatusIcon ? <StatusIcon className="size-4" /> : null}
        </RowStateButton>
      }
      extra={<LocationChip deliverable={deliverable} />}
      end={<ItemDate date={deliverable.statusChangedOn} />}
      actions={
        <RowActions
          subject={deliverable.label}
          confirmMessage="Supprimer ce livrable et son fichier ?"
          deleting={deleting}
          onEdit={onEdit}
          onDelete={remove}
        />
      }
    >
      {deliverable.label}
    </ItemLine>
  )
}

function LocationChip({ deliverable }: { deliverable: WorkstreamDeliverableItem }) {
  const location = deliverableLocation(deliverable)

  switch (location.kind) {
    case "none":
      return null
    case "file":
      return (
        <StoredFileChip
          href={fileUrl(deliverable.id)}
          fileName={location.fileName}
          size={location.size}
        />
      )
    case "url":
      return (
        <Badge variant="outline" className="max-w-56" asChild>
          <a href={location.url} target="_blank" rel="noopener noreferrer">
            <LinkIcon />
            <span className="truncate">{location.host}</span>
          </a>
        </Badge>
      )
    case "reference":
      return (
        <Badge variant="outline" className="max-w-56 font-mono">
          <span className="truncate">{location.reference}</span>
        </Badge>
      )
    default:
      return assertNever(location)
  }
}

// Vrai une fois le fichier écrit : un refus dit sa raison et laisse le livrable comme il était.
async function uploadFile(id: string, file: File): Promise<boolean> {
  const body = new FormData()
  body.set("file", file)
  // Réseau coupé en cours d'envoi : `fetch` rejette en `TypeError`.
  const response = await fetch(fileUrl(id), { method: "POST", body }).catch((err: unknown) => {
    if (err instanceof TypeError) return null
    throw err
  })
  if (response === null) {
    toast.error(GENERIC_ERROR_TOAST)
    return false
  }
  if (response.ok) return true
  const payload: unknown = await response.json().catch(() => null)
  const refusal = uploadRefusalSchema.safeParse(payload)
  toast.error(
    deliverableUploadMessage({
      status: response.status,
      code: refusal.success ? refusal.data.code : null,
    }),
  )
  return false
}

function EditDeliverableForm({
  deliverable,
  groups,
  onDone,
}: {
  deliverable: WorkstreamDeliverableItem
  groups: readonly string[]
  onDone: () => void
}) {
  const formId = useId()
  const router = useRouter()
  const [state, formAction, pending] = useActionState(
    updateDeliverableAction.bind(null, deliverable.id),
    initialDeliverableFormState,
  )
  // `<form action>` réinitialiserait les champs après une erreur de validation.
  const handleSubmit = useFormActionSubmit(formAction)
  const [uploading, startUpload] = useTransition()
  const current = deliverableLocation(deliverable)
  // Valeurs à l'ouverture : seul un champ changé ici est envoyé, un agent a pu modifier le livrable entre-temps.
  const [initial] = useState(() => ({
    status: deliverable.status,
    location:
      current.kind === "url" || current.kind === "reference"
        ? (deliverable[current.kind] ?? "")
        : "",
  }))
  const [status, setStatus] = useState(deliverable.status)
  const [location, setLocation] = useState(initial.location)
  // Le fichier choisi ne part qu'à l'enregistrement, après les champs : Annuler ne dépose rien.
  const [file, setFile] = useState<File | null>(null)
  const entry = file ? null : locationEntry(initial.location, location)

  useSaveFeedback(state, {
    saved: "Livrable mis à jour",
    onSaved: () => {
      if (file === null) {
        onDone()
        return
      }
      startUpload(async () => {
        if (!(await uploadFile(deliverable.id, file))) return
        router.refresh()
        onDone()
      })
    },
    gone: { code: "deliverable_not_found", toast: DELIVERABLE_GONE_TOAST },
  })

  return (
    <InlineForm onSubmit={handleSubmit} pending={pending || uploading} onCancel={onDone}>
      {(actions) => (
        <>
          <GroupedItemFields
            formId={formId}
            label={{ "aria-label": "Libellé", defaultValue: deliverable.label }}
            groups={groups}
            defaultGroup={deliverable.group}
            errors={state.errors}
          />
          {entry ? (
            <>
              <input type="hidden" name="location" value={entry.kind} />
              {entry.kind === "none" ? null : (
                <input
                  type="hidden"
                  name={entry.kind}
                  value={entry.kind === "url" ? entry.url : entry.reference}
                />
              )}
            </>
          ) : null}
          <ItemFields
            main={
              <LocationField
                id={`${formId}-location`}
                subject={deliverable.label}
                value={location}
                onChange={setLocation}
                file={file}
                onFileChange={setFile}
                errors={state.errors.location}
              />
            }
            side={
              <OptionSelect
                name={status === initial.status ? undefined : "status"}
                aria-label="Statut"
                options={DELIVERABLE_STATUSES}
                labels={DELIVERABLE_STATUS_LABELS}
                icons={DELIVERABLE_STATUS_ICONS}
                value={status}
                onValueChange={setStatus}
              />
            }
            actions={actions}
          />
          {current.kind === "file" && (entry || file) ? (
            <p className="text-xs text-muted-foreground">Le fichier déposé sera remplacé.</p>
          ) : null}
        </>
      )}
    </InlineForm>
  )
}

interface LocationFieldProps {
  id: string
  subject: string
  value: string
  onChange: (value: string) => void
  file: File | null
  onFileChange: (file: File | null) => void
  errors: readonly string[] | undefined
}

// Un livrable a un seul emplacement : le lien ou la référence se tape, le fichier se choisit au bout du champ.
function LocationField({
  id,
  subject,
  value,
  onChange,
  file,
  onFileChange,
  errors,
}: LocationFieldProps) {
  const fileInput = useRef<HTMLInputElement>(null)

  return (
    <FormField id={id} errors={errors}>
      <InputGroup>
        <InputGroupInput
          id={id}
          aria-label={file ? "Fichier à déposer" : "Lien, référence ou fichier"}
          aria-invalid={!!errors?.length}
          placeholder="Lien, référence ou fichier"
          value={file ? file.name : value}
          readOnly={file !== null}
          onChange={(event) => {
            onChange(event.target.value)
          }}
          autoComplete="off"
        />
        <InputGroupAddon align="inline-end">
          {file ? (
            <InputGroupButton
              size="icon-xs"
              aria-label="Retirer le fichier choisi"
              onClick={() => {
                onFileChange(null)
              }}
            >
              <X aria-hidden />
            </InputGroupButton>
          ) : (
            <InputGroupButton
              size="icon-xs"
              aria-label="Choisir un fichier"
              onClick={() => {
                fileInput.current?.click()
              }}
            >
              <Upload aria-hidden />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
      <FileInput
        ref={fileInput}
        accept={ACCEPT}
        label={`Fichier de ${subject}`}
        onPick={onFileChange}
      />
    </FormField>
  )
}
