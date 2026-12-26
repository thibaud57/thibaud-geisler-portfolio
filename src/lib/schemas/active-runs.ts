import * as z from "zod"

import { zRunStatus } from "@/generated/agent-os/zod.gen"
import {
  CrmJob,
  DevPullRequestState,
  DevRunType,
  DevSpecSessionType,
} from "@/generated/prisma/browser"
import type { ActiveRun } from "@/lib/agent-jobs/active-runs"
import { DEV_AUDIT_KINDS } from "@/lib/dev/audits"
import {
  devAuditIdSchema,
  devCardIdSchema,
  devProjectIdSchema,
  devSpecSessionIdSchema,
} from "@/lib/ids"

export const ACTIVE_RUNS_PATH = "/admin/api/runs/active"

const runFields = {
  runId: z.string(),
  status: zRunStatus,
  createdAt: z.iso.datetime().transform((value) => new Date(value)),
}

const devRunFields = {
  ...runFields,
  kind: z.literal("dev"),
  progress: z.object({ done: z.int(), running: z.int(), total: z.int() }).nullable(),
}

const devRunSchema = z.discriminatedUnion("type", [
  z.object({
    ...devRunFields,
    type: z.enum(DevRunType),
    card: z.object({
      id: devCardIdSchema,
      number: z.int(),
      projectName: z.string(),
      repo: z.string().nullable(),
      subproject: z.string().nullable(),
      pullRequest: z
        .object({ number: z.int(), url: z.string(), state: z.enum(DevPullRequestState) })
        .nullable(),
    }),
  }),
  z.object({
    ...devRunFields,
    type: z.literal("AUDIT"),
    audit: z.object({
      id: devAuditIdSchema,
      kind: z.enum(DEV_AUDIT_KINDS),
      projectId: devProjectIdSchema,
      projectName: z.string(),
    }),
  }),
  z.object({
    ...devRunFields,
    type: z.literal("SPEC_SESSION"),
    session: z.object({
      id: devSpecSessionIdSchema,
      type: z.enum(DevSpecSessionType),
      title: z.string(),
      projectName: z.string(),
    }),
  }),
])

// Typé par `ActiveRun` : ce que lit le schéma tient dans le type du panneau.
const activeRunSchema: z.ZodType<ActiveRun> = z.discriminatedUnion("kind", [
  z.object({
    ...runFields,
    kind: z.literal("job"),
    job: z.enum(CrmJob),
    target: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("company"), id: z.string() }),
      z.object({ kind: z.literal("person"), id: z.string() }),
      z.object({ kind: z.literal("candidate"), id: z.string() }),
      z.object({ kind: z.literal("mission"), id: z.string() }),
      z.object({ kind: z.literal("page") }),
      z.object({ kind: z.literal("addition"), runId: z.string() }),
    ]),
    targetLabel: z.string().nullable(),
  }),
  devRunSchema,
])

/** Réponse de `GET /admin/api/runs/active`, relue par le navigateur. */
export const activeRunsResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), runs: z.array(activeRunSchema) }),
  z.object({ ok: z.literal(false) }),
])

export type ActiveRunsResponse = { ok: true; runs: readonly ActiveRun[] } | { ok: false }
