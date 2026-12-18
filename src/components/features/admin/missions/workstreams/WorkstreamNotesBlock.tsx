"use client"

import { DatedNotesBlock } from "@/components/features/admin/display/DatedNotesBlock"
import { WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import type { WorkstreamId } from "@/lib/ids"
import {
  addNoteAction,
  deleteNoteAction,
  updateNoteAction,
} from "@/server/actions/workstream-items"
import type { WorkstreamDetail } from "@/server/queries/workstreams"

interface Props {
  workstreamId: WorkstreamId
  notes: WorkstreamDetail["notes"]
}

export function WorkstreamNotesBlock({ workstreamId, notes }: Props) {
  return (
    <DatedNotesBlock
      notes={notes}
      addAction={addNoteAction.bind(null, workstreamId)}
      updateAction={(id) => updateNoteAction.bind(null, id)}
      deleteAction={deleteNoteAction}
      parentGone={{ code: "workstream_not_found", toast: WORKSTREAM_GONE_TOAST }}
    />
  )
}
