"use client"

import { useTransition } from "react"
import { CheckIcon, CircleCheck, CircleX, Repeat, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Item, ItemContent, ItemDescription, ItemHeader, ItemTitle } from "@/components/ui/item"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { ApprovalOutcome, ProposalOutcome } from "@/lib/agent-jobs/thread"
import type { IconComponent } from "@/lib/icons"

import { FocusableTooltip } from "./FocusableTooltip"

type Outcome = ProposalOutcome | ApprovalOutcome

// Le token colore le glyphe seul (docs/DESIGN.md § Mapping Composants, Proposition d'écriture)
const OUTCOME_GLYPHS: Record<Outcome, { icon: IconComponent; tone: string }> = {
  Acceptée: { icon: CircleCheck, tone: "text-success" },
  Refusée: { icon: CircleX, tone: "text-destructive" },
  Remplacée: { icon: Repeat, tone: "text-muted-foreground" },
  Autorisé: { icon: CircleCheck, tone: "text-success" },
  Refusé: { icon: CircleX, tone: "text-destructive" },
}

export interface ThreadProposalVerbs {
  refuse: string
  accept: string
}

export interface ThreadProposalReply {
  accept: () => Promise<void>
  refuse: () => Promise<void>
}

const REPLY_BUTTONS = [
  { key: "refuse", icon: XIcon, variant: "outline" },
  { key: "accept", icon: CheckIcon, variant: "default" },
] as const satisfies readonly {
  key: keyof ThreadProposalReply
  icon: IconComponent
  variant: "outline" | "default"
}[]

interface Props {
  icon: IconComponent
  title: string
  /** Lignes d'écriture sous le titre ; aucune : titre seul. */
  lines: readonly string[]
  outcome: Outcome | null
  verbs: ThreadProposalVerbs
  /** `null` : la carte ne reçoit plus de réponse (tranchée, ou plus en attente), sans bouton. */
  reply: ThreadProposalReply | null
}

/** Proposition d'écriture ou accord d'outil : la carte que le propriétaire accepte ou refuse. */
export function ThreadProposal({ icon: Icon, title, lines, outcome, verbs, reply }: Props) {
  const [busy, startTransition] = useTransition()

  const trailing = (() => {
    if (outcome !== null) {
      const glyph = OUTCOME_GLYPHS[outcome]
      return (
        <FocusableTooltip label={outcome} className={glyph.tone}>
          <glyph.icon className="size-4" />
        </FocusableTooltip>
      )
    }
    if (reply === null) return null

    return (
      <span className="inline-flex gap-1">
        {REPLY_BUTTONS.map(({ key, icon: ButtonIcon, variant }) => (
          <Tooltip key={key}>
            <TooltipTrigger asChild>
              <Button
                size="icon-sm"
                variant={variant}
                aria-label={verbs[key]}
                disabled={busy}
                onClick={() => {
                  startTransition(reply[key])
                }}
              >
                <ButtonIcon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{verbs[key]}</TooltipContent>
          </Tooltip>
        ))}
      </span>
    )
  })()

  return (
    <Item
      variant="outline"
      size="sm"
      className={outcome === "Remplacée" ? "opacity-50" : undefined}
    >
      <ItemHeader>
        <span className="inline-flex min-w-0 items-center gap-2">
          <Icon className="size-4 shrink-0" />
          <ItemTitle>{title}</ItemTitle>
        </span>
        {trailing}
      </ItemHeader>
      {lines.length > 0 ? (
        <ItemContent>
          {lines.map((line, index) => (
            <ItemDescription key={`${index}:${line}`}>{line}</ItemDescription>
          ))}
        </ItemContent>
      ) : null}
    </Item>
  )
}
