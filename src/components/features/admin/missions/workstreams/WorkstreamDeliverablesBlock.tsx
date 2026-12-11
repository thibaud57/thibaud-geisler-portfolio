"use client"

import { useActionState, useId, useRef, useState, useTransition } from "react"
import {
  Ellipsis,
  Hash,
  Link as LinkIcon,
  Paperclip,
  Pause,
  Pencil,
  Play,
  Trash2,
  Upload,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { z } from "zod"

import {
  EditableRow,
  InlineForm,
  ITEM_ROW_CLASS,
  ROW_ACTIONS_CLASS,
  useDeleteItem,
} from "@/components/features/admin/missions/workstreams/ItemRow"
import { GroupField } from "@/components/features/admin/missions/workstreams/GroupField"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FormField } from "@/components/ui/form-field"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { GENERIC_ERROR_TOAST, WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import { assertNever } from "@/lib/assert-never"
import { formatDateOnly } from "@/lib/date-time"
import type { WorkstreamId } from "@/lib/ids"
import { keysOf } from "@/lib/keys-of"
import { acceptAttribute, sizeLabel } from "@/lib/accepted-files"
import { DELIVERABLE_FILE_TYPES } from "@/lib/missions/deliverable-files"
import { deliverableLocation, deliverableUploadMessage } from "@/lib/missions/workstream-view"
import {
  DELIVERABLE_STATUS_ICONS,
  DELIVERABLE_STATUS_LABELS,
  DELIVERABLE_STATUS_TONES,
  nextDeliverableStatus,
  TONE_TEXT_CLASS,
} from "@/lib/missions/workstreams"
import { cn } from "@/lib/utils"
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

const ACCEPT = acceptAttribute(keysOf(DELIVERABLE_FILE_TYPES))

const DELIVERABLE_GONE_TOAST = "Ce livrable a été supprimé"

const DELIVERABLE_CHANGE_ERROR_TOASTS = {
  deliverable_not_found: DELIVERABLE_GONE_TOAST,
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<Extract<DeliverableChangeState, { ok: false }>["message"], string>

// Le corps d'un refus de la route de dépôt : `{ code }`.
const uploadRefusalSchema = z.object({ code: z.string() })

const fileUrl = (id: string): string => `/admin/api/deliverables/${id}/file`

type LocationKind = "url" | "reference"
type Panel = LocationKind | "delete"

interface Props {
  workstreamId: WorkstreamId
  // Groupes déjà employés dans le chantier, proposés au champ de groupe.
  groups: readonly string[]
  deliverableGroups: WorkstreamDetail["deliverableGroups"]
}

export function WorkstreamDeliverablesBlock({ workstreamId, groups, deliverableGroups }: Props) {
  return (
    <div className="flex flex-col gap-3">
      {deliverableGroups.map(({ group, items }) => (
        <div key={group ?? ""} className="flex flex-col gap-1">
          {group === null ? null : <h4 className="text-sm font-medium">{group}</h4>}
          <ul className="flex flex-col gap-1">
            {items.map((deliverable) => (
              <DeliverableRow key={deliverable.id} deliverable={deliverable} groups={groups} />
            ))}
          </ul>
        </div>
      ))}
      <AddDeliverableForm workstreamId={workstreamId} groups={groups} />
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
      className={cn(ITEM_ROW_CLASS, "flex-wrap items-center gap-x-2 gap-y-1")}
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
  const router = useRouter()
  const fileInput = useRef<HTMLInputElement>(null)
  const menuTrigger = useRef<HTMLButtonElement>(null)
  const editRequested = useRef(false)
  const panelRequested = useRef<Panel | null>(null)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [uploading, setUploading] = useState(false)
  const [changing, startChange] = useTransition()
  const { deleting, remove } = useDeleteItem(
    () => deleteDeliverableAction(deliverable.id),
    "Livrable supprimé",
  )

  const { status } = deliverable
  const next = nextDeliverableStatus(status)
  const StatusIcon = DELIVERABLE_STATUS_ICONS[status]
  const paused = status === "EN_PAUSE"

  function advance() {
    startChange(async () => {
      const result = await advanceDeliverableAction(deliverable.id).catch(() => null)
      if (!result?.ok)
        toast.error(DELIVERABLE_CHANGE_ERROR_TOASTS[result?.message ?? "unknown_error"])
    })
  }

  function togglePause() {
    startChange(async () => {
      // Sans genre d'emplacement, la modification laisse l'emplacement en place, fichier compris.
      const formData = new FormData()
      formData.set("label", deliverable.label)
      formData.set("group", deliverable.group ?? "")
      formData.set("status", paused ? "EN_COURS" : "EN_PAUSE")
      const result = await updateDeliverableAction(
        deliverable.id,
        initialDeliverableFormState,
        formData,
      ).catch(() => null)
      if (result?.ok) toast.success(paused ? "Livrable repris" : "Livrable mis en pause")
      else {
        toast.error(
          DELIVERABLE_CHANGE_ERROR_TOASTS[
            result?.message === "deliverable_not_found" ? "deliverable_not_found" : "unknown_error"
          ],
        )
      }
    })
  }

  async function upload(file: File) {
    setUploading(true)
    try {
      const body = new FormData()
      body.set("file", file)
      const response = await fetch(fileUrl(deliverable.id), { method: "POST", body })
      if (response.ok) {
        toast.success("Fichier déposé")
        router.refresh()
      } else {
        const payload: unknown = await response.json().catch(() => null)
        const refusal = uploadRefusalSchema.safeParse(payload)
        toast.error(
          deliverableUploadMessage({
            status: response.status,
            code: refusal.success ? refusal.data.code : null,
          }),
        )
      }
    } catch {
      // Réseau coupé en cours d'envoi : le livrable garde son emplacement précédent.
      toast.error(GENERIC_ERROR_TOAST)
    } finally {
      setUploading(false)
    }
  }

  return (
    <>
      <RowActionButton
        aria-label={
          next === status
            ? DELIVERABLE_STATUS_LABELS[status]
            : `Passer à ${DELIVERABLE_STATUS_LABELS[next]}`
        }
        disabled={changing || next === status}
        onClick={advance}
      >
        {StatusIcon ? (
          <StatusIcon className={cn("size-4", TONE_TEXT_CLASS[DELIVERABLE_STATUS_TONES[status]])} />
        ) : null}
      </RowActionButton>
      <span className="min-w-40 flex-1">{deliverable.label}</span>
      <div className="ml-auto flex max-w-full min-w-0 shrink-0 items-center gap-2">
        {uploading ? (
          <span className="shrink-0 text-xs text-muted-foreground">Dépôt…</span>
        ) : (
          <LocationChip deliverable={deliverable} />
        )}
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {formatDateOnly(deliverable.statusChangedOn)}
        </span>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          hidden
          aria-label={`Fichier de ${deliverable.label}`}
          onChange={(event) => {
            const file = event.target.files?.[0]
            // Réinitialisé pour que le même fichier puisse être redéposé.
            event.target.value = ""
            if (file) void upload(file)
          }}
        />
        <Popover
          open={panel !== null}
          onOpenChange={(open) => {
            if (!open) setPanel(null)
          }}
        >
          <PopoverAnchor asChild>
            <span
              className={cn(ROW_ACTIONS_CLASS, "w-10 justify-end", panel !== null && "opacity-100")}
            >
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <RowActionButton
                    ref={menuTrigger}
                    aria-label={`Actions de ${deliverable.label}`}
                    disabled={uploading || changing || deleting}
                  >
                    <Ellipsis className="size-4" />
                  </RowActionButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-auto"
                  // Le popover s'ouvre et « Modifier » démonte la ligne une fois le menu fermé : ouverts pendant
                  // sa fermeture, le clic qui le ferme tombe hors du popover et le referme, ou le focus part sur le body.
                  onCloseAutoFocus={(event) => {
                    if (editRequested.current) {
                      editRequested.current = false
                      event.preventDefault()
                      onEdit()
                    } else if (panelRequested.current !== null) {
                      event.preventDefault()
                      setPanel(panelRequested.current)
                      panelRequested.current = null
                    }
                  }}
                >
                  <DropdownMenuItem
                    onSelect={() => {
                      fileInput.current?.click()
                    }}
                  >
                    <Upload />
                    Déposer un fichier
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      panelRequested.current = "url"
                    }}
                  >
                    <LinkIcon />
                    Poser un lien
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      panelRequested.current = "reference"
                    }}
                  >
                    <Hash />
                    Poser une référence
                  </DropdownMenuItem>
                  {/* Un livrable fait reste fait : la pause le repasserait En cours. */}
                  {status === "FAIT" ? null : (
                    <DropdownMenuItem onSelect={togglePause}>
                      {paused ? <Play /> : <Pause />}
                      {paused ? "Reprendre" : "Mettre en pause"}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onSelect={() => {
                      editRequested.current = true
                    }}
                  >
                    <Pencil />
                    Modifier
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => {
                      panelRequested.current = "delete"
                    }}
                  >
                    <Trash2 />
                    Supprimer
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          </PopoverAnchor>
          <PopoverContent
            align="end"
            // Sans déclencheur propre, le focus retomberait sur le body.
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              menuTrigger.current?.focus()
            }}
          >
            <PanelContent
              panel={panel}
              deliverable={deliverable}
              deleting={deleting}
              onRemove={remove}
              onDone={() => {
                setPanel(null)
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
    </>
  )
}

function PanelContent({
  panel,
  deliverable,
  deleting,
  onRemove,
  onDone,
}: {
  panel: Panel | null
  deliverable: WorkstreamDeliverableItem
  deleting: boolean
  onRemove: () => void
  onDone: () => void
}) {
  if (panel === null) return null
  if (panel === "delete") {
    return (
      <div className="flex flex-col gap-2">
        <p>Supprimer ce livrable et son fichier ?</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onDone}>
            Annuler
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={deleting}
            onClick={onRemove}
          >
            Supprimer
          </Button>
        </div>
      </div>
    )
  }
  return <LocationForm deliverable={deliverable} kind={panel} onDone={onDone} />
}

function LocationChip({ deliverable }: { deliverable: WorkstreamDeliverableItem }) {
  const location = deliverableLocation(deliverable)

  switch (location.kind) {
    case "none":
      return null
    case "file":
      return (
        <Badge variant="outline" className="max-w-56" asChild>
          <a href={fileUrl(deliverable.id)}>
            <Paperclip />
            <span className="truncate">{location.fileName}</span>
            <span className="shrink-0 font-normal text-muted-foreground">
              {sizeLabel(location.size)}
            </span>
          </a>
        </Badge>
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

const LOCATION_FORM_COPY = {
  url: { label: "Lien", placeholder: "https://", saved: "Lien posé" },
  reference: { label: "Référence", placeholder: "Référence", saved: "Référence posée" },
} as const satisfies Record<LocationKind, { label: string; placeholder: string; saved: string }>

function LocationForm({
  deliverable,
  kind,
  onDone,
}: {
  deliverable: WorkstreamDeliverableItem
  kind: LocationKind
  onDone: () => void
}) {
  const fieldId = useId()
  const [state, formAction, pending] = useActionState(
    updateDeliverableAction.bind(null, deliverable.id),
    initialDeliverableFormState,
  )
  const handleSubmit = useFormActionSubmit(formAction)
  const copy = LOCATION_FORM_COPY[kind]

  useSaveFeedback(state, {
    saved: copy.saved,
    onSaved: onDone,
    gone: { code: "deliverable_not_found", toast: DELIVERABLE_GONE_TOAST },
  })

  return (
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone}>
      <input type="hidden" name="label" value={deliverable.label} />
      <input type="hidden" name="group" value={deliverable.group ?? ""} />
      <input type="hidden" name="location" value={kind} />
      <FieldInput
        id={fieldId}
        name={kind}
        type={kind === "url" ? "url" : "text"}
        aria-label={copy.label}
        placeholder={copy.placeholder}
        defaultValue={(kind === "url" ? deliverable.url : deliverable.reference) ?? ""}
        autoComplete="off"
        errors={state.errors.location}
      />
      {deliverableLocation(deliverable).kind === "file" ? (
        <p className="text-xs text-muted-foreground">Le fichier déposé sera supprimé.</p>
      ) : null}
    </InlineForm>
  )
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
  const [state, formAction, pending] = useActionState(
    updateDeliverableAction.bind(null, deliverable.id),
    initialDeliverableFormState,
  )
  // `<form action>` réinitialiserait les champs après une erreur de validation.
  const handleSubmit = useFormActionSubmit(formAction)

  useSaveFeedback(state, {
    saved: "Livrable mis à jour",
    onSaved: onDone,
    gone: { code: "deliverable_not_found", toast: DELIVERABLE_GONE_TOAST },
  })

  return (
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone} className="py-1.5">
      <div className="grid gap-2 sm:grid-cols-2">
        <FieldInput
          id={`${formId}-label`}
          name="label"
          aria-label="Libellé"
          defaultValue={deliverable.label}
          errors={state.errors.label}
        />
        <FormField id={`${formId}-group`} errors={state.errors.group}>
          <GroupField
            id={`${formId}-group`}
            name="group"
            groups={groups}
            defaultValue={deliverable.group}
          />
        </FormField>
      </div>
    </InlineForm>
  )
}

function AddDeliverableForm({
  workstreamId,
  groups,
}: {
  workstreamId: WorkstreamId
  groups: readonly string[]
}) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(
    addDeliverableAction.bind(null, workstreamId),
    initialDeliverableFormState,
  )
  const handleSubmit = useFormActionSubmit(formAction)
  // Contrôlé : sans reset du formulaire, le libellé ne se vide qu'une fois le livrable enregistré.
  const [label, setLabel] = useState("")

  useSaveFeedback(state, {
    saved: "Livrable ajouté",
    onSaved: () => {
      setLabel("")
    },
    gone: { code: "workstream_not_found", toast: WORKSTREAM_GONE_TOAST },
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-2 sm:grid-cols-2">
      <FieldInput
        id={`${formId}-label`}
        name="label"
        aria-label="Nouveau livrable"
        value={label}
        onChange={(event) => {
          setLabel(event.target.value)
        }}
        placeholder="Ajouter un livrable, Entrée pour valider"
        autoComplete="off"
        errors={state.errors.label}
      />
      <FormField id={`${formId}-group`} errors={state.errors.group}>
        <GroupField id={`${formId}-group`} name="group" groups={groups} />
      </FormField>
      {/* Deux champs texte : sans bouton d'envoi, Entrée ne soumettrait pas le formulaire. */}
      <button type="submit" tabIndex={-1} className="sr-only" disabled={pending}>
        Ajouter le livrable
      </button>
    </form>
  )
}
