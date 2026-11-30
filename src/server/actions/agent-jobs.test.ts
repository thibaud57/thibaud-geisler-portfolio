import { beforeEach, describe, expect, it, vi } from "vitest"

const { log } = vi.hoisted(() => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => log) } }))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/agent-os/client", () => ({
  stopRun: vi.fn(),
  answerRun: vi.fn(),
  decideRun: vi.fn(),
  sendRunMessage: vi.fn(),
}))
vi.mock("@/server/crm/agent-jobs", () => ({
  launchCompanyEnrichment: vi.fn(),
  readRunChain: vi.fn(),
}))
vi.mock("@/server/crm/job-runs", () => ({
  recordJobRun: vi.fn(),
  jobRunOf: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import type { AnswerIn } from "@/generated/agent-os/types.gen"
import { ADMIN_COMPANIES_PATH } from "@/lib/admin/routes"
import { formatShortDateTime } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { companyIdSchema } from "@/lib/ids"
import {
  FOLLOW_UP_CONTROL_MESSAGE,
  FOLLOW_UP_EMPTY_MESSAGE,
  FOLLOW_UP_TOO_LONG_MESSAGE,
} from "@/lib/schemas/agent-job"
import { answerRun, decideRun, sendRunMessage, stopRun } from "@/server/agent-os/client"
import { launchCompanyEnrichment, readRunChain } from "@/server/crm/agent-jobs"
import { jobRunOf, recordJobRun } from "@/server/crm/job-runs"
import { fail, ok } from "@/server/result"
import {
  agentOsRun,
  QUOTA_RESETS_AT,
  quota,
  rejected,
  runNotFound,
  unreachable,
} from "@/testing/agent-os-fixtures"

import {
  answerJobRun,
  decideJobRun,
  followUpJobRun,
  launchCompanyJob,
  readJobRunChain,
  stopJobRun,
} from "./agent-jobs"

const COMPANY_ID = "company-1"
const RUN_1 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b11"
const RUN_2 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b12"
const CONFLICT_MESSAGE = "Le run a changé entre-temps, le fil se recharge"
const ACTIVE_MESSAGE = "Un run est déjà en cours pour cette fiche"
const QUOTA_MESSAGE = `Quota atteint, reprise possible le ${formatShortDateTime(QUOTA_RESETS_AT)}`

const enrichJobRun = () => ({
  job: "ENRICH_COMPANY" as const,
  target: { kind: "company" as const, companyId: companyIdSchema.parse(COMPANY_ID) },
})

beforeEach(() => {
  vi.mocked(jobRunOf).mockResolvedValue(enrichJobRun())
})

describe("launchCompanyJob", () => {
  it("creates the run through the domain, then revalidates the companies and logs the launch", async () => {
    vi.mocked(launchCompanyEnrichment).mockResolvedValueOnce(ok({ runId: RUN_1 }))

    const result = await launchCompanyJob(COMPANY_ID, "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(launchCompanyEnrichment).toHaveBeenCalledWith(COMPANY_ID, "key-1")
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_COMPANIES_PATH, "layout")
    expect(log.info).toHaveBeenCalledWith({
      event: "agent_job:launched",
      job: "ENRICH_COMPANY",
      runId: RUN_1,
    })
  })

  it.each([
    ["a run already active", fail({ code: "run_active" as const }), "run_active", ACTIVE_MESSAGE],
    [
      "a company deleted in the meantime",
      fail({ code: "company_gone" as const }),
      "company_gone",
      "Cette entreprise n'existe plus",
    ],
    [
      "a quota refusal",
      fail({ code: "agent_os" as const, error: quota().error }),
      "quota",
      QUOTA_MESSAGE,
    ],
    [
      "an unreachable agent-os",
      fail({ code: "agent_os" as const, error: unreachable().error }),
      "unreachable",
      "agent-os ne répond pas, réessayez plus tard",
    ],
  ])("renders %s and revalidates nothing", async (_label, launched, reason, message) => {
    vi.mocked(launchCompanyEnrichment).mockResolvedValueOnce(launched)

    const result = await launchCompanyJob(COMPANY_ID, "key-1")

    expect(result).toEqual({ ok: false, message })
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith({
      event: "agent_job:launch_failed",
      job: "ENRICH_COMPANY",
      reason,
    })
  })

  it("refuses an idempotency key that agent-os would not accept, without launching", async () => {
    const result = await launchCompanyJob(COMPANY_ID, "key with spaces")

    expect(result.ok).toBe(false)
    expect(launchCompanyEnrichment).not.toHaveBeenCalled()
  })

  it("refuses a company id that is not one, without launching", async () => {
    const result = await launchCompanyJob("", "key-1")

    expect(result).toEqual({ ok: false, message: "Demande invalide" })
    expect(launchCompanyEnrichment).not.toHaveBeenCalled()
  })
})

describe("answerJobRun", () => {
  it("forwards a choice answer then a text answer", async () => {
    vi.mocked(answerRun).mockResolvedValue(ok(agentOsRun({ id: RUN_1 })))
    const choice: AnswerIn["answers"] = {
      "Écrire la fiche d'Acme ?": { kind: "choice", labels: ["Accepter"] },
    }
    const text: AnswerIn["answers"] = {
      "Écrire la fiche d'Acme ?": { kind: "text", text: "le secteur est la fintech" },
    }

    const first = await answerJobRun(RUN_1, choice)
    const second = await answerJobRun(RUN_1, text)

    expect(first).toEqual({ ok: true, value: null })
    expect(second).toEqual({ ok: true, value: null })
    expect(answerRun).toHaveBeenNthCalledWith(1, RUN_1, choice)
    expect(answerRun).toHaveBeenNthCalledWith(2, RUN_1, text)
  })

  it("renders the conflict message when the run is no longer waiting", async () => {
    vi.mocked(answerRun).mockResolvedValueOnce(rejected("not_waiting", 409))

    const result = await answerJobRun(RUN_1, { Q: { kind: "text", text: "oui" } })

    expect(result).toEqual({ ok: false, message: CONFLICT_MESSAGE, conflict: true })
  })

  it("renders the quota reset time", async () => {
    vi.mocked(answerRun).mockResolvedValueOnce(quota())

    const result = await answerJobRun(RUN_1, { Q: { kind: "text", text: "oui" } })

    expect(result).toEqual({ ok: false, message: QUOTA_MESSAGE })
  })

  it("logs the job and the run, never the text of an answer", async () => {
    vi.mocked(answerRun).mockResolvedValueOnce(ok(agentOsRun({ id: RUN_1 })))

    await answerJobRun(RUN_1, { Q: { kind: "text", text: "le secteur est la fintech" } })

    expect(log.info).toHaveBeenCalledWith({
      event: "agent_job:answered",
      job: "ENRICH_COMPANY",
      runId: RUN_1,
    })
  })

  it("refuses a run id that is not a uuid, without calling agent-os", async () => {
    const result = await answerJobRun("../runs", { Q: { kind: "text", text: "oui" } })

    expect(result.ok).toBe(false)
    expect(answerRun).not.toHaveBeenCalled()
  })
})

describe("decideJobRun", () => {
  it("forwards a denial", async () => {
    vi.mocked(decideRun).mockResolvedValueOnce(ok(agentOsRun({ id: RUN_1 })))

    const result = await decideJobRun(RUN_1, "approval-1", "deny")

    expect(result).toEqual({ ok: true, value: null })
    expect(decideRun).toHaveBeenCalledWith(RUN_1, "approval-1", "deny")
  })

  it("renders the conflict message when the approval is stale", async () => {
    vi.mocked(decideRun).mockResolvedValueOnce(rejected("stale_approval", 409))

    const result = await decideJobRun(RUN_1, "approval-1", "approve")

    expect(result).toEqual({ ok: false, message: CONFLICT_MESSAGE, conflict: true })
  })
})

describe("stopJobRun", () => {
  it.each(["interrupted", "abort_requested", "already_finished"] as const)(
    "renders the %s outcome",
    async (outcome) => {
      vi.mocked(stopRun).mockResolvedValueOnce(ok({ outcome, status: null }))

      const result = await stopJobRun(RUN_1)

      expect(result).toEqual({ ok: true, value: { outcome } })
    },
  )

  it("renders the unreachable message", async () => {
    vi.mocked(stopRun).mockResolvedValueOnce(unreachable())

    const result = await stopJobRun(RUN_1)

    expect(result).toEqual({ ok: false, message: "agent-os ne répond pas, réessayez plus tard" })
  })
})

describe("followUpJobRun", () => {
  it("records the created run with the job and the target of the original run", async () => {
    vi.mocked(sendRunMessage).mockResolvedValueOnce(ok(agentOsRun({ id: RUN_2 })))

    const result = await followUpJobRun(RUN_1, "Ajoute le secteur", "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_2 } })
    expect(jobRunOf).toHaveBeenCalledWith(RUN_1)
    expect(sendRunMessage).toHaveBeenCalledWith(RUN_1, "Ajoute le secteur", "key-1")
    expect(recordJobRun).toHaveBeenCalledWith({ runId: RUN_2, ...enrichJobRun() })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_COMPANIES_PATH, "layout")
  })

  it("records a follow-up that agent-os replayed from the same key", async () => {
    vi.mocked(sendRunMessage).mockResolvedValue(ok(agentOsRun({ id: RUN_2 })))

    const first = await followUpJobRun(RUN_1, "Ajoute le secteur", "key-1")
    const replay = await followUpJobRun(RUN_1, "Ajoute le secteur", "key-1")

    expect(replay).toEqual(first)
    expect(recordJobRun).toHaveBeenCalledTimes(2)
    expect(recordJobRun).toHaveBeenLastCalledWith({ runId: RUN_2, ...enrichJobRun() })
  })

  it("sends the message without its edge whitespace and keeps its line feeds", async () => {
    vi.mocked(sendRunMessage).mockResolvedValueOnce(ok(agentOsRun({ id: RUN_2 })))

    await followUpJobRun(RUN_1, "  Ligne 1\nLigne 2 \n", "key-1")

    expect(sendRunMessage).toHaveBeenCalledWith(RUN_1, "Ligne 1\nLigne 2", "key-1")
  })

  it("renders the quota reset time and records nothing", async () => {
    vi.mocked(sendRunMessage).mockResolvedValueOnce(quota())

    const result = await followUpJobRun(RUN_1, "Ajoute le secteur", "key-1")

    expect(result).toEqual({ ok: false, message: QUOTA_MESSAGE })
    expect(recordJobRun).not.toHaveBeenCalled()
  })

  it.each([
    ["empty after trim", "   \n ", FOLLOW_UP_EMPTY_MESSAGE],
    ["1501 characters long", "a".repeat(1501), FOLLOW_UP_TOO_LONG_MESSAGE],
    ["carrying a control character", "bon\u0000jour", FOLLOW_UP_CONTROL_MESSAGE],
    ["carrying a tab", "bon\tjour", FOLLOW_UP_CONTROL_MESSAGE],
    ["carrying a carriage return", "bon\r\njour", FOLLOW_UP_CONTROL_MESSAGE],
  ])("refuses a message %s without calling agent-os", async (_label, message, expected) => {
    const result = await followUpJobRun(RUN_1, message, "key-1")

    expect(result).toEqual({ ok: false, message: expected })
    expect(sendRunMessage).not.toHaveBeenCalled()
  })

  it("accepts a message of 1500 characters", async () => {
    vi.mocked(sendRunMessage).mockResolvedValueOnce(ok(agentOsRun({ id: RUN_2 })))

    const result = await followUpJobRun(RUN_1, "a".repeat(1500), "key-1")

    expect(result.ok).toBe(true)
  })

  it("refuses a run that no job record owns, without calling agent-os", async () => {
    vi.mocked(jobRunOf).mockResolvedValueOnce(null)

    const result = await followUpJobRun(RUN_1, "Ajoute le secteur", "key-1")

    expect(result.ok).toBe(false)
    expect(sendRunMessage).not.toHaveBeenCalled()
  })
})

describe("readJobRunChain", () => {
  it("renders the chain read by the domain", async () => {
    const chain = { runIds: [RUN_1, RUN_2], status: "waiting" as const, quotaResetsAt: null }
    vi.mocked(readRunChain).mockResolvedValueOnce(ok(chain))

    const result = await readJobRunChain(RUN_2)

    expect(result).toEqual({ ok: true, value: chain })
    expect(readRunChain).toHaveBeenCalledWith(RUN_2)
  })

  it("renders the error of a chain it cannot read", async () => {
    vi.mocked(readRunChain).mockResolvedValueOnce(unreachable())

    const result = await readJobRunChain(RUN_2)

    expect(result).toEqual({ ok: false, message: "agent-os ne répond pas, réessayez plus tard" })
  })

  it("renders an error when the requested run is purged", async () => {
    vi.mocked(readRunChain).mockResolvedValueOnce(runNotFound())

    const result = await readJobRunChain(RUN_1)

    expect(result).toEqual({ ok: false, message: "Ce run n'existe plus" })
  })

  it("refuses a run id that is not a uuid, without reading", async () => {
    const result = await readJobRunChain("../runs")

    expect(result.ok).toBe(false)
    expect(readRunChain).not.toHaveBeenCalled()
  })
})

describe("authentication", () => {
  it("calls no agent-os function when the session is refused", async () => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error("unauthorized"))
    const answers: AnswerIn["answers"] = { Q: { kind: "text", text: "oui" } }

    const calls = [
      launchCompanyJob(COMPANY_ID, "key-1"),
      answerJobRun(RUN_1, answers),
      decideJobRun(RUN_1, "approval-1", "approve"),
      stopJobRun(RUN_1),
      followUpJobRun(RUN_1, "Ajoute le secteur", "key-1"),
      readJobRunChain(RUN_1),
    ]

    for (const call of calls) await expect(call).rejects.toThrow("unauthorized")
    const guarded = [
      launchCompanyEnrichment,
      readRunChain,
      stopRun,
      answerRun,
      decideRun,
      sendRunMessage,
    ]
    for (const fn of guarded) {
      expect(fn).not.toHaveBeenCalled()
    }
    vi.mocked(getCurrentUser).mockReset()
  })
})
