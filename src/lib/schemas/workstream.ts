import { z } from "zod"

import { WorkstreamPriority, WorkstreamStatus, WorkstreamType } from "@/generated/prisma/browser"
import { workstreamIdSchema } from "@/lib/ids"
import { optionalDayField, optionalHalfDaysField, optionalTextField } from "@/lib/schemas/fields"

export const workstreamStatusInputSchema = z.enum(WorkstreamStatus, { error: "Statut inconnu" })

// Le `CHECK` de la base borne à 0 et aux multiples de 0,5.
const estimatedDaysField = optionalHalfDaysField("L'estimation se compte par demi-journée")

export const workstreamInputSchema = z.object({
  title: z.string().trim().min(1, "Le titre est requis"),
  status: workstreamStatusInputSchema.optional(),
  priority: z.enum(WorkstreamPriority, { error: "Priorité inconnue" }),
  types: z.array(z.enum(WorkstreamType, { error: "Type inconnu" })).min(1, "Au moins un type"),
  estimatedDays: estimatedDaysField,
  takenOn: optionalDayField,
  details: optionalTextField,
})

export const workstreamFormSchema = workstreamInputSchema.extend({
  links: z.array(workstreamIdSchema),
  knownLinks: z.array(workstreamIdSchema),
})

export const workstreamStatusChangeSchema = z.object({ status: workstreamStatusInputSchema })

export type WorkstreamInput = z.infer<typeof workstreamInputSchema>
export type WorkstreamFormInput = z.infer<typeof workstreamFormSchema>
