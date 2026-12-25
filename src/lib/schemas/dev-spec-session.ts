import { z } from "zod"

import { zFeatureSection } from "@/generated/agent-os/zod.gen"
import { DevDocument } from "@/generated/prisma/browser"
import { devSlugOf } from "@/lib/dev/slug"
import { featureSlugOf, instructionsLengthOf, normaliseInstructions } from "@/lib/dev/spec-sessions"
import { devCardIdSchema, devProjectIdField } from "@/lib/ids"
import { ATTACHMENT_LIMITS } from "@/lib/assistant/attachments"
import {
  attachmentIdsSchema,
  attachmentNameSchema,
  FOLLOW_UP_MAX_LENGTH,
} from "@/lib/schemas/agent-job"
import { isValidWebsiteUrl } from "@/lib/schemas/company"
import { devCardTitleOf } from "@/lib/schemas/dev-card"
import { isSingleLine, optionalId } from "@/lib/schemas/fields"
import { codePointLength } from "@/lib/text"

// Borne d'agent-os, en points de code.
const FEATURE_MAX_LENGTH = 200

export const INSTRUCTIONS_TOO_LONG_MESSAGE = `Raccourcissez : la consigne et les adresses tiennent en ${String(FOLLOW_UP_MAX_LENGTH)} caractères au plus`

const cleanedText = z.string().overwrite(normaliseInstructions).trim()

// Une adresse part dans la consigne : un caractère invisible ferait refuser la session entière.
export const specSessionUrlSchema = z
  .string()
  .trim()
  .refine((url) => isValidWebsiteUrl(url) && normaliseInstructions(url) === url, {
    error: "Adresse attendue, par exemple https://docs.example.com",
  })

const commonShape = {
  projectId: devProjectIdField("Choisissez un projet"),
  feature: cleanedText
    .min(1, "Indiquez la feature")
    .refine(isSingleLine, { error: "La feature tient sur une ligne" })
    .refine((feature) => codePointLength(feature) <= FEATURE_MAX_LENGTH, {
      error: `La feature tient en ${String(FEATURE_MAX_LENGTH)} caractères au plus`,
    }),
  newFeature: z.stringbool(),
  attachmentIds: attachmentIdsSchema,
  // Gardés pour la page de la session : agent-os ne rend que les identifiants des pièces.
  attachmentNames: z.array(attachmentNameSchema).max(ATTACHMENT_LIMITS.maxCount).default([]),
  urls: z.array(specSessionUrlSchema).default([]),
  // Tapée sans être ajoutée, elle serait perdue au lancement.
  urlDraft: z
    .string()
    .trim()
    .max(0, { error: "Cliquez sur « Ajouter » ou videz le champ" })
    .optional(),
  cardId: optionalId(devCardIdSchema).default(null),
}

const titleField = devCardTitleOf(cleanedText)
  .refine(isSingleLine, { error: "Le titre tient sur une ligne" })
  // Il nomme la branche.
  .refine((title) => devSlugOf(title) !== "", {
    error: "Le titre doit contenir une lettre ou un chiffre",
  })

export const specSessionInputSchema = z
  .discriminatedUnion("type", [
    z.object({
      type: z.literal("DOCUMENT"),
      ...commonShape,
      document: z.enum(DevDocument, { error: "Choisissez un document" }),
      instructions: cleanedText.default(""),
    }),
    z.object({
      type: z.literal("DECOUPAGE"),
      ...commonShape,
      instructions: cleanedText.default(""),
    }),
    z.object({
      type: z.literal("SPEC_RAPIDE"),
      ...commonShape,
      title: titleField,
      instructions: cleanedText.min(1, "La consigne est requise"),
    }),
  ])
  .superRefine(({ newFeature, feature, instructions, urls }, ctx) => {
    if (newFeature && featureSlugOf(feature) === "") {
      ctx.addIssue({
        code: "custom",
        path: ["feature"],
        message: "Le nom doit garder une lettre ou un chiffre hors numéro et parenthèses",
      })
    }
    if (instructionsLengthOf(instructions, urls) > FOLLOW_UP_MAX_LENGTH) {
      ctx.addIssue({
        code: "custom",
        path: ["instructions"],
        message: INSTRUCTIONS_TOO_LONG_MESSAGE,
      })
    }
  })

export type SpecSessionInput = z.infer<typeof specSessionInputSchema>

const projectFeatureSchema = z.object({
  title: z.string(),
  section: zFeatureSection,
  hasCards: z.boolean(),
})

export type DevProjectFeature = z.infer<typeof projectFeatureSchema>

/** Réponse de `GET /admin/api/dev/projects/[id]/features`, relue par le navigateur. */
export const devProjectFeaturesResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), features: z.array(projectFeatureSchema) }),
  z.object({ ok: z.literal(false), reason: z.enum(["no_brainstorm", "unavailable"]) }),
])

export type DevProjectFeaturesResponse = z.infer<typeof devProjectFeaturesResponseSchema>
