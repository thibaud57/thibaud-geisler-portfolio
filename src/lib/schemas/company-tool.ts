import { z } from "zod"

import { CompanyToolKind } from "@/generated/prisma/browser"
import { companyToolIdSchema } from "@/lib/ids"

export const COMPANY_TOOL_KINDS = Object.values(CompanyToolKind)

export const DUPLICATE_TOOL_MESSAGE = "Cet outil figure déjà dans la liste"

export const companyToolsInputSchema = z.object({
  tools: z
    .array(
      z.object({
        id: companyToolIdSchema.optional(),
        name: z.string().trim().min(1, "Le nom de l'outil est requis"),
        kind: z.enum(CompanyToolKind),
      }),
    )
    .superRefine((tools, ctx) => {
      const seen = new Set<string>()
      tools.forEach((tool, index) => {
        const key = tool.name.toLowerCase()
        if (seen.has(key)) {
          ctx.addIssue({
            path: [index, "name"],
            code: "custom",
            message: DUPLICATE_TOOL_MESSAGE,
          })
        }
        seen.add(key)
      })
    }),
})

export type CompanyToolsInput = z.infer<typeof companyToolsInputSchema>
