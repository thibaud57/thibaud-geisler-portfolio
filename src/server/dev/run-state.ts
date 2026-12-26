import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { dateOrNull } from "@/lib/date-time"
import { devRunStatusOf } from "@/lib/dev/card-runs"
import type { AgentOsRun } from "@/server/agent-os/client"

/** Un run de carte ou de session ni terminé ni abandonné peut encore repartir : il se relit. */
export const UNSETTLED_DEV_RUN = {
  abandonedAt: null,
  status: { not: "DONE" },
} as const satisfies Prisma.DevCardRunWhereInput & Prisma.DevSpecSessionWhereInput

/** L'état d'un run d'agent-os, commun aux copies d'un run de carte et d'une session. */
export const devRunStateOf = (run: AgentOsRun) => ({
  status: devRunStatusOf(run.status),
  failureReason: run.failure_reason,
  abandonedAt: dateOrNull(run.abandoned_at),
  runUpdatedAt: new Date(run.updated_at),
})

type DevRunClock = Pick<ReturnType<typeof devRunStateOf>, "abandonedAt" | "runUpdatedAt">

// La règle d'écriture d'un run, sous ses deux formes : `hasNews` sur une copie lue, `olderThan` en filtre.
export const hasNews = (stored: DevRunClock | undefined, read: DevRunClock): boolean => {
  if (stored === undefined) return true
  // Un abandon est définitif : plus aucune lecture ne réécrit le run.
  if (stored.abandonedAt !== null) return false
  // agent-os n'avance pas `updated_at` à l'abandon : il passe sans ordre à garantir.
  if (read.abandonedAt !== null) return true
  // Même à état égal : l'heure avance, une lecture plus ancienne encore en vol ne passe plus.
  return read.runUpdatedAt > stored.runUpdatedAt
}

/** La même règle portée par l'écriture, pour une lecture plus ancienne encore en vol. */
export const olderThan = (runId: string, { abandonedAt, runUpdatedAt }: DevRunClock) =>
  ({
    runId,
    abandonedAt: null,
    ...(abandonedAt === null && { runUpdatedAt: { lt: runUpdatedAt } }),
  }) satisfies Prisma.DevCardRunWhereInput & Prisma.DevSpecSessionWhereInput
