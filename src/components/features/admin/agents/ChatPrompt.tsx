"use client"

import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react"
import { ArrowUpIcon, Loader2Icon, MicIcon, OctagonX, PaperclipIcon, XIcon } from "lucide-react"

import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import {
  ATTACHMENT_ACCEPT,
  attachmentDescriptionOf,
  type PromptAttachment,
} from "@/lib/assistant/attachments"
import { cn } from "@/lib/utils"

import { AttachmentIcon } from "./AttachmentIcon"
import { FocusableTooltip } from "./FocusableTooltip"
import { useDictation, type DictationState } from "./use-dictation"

export interface PromptAttachments {
  readonly items: readonly PromptAttachment[]
  readonly onAttach: (files: readonly File[]) => void
  readonly onRemove: (key: string) => void
}

interface Props {
  placeholder: string
  // Le champ ne se vide que sur `true` : un envoi refusé garde le texte à corriger. Avec une pièce terminée, le texte peut être vide
  onSend: (text: string) => Promise<boolean>
  // `null` : saisie sans trombone (fil d'un job, qui ne reçoit pas de fichier)
  attachments: PromptAttachments | null
  // L'envoi ne porte que le texte : les pièces restent dans la saisie, sans retenir ni compléter l'envoi
  textOnly?: boolean
  disabled?: boolean
  // Défini pendant un tour : l'envoi devient « Arrêter » et Entrée n'envoie plus
  onStop?: () => void
}

const ROUND_BUTTON = "rounded-full"
const SUBMIT_BUTTON = cn(ROUND_BUTTON, "ml-auto")

const DICTATION_UNAVAILABLE = "Dictée indisponible"
const DICTATION_LABELS = {
  unavailable: "Dicter un message",
  idle: "Dicter un message",
  listening: "Arrêter la dictée",
  transcribing: "Transcription en cours",
} as const satisfies Record<DictationState, string>

function PromptAttachmentItem({
  item,
  onRemove,
}: {
  item: PromptAttachment
  onRemove: (key: string) => void
}) {
  return (
    <Attachment size="sm" state={item.state}>
      <AttachmentMedia>
        <AttachmentIcon name={item.name} />
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{item.name}</AttachmentTitle>
        <AttachmentDescription>
          {item.state === "error" ? item.reason : attachmentDescriptionOf(item)}
        </AttachmentDescription>
      </AttachmentContent>
      <AttachmentActions>
        <AttachmentAction
          aria-label={`Retirer ${item.name}`}
          onClick={() => {
            onRemove(item.key)
          }}
        >
          <XIcon className="size-3.5" />
        </AttachmentAction>
      </AttachmentActions>
    </Attachment>
  )
}

// La dictée s'écrit à la suite du texte déjà saisi, séparé par une espace au besoin
const withTranscript = (base: string, transcript: string): string => {
  const separator = base === "" || /\s$/.test(base) ? "" : " "
  return transcript.trim() === "" ? base : `${base}${separator}${transcript.trimStart()}`
}

export function ChatPrompt({
  placeholder,
  onSend,
  attachments,
  textOnly = false,
  disabled = false,
  onStop,
}: Props) {
  const [text, setText] = useState("")
  const fileInput = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState(false)
  // Texte présent au démarrage de la dictée ; `null` tant qu'aucune dictée n'écrit dans le champ
  const dictationBase = useRef<string | null>(null)
  const dictation = useDictation((transcript) => {
    if (dictationBase.current !== null) setText(withTranscript(dictationBase.current, transcript))
  })
  const listening = dictation.state === "listening"
  const transcribing = dictation.state === "transcribing"
  const dictationLabel = DICTATION_LABELS[dictation.state]

  const message = text.trim()
  const items = attachments?.items ?? []
  // Un dépôt en cours retient l'envoi : le message partirait sans la pièce
  const uploading = !textOnly && items.some((item) => item.state === "uploading")
  const hasContent = message !== "" || (!textOnly && items.some((item) => item.state === "done"))
  // Une transcription en cours retient l'envoi : le message partirait sans la dictée
  const canSend =
    !disabled &&
    !sending &&
    !uploading &&
    dictation.state !== "transcribing" &&
    hasContent &&
    onStop === undefined

  const toggleDictation = () => {
    if (!listening) dictationBase.current = text
    dictation.toggle()
  }

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    // Une frappe pendant la dictée reprend la main : la voix réécrirait sinon par-dessus
    dictation.cancel()
    dictationBase.current = null
    setText(event.target.value)
  }

  const send = async () => {
    if (!canSend) return
    dictationBase.current = null
    dictation.cancel()
    setSending(true)
    try {
      if (await onSend(message)) setText("")
    } finally {
      setSending(false)
    }
  }

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    attachments?.onAttach(Array.from(event.target.files ?? []))
    // Vidé pour qu'un même fichier, retiré puis choisi de nouveau, redéclenche `change`
    event.target.value = ""
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // La validation d'une composition (IME) envoie aussi Entrée : elle ne doit pas envoyer
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    void send()
  }

  const dictationButton = (
    <InputGroupButton
      size="icon-sm"
      variant="outline"
      className={cn(
        ROUND_BUTTON,
        "aria-pressed:bg-accent aria-pressed:text-primary aria-pressed:hover:bg-accent aria-pressed:hover:text-primary dark:aria-pressed:bg-accent dark:aria-pressed:hover:bg-accent",
      )}
      aria-label={dictationLabel}
      aria-pressed={listening}
      aria-busy={transcribing}
      disabled={disabled || transcribing || dictation.state === "unavailable"}
      onClick={toggleDictation}
    >
      {transcribing ? <Loader2Icon className="animate-spin" /> : <MicIcon />}
    </InputGroupButton>
  )

  return (
    <InputGroup>
      {attachments === null || items.length === 0 ? null : (
        <InputGroupAddon align="block-start">
          <AttachmentGroup className="w-full">
            {items.map((item) => (
              <PromptAttachmentItem key={item.key} item={item} onRemove={attachments.onRemove} />
            ))}
          </AttachmentGroup>
        </InputGroupAddon>
      )}
      <InputGroupTextarea
        aria-label={placeholder}
        placeholder={placeholder}
        value={text}
        disabled={disabled}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
      />
      <InputGroupAddon align="block-end">
        {attachments === null ? null : (
          <>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ATTACHMENT_ACCEPT}
              className="hidden"
              tabIndex={-1}
              aria-hidden
              onChange={handleFiles}
            />
            <InputGroupButton
              size="icon-sm"
              variant="outline"
              className={ROUND_BUTTON}
              aria-label="Joindre un fichier"
              disabled={disabled}
              onClick={() => fileInput.current?.click()}
            >
              <PaperclipIcon />
            </InputGroupButton>
          </>
        )}
        {dictation.state === "unavailable" ? (
          // Un bouton désactivé ne reçoit aucun événement : le wrapper focusable porte l'infobulle
          <FocusableTooltip label={DICTATION_UNAVAILABLE}>{dictationButton}</FocusableTooltip>
        ) : (
          dictationButton
        )}
        <InputGroupButton
          size="icon-sm"
          variant="default"
          className={SUBMIT_BUTTON}
          aria-label={onStop === undefined ? "Envoyer" : "Arrêter"}
          disabled={onStop === undefined && !canSend}
          onClick={onStop ?? (() => void send())}
        >
          {onStop === undefined ? <ArrowUpIcon /> : <OctagonX />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}
