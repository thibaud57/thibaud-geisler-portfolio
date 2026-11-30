import { z } from "zod"

import { zAnswerIn, zDecision, zIdempotencyKeyIn } from "@/generated/agent-os/zod.gen"
import { runIdSchema } from "@/lib/agent-os/run-events"
import { companyIdSchema } from "@/lib/ids"

export const FOLLOW_UP_MAX_LENGTH = 1500

export const FOLLOW_UP_EMPTY_MESSAGE = "Le message est vide"
export const FOLLOW_UP_TOO_LONG_MESSAGE = `Message trop long (${String(FOLLOW_UP_MAX_LENGTH)} caractères au plus)`
export const FOLLOW_UP_CONTROL_MESSAGE =
  "Caractères de contrôle non autorisés (seul le retour à la ligne est accepté)"

export const launchSchema = z.object({
  companyId: companyIdSchema,
  idempotencyKey: zIdempotencyKeyIn,
})
export const answerSchema = z.object({ runId: runIdSchema, answers: zAnswerIn.shape.answers })
export const decideSchema = z.object({
  runId: runIdSchema,
  approvalId: z.string().min(1),
  decision: zDecision,
})
export const runSchema = z.object({ runId: runIdSchema })
export const followUpSchema = z.object({ runId: runIdSchema, idempotencyKey: zIdempotencyKeyIn })

// Règle `is_valid_instructions` d'agent-os : 1 à 1500 caractères (points de code), aucun caractère de contrôle
// hors saut de ligne. Le parse se fait ici pour ne pas appeler le service avec un message qu'il refuserait,
// et chaque refus dit ce qu'il faut corriger. Le texte n'est normalisé que par le `trim`.
export const followUpMessageSchema = z
  .string()
  .trim()
  .min(1, FOLLOW_UP_EMPTY_MESSAGE)
  .refine((message) => Array.from(message).length <= FOLLOW_UP_MAX_LENGTH, {
    error: FOLLOW_UP_TOO_LONG_MESSAGE,
  })
  .refine((message) => !/\p{Cc}/u.test(message.replaceAll("\n", "")), {
    error: FOLLOW_UP_CONTROL_MESSAGE,
  })
