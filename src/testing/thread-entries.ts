import type { ThreadEntry } from "@/lib/agent-jobs/thread"
import type { AttachmentRef, RunEvent, RunQuestion } from "@/lib/agent-os/run-events"

export const THREAD_AT = "2026-11-30T10:00:00.000Z"

export const entry = (runId: string, event: RunEvent): ThreadEntry => ({ runId, event })

export const status = (
  runId: string,
  value: Extract<RunEvent, { type: "status" }>["status"],
  failureReason: string | null = null,
  at = THREAD_AT,
) => entry(runId, { type: "status", status: value, failureReason, at })

export const text = (runId: string, value: string, startsMessage = false) =>
  entry(runId, { type: "text", text: value, startsMessage, at: THREAD_AT })

export const question = (runId: string, ...questions: RunQuestion[]) =>
  entry(runId, { type: "question", questions, at: THREAD_AT })

export const choice = (
  header: string,
  labels: readonly string[],
  text = "Écrire la fiche d'Acme ?\n- Entreprise Acme : secteur",
): RunQuestion => ({
  question: text,
  header,
  options: labels.map((label) => ({ label, description: "" })),
  multiSelect: false,
})

export const attachmentRef = (name: string): AttachmentRef => ({
  id: `attachment-${name}`,
  name,
  mediaType: "application/pdf",
  sizeBytes: 1024,
})

export const answer = (
  runId: string,
  answers: Extract<RunEvent, { type: "answer" }>["answers"],
  attachments: AttachmentRef[] = [],
) => entry(runId, { type: "answer", answers, attachments, at: THREAD_AT })

export const message = (runId: string, value: string, attachments: AttachmentRef[] = []) =>
  entry(runId, { type: "message", text: value, attachments })

export const decision = (runId: string, approvalId: string, value: "approve" | "deny") =>
  entry(runId, { type: "decision", approvalId, decision: value, at: THREAD_AT })

export const approval = (runId: string, approvalId: string) =>
  entry(runId, {
    type: "approval",
    approvalId,
    toolName: "WebFetch",
    arguments: "https://example.com/team",
    decisionReason: null,
    blockedPath: null,
    at: THREAD_AT,
  })

export const todo = (runId: string, ...tasks: Extract<RunEvent, { type: "todo" }>["tasks"]) =>
  entry(runId, { type: "todo", tasks, at: THREAD_AT })

export const task = (
  label: string,
  status: Extract<RunEvent, { type: "todo" }>["tasks"][number]["status"] = "pending",
  startedAt: string | null = null,
  finishedAt: string | null = null,
): Extract<RunEvent, { type: "todo" }>["tasks"][number] => ({
  label,
  status,
  startedAt,
  finishedAt,
})

export const tool = (
  runId: string,
  callId: string,
  phase: "started" | "finished",
  at = THREAD_AT,
  isError: boolean | null = null,
  fields: Partial<
    Pick<Extract<RunEvent, { type: "tool" }>, "name" | "target" | "label" | "agentId">
  > = {},
) =>
  entry(runId, {
    type: "tool",
    callId,
    name: "mcp__crm__crm_search",
    phase,
    isError,
    target: null,
    label: null,
    agentId: null,
    at,
    ...fields,
  })

export const agent = (
  runId: string,
  agentId: string,
  phase: "started" | "finished",
  at = THREAD_AT,
  isError: boolean | null = null,
) => entry(runId, { type: "agent", agentId, label: `Revue ${agentId}`, phase, isError, at })

export const image = (runId: string, attachmentId: string) =>
  entry(runId, { type: "image", attachmentId, caption: `Capture ${attachmentId}`, at: THREAD_AT })

/** Une question à choix du run `run-1` et sa réponse. */
export const WHICH = "Laquelle garder ?"
export const askWhich = question("run-1", choice("Capture", ["Première", "Seconde"], WHICH))
export const answerWhich = answer("run-1", { [WHICH]: { kind: "choice", labels: ["Première"] } })
