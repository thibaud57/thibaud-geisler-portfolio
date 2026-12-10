import { z } from "zod"

export const activityReportDocumentFormSchema = z.object({
  file: z.instanceof(File, { error: "Choisis un fichier à déposer" }),
})

export type ActivityReportDocumentFormInput = z.infer<typeof activityReportDocumentFormSchema>
