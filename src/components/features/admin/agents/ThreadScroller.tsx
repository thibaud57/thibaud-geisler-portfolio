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

/** Commun au fil d'un job et à l'assistant : ses enfants sont des `MessageScrollerItem`. */
export function ThreadScroller({ children }: { children: ReactNode }) {
  return (
    // `autoScroll` : sans lui le primitif ne suit jamais le bas.
    <MessageScrollerProvider autoScroll>
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent className="gap-4 p-3">{children}</MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton>
          <ArrowDownIcon />
          <span className="sr-only">Aller à la fin</span>
        </MessageScrollerButton>
      </MessageScroller>
    </MessageScrollerProvider>
  )
}
