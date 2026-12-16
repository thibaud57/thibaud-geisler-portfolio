import * as z from "zod"

import { zRunStatus } from "@/generated/agent-os/zod.gen"
import { CrmJob } from "@/generated/prisma/browser"
import type { ActiveJobRun } from "@/lib/agent-jobs/active-runs"

export const ACTIVE_RUNS_PATH = "/admin/api/runs/active"

// Typé par `ActiveJobRun` : le schéma ne peut pas diverger du type que lit le panneau.
const activeJobRunSchema: z.ZodType<ActiveJobRun> = z.object({
  runId: z.string(),
  job: z.enum(CrmJob),
  status: zRunStatus,
  createdAt: z.iso.datetime().transform((value) => new Date(value)),
  target: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("company"), id: z.string() }),
    z.object({ kind: z.literal("person"), id: z.string() }),
    z.object({ kind: z.literal("candidate"), id: z.string() }),
    z.object({ kind: z.literal("mission"), id: z.string() }),
    z.object({ kind: z.literal("page") }),
    z.object({ kind: z.literal("addition"), runId: z.string() }),
  ]),
  targetLabel: z.string().nullable(),
})

/** Réponse de `GET /admin/api/runs/active`, relue par le navigateur. */
export const activeRunsResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), runs: z.array(activeJobRunSchema) }),
  z.object({ ok: z.literal(false) }),
])

export type ActiveRunsResponse = { ok: true; runs: readonly ActiveJobRun[] } | { ok: false }
