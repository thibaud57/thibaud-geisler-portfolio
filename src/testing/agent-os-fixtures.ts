import type {
  AttachmentRefOut,
  ErrorCode,
  FeatureOut,
  ProducedSpecOut,
  RepoOut,
  RepoSpecOut,
  RunOut,
} from "@/generated/agent-os/types.gen"
import { parseSubprojectRef } from "@/lib/dev/subproject-ref"
import type { AgentOsRun } from "@/server/agent-os/client"
import type { AgentOsError, AgentOsResult } from "@/server/agent-os/errors"
import { fail, ok } from "@/server/result"

import type { FakeEvent, JsonResponse } from "./agent-os"

export const RUN_ID = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b10"
export const RUN_1 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b11"
export const RUN_2 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b12"
export const RUN_3 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b13"
export const ATTACHMENT_ID = "0193a8f0-0000-7000-8000-0000000000a1"
export const ATTACHMENT_CONTENT = "%PDF-1.4 fiche Acme"
export const AUDIO_CONTENT = "webm-opus-dictee"
export const AT = "2026-11-29T10:00:00Z"

export const PDF_ATTACHMENT: AttachmentRefOut = {
  id: ATTACHMENT_ID,
  name: "fiche-acme.pdf",
  media_type: "application/pdf",
  size_bytes: ATTACHMENT_CONTENT.length,
}

// Champs d'un run communs au type généré (`runOut`) et au type affiné par le client (`agentOsRun`)
const RUN_DEFAULTS = {
  id: RUN_ID,
  status: "running",
  failure_reason: null,
  pr_url: null,
  worker: "assistant",
  card_id: null,
  parent_run_id: null,
  request: { type: "enrich_company", company_id: "c-1" },
  question: null,
  approval: null,
  abandoned_at: null,
  quota_resets_at: null,
  model: null,
  cost: "0",
  quota_delta: null,
  summary: null,
  entities: [],
  produced_specs: null,
  todo: null,
  created_at: AT,
  updated_at: AT,
} satisfies RunOut

export const runOut = (overrides: Partial<RunOut> = {}): RunOut => ({
  ...RUN_DEFAULTS,
  ...overrides,
})

// Le type affiné par le client (`failure_reason` ouvert), que renvoie `getRun` : `runOut` rend le type généré.
export const agentOsRun = (overrides: Partial<AgentOsRun> = {}): AgentOsRun => ({
  ...RUN_DEFAULTS,
  ...overrides,
})

export const specsRequest = {
  type: "specs",
  repo: "acme/agent-veille",
  feature: "Alertes",
  new_feature: false,
  instructions: "Découper les alertes par canal.",
} as const

export const quickSpecRequest = {
  type: "quick_spec",
  repo: "acme/agent-veille",
  feature: "Alertes",
  new_feature: false,
  slug: "alerte-envoyee-deux-fois",
  instructions: "Une même alerte part deux fois.",
} as const

/** Le run d'une session de specs, un découpage en file sans autre précision. */
export const sessionRun = (overrides: Partial<RunOut> = {}): RunOut =>
  runOut({ id: RUN_1, worker: "dev", request: specsRequest, status: "queued", ...overrides })

/** Une spec qu'une session a produite, ses fichiers nommés d'après sa référence. */
export const producedSpecOut = (
  subproject: string,
  slug: string,
  overrides: Partial<ProducedSpecOut> = {},
): ProducedSpecOut => ({
  feature_slug: "alertes",
  subproject,
  slug,
  title: `Spec ${slug}`,
  goal: `Objectif ${slug}.`,
  depends_on: [],
  spec_path: `docs/superpowers/specs/alertes/${subproject}-${slug}-design.md`,
  plan_path: null,
  ...overrides,
})

export const featureOut = (
  title: string,
  slug: string,
  overrides: Partial<FeatureOut> = {},
): FeatureOut => ({ section: "mvp", number: 1, title, slug, ...overrides })

/** Une spec lue dans un dépôt, d'après sa référence `<feature>/<NN>-<slug>`. */
export const repoSpecOut = (ref: string, overrides: Partial<RepoSpecOut> = {}): RepoSpecOut => {
  const { featureSlug, number, slug, specPath } = parseSubprojectRef(ref)
  return {
    feature_slug: featureSlug,
    subproject: number,
    slug,
    title: `Spec ${slug}`,
    status: "approved",
    spec_path: specPath,
    plan_path: null,
    ...overrides,
  }
}

export const QUOTA_RESETS_AT = new Date("2026-11-30T14:00:00Z")

export const rejected = (reason: ErrorCode, status: number) =>
  fail<AgentOsError>({ code: "rejected", status, reason, requestId: null })
export const runNotFound = () => rejected("run_not_found", 404)
/** La réponse HTTP d'un refus, telle que le faux agent-os la sert. */
export const refusalReply = (status: number, code: ErrorCode): JsonResponse => ({
  status,
  body: { code, request_id: null },
})
export const quota = () =>
  fail<AgentOsError>({ code: "quota", window: "five_hour", resetsAt: QUOTA_RESETS_AT })
export const unreachable = () => fail<AgentOsError>({ code: "unreachable" })

export const toolEvent = (id: string, phase: "started" | "finished"): FakeEvent => ({
  id,
  kind: "tool",
  data: {
    kind: "tool",
    tool_call_id: "call-1",
    name: "crm_fetch",
    phase,
    is_error: phase === "started" ? null : false,
    target: null,
    label: null,
    agent_id: null,
    at: AT,
  },
})

export const statusEvent = (id: string, status: "running" | "done" | "failed"): FakeEvent => ({
  id,
  kind: "status",
  data: { kind: "status", status, failure_reason: null, at: AT },
})

export const textEvent = (id: string, text: string): FakeEvent => ({
  id,
  kind: "text",
  data: { kind: "text", text, starts_message: false, at: AT },
})

export const messageEvent = (
  id: string,
  text: string,
  attachments: readonly AttachmentRefOut[] = [],
): FakeEvent => ({
  id,
  kind: "message",
  data: { kind: "message", text, attachments, at: AT },
})

export const runningEvent = (): FakeEvent => statusEvent("1", "running")
export const doneEvent = (): FakeEvent => statusEvent("5", "done")

export const fiveEvents = (): readonly FakeEvent[] => [
  runningEvent(),
  toolEvent("2", "started"),
  textEvent("3", "Looking up Acme."),
  toolEvent("4", "finished"),
  doneEvent(),
]

export const installedRepos = (...names: readonly string[]): AgentOsResult<RepoOut[]> =>
  ok(names.map((full_name) => ({ full_name, archived: false })))
