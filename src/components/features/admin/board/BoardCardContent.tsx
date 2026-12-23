import type { ReactNode } from "react"

import { PriorityGlyph } from "@/components/features/admin/board/PriorityGlyph"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import type { DevCardPriority, WorkstreamPriority } from "@/generated/prisma/client"

interface Props {
  title: string
  priority: WorkstreamPriority | DevCardPriority
  subtitle: string
  footerStart: ReactNode
  footerEnd?: ReactNode
}

export function BoardCardContent({ title, priority, subtitle, footerStart, footerEnd }: Props) {
  return (
    <>
      <span className="flex items-start gap-2">
        <TruncateTooltip lines={2} className="min-w-0 flex-1 text-sm font-medium">
          {title}
        </TruncateTooltip>
        <PriorityGlyph priority={priority} />
      </span>
      <TruncateTooltip className="min-w-0 text-xs text-muted-foreground">
        {subtitle}
      </TruncateTooltip>
      <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
        <span className="flex items-center gap-1.5">{footerStart}</span>
        <span className="flex items-center gap-1.5">{footerEnd}</span>
      </span>
    </>
  )
}
