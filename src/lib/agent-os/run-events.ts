import * as z from "zod"

import type { RunStatus } from "@/generated/agent-os"
import {
  zAnswerItemOut,
  zDecision,
  zEntityAction,
  zRunStatus,
  zToolPhase,
} from "@/generated/agent-os/zod.gen"
import { assertNever } from "@/lib/assert-never"
// Import de type seul : `events.ts` est `server-only`, ce module est aussi importé par le navigateur.
import type { AgentOsEvent } from "@/server/agent-os/events"

export const runIdSchema = z.uuid()

const runQuestionSchema = z.object({
  question: z.string(),
  header: z.string(),
  options: z.array(z.object({ label: z.string(), description: z.string() })),
  multiSelect: z.boolean(),
})

/** Format d'événement du portfolio : celui que le relais admin sert au navigateur. */
export const runEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("status"),
    status: zRunStatus,
    // Une string, comme côté agent-os : la raison d'échec s'élargit par PR chez eux
    failureReason: z.string().nullable(),
    at: z.string(),
  }),
  z.object({ type: z.literal("text"), text: z.string(), at: z.string() }),
  z.object({ type: z.literal("question"), questions: z.array(runQuestionSchema), at: z.string() }),
  z.object({
    type: z.literal("approval"),
    approvalId: z.string(),
    toolName: z.string(),
    arguments: z.string(),
    decisionReason: z.string().nullable(),
    blockedPath: z.string().nullable(),
    at: z.string(),
  }),
  // Clé : texte exact de la question. Aucun champ de provenance : une réponse donnée sur Telegram est identique.
  z.object({
    type: z.literal("answer"),
    answers: z.record(z.string(), zAnswerItemOut),
    at: z.string(),
  }),
  z.object({
    type: z.literal("decision"),
    approvalId: z.string(),
    decision: zDecision,
    at: z.string(),
  }),
  z.object({
    type: z.literal("tool"),
    callId: z.string(),
    name: z.string(),
    phase: zToolPhase,
    isError: z.boolean().nullable(),
    at: z.string(),
  }),
  z.object({
    type: z.literal("entity"),
    entity: z.string(),
    id: z.string(),
    action: zEntityAction,
    at: z.string(),
  }),
  z.object({ type: z.literal("end") }),
])

export type RunEvent = z.infer<typeof runEventSchema>

export type RunQuestion = Extract<RunEvent, { type: "question" }>["questions"][number]

/** `null` pour un `finding` : le portfolio ne les relaie pas. */
export function toRunEvent(event: AgentOsEvent): RunEvent | null {
  switch (event.kind) {
    case "status":
      return {
        type: "status",
        status: event.status,
        failureReason: event.failure_reason,
        at: event.at,
      }
    case "text":
      return { type: "text", text: event.text, at: event.at }
    case "question":
      return {
        type: "question",
        questions: event.questions.map(({ multi_select, ...question }) => ({
          ...question,
          multiSelect: multi_select,
        })),
        at: event.at,
      }
    case "approval":
      return {
        type: "approval",
        approvalId: event.approval_id,
        toolName: event.tool_name,
        arguments: event.arguments,
        decisionReason: event.decision_reason,
        blockedPath: event.blocked_path,
        at: event.at,
      }
    case "answer":
      return { type: "answer", answers: event.answers, at: event.at }
    case "decision":
      return {
        type: "decision",
        approvalId: event.approval_id,
        decision: event.decision,
        at: event.at,
      }
    case "tool":
      return {
        type: "tool",
        callId: event.tool_call_id,
        name: event.name,
        phase: event.phase,
        isError: event.is_error,
        at: event.at,
      }
    case "entity":
      return {
        type: "entity",
        entity: event.entity,
        id: event.id,
        action: event.action,
        at: event.at,
      }
    case "finding":
      return null
    default:
      return assertNever(event)
  }
}

const ACTIVE_RUN_STATUSES: ReadonlySet<RunStatus> = new Set(["queued", "running", "waiting"])

export const isActiveRunStatus = (status: RunStatus): boolean => ACTIVE_RUN_STATUSES.has(status)

export const isFailedRunStatus = (status: RunStatus): boolean =>
  status === "failed" || status === "interrupted"
