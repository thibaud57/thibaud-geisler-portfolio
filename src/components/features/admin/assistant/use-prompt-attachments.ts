"use client"

import { useEffect, useRef, useState } from "react"

import {
  attachmentUploadResponseSchema,
  checkAttachments,
  contentDispositionOf,
  type PromptAttachment,
} from "@/lib/assistant/attachments"

const UPLOAD_PATH = "/admin/api/attachments"
// Réseau coupé ou réponse illisible (session expirée, page d'erreur) : la route n'a pas pu dire pourquoi
const UPLOAD_FAILED_REASON = "Envoi impossible, réessayez"

type UploadOutcome = { readonly id: string } | { readonly reason: string }

// Abandon (pièce retirée), réseau coupé ou corps illisible : le refus ne s'affiche que si la pièce est encore là.
// Toute autre erreur est un défaut du code : elle remonte.
const isUploadFailure = (err: unknown): boolean =>
  (err instanceof DOMException && err.name === "AbortError") ||
  err instanceof TypeError ||
  err instanceof SyntaxError

async function sendFile(file: File, signal: AbortSignal): Promise<UploadOutcome> {
  try {
    const response = await fetch(UPLOAD_PATH, {
      method: "POST",
      body: file,
      headers: { "Content-Disposition": contentDispositionOf(file.name) },
      signal,
    })
    const parsed = attachmentUploadResponseSchema.safeParse(await response.json())
    if (!parsed.success) return { reason: UPLOAD_FAILED_REASON }
    return parsed.data.ok ? { id: parsed.data.id } : { reason: parsed.data.reason }
  } catch (err) {
    if (!isUploadFailure(err)) throw err
    return { reason: UPLOAD_FAILED_REASON }
  }
}

// Une pièce retirée entre-temps n'a plus de rang à mettre à jour
const settledItems = (
  items: readonly PromptAttachment[],
  key: string,
  outcome: UploadOutcome,
): readonly PromptAttachment[] =>
  items.map((item): PromptAttachment => {
    if (item.key !== key) return item
    return "id" in outcome
      ? { ...item, state: "done", id: outcome.id }
      : { ...item, state: "error", reason: outcome.reason }
  })

interface SelectedFile {
  readonly key: string
  readonly name: string
  readonly size: number
}

// Une pièce en erreur ne compte pas : elle ne part pas avec le message
const attachedItems = (
  items: readonly PromptAttachment[],
  selected: readonly SelectedFile[],
): readonly PromptAttachment[] => {
  const kept = items.filter((item) => item.state !== "error").length
  const added = checkAttachments(selected, kept).map(
    ({ file: { key, name, size }, check }): PromptAttachment =>
      check.ok
        ? { key, name, size, state: "uploading" }
        : { key, name, size, state: "error", reason: check.reason },
  )
  return [...items, ...added]
}

/**
 * Pièces de la saisie de l'assistant : contrôlées avant tout envoi, puis déposées chez agent-os par la route admin.
 * Retirée en cours d'envoi, une pièce abandonne sa requête ; déjà déposée, elle reste orpheline chez agent-os, qui la purge.
 */
export function usePromptAttachments() {
  const [items, setItems] = useState<readonly PromptAttachment[]>([])
  const uploads = useRef(new Map<string, AbortController>())
  // Fichiers choisis dont le contrôle n'est pas encore rendu : seul le rendu dit lesquels partent
  const selectedFiles = useRef(new Map<string, File>())

  // Fenêtre fermée : les dépôts en cours n'ont plus de saisie où finir
  useEffect(() => {
    const pending = uploads.current
    return () => {
      for (const controller of pending.values()) controller.abort()
    }
  }, [])

  // Le compte se lit dans l'état courant : deux sélections rapprochées partageraient sinon le même rendu et
  // dépasseraient ensemble le plafond. L'envoi part donc ici, une fois le contrôle rendu.
  useEffect(() => {
    for (const item of items) {
      const file = selectedFiles.current.get(item.key)
      if (file === undefined) continue
      selectedFiles.current.delete(item.key)
      if (item.state !== "uploading") continue

      const controller = new AbortController()
      uploads.current.set(item.key, controller)
      void sendFile(file, controller.signal).then((outcome) => {
        uploads.current.delete(item.key)
        setItems((current) => settledItems(current, item.key, outcome))
      })
    }
  }, [items])

  const onAttach = (files: readonly File[]) => {
    const selected = files.map((file) => ({ key: crypto.randomUUID(), file }))
    for (const { key, file } of selected) selectedFiles.current.set(key, file)
    setItems((current) =>
      attachedItems(
        current,
        selected.map(({ key, file }) => ({ key, name: file.name, size: file.size })),
      ),
    )
  }

  const onRemove = (key: string) => {
    selectedFiles.current.delete(key)
    uploads.current.get(key)?.abort()
    setItems((current) => current.filter((item) => item.key !== key))
  }

  // Message parti : ses pièces et les refus quittent la saisie, une pièce jointe pendant l'envoi y reste
  const clearSent = (keys: ReadonlySet<string>) => {
    setItems((current) => current.filter((item) => !keys.has(item.key) && item.state !== "error"))
  }

  // agent-os ne dit pas laquelle n'est plus disponible : toutes les pièces du message sont à rejoindre
  const dropSent = (keys: ReadonlySet<string>) => {
    setItems((current) => current.filter((item) => !keys.has(item.key)))
  }

  return { items, onAttach, onRemove, clearSent, dropSent }
}
