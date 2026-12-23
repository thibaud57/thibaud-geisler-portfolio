import type { ComponentProps } from "react"

import { TraceDescription, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace"
import { formatStepDuration } from "@/lib/agent-jobs/format-duration"
import type { IconComponent } from "@/lib/icons"

export type TraceStatus = ComponentProps<typeof TraceLine>["status"]

interface Props {
  icon: IconComponent
  status: TraceStatus
  /** État que le glyphe et la couleur sont seuls à montrer, dit aux lecteurs d'écran. */
  stateLabel?: string
  title: string
  durationMs: number | null
  className?: string
}

/** Ligne d'une trace : glyphe, titre et durée. Commune aux étapes d'un job, aux tâches et aux sous-agents. */
export function TraceEntry({
  icon: Icon,
  status,
  stateLabel,
  title,
  durationMs,
  className,
}: Props) {
  return (
    <TraceLine status={status} className={className}>
      <TraceIcon>
        <Icon />
      </TraceIcon>
      <TraceTitle>{title}</TraceTitle>
      {stateLabel === undefined ? null : <span className="sr-only">{stateLabel}</span>}
      {durationMs === null ? null : (
        <TraceDescription>{formatStepDuration(durationMs)}</TraceDescription>
      )}
    </TraceLine>
  )
}
