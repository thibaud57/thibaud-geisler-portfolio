import type { Thread } from "./thread"

export const WORKING_SILENCE_MS = 1_000

export type ThreadActivity = "writing" | "working" | null

// Un sous-agent ne compte pas : il reste « en cours » des heures sans rien montrer d'autre
const hasRunningStep = (items: Thread["items"]): boolean =>
  items.some(
    (item) =>
      item.kind === "steps" &&
      item.steps.some((step) => step.kind === "tool" && step.state === "running"),
  )

/** `writing` : un message arrive ; `working` : le run avance sans rien montrer, l'indicateur le dit. */
export function threadActivityOf(
  thread: Pick<Thread, "items" | "status" | "pending">,
  lastTextAt: number | null,
  now: number,
): ThreadActivity {
  if (thread.status !== "running") return null
  if (lastTextAt !== null && now - lastTextAt < WORKING_SILENCE_MS) return "writing"
  return thread.pending.kind === "none" && !hasRunningStep(thread.items) ? "working" : null
}
