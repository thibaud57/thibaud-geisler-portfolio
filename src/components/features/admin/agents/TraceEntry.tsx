import type { ComponentProps, ReactNode } from "react"
import type { Route } from "next"
import Link from "next/link"

import { TraceDescription, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace"
import { formatStepDuration } from "@/lib/agent-jobs/format-duration"
import type { IconComponent } from "@/lib/icons"
import { cn } from "@/lib/utils"

export type TraceStatus = ComponentProps<typeof TraceLine>["status"]
export type TraceTone = ComponentProps<typeof TraceIcon>["tone"]

/**
 * Porte à 24px la cible d'une ligne cliquable sans grandir sa boîte : l'anneau de focus de 3px tient dans les 4px
 * laissés par un élément du fil et par un repli, qui rognent ce qui en dépasse.
 */
export const TRACE_TARGET = "relative after:absolute after:inset-x-0 after:-inset-y-0.5"

/** Un titre qui passe à la ligne au lieu de se tronquer, glyphe calé sur la première. */
export const TRACE_WRAP =
  "items-start **:data-[slot=trace-icon]:mt-0.5 **:data-[slot=trace-title]:whitespace-normal"

/** Un titre qui passe à la ligne et porte un lien, sans rogner son anneau de focus. */
export const LINKED_LINE = cn(
  TRACE_WRAP,
  "**:data-[slot=trace-title]:overflow-visible **:data-[slot=trace-title]:wrap-anywhere",
)

interface Props {
  icon: IconComponent
  tone?: TraceTone
  status?: TraceStatus
  /** État que le glyphe et la couleur sont seuls à montrer, dit aux lecteurs d'écran. */
  stateLabel?: string
  /** Texte, ou lien qui sort de la ligne. */
  title: ReactNode
  /** Dossier d'un fichier, devant son nom : il se tronque le premier. */
  folder?: string
  /** Prend la place de la durée. */
  description?: ReactNode
  durationMs: number | null
  /** Page que la ligne ouvre. */
  href?: Route | null
  className?: string
}

/** Ligne d'une trace : glyphe, titre, description ou durée. Commune aux étapes d'un fil, aux tâches et aux sous-agents. */
export function TraceEntry({
  icon: Icon,
  tone,
  status,
  stateLabel,
  title,
  folder = "",
  description = null,
  durationMs,
  href = null,
  className,
}: Props) {
  const detail = description ?? (durationMs === null ? null : formatStepDuration(durationMs))
  const line = (
    <TraceLine status={status} className={className}>
      <TraceIcon tone={tone}>
        <Icon />
      </TraceIcon>
      {folder === "" ? (
        <TraceTitle>{title}</TraceTitle>
      ) : (
        <TraceTitle className="flex">
          {/* 1em : la place de l'ellipse, sinon une lettre rognée ; un dossier d'une ou deux lettres s'en passe */}
          <span className={cn("shrink-9999 truncate", folder.length > 2 && "min-w-[1em]")}>
            {folder}
          </span>
          <span className="truncate">{title}</span>
        </TraceTitle>
      )}
      {stateLabel === undefined ? null : <span className="sr-only">{stateLabel}</span>}
      {detail === null ? null : <TraceDescription>{detail}</TraceDescription>}
    </TraceLine>
  )

  return href === null ? (
    line
  ) : (
    <Link href={href} className={TRACE_TARGET}>
      {line}
    </Link>
  )
}
