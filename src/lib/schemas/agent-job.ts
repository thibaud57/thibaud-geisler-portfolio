import { z } from "zod"

import { zAnswerIn, zDecision, zIdempotencyKeyIn } from "@/generated/agent-os/zod.gen"
import { PAGE_SIZE_OPTIONS } from "@/lib/admin/pagination"
import { ATTACHMENT_LIMITS } from "@/lib/assistant/attachments"
import { runIdSchema } from "@/lib/agent-os/run-events"
import { isFridayIso } from "@/lib/crm/weekly-reviews"
import {
  companyIdSchema,
  opportunityIdSchema,
  personIdSchema,
  sourcingCandidateIdSchema,
} from "@/lib/ids"
import { MISSION_DAILY_JOBS } from "@/lib/agent-jobs/jobs"
import { isMondayIso } from "@/lib/missions/cra-weeks"
import { isSingleLine } from "@/lib/schemas/fields"
import { codePointLength } from "@/lib/text"

export const FOLLOW_UP_MAX_LENGTH = 1500

export const FOLLOW_UP_EMPTY_MESSAGE = "Le message est vide"
export const FOLLOW_UP_TOO_LONG_MESSAGE = `Message trop long (${String(FOLLOW_UP_MAX_LENGTH)} caractères au plus)`
export const FOLLOW_UP_CONTROL_MESSAGE =
  "Caractères de contrôle non autorisés (seul le retour à la ligne est accepté)"

const COMPANY_JOBS = ["ENRICH_COMPANY", "PREFILL_LEGAL_ENTITY"] as const

export type CompanyJob = (typeof COMPANY_JOBS)[number]

export const launchSchema = z.object({
  job: z.enum(COMPANY_JOBS),
  companyId: companyIdSchema,
  idempotencyKey: zIdempotencyKeyIn,
})
export const launchLeadSchema = z.object({
  personId: personIdSchema,
  idempotencyKey: zIdempotencyKeyIn,
})
export const idempotencyKeySchema = zIdempotencyKeyIn

export const REVIEW_DATE_INVALID_MESSAGE = "Date de revue invalide"

// `abort` : sans lui, `isFridayIso` lirait aussi un jour mal formé, que `isoDayToDate` refuse en levant.
export const reviewFridaySchema = z.iso
  .date({ error: REVIEW_DATE_INVALID_MESSAGE, abort: true })
  .refine(isFridayIso, { error: REVIEW_DATE_INVALID_MESSAGE })

// Le client peut forger l'entrée : seul ce schéma décide des jobs de page et de leurs champs.
export const pageJobSchema = z.discriminatedUnion("job", [
  z.object({ job: z.literal("SOURCE_LEADS") }),
  z.object({ job: z.literal("DAILY_REVIEW") }),
  z.object({ job: z.literal("WEEKLY_REVIEW"), friday: reviewFridaySchema }),
])

export const WEEK_DATE_INVALID_MESSAGE = "Date de semaine invalide"

// `abort` : sans lui, `isMondayIso` lirait aussi un jour mal formé, que `isoDayToDate` refuse en levant.
export const weekMondaySchema = z.iso
  .date({ error: WEEK_DATE_INVALID_MESSAGE, abort: true })
  .refine(isMondayIso, { error: WEEK_DATE_INVALID_MESSAGE })

// Le client peut forger l'entrée : seul ce schéma décide des jobs de mission et de leurs champs.
export const missionJobSchema = z.discriminatedUnion("job", [
  z.object({ job: z.enum(MISSION_DAILY_JOBS), opportunityId: opportunityIdSchema }),
  z.object({
    job: z.literal("MISSION_CRA"),
    opportunityId: opportunityIdSchema,
    day: weekMondaySchema,
  }),
])

const JOB_TEXT_MAX_LENGTH = 200

// Le texte part entre guillemets doubles dans la demande faite à l'agent : un guillemet ou un retour à la ligne
// en changerait le sens. Le texte n'est normalisé que par le `trim`.
const jobTextSchema = z
  .string()
  .trim()
  .min(1, "Indiquez l'entreprise")
  .refine(isSingleLine, { error: "Sur une seule ligne" })
  .refine((text) => !text.includes('"'), { error: "Sans guillemet double" })
  .refine((text) => codePointLength(text) <= JOB_TEXT_MAX_LENGTH, {
    error: `${String(JOB_TEXT_MAX_LENGTH)} caractères au plus`,
  })

export const addLeadSchema = z.object({
  name: z
    .string()
    .trim()
    .nullish()
    .transform((name) => (name === undefined || name === "" ? null : name))
    .pipe(jobTextSchema.nullable()),
  company: jobTextSchema,
})

export type AddLeadInput = z.infer<typeof addLeadSchema>

// Une page de la vue au plus : un lot plus long ne vient pas de l'écran. Un doublon forgé ne lance pas deux fois le même ajout.
export const CANDIDATE_IDS_MAX = Math.max(...PAGE_SIZE_OPTIONS)

// La sélection vient du client : chaque identifiant est un uuid, sinon la demande entière est refusée.
export const candidateIdsSchema = z
  .array(z.uuid())
  .max(CANDIDATE_IDS_MAX)
  .transform((ids) => [...new Set(ids)])
  .pipe(z.array(sourcingCandidateIdSchema))

export const attachmentIdsSchema = z
  .array(z.uuid())
  .max(ATTACHMENT_LIMITS.maxCount)
  // agent-os attend des pièces distinctes, sa copie du contrat ne le dit pas (`uniqueItems` absent)
  .refine((ids) => new Set(ids).size === ids.length)
  .default([])

// 255 : plafond d'un nom de fichier sur les systèmes courants.
export const attachmentNameSchema = z.string().min(1).max(255)

export const answerSchema = z
  .object({
    runId: runIdSchema,
    answers: zAnswerIn.shape.answers,
    attachments: attachmentIdsSchema,
  })
  // agent-os refuse (422) des pièces qu'aucune réponse tapée n'accompagne
  .superRefine(({ answers, attachments }, ctx) => {
    if (attachments.length > 0 && !Object.values(answers).some(({ kind }) => kind === "text")) {
      ctx.addIssue({ code: "custom", path: ["attachments"] })
    }
  })
export const decideSchema = z.object({
  runId: runIdSchema,
  approvalId: z.string().min(1),
  decision: zDecision,
})
export const runSchema = z.object({ runId: runIdSchema })
export const followUpSchema = z.object({
  runId: runIdSchema,
  idempotencyKey: zIdempotencyKeyIn,
  attachments: attachmentIdsSchema,
})
/** L'enveloppe d'une suite, sans le run : l'action le lit de ce qu'elle suit. */
export const followUpEnvelopeSchema = followUpSchema.omit({ runId: true })

// Règle `is_valid_instructions` d'agent-os : 1 à 1500 caractères (points de code), aucun caractère de contrôle
// hors saut de ligne. Le parse se fait ici pour ne pas appeler le service avec un message qu'il refuserait,
// et chaque refus dit ce qu'il faut corriger. Le texte n'est normalisé que par le `trim`.
export const followUpMessageSchema = z
  .string()
  .trim()
  .min(1, FOLLOW_UP_EMPTY_MESSAGE)
  .refine((message) => codePointLength(message) <= FOLLOW_UP_MAX_LENGTH, {
    error: FOLLOW_UP_TOO_LONG_MESSAGE,
  })
  .refine((message) => !/\p{Cc}/u.test(message.replaceAll("\n", "")), {
    error: FOLLOW_UP_CONTROL_MESSAGE,
  })
