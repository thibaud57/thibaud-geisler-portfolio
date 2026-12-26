import { z } from "zod"

import { DevFindingSeverity, DevFindingState } from "@/generated/prisma/browser"

// Le reste d'un constat vient de l'audit. « Carte créée » n'est pas un état enregistré : il ne se choisit pas.
export const devFindingInputSchema = z.object({
  // Absent d'un constat qui a une carte : son état vient d'elle.
  state: z.enum(DevFindingState, { error: "État inconnu" }).optional(),
  severity: z.enum(DevFindingSeverity, { error: "Gravité inconnue" }),
})

export type DevFindingInput = z.infer<typeof devFindingInputSchema>
