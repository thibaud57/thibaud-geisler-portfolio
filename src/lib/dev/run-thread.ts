import {
  NO_INPUT,
  pendingIndexOf,
  reduceThread,
  type Thread,
  type ThreadEntry,
  type ThreadItem,
  type ThreadStatusTexts,
} from "@/lib/agent-jobs/thread"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"

/** Route de l'admin qui relaie une image montrée par la session d'un run. */
export const runImagePath = (runId: string, attachmentId: string): string =>
  `/admin/api/runs/${runId}/attachments/${attachmentId}`

// Le départ est le premier passage en `running` : une relance ou une reprise après question ne le déplace pas.
const runTimesOf = (entries: readonly ThreadEntry[], status: Thread["status"]) => {
  const statuses = entries.flatMap(({ event }) => (event.type === "status" ? [event] : []))
  const ended = status !== null && !isActiveRunStatus(status)

  return {
    startedAt: statuses.find((event) => event.status === "running")?.at ?? null,
    endedAt: ended ? (statuses.at(-1)?.at ?? null) : null,
  }
}

/** Fil d'un run de dev : où en est la session, sans son historique ni le run qu'elle retouche. */
export function reduceDevThread(
  chain: readonly ThreadEntry[],
  { quotaResetsAt, statusTexts }: { quotaResetsAt: Date | null; statusTexts: ThreadStatusTexts },
): Thread {
  const runId = chain.at(-1)?.runId
  const entries = chain.filter((entry) => entry.runId === runId)
  const thread = reduceThread(entries, { quotaResetsAt, dev: { statusTexts } })
  const { items, tasks, status, pending } = thread

  // En file, rien ne tourne : sous-agents, message et images de la tentative close se taisent, la liste reste
  const session = status === "queued" ? [] : items
  const agents = status === "queued" ? [] : thread.agents
  const message = session.findLast((item) => item.kind === "text" && item.markdown.trim() !== "")
  const prompt = items[pendingIndexOf(items, pending)]
  const statusLine = items.findLast((item) => item.kind === "status" && item.status === status)

  const shown: readonly (ThreadItem | undefined)[] = [
    tasks.length > 0 ? { kind: "tasks", tasks, ...runTimesOf(entries, status) } : undefined,
    agents.length > 0 ? { kind: "agents", agents } : undefined,
    message,
    ...session.filter((item) => item.kind === "image"),
    prompt,
    items.find((item) => item.kind === "telegram"),
    statusLine,
  ]

  return {
    ...thread,
    items: shown.filter((item) => item !== undefined),
    // Un run de dev terminé ne prend pas de suite
    pending: pending.kind === "follow-up" ? NO_INPUT : pending,
  }
}
