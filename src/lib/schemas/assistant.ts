import { z } from "zod"

import { zIdempotencyKeyIn } from "@/generated/agent-os/zod.gen"
import { isAdminPath } from "@/lib/admin/routes"
import { ATTACHMENT_LIMITS } from "@/lib/assistant/attachments"
import { PERIOD_ID_PATTERN } from "@/lib/comptabilite/period-ids"
import { ACCOUNTING_ENTITIES } from "@/lib/comptabilite/record-links"
import { FINANCE_ENTITIES } from "@/lib/finances/record-links"
import { assistantConversationIdSchema } from "@/lib/ids"
import { MISSION_ENTITIES } from "@/lib/missions/record-links"
import { attachmentNameSchema } from "@/lib/schemas/agent-job"

// Entités des domaines MCP que l'admin sait publier en fiche ouverte : une liste fermée, l'entité entre dans la ligne de contexte de l'agent.
export const ASSISTANT_ENTITIES = [
  "company",
  "lead",
  "contact",
  "opportunity",
  "engagement-journal",
  "engagement-note",
  "interview",
  "prospecting-action",
  "signal",
  "weekly-review",
  "sourcing-candidate",
  ...MISSION_ENTITIES,
  ...ACCOUNTING_ENTITIES,
  ...FINANCE_ENTITIES,
] as const

export type AssistantEntity = (typeof ASSISTANT_ENTITIES)[number]

export const ASSISTANT_MESSAGE_EMPTY_MESSAGE = "Le message est vide"

// Plafond propre au portfolio, agent-os n'en pose pas : il borne le message stocké, repris en titre de la
// conversation, très au-delà d'une demande tapée ou collée
const ASSISTANT_MESSAGE_MAX_LENGTH = 20_000
const ASSISTANT_MESSAGE_TOO_LONG_MESSAGE = `Le message dépasse ${ASSISTANT_MESSAGE_MAX_LENGTH.toLocaleString("fr-FR")} caractères`
const ASSISTANT_MESSAGE_NUL_MESSAGE = "Le message contient un caractère non pris en charge"

// Le chemin entre tel quel dans la ligne de contexte de l'agent : borné, sans espace ni caractère de contrôle.
const PAGE_PATHNAME_MAX_LENGTH = 200
const PAGE_PATHNAME_PATTERN = /^[\w\-./~%]+$/

export const assistantMessageSchema = z
  .object({
    conversationId: assistantConversationIdSchema.nullable(),
    // Refus en `custom` : la fenêtre en affiche le message, un autre refus reste une demande invalide
    text: z
      .string()
      .trim()
      .refine((text) => text.length <= ASSISTANT_MESSAGE_MAX_LENGTH, {
        error: ASSISTANT_MESSAGE_TOO_LONG_MESSAGE,
      })
      // agent-os refuse le caractère NUL (`MessageIn.message`) : l'envoi échouerait après coup
      .refine((text) => !text.includes("\u0000"), { error: ASSISTANT_MESSAGE_NUL_MESSAGE }),
    pathname: z
      .string()
      .max(PAGE_PATHNAME_MAX_LENGTH)
      .regex(PAGE_PATHNAME_PATTERN)
      .refine(isAdminPath),
    // Fiche en uuid, période d'une déclaration en clé fermée : un `?detail=` forgé n'injecte aucun texte dans la ligne de contexte de l'agent.
    // Un `?detail=` vide n'ouvre aucune fiche, il ne bloque pas l'envoi.
    detailId: z
      .literal("")
      .transform(() => null)
      .or(z.union([z.uuid(), z.string().regex(PERIOD_ID_PATTERN)]).nullable()),
    // L'entité de la fiche publiée par la page : absente, celle du chemin s'applique.
    detailEntity: z.enum(ASSISTANT_ENTITIES).optional(),
    // La fiche que la page présente (la mission d'une page « Suivi mission »), nommée avec la vue détail ouverte en dernier.
    pageRecord: z.object({ id: z.uuid(), entity: z.enum(ASSISTANT_ENTITIES) }).nullable(),
    attachments: z
      // Le nom est stocké et peut faire le titre
      .array(z.object({ id: z.uuid(), name: attachmentNameSchema }))
      .max(ATTACHMENT_LIMITS.maxCount)
      // agent-os attend des pièces distinctes, sa copie du contrat ne le dit pas (`uniqueItems` absent)
      .refine((items) => new Set(items.map(({ id }) => id)).size === items.length),
    idempotencyKey: zIdempotencyKeyIn,
  })
  // Une pièce seule fait un message : le texte n'est requis que sans elle
  .superRefine(({ text, attachments }, ctx) => {
    if (text === "" && attachments.length === 0) {
      ctx.addIssue({ code: "custom", path: ["text"], message: ASSISTANT_MESSAGE_EMPTY_MESSAGE })
    }
  })

export type AssistantMessageInput = z.input<typeof assistantMessageSchema>
export type AssistantMessage = z.output<typeof assistantMessageSchema>
