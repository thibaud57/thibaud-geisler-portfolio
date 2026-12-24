"use client"

import { useRef, useState } from "react"

import { usePromptAttachments } from "@/hooks/use-prompt-attachments"
import type { PromptAttachment } from "@/lib/assistant/attachments"
import type { RefusalReason } from "@/server/actions/refusal.types"

export type SentPiece = Extract<PromptAttachment, { state: "done" }>

/** Issue d'un envoi, telle que la rend une action serveur. */
export type Delivery =
  { readonly ok: true } | { readonly ok: false; readonly reason?: RefusalReason }

type Deliver = (text: string, pieces: readonly SentPiece[]) => Promise<Delivery>

/**
 * Brouillon d'une saisie (texte et pièces), tenu par la fenêtre : il survit à une saisie retirée.
 * Rend les props de `ChatPrompt`, `deliver` envoyant le message à qui la fenêtre l'adresse.
 */
export function usePromptDraft() {
  const [value, setValue] = useState("")
  const attachments = usePromptAttachments()
  // Un double Entrée partirait avant le rendu qui désactive l'envoi
  const sending = useRef(false)

  const send = async (text: string, deliver: Deliver): Promise<boolean> => {
    if (sending.current) return false
    sending.current = true
    try {
      const pieces = attachments.items.flatMap((item) => (item.state === "done" ? [item] : []))
      const keys = new Set(pieces.map(({ key }) => key))
      const delivery = await deliver(text, pieces)
      if (delivery.ok) attachments.clearSent(keys)
      else if (delivery.reason === "attachment_unavailable") attachments.dropSent(keys)
      return delivery.ok
    } finally {
      sending.current = false
    }
  }

  return (deliver: Deliver) => ({
    value,
    onChange: setValue,
    attachments,
    onSend: (text: string) => send(text, deliver),
  })
}
