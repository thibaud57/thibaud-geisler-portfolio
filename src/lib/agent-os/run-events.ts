import * as z from "zod"

import type { RunStatus } from "@/generated/agent-os"
import type { AttachmentRefOut, TodoTaskOut } from "@/generated/agent-os/types.gen"
import {
  zAnswerItemOut,
  zDecision,
  zEntityAction,
  zRunStatus,
  zTodoStatus,
  zToolPhase,
  zToolTargetOut,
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

const attachmentRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  mediaType: z.string(),
  sizeBytes: z.number(),
})

/** Pièce citée par un message ou une réponse : sa référence, jamais son contenu. */
export type AttachmentRef = z.infer<typeof attachmentRefSchema>

/** Cible d'un appel d'outil : une fiche de l'app ou un fichier du dossier de travail. */
export type StepTarget = z.infer<typeof zToolTargetOut>

/** Format d'événement du portfolio : celui que le relais admin sert au navigateur. */
export const runEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("status"),
    status: zRunStatus,
    // Une string, comme côté agent-os : la raison d'échec s'élargit par PR chez eux
    failureReason: z.string().nullable(),
    at: z.string(),
  }),
  z.object({
    type: z.literal("text"),
    text: z.string(),
    // Vrai sur le premier bloc d'un message : rien d'autre ne les sépare dans un run de dev
    startsMessage: z.boolean(),
    at: z.string(),
  }),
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
    attachments: z.array(attachmentRefSchema),
    at: z.string(),
  }),
  // Texte du propriétaire qui ouvre une suite ou une relance
  z.object({
    type: z.literal("message"),
    text: z.string(),
    attachments: z.array(attachmentRefSchema),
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
    target: zToolTargetOut.nullable(),
    label: z.string().nullable(),
    agentId: z.string().nullable(),
    at: z.string(),
  }),
  z.object({
    type: z.literal("entity"),
    entity: z.string(),
    id: z.string(),
    action: zEntityAction,
    at: z.string(),
  }),
  // La liste entière : elle remplace la précédente
  z.object({
    type: z.literal("todo"),
    tasks: z.array(
      z.object({
        label: z.string(),
        status: zTodoStatus,
        startedAt: z.string().nullable(),
        finishedAt: z.string().nullable(),
      }),
    ),
    at: z.string(),
  }),
  z.object({
    type: z.literal("agent"),
    agentId: z.string(),
    label: z.string(),
    phase: zToolPhase,
    isError: z.boolean().nullable(),
    at: z.string(),
  }),
  z.object({
    type: z.literal("image"),
    attachmentId: z.string(),
    caption: z.string(),
    at: z.string(),
  }),
  z.object({ type: z.literal("end") }),
])

export type RunEvent = z.infer<typeof runEventSchema>

export type RunQuestion = Extract<RunEvent, { type: "question" }>["questions"][number]

/** Une tâche d'agent-os, portée par un événement `todo` comme par l'état d'un run. */
export const toListedTask = ({ started_at, finished_at, ...task }: TodoTaskOut) => ({
  ...task,
  startedAt: started_at,
  finishedAt: finished_at,
})

const toAttachmentRef = ({
  id,
  name,
  media_type,
  size_bytes,
}: AttachmentRefOut): AttachmentRef => ({
  id,
  name,
  mediaType: media_type,
  sizeBytes: size_bytes,
})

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
      return { type: "text", text: event.text, startsMessage: event.starts_message, at: event.at }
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
      return {
        type: "answer",
        answers: event.answers,
        attachments: event.attachments.map(toAttachmentRef),
        at: event.at,
      }
    case "message":
      return {
        type: "message",
        text: event.text,
        attachments: event.attachments.map(toAttachmentRef),
      }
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
        target: event.target,
        label: event.label,
        agentId: event.agent_id,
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
    case "todo":
      return { type: "todo", tasks: event.tasks.map(toListedTask), at: event.at }
    case "agent":
      return {
        type: "agent",
        agentId: event.agent_id,
        label: event.label,
        phase: event.phase,
        isError: event.is_error,
        at: event.at,
      }
    case "image":
      return {
        type: "image",
        attachmentId: event.attachment_id,
        caption: event.caption,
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
