import { z } from "zod"

import { workstreamEpicIdSchema } from "@/lib/ids"
import { optionalDayField, optionalId, optionalTextField } from "@/lib/schemas/fields"

export const epicInputSchema = z.object({ name: z.string().trim().min(1, "Le nom est requis") })

export const taskInputSchema = z.object({
  label: z.string().trim().min(1, "Le libellé est requis"),
  epicId: optionalId(workstreamEpicIdSchema),
})

export const taskDoneSchema = z.object({ done: z.boolean() })

export const openPointInputSchema = z.object({
  text: z.string().trim().min(1, "Le texte est requis"),
  openedOn: optionalDayField,
})

// La résolution s'écrit sur un point déjà résolu ; absente du formulaire, elle reste en place.
export const openPointUpdateSchema = openPointInputSchema.extend({
  resolution: optionalTextField.optional(),
})

export const noteInputSchema = z.object({
  date: optionalDayField,
  text: z.string().trim().min(1, "Le texte est requis"),
})

export type EpicInput = z.infer<typeof epicInputSchema>
export type TaskInput = z.infer<typeof taskInputSchema>
export type OpenPointInput = z.infer<typeof openPointInputSchema>
export type OpenPointUpdateInput = z.infer<typeof openPointUpdateSchema>
export type NoteInput = z.infer<typeof noteInputSchema>
