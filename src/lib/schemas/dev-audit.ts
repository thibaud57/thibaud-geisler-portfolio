import { z } from "zod"

import { DEV_AUDIT_KINDS } from "@/lib/dev/audits"
import { devProjectIdField } from "@/lib/ids"
import { idempotencyKeySchema } from "@/lib/schemas/agent-job"

export const devAuditLaunchSchema = z.object({
  projectId: devProjectIdField("Choisissez un projet"),
  kind: z.enum(DEV_AUDIT_KINDS),
  idempotencyKey: idempotencyKeySchema,
})
