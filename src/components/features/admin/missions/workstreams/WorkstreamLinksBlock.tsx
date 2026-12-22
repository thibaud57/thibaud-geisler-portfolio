"use client"

import { useId, useState, useTransition } from "react"
import { Link as LinkIcon, X } from "lucide-react"
import { toast } from "sonner"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { enumBadge } from "@/components/features/admin/display/badges"
import { ItemLine } from "@/components/features/admin/display/ItemRow"
import { ComboboxPopover } from "@/components/features/admin/form/ComboboxPopover"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { CommandGroup, CommandItem } from "@/components/ui/command"
import { GENERIC_ERROR_TOAST, WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import type { WorkstreamId } from "@/lib/ids"
import { WORKSTREAM_STATUS_ICONS, WORKSTREAM_STATUS_LABELS } from "@/lib/missions/workstreams"
import { linkWorkstreamsAction, unlinkWorkstreamsAction } from "@/server/actions/workstreams"
import type { WorkstreamLinkState } from "@/server/actions/workstreams.types"
import type { LinkedWorkstream } from "@/server/queries/workstreams"

const LINK_ERROR_TOASTS = {
  workstream_not_found: WORKSTREAM_GONE_TOAST,
  self_link: "Un chantier ne se lie pas à lui-même",
  link_other_mission: "Ces chantiers ne sont pas de la même mission",
  already_linked: "Ces chantiers sont déjà liés",
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<Extract<WorkstreamLinkState, { ok: false }>["message"], string>

interface Props {
  workstreamId: WorkstreamId
  links: readonly LinkedWorkstream[]
  // Les autres chantiers de la mission qui ne sont pas encore liés.
  candidates: readonly LinkedWorkstream[]
  onOpen: (id: WorkstreamId) => void
}

export function WorkstreamLinksBlock({ workstreamId, links, candidates, onOpen }: Props) {
  const comboboxId = useId()
  const [comboboxOpen, setComboboxOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  if (links.length === 0 && candidates.length === 0) return <EmptyValue />

  function link(id: WorkstreamId) {
    setComboboxOpen(false)
    startTransition(async () => {
      const result = await linkWorkstreamsAction(workstreamId, id).catch(() => null)
      if (result?.ok) toast.success("Chantier lié")
      else toast.error(LINK_ERROR_TOASTS[result?.message ?? "unknown_error"])
    })
  }

  function unlink(id: WorkstreamId) {
    startTransition(async () => {
      const result = await unlinkWorkstreamsAction(workstreamId, id).catch(() => null)
      if (result?.ok) toast.success("Lien retiré")
      else toast.error(GENERIC_ERROR_TOAST)
    })
  }

  return (
    <div className="flex flex-col gap-2">
      {links.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {links.map((linked) => (
            <ItemLine
              key={linked.id}
              leading={<LinkIcon aria-hidden className="size-4 text-muted-foreground" />}
              end={enumBadge(linked.status, WORKSTREAM_STATUS_LABELS, WORKSTREAM_STATUS_ICONS)}
              actions={
                <RowActionButton
                  aria-label={`Retirer le lien avec ${linked.title}`}
                  disabled={pending}
                  onClick={() => {
                    unlink(linked.id)
                  }}
                >
                  <X className="size-4" />
                </RowActionButton>
              }
            >
              <button
                type="button"
                className="text-left underline-offset-4 hover:underline"
                onClick={() => {
                  onOpen(linked.id)
                }}
              >
                {linked.title}
              </button>
            </ItemLine>
          ))}
        </ul>
      ) : null}
      {candidates.length > 0 ? (
        <ComboboxPopover
          id={comboboxId}
          open={comboboxOpen}
          onOpenChange={setComboboxOpen}
          // Dans le détail : le verrou de défilement de la modale bloquerait sinon la molette sur la liste.
          modal
          triggerContent={<span className="text-muted-foreground">Lier un chantier</span>}
          searchPlaceholder="Rechercher un chantier"
          emptyMessage="Aucun chantier ne correspond."
        >
          <CommandGroup>
            {candidates.map((candidate) => (
              <CommandItem
                key={candidate.id}
                value={candidate.id}
                keywords={[candidate.title]}
                onSelect={() => {
                  link(candidate.id)
                }}
              >
                <span className="truncate">{candidate.title}</span>
                <span className="truncate text-muted-foreground">
                  {WORKSTREAM_STATUS_LABELS[candidate.status]}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        </ComboboxPopover>
      ) : null}
    </div>
  )
}
