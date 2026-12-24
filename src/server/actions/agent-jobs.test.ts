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
  followUpRefusalOf: vi.fn(),
  launchJob: vi.fn(),
  readRunChain: vi.fn(),
}))
vi.mock("@/server/crm/job-runs", () => ({
  recordJobRun: vi.fn(),
  jobRunOf: vi.fn(),
}))
vi.mock("@/server/crm/sourcing-candidates", () => ({
  triageSourcingCandidate: vi.fn(),
  revalidateCandidateLists: vi.fn(),
}))
vi.mock("@/server/crm/keep-candidates", () => ({
  keepSourcingCandidates: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import type { AnswerIn } from "@/generated/agent-os/types.gen"
import { ATTACHMENT_UNAVAILABLE_MESSAGE } from "@/lib/assistant/attachments"
import {
  ADMIN_COMPANIES_PATH,
  ADMIN_LEADS_PATH,
  ADMIN_MISSIONS_PATH,
  ADMIN_PROSPECTING_ACTIONS_PATH,
  ADMIN_SOURCING_PATH,
  ADMIN_WEEKLY_REVIEWS_PATH,
} from "@/lib/admin/routes"
import type { AddLeadInput } from "@/lib/schemas/agent-job"
import { formatShortDateTime } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  companyIdSchema,
  opportunityIdSchema,
  personIdSchema,
  sourcingCandidateIdSchema,
} from "@/lib/ids"
import {
  FOLLOW_UP_CONTROL_MESSAGE,
  FOLLOW_UP_EMPTY_MESSAGE,
  FOLLOW_UP_TOO_LONG_MESSAGE,
} from "@/lib/schemas/agent-job"
import { answerRun, decideRun, sendRunMessage, stopRun } from "@/server/agent-os/client"
import {
  followUpRefusalOf,
  launchJob,
  readRunChain,
  type LaunchError,
} from "@/server/crm/agent-jobs"
import { jobRunOf, recordJobRun } from "@/server/crm/job-runs"
import { revalidateCandidateLists, triageSourcingCandidate } from "@/server/crm/sourcing-candidates"
import {
  keepSourcingCandidates,
  type KeepOutcome,
  type KeepRefusal,
} from "@/server/crm/keep-candidates"
import type { CandidateTriageError } from "@/server/crm/sourcing-candidates"
import { fail, ok } from "@/server/result"
import {
  agentOsRun,
  ATTACHMENT_ID,
  QUOTA_RESETS_AT,
  quota,
  rejected,
  RUN_1,
  RUN_2,
  runNotFound,
  unreachable,
} from "@/testing/agent-os-fixtures"

import {
  answerJobRun,
  decideJobRun,
  dropCandidates,
  followUpJobRun,
  keepCandidates,
  launchAddLead,
  launchCompanyJob,
  launchLeadJob,
  launchMissionJob,
  launchPageJob,
  readJobRunChain,
  stopJobRun,
} from "./agent-jobs"
import type { MissionJobInput, PageJobInput } from "./agent-jobs.types"

const COMPANY_ID = "company-1"
const PERSON_ID = "person-1"
const OPPORTUNITY_ID = "opportunity-1"
const C1 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9c01"
const C2 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9c02"
const C3 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9c03"
const CLICK_KEY = "click-1"
const UNREADABLE_MESSAGE =
  "Nom ou entreprise illisible pour l'agent : ajoutez-le par « Nouveau lead »"
const CONFLICT_MESSAGE = "Le run a changé entre-temps, le fil se recharge"
const QUOTA_MESSAGE = `Quota atteint, reprise possible le ${formatShortDateTime(QUOTA_RESETS_AT)}`

const enrichJobRun = () => ({
  job: "ENRICH_COMPANY" as const,
  target: { kind: "company" as const, companyId: companyIdSchema.parse(COMPANY_ID) },
})

const refused = (error: LaunchError) => fail(error)

const LAUNCH_REFUSALS = [
  ["a run already active", { code: "run_active", job: "ENRICH_COMPANY" }, "run_active"],
  ["a quota refusal", { code: "agent_os", error: quota().error }, "quota"],
  ["an unreachable agent-os", { code: "agent_os", error: unreachable().error }, "unreachable"],
] as const satisfies readonly (readonly [string, LaunchError, string])[]

const LAUNCH_MESSAGES = {
  run_active: "Un run « Enrichissement » est déjà en cours pour cette fiche",
  quota: QUOTA_MESSAGE,
  unreachable: "agent-os ne répond pas, réessayez plus tard",
} as const

const launchedRun = () => ({ runId: RUN_1, targetKind: "company" as const })

const triaged = (id: string) => ok({ id: sourcingCandidateIdSchema.parse(id) })

beforeEach(() => {
  vi.mocked(triageSourcingCandidate).mockResolvedValue(triaged(C1))
  vi.mocked(jobRunOf).mockResolvedValue(enrichJobRun())
  vi.mocked(followUpRefusalOf).mockResolvedValue(null)
  vi.mocked(launchJob).mockResolvedValue(ok(launchedRun()))
})

describe("launchCompanyJob", () => {
  it("launches the job through the domain, then revalidates the companies and logs the launch", async () => {
    const result = await launchCompanyJob("PREFILL_LEGAL_ENTITY", COMPANY_ID, "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(launchJob).toHaveBeenCalledWith(
      { job: "PREFILL_LEGAL_ENTITY", companyId: COMPANY_ID },
      "key-1",
    )
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_COMPANIES_PATH, "layout")
    expect(log.info).toHaveBeenCalledWith({
      event: "agent_job:launched",
      job: "PREFILL_LEGAL_ENTITY",
      target: "company",
      runId: RUN_1,
    })
  })

  it.each([
    [
      "a company deleted in the meantime",
      { code: "company_gone" },
      "Cette entreprise a été supprimée",
    ],
    [
      "the owner company",
      { code: "own_company" },
      "Votre société : son entité légale se saisit à la main",
    ],
  ] as const)(
    "renders the domain refusal for %s, revalidating nothing",
    async (_label, error, message) => {
      vi.mocked(launchJob).mockResolvedValueOnce(refused(error))

      const result = await launchCompanyJob("PREFILL_LEGAL_ENTITY", COMPANY_ID, "key-1")

      expect(result).toEqual({ ok: false, message })
      expect(revalidatePath).not.toHaveBeenCalled()
      expect(log.warn).toHaveBeenCalledWith({
        event: "agent_job:launch_failed",
        job: "PREFILL_LEGAL_ENTITY",
        reason: error.code,
      })
    },
  )

  it.each(LAUNCH_REFUSALS)(
    "renders %s from the guard or agent-os, revalidating nothing",
    async (_label, error, reason) => {
      vi.mocked(launchJob).mockResolvedValueOnce(refused(error))

      const result = await launchCompanyJob("ENRICH_COMPANY", COMPANY_ID, "key-1")

      expect(result).toEqual({ ok: false, message: LAUNCH_MESSAGES[reason] })
      expect(revalidatePath).not.toHaveBeenCalled()
      expect(log.warn).toHaveBeenCalledWith({
        event: "agent_job:launch_failed",
        job: "ENRICH_COMPANY",
        reason,
      })
    },
  )

  it("refuses an idempotency key that agent-os would not accept, without launching", async () => {
    const result = await launchCompanyJob("ENRICH_COMPANY", COMPANY_ID, "key with spaces")

    expect(result.ok).toBe(false)
    expect(launchJob).not.toHaveBeenCalled()
  })

  it("refuses a company id that is not one, without launching", async () => {
    const result = await launchCompanyJob("ENRICH_COMPANY", "", "key-1")

    expect(result).toEqual({ ok: false, message: "Demande invalide" })
    expect(launchJob).not.toHaveBeenCalled()
  })
})

describe("launchLeadJob", () => {
  it("launches the qualification through the domain and revalidates the leads", async () => {
    const result = await launchLeadJob(PERSON_ID, "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(launchJob).toHaveBeenCalledWith(
      { job: "QUALIFY_LEAD", personId: personIdSchema.parse(PERSON_ID) },
      "key-1",
    )
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_LEADS_PATH, "layout")
  })

  it.each([
    [
      "a lead who opted out",
      { code: "opted_out" },
      "Ce lead est en opposition : aucun job ne le traite",
    ],
    ["a lead deleted in the meantime", { code: "lead_gone" }, "Ce lead a été supprimé"],
    [
      "an addition running on the same lead",
      { code: "run_active", job: "ADD_LEAD" },
      "Un run « Ajout de lead » est déjà en cours pour cette fiche",
    ],
  ] as const)("renders %s", async (_label, error, message) => {
    vi.mocked(launchJob).mockResolvedValueOnce(refused(error))

    const result = await launchLeadJob(PERSON_ID, "key-1")

    expect(result).toEqual({ ok: false, message })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})

describe("launchAddLead", () => {
  it("launches the addition with its company and name, and revalidates nothing", async () => {
    const result = await launchAddLead({ name: "Jane Doe", company: "Acme" }, "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(launchJob).toHaveBeenCalledWith(
      { job: "ADD_LEAD", name: "Jane Doe", company: "Acme" },
      "key-1",
    )
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("launches an addition without a name", async () => {
    await launchAddLead({ name: null, company: "Acme" }, "key-1")

    expect(launchJob).toHaveBeenCalledWith(
      { job: "ADD_LEAD", name: null, company: "Acme" },
      "key-1",
    )
  })

  it.each([
    ["no input", null],
    ["a company that is not a text", { name: null, company: 42 }],
    ["a name that is not a text", { name: 42, company: "Acme" }],
  ])("refuses %s as a demand it cannot read, without launching", async (_label, forged) => {
    const result = await launchAddLead(forged as unknown as AddLeadInput, "key-1")

    expect(result).toEqual({ ok: false, message: "Demande invalide" })
    expect(launchJob).not.toHaveBeenCalled()
  })

  it.each([
    ["a double quote", 'Acme "Corp"'],
    ["a line feed", "Acme\nCorp"],
    ["201 characters", "a".repeat(201)],
    ["only spaces", "   "],
  ])("refuses a company with %s, without launching", async (_label, company) => {
    const result = await launchAddLead({ name: null, company }, "key-1")

    expect(result.ok).toBe(false)
    expect(launchJob).not.toHaveBeenCalled()
  })
})

describe("launchPageJob", () => {
  it("launches the weekly review with its friday and revalidates the weekly reviews", async () => {
    const result = await launchPageJob({ job: "WEEKLY_REVIEW", friday: "2026-11-27" }, "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(launchJob).toHaveBeenCalledWith({ job: "WEEKLY_REVIEW", friday: "2026-11-27" }, "key-1")
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_WEEKLY_REVIEWS_PATH, "layout")
  })

  it.each([
    ["SOURCE_LEADS", ADMIN_LEADS_PATH],
    ["DAILY_REVIEW", ADMIN_PROSPECTING_ACTIONS_PATH],
  ] as const)("launches %s and revalidates its screen", async (job, path) => {
    const result = await launchPageJob({ job }, "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(launchJob).toHaveBeenCalledWith({ job }, "key-1")
    expect(revalidatePath).toHaveBeenCalledWith(path, "layout")
  })

  it("renders the job of the run that is already active", async () => {
    vi.mocked(launchJob).mockResolvedValueOnce(refused({ code: "run_active", job: "SOURCE_LEADS" }))

    const result = await launchPageJob({ job: "SOURCE_LEADS" }, "key-1")

    expect(result).toEqual({
      ok: false,
      message: "Un run « Sourcing » est déjà en cours pour cette fiche",
    })
  })

  it.each([
    ["a record job", { job: "ENRICH_COMPANY", companyId: "company-1" }],
    ["an addition", { job: "ADD_LEAD", company: 'x"y', name: null }],
    ["an unknown job", { job: "DROP_TABLE" }],
    ["a missing job", {}],
    ["no input", null],
  ])("refuses a forged input carrying %s, without launching", async (_label, forged) => {
    const result = await launchPageJob(forged as unknown as PageJobInput, "key-1")

    expect(result).toEqual({ ok: false, message: "Demande invalide" })
    expect(launchJob).not.toHaveBeenCalled()
  })

  it("launches only the fields of a page job", async () => {
    const forged = { job: "DAILY_REVIEW", companyId: "company-1" } as unknown as PageJobInput

    await launchPageJob(forged, "key-1")

    expect(launchJob).toHaveBeenCalledWith({ job: "DAILY_REVIEW" }, "key-1")
  })

  it.each(["2026-11-26", "2026-02-31", "not-a-day"])(
    "refuses the review day %s without launching",
    async (friday) => {
      const result = await launchPageJob({ job: "WEEKLY_REVIEW", friday }, "key-1")

      expect(result).toEqual({ ok: false, message: "Date de revue invalide" })
      expect(launchJob).not.toHaveBeenCalled()
    },
  )
})

describe("launchMissionJob", () => {
  it("launches a mission job through the domain and revalidates the mission pages", async () => {
    const result = await launchMissionJob(
      { job: "MISSION_CRA", opportunityId: OPPORTUNITY_ID, day: "2027-03-01" },
      "key-1",
    )

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(launchJob).toHaveBeenCalledWith(
      {
        job: "MISSION_CRA",
        opportunityId: opportunityIdSchema.parse(OPPORTUNITY_ID),
        day: "2027-03-01",
      },
      "key-1",
    )
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
  })

  it.each(["MISSION_DAILY_REVIEW", "MISSION_DAILY_WRAP"] as const)(
    "launches %s on the mission only",
    async (job) => {
      const forged = { job, opportunityId: OPPORTUNITY_ID, day: "2027-03-03" }

      const result = await launchMissionJob(forged, "key-1")

      expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
      expect(launchJob).toHaveBeenCalledWith(
        { job, opportunityId: opportunityIdSchema.parse(OPPORTUNITY_ID) },
        "key-1",
      )
    },
  )

  it.each(["2027-03-03", "2027-02-29", "not-a-day"])(
    "refuses a weekly report launch whose day %s is not a Monday",
    async (day) => {
      const result = await launchMissionJob(
        { job: "MISSION_CRA", opportunityId: OPPORTUNITY_ID, day },
        "key-1",
      )

      expect(result).toEqual({ ok: false, message: "Date de semaine invalide" })
      expect(launchJob).not.toHaveBeenCalled()
    },
  )

  it("names the mission when one of its runs is already active", async () => {
    vi.mocked(launchJob).mockResolvedValueOnce(
      refused({ code: "run_active", job: "MISSION_DAILY_REVIEW" }),
    )

    const result = await launchMissionJob(
      { job: "MISSION_DAILY_WRAP", opportunityId: OPPORTUNITY_ID },
      "key-1",
    )

    expect(result).toEqual({
      ok: false,
      message: "Un run « Revue du matin » est déjà en cours pour cette mission",
    })
  })

  it("tells that the mission no longer exists", async () => {
    vi.mocked(launchJob).mockResolvedValueOnce(refused({ code: "mission_gone" }))

    const result = await launchMissionJob(
      { job: "MISSION_DAILY_REVIEW", opportunityId: OPPORTUNITY_ID },
      "key-1",
    )

    expect(result).toEqual({ ok: false, message: "Cette mission n'existe plus" })
  })

  it.each([
    ["a page job", { job: "DAILY_REVIEW" }],
    ["a missing opportunity", { job: "MISSION_DAILY_REVIEW" }],
    ["an empty opportunity", { job: "MISSION_DAILY_WRAP", opportunityId: "" }],
    ["a weekly report without day", { job: "MISSION_CRA", opportunityId: OPPORTUNITY_ID }],
    ["no input", null],
  ])("refuses a forged input carrying %s, without launching", async (_label, forged) => {
    const result = await launchMissionJob(forged as unknown as MissionJobInput, "key-1")

    expect(result.ok).toBe(false)
    expect(launchJob).not.toHaveBeenCalled()
  })

  it("refuses an invalid idempotency key without launching", async () => {
    const result = await launchMissionJob(
      { job: "MISSION_DAILY_REVIEW", opportunityId: OPPORTUNITY_ID },
      "",
    )

    expect(result).toEqual({ ok: false, message: "Demande invalide" })
    expect(launchJob).not.toHaveBeenCalled()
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
    expect(answerRun).toHaveBeenNthCalledWith(1, RUN_1, choice, [])
    expect(answerRun).toHaveBeenNthCalledWith(2, RUN_1, text, [])
  })

  it("sends the attachment ids with the answer", async () => {
    vi.mocked(answerRun).mockResolvedValueOnce(ok(agentOsRun({ id: RUN_1 })))
    const answers: AnswerIn["answers"] = { Q: { kind: "text", text: "Garde Acme" } }

    await answerJobRun(RUN_1, answers, [ATTACHMENT_ID])

    expect(answerRun).toHaveBeenCalledWith(RUN_1, answers, [ATTACHMENT_ID])
  })

  it("refuses attachments without a typed answer, without calling agent-os", async () => {
    const result = await answerJobRun(RUN_1, { Q: { kind: "choice", labels: ["Accepter"] } }, [
      ATTACHMENT_ID,
    ])

    expect(result).toEqual({ ok: false, message: "Demande invalide" })
    expect(answerRun).not.toHaveBeenCalled()
  })

  it("reports an unavailable attachment as its own reason, not as a run conflict", async () => {
    vi.mocked(answerRun).mockResolvedValueOnce(rejected("attachment_unavailable", 409))

    const result = await answerJobRun(RUN_1, { Q: { kind: "text", text: "oui" } }, [ATTACHMENT_ID])

    expect(result).toStrictEqual({
      ok: false,
      message: ATTACHMENT_UNAVAILABLE_MESSAGE,
      reason: "attachment_unavailable",
    })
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
    expect(sendRunMessage).toHaveBeenCalledWith(RUN_1, "Ajoute le secteur", "key-1", [])
    expect(recordJobRun).toHaveBeenCalledWith({ runId: RUN_2, ...enrichJobRun() })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_COMPANIES_PATH, "layout")
  })

  it.each([
    ["a lead", { kind: "person", personId: personIdSchema.parse(PERSON_ID) }, ADMIN_LEADS_PATH],
    [
      "a candidate",
      { kind: "candidate", candidateId: sourcingCandidateIdSchema.parse(C1) },
      ADMIN_SOURCING_PATH,
    ],
  ] as const)(
    "revalidates the screen that reads the last run of %s",
    async (_label, target, path) => {
      vi.mocked(jobRunOf).mockResolvedValueOnce({ job: "ADD_LEAD", target })
      vi.mocked(sendRunMessage).mockResolvedValueOnce(ok(agentOsRun({ id: RUN_2 })))

      await followUpJobRun(RUN_1, "Ajoute le secteur", "key-1")

      expect(revalidatePath).toHaveBeenCalledTimes(1)
      expect(revalidatePath).toHaveBeenCalledWith(path, "layout")
    },
  )

  it.each([
    [
      "a lead who opted out",
      { code: "opted_out" },
      "Ce lead est en opposition : aucun job ne le traite",
    ],
    [
      "a record with a run already active",
      { code: "run_active", job: "ENRICH_COMPANY" },
      LAUNCH_MESSAGES.run_active,
    ],
  ] as const)("refuses the follow-up on %s without sending it", async (_label, error, message) => {
    vi.mocked(followUpRefusalOf).mockResolvedValueOnce(error)

    const result = await followUpJobRun(RUN_1, "Ajoute le secteur", "key-1")

    expect(result).toEqual({ ok: false, message })
    expect(followUpRefusalOf).toHaveBeenCalledWith(enrichJobRun())
    expect(sendRunMessage).not.toHaveBeenCalled()
    expect(recordJobRun).not.toHaveBeenCalled()
  })

  it("revalidates nothing for the follow-up of a page job", async () => {
    vi.mocked(jobRunOf).mockResolvedValueOnce({ job: "DAILY_REVIEW", target: { kind: "page" } })
    vi.mocked(sendRunMessage).mockResolvedValueOnce(ok(agentOsRun({ id: RUN_2 })))

    await followUpJobRun(RUN_1, "Ajoute le secteur", "key-1")

    expect(revalidatePath).not.toHaveBeenCalled()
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

    expect(sendRunMessage).toHaveBeenCalledWith(RUN_1, "Ligne 1\nLigne 2", "key-1", [])
  })

  it("sends the attachment ids with the follow-up", async () => {
    vi.mocked(sendRunMessage).mockResolvedValueOnce(ok(agentOsRun({ id: RUN_2 })))

    await followUpJobRun(RUN_1, "Ajoute le secteur", "key-1", [ATTACHMENT_ID])

    expect(sendRunMessage).toHaveBeenCalledWith(RUN_1, "Ajoute le secteur", "key-1", [
      ATTACHMENT_ID,
    ])
  })

  it("reports an unavailable attachment of a follow-up and records nothing", async () => {
    vi.mocked(sendRunMessage).mockResolvedValueOnce(rejected("attachment_unavailable", 409))

    const result = await followUpJobRun(RUN_1, "Ajoute le secteur", "key-1", [ATTACHMENT_ID])

    expect(result).toStrictEqual({
      ok: false,
      message: ATTACHMENT_UNAVAILABLE_MESSAGE,
      reason: "attachment_unavailable",
    })
    expect(recordJobRun).not.toHaveBeenCalled()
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

const launchedKeep = (id: string, triage: CandidateTriageError | null = null): KeepOutcome => ({
  kind: "launched",
  id: sourcingCandidateIdSchema.parse(id),
  triage,
})

const refusedKeep = (id: string, refusal: KeepRefusal, companyName = "Acme"): KeepOutcome => ({
  kind: "refused",
  id: sourcingCandidateIdSchema.parse(id),
  companyName,
  refusal,
})

describe("keepCandidates", () => {
  it("hands the selection and the click key to the domain, then counts and logs the launches", async () => {
    vi.mocked(keepSourcingCandidates).mockResolvedValueOnce([launchedKeep(C1), launchedKeep(C2)])

    const result = await keepCandidates([C1, C2, C1], CLICK_KEY)

    expect(result).toEqual({ ok: true, value: { launched: 2, failures: [] } })
    expect(keepSourcingCandidates).toHaveBeenCalledWith([C1, C2], CLICK_KEY, expect.any(Date))
    expect(revalidateCandidateLists).toHaveBeenCalledTimes(1)
    expect(log.info).toHaveBeenCalledWith({
      event: "agent_job:candidates_kept",
      launched: 2,
      failed: 0,
    })
  })

  it.each([
    ["a candidate that is gone", { code: "candidate_gone" }, "Candidat introuvable"],
    ["a discarded candidate", { code: "already_dropped" }, "Candidat déjà écarté"],
    ["a candidate already kept", { code: "already_kept" }, "Candidat déjà gardé"],
    ["an addition already running", { code: "addition_running" }, "Ajout déjà en cours"],
    ["an addition agent-os would refuse", { code: "unreadable" }, UNREADABLE_MESSAGE],
    [
      "a run that cannot be read",
      { code: "read_failed", error: unreachable().error },
      LAUNCH_MESSAGES.unreachable,
    ],
    [
      "a launch refused for an active run",
      { code: "launch_failed", error: { code: "run_active", job: "ADD_LEAD" } },
      "Ajout déjà en cours",
    ],
    [
      "a launch refused by agent-os",
      { code: "launch_failed", error: { code: "agent_os", error: quota().error } },
      QUOTA_MESSAGE,
    ],
    [
      "a launch skipped after the quota",
      { code: "quota_exhausted", error: quota().error },
      QUOTA_MESSAGE,
    ],
  ] as const satisfies readonly (readonly [string, KeepRefusal, string])[])(
    "renders %s as the failure of its candidate",
    async (_label, refusal, message) => {
      vi.mocked(keepSourcingCandidates).mockResolvedValueOnce([
        launchedKeep(C1),
        refusedKeep(C2, refusal, "Globex"),
      ])

      const result = await keepCandidates([C1, C2], CLICK_KEY)

      expect(result).toEqual({
        ok: true,
        value: { launched: 1, failures: [{ candidateId: C2, companyName: "Globex", message }] },
      })
    },
  )

  it("logs the refused launch and the triage that failed after a launch, without failing the click", async () => {
    vi.mocked(keepSourcingCandidates).mockResolvedValueOnce([
      launchedKeep(C1, { code: "already_triaged", status: "GARDE" }),
      refusedKeep(C2, { code: "launch_failed", error: { code: "agent_os", error: quota().error } }),
    ])

    await keepCandidates([C1, C2], CLICK_KEY)

    expect(log.warn).toHaveBeenCalledWith({
      event: "agent_job:candidate_triage_failed",
      reason: "already_triaged",
    })
    expect(log.warn).toHaveBeenCalledWith({
      event: "agent_job:launch_failed",
      job: "ADD_LEAD",
      reason: "quota",
    })
  })

  it("refuses a selection or a click key that is not valid, without calling the domain", async () => {
    const results = [
      await keepCandidates(["not-a-uuid"], CLICK_KEY),
      await keepCandidates([C1], "key with spaces"),
    ]

    expect(results).toEqual([
      { ok: false, message: "Demande invalide" },
      { ok: false, message: "Demande invalide" },
    ])
    expect(keepSourcingCandidates).not.toHaveBeenCalled()
  })
})

describe("dropCandidates", () => {
  it("discards each candidate and counts only the ones that were triaged", async () => {
    vi.mocked(triageSourcingCandidate)
      .mockResolvedValueOnce(triaged(C1))
      .mockResolvedValueOnce(fail({ code: "already_triaged", status: "ECARTE" }))
      .mockResolvedValueOnce(fail({ code: "not_found" }))

    const result = await dropCandidates([C1, C2, C3])

    expect(result).toEqual({ ok: true, value: { dropped: 1 } })
    for (const id of [C1, C2, C3]) {
      expect(triageSourcingCandidate).toHaveBeenCalledWith(id, "ECARTE", expect.any(Date))
    }
    expect(revalidateCandidateLists).toHaveBeenCalledTimes(1)
    expect(log.info).toHaveBeenCalledWith({ event: "agent_job:candidates_dropped", dropped: 1 })
  })

  it("refuses a selection that is not valid, without triaging", async () => {
    const result = await dropCandidates(["not-a-uuid"])

    expect(result).toEqual({ ok: false, message: "Demande invalide" })
    expect(triageSourcingCandidate).not.toHaveBeenCalled()
  })
})

describe("authentication", () => {
  it("calls no agent-os function when the session is refused", async () => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error("unauthorized"))
    const answers: AnswerIn["answers"] = { Q: { kind: "text", text: "oui" } }

    const calls = [
      launchCompanyJob("ENRICH_COMPANY", COMPANY_ID, "key-1"),
      launchLeadJob(PERSON_ID, "key-1"),
      launchAddLead({ name: null, company: "Acme" }, "key-1"),
      launchPageJob({ job: "DAILY_REVIEW" }, "key-1"),
      keepCandidates([C1], CLICK_KEY),
      dropCandidates([C1]),
      answerJobRun(RUN_1, answers),
      decideJobRun(RUN_1, "approval-1", "approve"),
      stopJobRun(RUN_1),
      followUpJobRun(RUN_1, "Ajoute le secteur", "key-1"),
      readJobRunChain(RUN_1),
    ]

    for (const call of calls) await expect(call).rejects.toThrow("unauthorized")
    const guarded = [
      launchJob,
      triageSourcingCandidate,
      keepSourcingCandidates,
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
