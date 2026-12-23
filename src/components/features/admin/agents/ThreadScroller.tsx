"use client"

import type { ReactNode } from "react"
import { ArrowDownIcon } from "lucide-react"

import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"

interface Props {
  /** Un message s'écrit : le journal n'est annoncé qu'une fois le texte posé. */
  busy?: boolean
  children: ReactNode
}

/** Commun au fil d'un job et à l'assistant : ses enfants sont des `MessageScrollerItem`. */
export function ThreadScroller({ busy, children }: Props) {
  return (
    // `autoScroll` : sans lui le primitif ne suit jamais le bas.
    <MessageScrollerProvider autoScroll>
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent className="gap-4 p-3" aria-busy={busy}>
            {children}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton>
          <ArrowDownIcon />
          <span className="sr-only">Aller à la fin</span>
        </MessageScrollerButton>
      </MessageScroller>
    </MessageScrollerProvider>
  )
}
