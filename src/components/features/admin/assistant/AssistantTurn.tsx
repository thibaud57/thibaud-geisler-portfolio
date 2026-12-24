import { useMemo, type ReactNode } from "react"
import { Sparkles } from "lucide-react"

import { OwnerTurn } from "@/components/features/admin/agents/OwnerTurn"
import { PageMarker } from "@/components/features/admin/agents/PageMarker"
import type { ThreadToasts } from "@/components/features/admin/agents/ThreadContentItem"
import { ThreadItems } from "@/components/features/admin/agents/ThreadItems"
import { SeparatorMarker, StatusMarker } from "@/components/features/admin/agents/ThreadMarker"
import { Marker, MarkerContent } from "@/components/ui/marker"
import { MessageScrollerItem } from "@/components/ui/message-scroller"
import { failedRunText } from "@/lib/agent-jobs/run-display"
import type { Thread, ThreadItem } from "@/lib/agent-jobs/thread"
import { assertNever } from "@/lib/assert-never"
import type { StoredTurn } from "@/server/queries/conversations"

export const ASSISTANT_TOASTS: ThreadToasts = {
  answered: { title: "Réponse envoyée", description: "L'assistant reprend." },
  approved: { title: "Outil autorisé", description: "L'assistant reprend." },
  denied: { title: "Outil refusé", description: "L'assistant continue sans lui." },
}

export function TurnPageMarker({ title }: { title: string }) {
  return <PageMarker>Page : {title}</PageMarker>
}

function outcomeMarker(turn: StoredTurn): ReactNode {
  switch (turn.outcome) {
    case "DONE":
    case null:
      return null
    case "INTERRUPTED":
      return <SeparatorMarker>Tour arrêté</SeparatorMarker>
    case "FAILED":
      return (
        <StatusMarker status="failed">
          {failedRunText(turn.failureReason, turn.quotaResetsAt)}
        </StatusMarker>
      )
    case "EXPIRED":
      return (
        <Marker>
          <MarkerContent>Réponse expirée</MarkerContent>
        </Marker>
      )
    default:
      return assertNever(turn.outcome)
  }
}

const NO_ITEMS: readonly ThreadItem[] = []

// La réponse enregistrée passe par le rendu du direct : sans réponse tapée, son texte n'est pas remonté
const storedThreadOf = ({ reply }: StoredTurn): Pick<Thread, "items" | "pending"> => ({
  items: reply ? [{ kind: "text", markdown: reply }] : NO_ITEMS,
  pending: { kind: "none" },
})

interface Props {
  turn: StoredTurn
  previousPage: string
  first: boolean
  /** Fil en direct du tour actif, à la place de sa réponse enregistrée. */
  live: Pick<Thread, "items" | "pending"> | null
  /** Rang du texte en direct que reprend la réponse enregistrée. */
  replyRank: number
  onConflict: () => void
}

/** Un tour d'une conversation : le message du propriétaire, puis la réponse, en direct ou enregistrée. */
export function AssistantTurn({ turn, previousPage, first, live, replyRank, onConflict }: Props) {
  const outcome = live === null ? outcomeMarker(turn) : null
  // Gardé d'un rendu à l'autre : `ThreadItems` ne se rend que si ses éléments changent
  const stored = useMemo(() => storedThreadOf(turn), [turn])
  const { items, pending } = live ?? stored

  return (
    <>
      {turn.page === previousPage ? null : (
        <MessageScrollerItem>
          <TurnPageMarker title={turn.page} />
        </MessageScrollerItem>
      )}
      <MessageScrollerItem>
        {/* La base ne garde que le nom des pièces : aucune ne s'ouvre */}
        <OwnerTurn
          text={turn.message}
          attachments={turn.attachmentNames.map((name) => ({ name }))}
          runId={null}
        />
      </MessageScrollerItem>
      {turn.newSession && !first ? (
        <MessageScrollerItem>
          <Marker>
            <MarkerContent>
              L&apos;assistant repart sans le contexte de la conversation
            </MarkerContent>
          </Marker>
        </MessageScrollerItem>
      ) : null}
      <ThreadItems
        items={items}
        pending={pending}
        runId={turn.runId}
        proposalIcon={Sparkles}
        onConflict={onConflict}
        toasts={ASSISTANT_TOASTS}
        firstTextRank={live === null ? replyRank : 0}
      />
      {outcome === null ? null : <MessageScrollerItem>{outcome}</MessageScrollerItem>}
    </>
  )
}
