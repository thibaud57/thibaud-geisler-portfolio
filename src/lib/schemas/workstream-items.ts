import { z } from "zod"

import { DeliverableStatus } from "@/generated/prisma/browser"
import { optionalDayField, optionalTextField } from "@/lib/schemas/fields"

const labelField = z.string().trim().min(1, "Le libellé est requis")

const httpUrlField = z.url({ protocol: /^https?$/, error: "L'adresse doit être en http ou https" })

export const taskInputSchema = z.object({
  label: labelField,
  group: optionalTextField,
  ticketRef: optionalTextField,
  ticketUrl: z
    .string()
    .trim()
    .refine((value) => value === "" || httpUrlField.safeParse(value).success, {
      error: "L'adresse du ticket doit être en http ou https",
    })
    .transform((value) => (value === "" ? null : value)),
})

// `none` efface l'emplacement : un livrable n'en a qu'un, le `CHECK` de la base le garde.
export const deliverableInputSchema = z.object({
  label: labelField,
  group: optionalTextField,
  status: z.enum(DeliverableStatus, { error: "Statut inconnu" }).optional(),
  location: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("none") }),
    z.object({ kind: z.literal("url"), url: z.string().trim().pipe(httpUrlField) }),
    z.object({
      kind: z.literal("reference"),
      reference: z.string().trim().min(1, "La référence est requise"),
    }),
  ]),
})

// Le formulaire de modification peut ne pas poser d'emplacement : le livrable garde alors le sien, fichier compris.
export const deliverableUpdateSchema = deliverableInputSchema.partial({ location: true })

// Le statut seul : le domaine laisse le reste du livrable en place, fichier compris.
export const deliverableStatusSchema = deliverableUpdateSchema.pick({ status: true }).required()

export const taskDoneSchema = z.object({ done: z.boolean() })

export const openPointInputSchema = z.object({
  text: z.string().trim().min(1, "Le texte est requis"),
  openedOn: optionalDayField,
})

export const openPointResolutionSchema = z.object({ resolution: optionalTextField })

export const noteInputSchema = z.object({
  date: optionalDayField,
  text: z.string().trim().min(1, "Le texte est requis"),
})

export type TaskInput = z.infer<typeof taskInputSchema>
export type DeliverableInput = z.infer<typeof deliverableInputSchema>
export type DeliverableUpdateInput = z.infer<typeof deliverableUpdateSchema>
export type DeliverableLocation = DeliverableInput["location"]
export type OpenPointInput = z.infer<typeof openPointInputSchema>
export type OpenPointResolution = z.infer<typeof openPointResolutionSchema>
export type NoteInput = z.infer<typeof noteInputSchema>
