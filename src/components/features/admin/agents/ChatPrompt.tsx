"use client"

import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react"
import { ArrowUpIcon, MicIcon, PaperclipIcon } from "lucide-react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

import { FocusableTooltip } from "./FocusableTooltip"
import { useDictation } from "./use-dictation"

interface Props {
  placeholder: string
  // Le champ ne se vide que sur `true` : un envoi refusé garde le texte à corriger
  onSend: (text: string) => Promise<boolean>
  // `false` : saisie sans trombone (fil d'un job, qui ne reçoit pas de fichier)
  attach: boolean
  disabled?: boolean
}

const ROUND_BUTTON = "rounded-full"

const DICTATION_UNAVAILABLE = "Dictée sur l'appareil indisponible dans ce navigateur"

// La dictée s'écrit à la suite du texte déjà saisi, séparé par une espace au besoin
const withTranscript = (base: string, transcript: string): string => {
  const separator = base === "" || /\s$/.test(base) ? "" : " "
  return transcript.trim() === "" ? base : `${base}${separator}${transcript.trimStart()}`
}

export function ChatPrompt({ placeholder, onSend, attach, disabled = false }: Props) {
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  // Texte présent au démarrage de la dictée ; `null` tant qu'aucune dictée n'écrit dans le champ
  const dictationBase = useRef<string | null>(null)
  const dictation = useDictation((transcript) => {
    if (dictationBase.current !== null) setText(withTranscript(dictationBase.current, transcript))
  })
  const listening = dictation.state === "listening"

  const message = text.trim()
  const canSend = !disabled && !sending && message !== ""

  const toggleDictation = () => {
    if (!listening) dictationBase.current = text
    dictation.toggle()
  }

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    // Une frappe pendant la dictée reprend la main : la voix réécrirait sinon par-dessus
    if (listening) dictation.toggle()
    dictationBase.current = null
    setText(event.target.value)
  }

  const send = async () => {
    if (!canSend) return
    dictationBase.current = null
    if (listening) dictation.toggle()
    setSending(true)
    try {
      if (await onSend(message)) setText("")
    } finally {
      setSending(false)
    }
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
      aria-label={listening ? "Arrêter la dictée" : "Dicter un message"}
      aria-pressed={listening}
      disabled={disabled || dictation.state === "unavailable"}
      onClick={toggleDictation}
    >
      <MicIcon />
    </InputGroupButton>
  )

  return (
    <InputGroup>
      <InputGroupTextarea
        aria-label={placeholder}
        placeholder={placeholder}
        value={text}
        disabled={disabled}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
      />
      <InputGroupAddon align="block-end">
        {attach ? (
          <InputGroupButton
            size="icon-sm"
            variant="outline"
            className={ROUND_BUTTON}
            aria-label="Joindre un fichier"
            disabled={disabled}
          >
            <PaperclipIcon />
          </InputGroupButton>
        ) : null}
        {dictation.state === "unavailable" ? (
          // Un bouton désactivé ne reçoit aucun événement : le wrapper focusable porte l'infobulle
          <FocusableTooltip label={DICTATION_UNAVAILABLE}>{dictationButton}</FocusableTooltip>
        ) : (
          dictationButton
        )}
        <InputGroupButton
          size="icon-sm"
          variant="default"
          className={cn(ROUND_BUTTON, "ml-auto")}
          aria-label="Envoyer"
          disabled={!canSend}
          onClick={() => void send()}
        >
          <ArrowUpIcon />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}
