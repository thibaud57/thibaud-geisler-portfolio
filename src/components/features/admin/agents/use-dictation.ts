"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { MICROPHONE_UNAVAILABLE_TOAST } from "@/lib/assistant/transcription"

import { useRecordedDictation } from "./use-recorded-dictation"

// `SpeechRecognition.available`, `install` et `processLocally` sont expérimentaux : lib.dom ne
// les déclare pas, seuls les événements y sont typés.
// Spec : https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition (relevé le 2026-11-30)
type Availability = "unavailable" | "downloadable" | "downloading" | "available"

interface OnDeviceQuery {
  readonly langs: readonly string[]
  readonly processLocally: boolean
}

interface ListenerOptions {
  readonly signal: AbortSignal
}

interface DictationRecognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  processLocally: boolean
  start(): void
  stop(): void
  abort(): void
  addEventListener(
    type: "result",
    listener: (event: SpeechRecognitionEvent) => void,
    options: ListenerOptions,
  ): void
  addEventListener(
    type: "error",
    listener: (event: SpeechRecognitionErrorEvent) => void,
    options: ListenerOptions,
  ): void
  addEventListener(type: "end", listener: () => void, options: ListenerOptions): void
}

interface DictationConstructor {
  new (): DictationRecognition
  available?(query: OnDeviceQuery): Promise<Availability>
  install?(query: OnDeviceQuery): Promise<boolean>
}

declare global {
  interface Window {
    SpeechRecognition?: DictationConstructor
    webkitSpeechRecognition?: DictationConstructor
  }
}

export type DictationState = "unavailable" | "idle" | "listening" | "transcribing"

export interface Dictation {
  readonly state: DictationState
  readonly toggle: () => void
  /** Abandonne la dictée en cours sans écrire son texte. */
  readonly cancel: () => void
}

// `probing` : la sonde de la dictée sur l'appareil n'a pas encore répondu
type OnDeviceState = Exclude<DictationState, "transcribing"> | "probing"

const LANG = "fr-FR"
const QUERY: OnDeviceQuery = { langs: [LANG], processLocally: true }

interface OnDeviceSpeech {
  readonly create: () => DictationRecognition
  readonly available: () => Promise<Availability>
  readonly install: () => Promise<boolean>
}

// Sans `available`, le navigateur ne sait pas garantir `processLocally` : l'audio pourrait partir
// vers un serveur, donc la dictée reste indisponible.
function resolveOnDeviceSpeech(): OnDeviceSpeech | undefined {
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition
  if (!Recognition?.available || !Recognition.install) return undefined
  const available = Recognition.available.bind(Recognition)
  const install = Recognition.install.bind(Recognition)
  return {
    create: () => new Recognition(),
    available: () => available(QUERY),
    install: () => install(QUERY),
  }
}

// En mode continu, `results` garde toute la session : le texte provisoire est la concaténation.
const transcriptOf = (event: SpeechRecognitionEvent): string =>
  Array.from(event.results, (result) => result[0]?.transcript ?? "").join("")

interface Session {
  readonly recognition: DictationRecognition
  readonly listeners: AbortController
}

function useOnDeviceDictation(onText: (text: string) => void): {
  state: OnDeviceState
  toggle: () => void
  cancel: () => void
} {
  const [state, setState] = useState<OnDeviceState>("probing")
  const onTextRef = useRef(onText)
  const speechRef = useRef<OnDeviceSpeech | undefined>(undefined)
  const availabilityRef = useRef<Exclude<Availability, "unavailable">>("available")
  const sessionRef = useRef<Session | null>(null)
  const installingRef = useRef(false)

  useEffect(() => {
    onTextRef.current = onText
  })

  const closeSession = useCallback(() => {
    const session = sessionRef.current
    sessionRef.current = null
    session?.listeners.abort()
    session?.recognition.abort()
  }, [])

  useEffect(() => {
    const speech = resolveOnDeviceSpeech()
    let ignore = false
    // Une sonde qui échoue vaut « capacité indisponible » : le repli prend la main, rien à signaler.
    const probe = speech
      ? speech.available().catch((): Availability => "unavailable")
      : Promise.resolve<Availability>("unavailable")
    void probe.then((availability) => {
      if (ignore) return
      if (!speech || availability === "unavailable") {
        setState("unavailable")
        return
      }
      speechRef.current = speech
      availabilityRef.current = availability
      setState("idle")
    })
    return () => {
      ignore = true
      speechRef.current = undefined
      closeSession()
    }
  }, [closeSession])

  // Une erreur fatale a pu retirer la capacité pendant la session : le repli prend alors la main
  const settle = () => {
    closeSession()
    setState(speechRef.current ? "idle" : "unavailable")
  }

  const listen = (speech: OnDeviceSpeech) => {
    const recognition = speech.create()
    recognition.lang = LANG
    recognition.continuous = true
    recognition.interimResults = true
    recognition.processLocally = true

    const listeners = new AbortController()
    const options = { signal: listeners.signal }
    recognition.addEventListener(
      "result",
      (event) => {
        onTextRef.current(transcriptOf(event))
      },
      options,
    )
    recognition.addEventListener(
      "error",
      (event) => {
        // Les autres erreurs (silence, micro refusé) laissent le micro réutilisable
        if (event.error === "language-not-supported" || event.error === "service-not-allowed") {
          speechRef.current = undefined
        }
        if (event.error === "not-allowed") toast.error(MICROPHONE_UNAVAILABLE_TOAST)
      },
      options,
    )
    recognition.addEventListener("end", settle, options)

    recognition.start()
    sessionRef.current = { recognition, listeners }
    setState("listening")
  }

  const installThenListen = async (speech: OnDeviceSpeech) => {
    installingRef.current = true
    try {
      const installed = await speech.install()
      // Démonté pendant le téléchargement
      if (speechRef.current !== speech) return
      if (installed) {
        availabilityRef.current = "available"
        listen(speech)
      } else {
        speechRef.current = undefined
        setState("unavailable")
      }
    } finally {
      installingRef.current = false
    }
  }

  const toggle = () => {
    const session = sessionRef.current
    if (session) {
      // `end` suit une fois les derniers résultats livrés
      session.recognition.stop()
      return
    }
    // `start()` lève `InvalidStateError` sur une dictée déjà active : seul l'état `idle` démarre une session
    const speech = speechRef.current
    if (state !== "idle" || !speech || installingRef.current) return
    if (availabilityRef.current === "available") {
      listen(speech)
    } else {
      void installThenListen(speech)
    }
  }

  const cancel = () => {
    if (sessionRef.current) settle()
  }

  return { state, toggle, cancel }
}

/**
 * Dictée sur l'appareil quand le navigateur la garantit locale, sinon repli par enregistrement transcrit par
 * agent-os. Le repli attend la fin de la sonde : un clic plus tôt enregistrerait alors que l'appareil sait dicter.
 */
export function useDictation(onText: (text: string) => void): Dictation {
  const onDevice = useOnDeviceDictation(onText)
  const recorded = useRecordedDictation(onText, onDevice.state === "unavailable")
  // Pendant la sonde, le repli est inerte (`enabled` faux) : il tient lieu de micro indisponible
  if (onDevice.state === "probing" || onDevice.state === "unavailable") return recorded
  return { state: onDevice.state, toggle: onDevice.toggle, cancel: onDevice.cancel }
}
