import { z } from "zod"

import { devCardIdSchema } from "@/lib/ids"
import { idempotencyKeySchema } from "@/lib/schemas/agent-job"

export const devCardRunSchema = z.object({ cardId: devCardIdSchema })

export const devCardRunLaunchSchema = devCardRunSchema.extend({
  idempotencyKey: idempotencyKeySchema,
})
