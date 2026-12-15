import type { WorkstreamStatus } from "@/generated/prisma/client"
import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"
import { MAX_FILE_MEBIBYTES } from "@/lib/file-limits"
import { FILE_TYPE_MISMATCH_MESSAGE } from "@/lib/file-types"
import { compareWorkstreams, type taskProgress } from "@/lib/missions/workstreams"
import { safeExternalUrl } from "@/lib/url"

export const WORKSTREAM_BOARD_ORDER: readonly WorkstreamStatus[] = [
  "BACKLOG",
  "EN_COURS",
  "FAIT",
  "EN_PAUSE",
  "ABANDONNE",
]

type BoardRowLike = Parameters<typeof compareWorkstreams>[0] & { status: WorkstreamStatus }

export function boardColumns<T extends BoardRowLike>(
  rows: readonly T[],
): { status: WorkstreamStatus; rows: T[] }[] {
  return WORKSTREAM_BOARD_ORDER.map((status) => ({
    status,
    rows: rows.filter((row) => row.status === status).toSorted(compareWorkstreams),
  }))
}

export type DeliverableLocation =
  | { kind: "file"; fileName: string; size: number }
  | { kind: "url"; url: string; host: string }
  | { kind: "reference"; reference: string }
  | { kind: "none" }

// Le fichier prime sur le lien, le lien sur la référence : un livrable n'en affiche qu'un.
export function deliverableLocation(d: {
  fileName: string | null
  size: number | null
  url: string | null
  reference: string | null
}): DeliverableLocation {
  if (d.fileName !== null && d.size !== null) {
    return { kind: "file", fileName: d.fileName, size: d.size }
  }
  if (d.url !== null) {
    const url = safeExternalUrl(d.url)
    return url === null ? { kind: "none" } : { kind: "url", url, host: new URL(url).host }
  }
  if (d.reference !== null) return { kind: "reference", reference: d.reference }
  return { kind: "none" }
}

export function deliverableUploadMessage(refusal: { status: number; code: string | null }): string {
  if (refusal.status === 401) return "Session expirée : reconnectez-vous."
  if (refusal.status === 404) return "Ce livrable n'existe plus."
  if (refusal.status === 400 && refusal.code === "file_too_large") {
    return `Fichier trop lourd : ${MAX_FILE_MEBIBYTES} Mo au plus.`
  }
  if (refusal.status === 400 && refusal.code === "file_type_not_allowed") {
    return "Format refusé : PDF, Office, CSV, texte ou image."
  }
  if (refusal.status === 400 && refusal.code === "file_type_mismatch") {
    return FILE_TYPE_MISMATCH_MESSAGE
  }
  return GENERIC_ERROR_TOAST
}

type TaskProgress = ReturnType<typeof taskProgress>

export const taskProgressLabel = ({ done, total }: TaskProgress): string => `${done} sur ${total}`

export const taskProgressRatio = ({ done, total }: TaskProgress): string => `${done}/${total}`

// Seul un passage à « Fait » signale les tâches restées ouvertes.
export function openTasksMessage(
  status: WorkstreamStatus,
  progress: TaskProgress,
): string | undefined {
  const open = status === "FAIT" ? progress.total - progress.done : 0
  if (open === 0) return undefined
  return open === 1 ? "1 tâche reste ouverte" : `${open} tâches restent ouvertes`
}
