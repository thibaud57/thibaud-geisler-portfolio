import type { ActiveAuditRun, ActiveCardRun } from "@/lib/agent-jobs/active-runs"
import { devAuditIdSchema, devCardIdSchema, devProjectIdSchema } from "@/lib/ids"

export const activeDevRun = (
  overrides: Partial<Omit<ActiveCardRun, "kind" | "card">> = {},
): ActiveCardRun => ({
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

export const activeAuditRun = (
  overrides: Partial<Omit<ActiveAuditRun, "kind" | "type" | "audit">> = {},
  projectId = "project-1",
  kind: ActiveAuditRun["audit"]["kind"] = "DEPOT",
): ActiveAuditRun => ({
  kind: "dev",
  type: "AUDIT",
  runId: "run-audit",
  status: "running",
  createdAt: new Date("2026-12-04T11:00:00.000Z"),
  audit: {
    id: devAuditIdSchema.parse("audit-1"),
    kind,
    projectId: devProjectIdSchema.parse(projectId),
    projectName: "Agent de veille",
  },
  progress: null,
  ...overrides,
})
