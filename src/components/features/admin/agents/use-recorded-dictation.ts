"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { toast } from "sonner"

import { isBrowserFetchFailure } from "@/lib/assistant/fetch-failure"
import {
  MICROPHONE_UNAVAILABLE_TOAST,
  RECORDER_BITS_PER_SECOND,
  RECORDER_MIME_TYPE,
  TRANSCRIPTION_CONTENT_TYPE,
  TRANSCRIPTION_FAILURE_TOASTS,
  TRANSCRIPTION_LIMITS,
  TRANSCRIPTION_PATH,
  transcriptionResponseSchema,
  type TranscriptionResponse,
} from "@/lib/assistant/transcription"

import type { Dictation, DictationState } from "./use-dictation"

type Phase = Exclude<DictationState, "unavailable">

const FAILED: TranscriptionResponse = { ok: false, failure: "failed" }

// Store partagé par toutes les saisies de la page : un 503 coupe le repli partout jusqu'au rechargement, sans qu'une
// autre saisie fasse enregistrer pour rien. Mutation assumée d'un store externe, seule la réponse d'agent-os la pose.
const refusal = { refused: false, listeners: new Set<() => void>() }
const subscribeRefusal = (listener: () => void) => {
  refusal.listeners.add(listener)
  return () => {
    refusal.listeners.delete(listener)
  }
}
const isRefused = () => refusal.refused
const markRefused = () => {
  refusal.refused = true
  for (const listener of refusal.listeners) listener()
}

// Capacité fixe du navigateur, sans changement à écouter. `navigator.mediaDevices` n'existe qu'en contexte sécurisé.
const subscribeNever = () => () => undefined
const canRecord = (): boolean =>
  window.isSecureContext &&
  typeof MediaRecorder !== "undefined" &&
  MediaRecorder.isTypeSupported(RECORDER_MIME_TYPE)

const stopTracks = (stream: MediaStream): void => {
  for (const track of stream.getTracks()) track.stop()
}

async function openMicrophone(): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (err) {
    // Micro refusé, absent, occupé ou interdit par la `Permissions-Policy` de la page : il reste réutilisable
    if (err instanceof DOMException) return null
    throw err
  }
}

function startRecorder(stream: MediaStream): MediaRecorder | null {
  try {
    const recorder = new MediaRecorder(stream, {
      mimeType: RECORDER_MIME_TYPE,
      audioBitsPerSecond: RECORDER_BITS_PER_SECOND,
    })
    recorder.start()
    return recorder
  } catch (err) {
    // `NotSupportedError` ou `InvalidStateError` : la piste du micro s'est fermée entre-temps
    if (err instanceof DOMException) return null
    throw err
  }
}

async function requestTranscription(
  audio: Blob,
  signal: AbortSignal,
): Promise<TranscriptionResponse> {
  try {
    const response = await fetch(TRANSCRIPTION_PATH, {
      method: "POST",
      body: audio,
      headers: { "Content-Type": TRANSCRIPTION_CONTENT_TYPE },
      signal,
    })
    const parsed = transcriptionResponseSchema.safeParse(await response.json())
    return parsed.success ? parsed.data : FAILED
  } catch (err) {
    if (!isBrowserFetchFailure(err)) throw err
    return FAILED
  }
}

/**
 * Repli de la dictée : enregistre le message puis le fait transcrire par agent-os, sans texte provisoire.
 * L'audio quitte le poste, d'où `enabled` : seulement quand la dictée sur l'appareil est indisponible.
 */
export function useRecordedDictation(onText: (text: string) => void, enabled: boolean): Dictation {
  const supported = useSyncExternalStore(subscribeNever, canRecord, () => false)
  const [phase, setPhase] = useState<Phase>("idle")
  const refused = useSyncExternalStore(subscribeRefusal, isRefused, () => false)
  const onTextRef = useRef(onText)
  // Une dictée, du clic à la fin de sa transcription : l'abandon coupe l'enregistrement et la requête
  const controllerRef = useRef<AbortController | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)

  useEffect(() => {
    onTextRef.current = onText
  })

  const finish = (controller: AbortController) => {
    if (controllerRef.current !== controller) return
    controllerRef.current = null
    setPhase("idle")
  }

  const transcribe = async (audio: Blob, controller: AbortController) => {
    const outcome = await requestTranscription(audio, controller.signal)
    if (controller.signal.aborted) return
    finish(controller)
    if (outcome.ok) {
      onTextRef.current(outcome.text)
      return
    }
    if (outcome.failure === "unavailable") markRefused()
    toast.error(TRANSCRIPTION_FAILURE_TOASTS[outcome.failure])
  }

  const stopRecorder = () => {
    const recorder = recorderRef.current
    recorderRef.current = null
    recorder?.stop()
  }

  const record = async (controller: AbortController) => {
    const stream = await openMicrophone()
    const recorder = stream === null || controller.signal.aborted ? null : startRecorder(stream)
    if (stream === null || recorder === null) {
      if (stream !== null) stopTracks(stream)
      if (!controller.signal.aborted) toast.error(MICROPHONE_UNAVAILABLE_TOAST)
      finish(controller)
      return
    }

    // Accumulation imposée par l'API : un morceau par `dataavailable`, un seul sans `timeslice`
    const chunks: Blob[] = []
    const timer = window.setTimeout(stopRecorder, TRANSCRIPTION_LIMITS.maxSeconds * 1000)
    recorder.addEventListener("dataavailable", (event) => {
      chunks.push(event.data)
    })
    recorder.addEventListener("stop", () => {
      window.clearTimeout(timer)
      stopTracks(stream)
      if (recorderRef.current === recorder) recorderRef.current = null
      const audio = new Blob(chunks, { type: TRANSCRIPTION_CONTENT_TYPE })
      if (controller.signal.aborted || audio.size === 0) {
        finish(controller)
        return
      }
      setPhase("transcribing")
      void transcribe(audio, controller)
    })
    recorderRef.current = recorder
  }

  const cancel = () => {
    const controller = controllerRef.current
    if (controller === null) return
    controller.abort()
    controllerRef.current = null
    stopRecorder()
    setPhase("idle")
  }

  useEffect(
    () => () => {
      controllerRef.current?.abort()
      const recorder = recorderRef.current
      recorderRef.current = null
      recorder?.stop()
    },
    [],
  )

  const state = !enabled || !supported || refused ? "unavailable" : phase

  const toggle = () => {
    if (state === "unavailable") return
    if (recorderRef.current !== null) {
      // `stop` livre l'enregistrement puis lance sa transcription
      stopRecorder()
      return
    }
    // Autorisation du micro en attente ou transcription en cours
    if (controllerRef.current !== null) return
    const controller = new AbortController()
    controllerRef.current = controller
    setPhase("listening")
    // Une erreur imprévue remonte, sans laisser le micro bloqué en écoute
    void record(controller).catch((err: unknown) => {
      finish(controller)
      throw err
    })
  }

  return { state, toggle, cancel }
}
