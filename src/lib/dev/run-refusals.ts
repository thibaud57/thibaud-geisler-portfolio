import type { ErrorCode } from "@/generated/agent-os/types.gen"
import type { CardBlockReason, CardWorker } from "@/lib/dev/card-runs"

export const DEV_CARD_NO_REPO_MESSAGE = "Ce projet n'a pas de dépôt."
const DEV_CARD_SPEC_NOT_MERGED_MESSAGE = "Spec pas encore mergée."
export const DEV_NO_REPO_PROJECT_MESSAGE = "Aucun projet avec un dépôt. Renseignez-en un d'abord."
export const DEV_CARD_CHANGED_MESSAGE = "Cette carte a changé : rechargez la page"
export const DEV_RUN_CHANGED_MESSAGE = "Le run a changé : rechargez la page"
export const DEV_SPEC_SESSION_CHANGED_MESSAGE = "La session a changé : rechargez la page"

// `state_changed` aussi : le texte des jobs annonce un fil qu'une carte n'a pas.
const REFUSAL_MESSAGES: Readonly<Partial<Record<ErrorCode | "unknown", string>>> = {
  card_busy: "Un run est déjà en cours sur cette carte",
  branch_busy: "Un run travaille déjà sur cette feature",
  repo_not_piloted: "Ce dépôt n'est pas piloté : archivé, ou retiré de la GitHub App",
  pull_request_open: "Une pull request est déjà ouverte sur cette branche",
  branch_exists: "La branche de correction existe déjà : renommez la carte ou supprimez la branche",
  github_unavailable: "GitHub ne répond pas, réessayez plus tard",
  not_retryable: DEV_RUN_CHANGED_MESSAGE,
  not_abandonable: DEV_RUN_CHANGED_MESSAGE,
  state_changed: DEV_RUN_CHANGED_MESSAGE,
}

/** `null` : le refus n'a rien de propre à une carte, `classifyJobError` le traite. */
export const devRunRefusalMessage = (code: ErrorCode | "unknown"): string | null =>
  REFUSAL_MESSAGES[code] ?? null

const BLOCKED_MESSAGES: Readonly<Record<CardBlockReason, string>> = {
  no_repo: DEV_CARD_NO_REPO_MESSAGE,
  spec_not_merged: DEV_CARD_SPEC_NOT_MERGED_MESSAGE,
}

/** Pourquoi une carte bloquée ne lance rien, à l'écran comme au refus d'un lancement. */
export const devCardBlockedMessage = (reason: CardBlockReason): string => BLOCKED_MESSAGES[reason]

const BUSY_MESSAGES: Readonly<Record<CardWorker, string>> = {
  run: "Un run travaille déjà sur cette carte",
  session: "Une session travaille déjà sur cette carte",
}

/** Le refus de démarrer sur une carte, d'après ce qui y travaille. */
export const devCardBusyMessage = (by: CardWorker): string => BUSY_MESSAGES[by]
