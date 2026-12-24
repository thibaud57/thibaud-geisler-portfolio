"use client"

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react"
import { ArrowUpIcon, Loader2Icon, MicIcon, OctagonX, PaperclipIcon, XIcon } from "lucide-react"

import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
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
import { useDictation, type DictationState } from "./use-dictation"

interface PromptAttachments {
  readonly items: readonly PromptAttachment[]
  readonly onAttach: (files: readonly File[]) => void
  readonly onRemove: (key: string) => void
}

interface Props {
  placeholder: string
  value: string
  onChange: (value: string) => void
  // Le champ ne se vide que sur `true` : un envoi refusé garde le texte à corriger. Sans `requireText`, une pièce terminée part sans texte
  onSend: (text: string) => Promise<boolean>
  attachments: PromptAttachments
  // L'envoi exige un texte, même avec des pièces
  requireText?: boolean
  // L'envoi attend, et cette aide dit jusqu'à quand : le message se prépare, rien ne part seul
  hold?: string
  disabled?: boolean
  // Défini pendant un tour : l'envoi devient « Arrêter » et Entrée n'envoie plus
  onStop?: () => void
}

const ROUND_BUTTON = "rounded-full"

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

const withTranscript = (base: string, transcript: string): string => {
  const separator = base === "" || /\s$/.test(base) ? "" : " "
  return transcript.trim() === "" ? base : `${base}${separator}${transcript.trimStart()}`
}

export function ChatPrompt({
  placeholder,
  value,
  onChange,
  onSend,
  attachments,
  requireText = false,
  hold,
  disabled = false,
  onStop,
}: Props) {
  const holdId = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState(false)
  // Texte présent au démarrage de la dictée ; `null` tant qu'aucune dictée n'écrit dans le champ
  const dictationBase = useRef<string | null>(null)
  const dictation = useDictation((transcript) => {
    if (dictationBase.current !== null) onChange(withTranscript(dictationBase.current, transcript))
  })
  const listening = dictation.state === "listening"
  const transcribing = dictation.state === "transcribing"
  const dictationLabel = DICTATION_LABELS[dictation.state]

  // La dictée écrit à la fin d'un champ qui n'a pas le focus : le navigateur ne l'y fait pas défiler
  useLayoutEffect(() => {
    const node = field.current
    if (node !== null && dictationBase.current !== null) node.scrollTop = node.scrollHeight
  }, [value])

  const message = value.trim()
  const { items } = attachments
  // Un dépôt en cours retient l'envoi : le message partirait sans la pièce
  const uploading = items.some((item) => item.state === "uploading")
  const hasContent = message !== "" || (!requireText && items.some((item) => item.state === "done"))
  // Une transcription en cours retient l'envoi : le message partirait sans la dictée
  const canSend =
    !disabled &&
    hold === undefined &&
    !sending &&
    !uploading &&
    dictation.state !== "transcribing" &&
    hasContent &&
    onStop === undefined

  const toggleDictation = () => {
    if (!listening) dictationBase.current = value
    dictation.toggle()
  }

  // La voix cesse d'écrire dans le champ, sinon elle réécrirait par-dessus
  const dropDictation = () => {
    dictationBase.current = null
    dictation.cancel()
  }

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    // Une frappe pendant la dictée reprend la main
    dropDictation()
    onChange(event.target.value)
  }

  const send = async () => {
    if (!canSend) return
    dropDictation()
    setSending(true)
    try {
      if (await onSend(message)) {
        // Une dictée lancée pendant l'envoi porte le texte parti
        dropDictation()
        onChange("")
      }
    } finally {
      setSending(false)
    }
  }

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    attachments.onAttach(Array.from(event.target.files ?? []))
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
      {items.length === 0 ? null : (
        <InputGroupAddon align="block-start">
          <AttachmentGroup className="w-full">
            {items.map((item) => (
              <PromptAttachmentItem key={item.key} item={item} onRemove={attachments.onRemove} />
            ))}
          </AttachmentGroup>
        </InputGroupAddon>
      )}
      <InputGroupTextarea
        ref={field}
        // Borné : sinon un long message pousse le bouton d'envoi hors de la fenêtre
        className="max-h-32 scrollbar-thin"
        aria-label={placeholder}
        placeholder={placeholder}
        aria-describedby={hold === undefined ? undefined : holdId}
        value={value}
        disabled={disabled}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
      />
      <InputGroupAddon align="block-end">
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
        {dictation.state === "unavailable" ? (
          <FocusableTooltip label={DICTATION_UNAVAILABLE}>{dictationButton}</FocusableTooltip>
        ) : (
          dictationButton
        )}
        {hold === undefined ? null : (
          <span id={holdId} className="ml-auto truncate text-xs font-normal">
            {hold}
          </span>
        )}
        <InputGroupButton
          size="icon-sm"
          variant="default"
          className={cn(ROUND_BUTTON, hold === undefined && "ml-auto")}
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
