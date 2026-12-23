import type { ActiveDevRun } from "@/lib/agent-jobs/active-runs"
import { devCardIdSchema } from "@/lib/ids"

export const activeDevRun = (
  overrides: Partial<Omit<ActiveDevRun, "kind" | "card">> = {},
): ActiveDevRun => ({
  kind: "dev",
  runId: "run-dev",
  type: "IMPLEMENTATION",
  status: "running",
  createdAt: new Date("2026-12-04T11:00:00.000Z"),
  card: {
    id: devCardIdSchema.parse("card-1"),
    number: 22,
    projectName: "Agent de veille",
    repo: "acme/agent-veille",
    subproject: "alertes/01-schema",
    pullRequest: null,
  },
  progress: null,
  ...overrides,
})
