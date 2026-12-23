import { z } from "zod"

import { DevProjectStatus } from "@/generated/prisma/browser"
import { projectIdSchema } from "@/lib/ids"
import { isSingleLine, optionalId, optionalTextField } from "@/lib/schemas/fields"

// Le nom s'affiche dans le menu.
export const DEV_PROJECT_NAME_MAX_LENGTH = 60
export const DEV_PROJECT_DESCRIPTION_MAX_LENGTH = 160

export const devProjectInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Le nom est requis")
    .max(
      DEV_PROJECT_NAME_MAX_LENGTH,
      `Le nom ne peut pas dépasser ${DEV_PROJECT_NAME_MAX_LENGTH} caractères`,
    )
    .refine(isSingleLine, { error: "Le nom tient sur une ligne" }),
  description: z
    .string()
    .trim()
    .min(1, "La description est requise")
    .max(
      DEV_PROJECT_DESCRIPTION_MAX_LENGTH,
      `La description ne peut pas dépasser ${DEV_PROJECT_DESCRIPTION_MAX_LENGTH} caractères`,
    )
    .refine(isSingleLine, { error: "La description tient sur une ligne" }),
  status: z.enum(DevProjectStatus, { error: "Statut inconnu" }),
  // Le combobox envoie sa sentinelle pour « Aucun dépôt », pas une chaîne vide.
  repo: optionalId(z.string()),
  publicProjectIds: z.array(projectIdSchema).refine((ids) => new Set(ids).size === ids.length, {
    error: "Un projet public ne peut pas être rattaché deux fois",
  }),
  details: optionalTextField,
})

// Dépôt absent du formulaire (liste indisponible) : la modification le laisse inchangé.
export const devProjectPatchSchema = devProjectInputSchema.partial({ repo: true })

export type DevProjectInput = z.infer<typeof devProjectInputSchema>
