import type { FailureReason, RunStatus } from "@/generated/agent-os"
import { formatShortDateTime } from "@/lib/date-time"
import { capitalize } from "@/lib/text"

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
    // Les textes d'agent-os, pour que l'admin et Telegram disent la même chose.
    session_error: "erreur de la session Claude",
    settings_refused: "configuration refusée",
    no_outcome: "session terminée sans résultat",
    internal_error: "erreur interne d'agent-os",
    github_unavailable: "GitHub injoignable",
    repo_not_piloted: "dépôt non piloté",
    workspace_error: "préparation du dossier de travail en échec",
    push_failed: "push de la branche refusé",
    spec_unreadable: "spec du sub-project introuvable ou illisible",
    pr_failed: "ouverture de la PR refusée",
    finalize_incomplete: "clôture inachevée",
    correction_incomplete: "correction inachevée",
    implementation_incomplete: "ticket inachevé",
    specs_incomplete: "specs inachevées",
    document_incomplete: "document inachevé",
    quick_spec_incomplete: "spec rapide inachevée",
    scanner_failed: "scanner d'audit en échec",
    findings_unreadable: "findings d'audit illisibles",
    transcript_lost: "transcript perdu",
  } satisfies Record<FailureReason, string>),
)

/** `reason` vient d'agent-os en chaîne libre : toute raison hors table reste lisible. */
export const failureText = (reason: string | null, resetsAt: Date | null): string => {
  const text = (reason === null ? undefined : FAILURE_TEXTS.get(reason)) ?? GENERIC_FAILURE_TEXT

  return reason === "quota_exhausted" && resetsAt !== null
    ? `${text}, reprise possible le ${formatShortDateTime(resetsAt)}`
    : text
}

/** La raison seule, sans « Échec · » devant elle : elle ouvre alors la phrase. */
export const standaloneFailureText = (reason: string | null, resetsAt: Date | null): string =>
  capitalize(failureText(reason, resetsAt))

export const failedRunText = (reason: string | null, resetsAt: Date | null): string =>
  `${RUN_STATUS_LABELS.failed} · ${failureText(reason, resetsAt)}`
