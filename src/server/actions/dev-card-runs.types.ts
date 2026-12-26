import type { DevCardStatus } from "@/generated/prisma/client"

import type { JobActionResult } from "./agent-jobs.types"

export type DevCardRunResult = JobActionResult<{ runId: string }>

// `cardStatus` : où l'abandon laisse la carte, lu avec lui.
export type DevCardAbandonResult = JobActionResult<{ runId: string; cardStatus: DevCardStatus }>
