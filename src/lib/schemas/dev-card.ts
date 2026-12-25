import { z } from "zod"

import { DevCardPriority, DevCardStatus, DevCardType } from "@/generated/prisma/browser"
import { SUBPROJECT_REF_PATTERN } from "@/lib/dev/subproject-ref"
import { devProjectIdField } from "@/lib/ids"
import { optionalMultilineTextField, optionalTextField, toSingleLine } from "@/lib/schemas/fields"

// La longueur du titre d'un constat d'audit.
export const DEV_CARD_TITLE_MAX_LENGTH = 200

// Format de `corrections.py` d'agent-os.
export const SENTRY_ISSUE_PATTERN = /^[A-Z0-9][A-Z0-9_-]*-[A-Z0-9]+$/
export const SENTRY_ISSUE_MAX_LENGTH = 60

// Requis et borné : la spec rapide tient son titre de la même règle, sur son propre nettoyage.
export const devCardTitleOf = (text: z.ZodString) =>
  text
    .min(1, "Le titre est requis")
    .max(
      DEV_CARD_TITLE_MAX_LENGTH,
      `Le titre ne peut pas dépasser ${DEV_CARD_TITLE_MAX_LENGTH} caractères`,
    )

const titleField = devCardTitleOf(z.string().overwrite(toSingleLine))

const subprojectField = optionalTextField.pipe(
  z
    .string()
    .regex(SUBPROJECT_REF_PATTERN, "Référence attendue au format feature/01-sub-project")
    .nullable(),
)

const sentryIssueMessage = "Identifiant court attendu, par exemple ACME-WEB-16"

const sentryIssueField = optionalTextField.pipe(
  z
    .string()
    .max(SENTRY_ISSUE_MAX_LENGTH, sentryIssueMessage)
    .regex(SENTRY_ISSUE_PATTERN, sentryIssueMessage)
    .nullable(),
)

export const devCardInputSchema = z.object({
  projectId: devProjectIdField("Choisissez un projet"),
  title: titleField,
  type: z.enum(DevCardType, { error: "Type inconnu" }),
  priority: z.enum(DevCardPriority, { error: "Priorité inconnue" }),
  status: z.enum(DevCardStatus, { error: "Statut inconnu" }),
  subproject: subprojectField,
  sentryIssue: sentryIssueField,
  // Sans la limite des notes courtes : un constat d'audit y entre en entier.
  notes: optionalMultilineTextField,
})

export const devCardStatusSchema = devCardInputSchema.pick({ status: true })

export type DevCardInput = z.infer<typeof devCardInputSchema>
