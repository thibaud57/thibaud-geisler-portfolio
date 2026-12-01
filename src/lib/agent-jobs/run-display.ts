import type { RunStatus } from "@/generated/agent-os"
import { formatShortDateTime } from "@/lib/date-time"

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  queued: "En file",
  running: "En cours",
  waiting: "En attente",
  done: "Terminé",
  failed: "Échec",
  interrupted: "Interrompu",
}

const GENERIC_FAILURE_TEXT = "erreur de la session"

const FAILURE_TEXTS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    quota_exhausted: "quota atteint",
    authentication_lost: "session Claude déconnectée",
    worker_lost: "session perdue",
    screened: "contenu web refusé par le criblage",
    screening_unavailable: "criblage indisponible",
  } as const),
)

/** `reason` vient d'agent-os en chaîne libre : toute raison hors table reste lisible. */
export const failureText = (reason: string | null, resetsAt: Date | null): string => {
  const text = (reason === null ? undefined : FAILURE_TEXTS.get(reason)) ?? GENERIC_FAILURE_TEXT

  return reason === "quota_exhausted" && resetsAt !== null
    ? `${text}, reprise possible le ${formatShortDateTime(resetsAt)}`
    : text
}

/** Ligne d'un run en échec, préfixée de son statut. */
export const failedRunText = (reason: string | null, resetsAt: Date | null): string =>
  `${RUN_STATUS_LABELS.failed} · ${failureText(reason, resetsAt)}`
