import { z } from "zod"

import { DevProjectStatus } from "@/generated/prisma/browser"
import { projectIdSchema } from "@/lib/ids"
import { isSingleLine, optionalId, optionalTextField } from "@/lib/schemas/fields"
import { emptyToNull } from "@/lib/schemas/none-value"

// Le nom s'affiche dans le menu.
export const DEV_PROJECT_NAME_MAX_LENGTH = 60
export const DEV_PROJECT_DESCRIPTION_MAX_LENGTH = 160
export const SITE_URL_MAX_LENGTH = 200

// Le motif porte sur la chaîne brute : `new URL` efface tabulations et retours à la ligne et réécrit une IP numérique.
// Un dernier label alphabétique ou en `xn--` écarte toute IP. Même règle qu'agent-os, qui ouvre cette adresse.
const SITE_URL_PATTERN =
  /^https:\/\/(?<host>(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+(?:[A-Za-z]+|xn--[A-Za-z0-9-]*[A-Za-z0-9]))(?:\/[A-Za-z0-9/_.~-]*)?$/
const RESERVED_HOST_PATTERN = /(?:^|\.)(?:localhost|local|internal|lan|home\.arpa|test)$/i

export function isSiteUrl(value: string): boolean {
  const host = SITE_URL_PATTERN.exec(value)?.groups?.["host"]
  return (
    value.length <= SITE_URL_MAX_LENGTH && host !== undefined && !RESERVED_HOST_PATTERN.test(host)
  )
}

export const siteUrlSchema = z
  .string()
  .refine((value) => value === "" || isSiteUrl(value), {
    error: "Adresse publique attendue, par exemple https://veille.example.com",
  })
  .transform(emptyToNull)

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
  siteUrl: siteUrlSchema,
  publicProjectIds: z.array(projectIdSchema).refine((ids) => new Set(ids).size === ids.length, {
    error: "Un projet public ne peut pas être rattaché deux fois",
  }),
  details: optionalTextField,
})

// Dépôt absent du formulaire (liste indisponible) : la modification le laisse inchangé.
export const devProjectPatchSchema = devProjectInputSchema.partial({ repo: true })

export type DevProjectInput = z.infer<typeof devProjectInputSchema>
