"use client"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { Badge } from "@/components/ui/badge"
import type { WorkstreamId } from "@/lib/ids"
import { WORKSTREAM_STATUS_ICONS, WORKSTREAM_STATUS_LABELS } from "@/lib/missions/workstreams"
import type { LinkedWorkstream } from "@/server/queries/workstreams"

export function LinkedWorkstreamBadges({
  links,
  onOpen,
}: {
  links: readonly LinkedWorkstream[]
  onOpen: (id: WorkstreamId) => void
}) {
  if (links.length === 0) return <EmptyValue />
  return (
    <div className="flex flex-wrap gap-1.5">
      {links.map((link) => {
        const Icon = WORKSTREAM_STATUS_ICONS[link.status]
        return (
          <Badge key={link.id} variant="secondary" asChild>
            <button
              type="button"
              onClick={() => {
                onOpen(link.id)
              }}
            >
              {Icon ? <Icon aria-hidden /> : null}
              {link.title}
              <span className="sr-only">, {WORKSTREAM_STATUS_LABELS[link.status]}</span>
            </button>
          </Badge>
        )
      })}
    </div>
  )
}
