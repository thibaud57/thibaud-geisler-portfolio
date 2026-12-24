import { z } from "zod"

import { devProjectIdField } from "@/lib/ids"
import { idempotencyKeySchema } from "@/lib/schemas/agent-job"

export const devAuditLaunchSchema = z.object({
  projectId: devProjectIdField("Choisissez un projet"),
  idempotencyKey: idempotencyKeySchema,
})
