import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/server/agent-os/client", async (original) => ({
  ...(await original<typeof import("@/server/agent-os/client")>()),
  createRun: vi.fn(),
  getRun: vi.fn(),
}))

import type { CandidateStatus } from "@/generated/prisma/client"
import { createRun, getRun, type AgentOsRun } from "@/server/agent-os/client"
import { ok } from "@/server/result"
import { agentOsRun, quota, runNotFound, unreachable } from "@/testing/agent-os-fixtures"
import {
  candidateIdOf,
  prisma,
  resetDatabase,
  seedSourcingCandidate,
  storedCandidate,
} from "@/testing/prisma"

import { recordJobRun } from "./job-runs"
import { keepSourcingCandidates, type KeepOutcome } from "./keep-candidates"

const RUN_1 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b11"
const CLICK_KEY = "click-1"
const NOW = new Date("2026-11-30T10:00:00Z")

const created = (id: string) => ok({ run: agentOsRun({ id }), created: true })

async function seedCandidate(
  status: CandidateStatus,
  overrides: Parameters<typeof seedSourcingCandidate>[0] = {},
) {
  const candidate = await seedSourcingCandidate({
    status,
    sourceUrl: `https://jobs.example.com/offres/${crypto.randomUUID()}`,
    ...overrides,
  })
  return candidateIdOf(candidate)
}

// Un candidat dont l'ajout a déjà un run ; agent-os le lit dans l'état donné.
async function withAdditionRun(id: ReturnType<typeof candidateIdOf>, run: Partial<AgentOsRun>) {
  await recordJobRun({
    runId: RUN_1,
    job: "ADD_LEAD",
    target: { kind: "candidate", candidateId: id },
  })
  vi.mocked(getRun).mockResolvedValue(ok(agentOsRun({ id: RUN_1, ...run })))
}

const FAILED_ADDITION = {
  status: "failed",
  request: { type: "add_lead", company: "Globex", name: "John Roe" },
} as const satisfies Partial<AgentOsRun>

const refusalOf = (outcome: KeepOutcome | undefined) =>
  outcome?.kind === "refused" ? outcome.refusal : null

const storedStatus = async (id: string) => (await storedCandidate(id)).status

beforeEach(async () => {
  await resetDatabase()
  vi.mocked(createRun).mockResolvedValue(created(RUN_1))
})

describe("keepSourcingCandidates on a candidate to triage", () => {
  it("launches the addition with the company and the contact, then triages the candidate", async () => {
    const id = await seedCandidate("A_TRIER", { companyName: "Acme", contactName: "Jane Doe" })

    const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(outcomes).toEqual([{ kind: "launched", id, triage: null }])
    expect(createRun).toHaveBeenCalledWith(
      { type: "add_lead", company: "Acme", name: "Jane Doe" },
      expect.stringMatching(/^[0-9a-f]{64}$/),
    )
    expect(await storedStatus(id)).toBe("GARDE")
  })

  it("launches the addition before the triage that erases the contact", async () => {
    const id = await seedCandidate("A_TRIER", { contactName: "Jane Doe" })
    const statusAtLaunch: CandidateStatus[] = []
    vi.mocked(createRun).mockImplementationOnce(async () => {
      statusAtLaunch.push(await storedStatus(id))
      return created(RUN_1)
    })

    await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(statusAtLaunch).toEqual(["A_TRIER"])
  })

  it("sends no name for a candidate without contact", async () => {
    const id = await seedCandidate("A_TRIER", { contactName: null })

    await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(createRun).toHaveBeenCalledWith(
      { type: "add_lead", company: "Acme" },
      expect.any(String),
    )
  })

  it("refuses a company agent-os would not read without calling it, and launches the next one", async () => {
    const unreadable = await seedCandidate("A_TRIER", { companyName: 'Acme "Labs"' })
    const readable = await seedCandidate("A_TRIER", { companyName: "Globex" })

    const outcomes = await keepSourcingCandidates([unreadable, readable], CLICK_KEY, NOW)

    expect(outcomes).toEqual([
      {
        kind: "refused",
        id: unreadable,
        companyName: 'Acme "Labs"',
        refusal: { code: "unreadable" },
      },
      { kind: "launched", id: readable, triage: null },
    ])
    expect(createRun).toHaveBeenCalledTimes(1)
  })

  it("leaves the candidate to triage when agent-os refuses the launch", async () => {
    const id = await seedCandidate("A_TRIER")
    vi.mocked(createRun).mockResolvedValueOnce(unreachable())

    const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(refusalOf(outcomes[0])).toEqual({
      code: "launch_failed",
      error: { code: "agent_os", error: unreachable().error },
    })
    expect(await storedStatus(id)).toBe("A_TRIER")
  })

  it("counts the launch when the triage that follows finds the candidate already discarded", async () => {
    const id = await seedCandidate("A_TRIER")
    vi.mocked(createRun).mockImplementationOnce(async () => {
      await prisma.sourcingCandidate.update({ where: { id }, data: { status: "ECARTE" } })
      return created(RUN_1)
    })

    const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(outcomes).toEqual([
      { kind: "launched", id, triage: { code: "already_triaged", status: "ECARTE" } },
    ])
  })

  it("stops launching at the quota and renders it for the next candidates", async () => {
    const [first, second, third] = [
      await seedCandidate("A_TRIER", { companyName: "Acme" }),
      await seedCandidate("A_TRIER", { companyName: "Globex" }),
      await seedCandidate("A_TRIER", { companyName: "Initech" }),
    ]
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1)).mockResolvedValueOnce(quota())

    const outcomes = await keepSourcingCandidates([first, second, third], CLICK_KEY, NOW)

    expect(outcomes.map((outcome) => outcome.kind)).toEqual(["launched", "refused", "refused"])
    expect(refusalOf(outcomes[1])).toEqual({
      code: "launch_failed",
      error: { code: "agent_os", error: quota().error },
    })
    expect(refusalOf(outcomes[2])).toEqual({ code: "quota_exhausted", error: quota().error })
    expect(createRun).toHaveBeenCalledTimes(2)
    expect(await storedStatus(third)).toBe("A_TRIER")
  })

  it("gives two candidates of one click two keys, and the same candidate replayed the same key", async () => {
    const first = await seedCandidate("A_TRIER")
    const second = await seedCandidate("A_TRIER")
    const keys = () => vi.mocked(createRun).mock.calls.map(([, key]) => key)

    await keepSourcingCandidates([first, second], CLICK_KEY, NOW)
    // Le rejeu d'un double clic part du même état : sans run enregistré, candidat encore à trier.
    await prisma.crmJobRun.deleteMany()
    await prisma.sourcingCandidate.update({ where: { id: first }, data: { status: "A_TRIER" } })
    await keepSourcingCandidates([first], CLICK_KEY, NOW)

    expect(keys()[0]).not.toBe(keys()[1])
    expect(keys()[0]).toBe(keys()[2])
  })
})

describe("keepSourcingCandidates on a candidate to triage that already has an addition", () => {
  it("refuses it while the addition runs, leaving it to triage", async () => {
    const id = await seedCandidate("A_TRIER")
    await withAdditionRun(id, { status: "running" })

    const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(refusalOf(outcomes[0])).toEqual({ code: "addition_running" })
    expect(createRun).not.toHaveBeenCalled()
    expect(await storedStatus(id)).toBe("A_TRIER")
  })

  it("refuses it as already kept once the addition is done", async () => {
    const id = await seedCandidate("A_TRIER")
    await withAdditionRun(id, { status: "done" })

    const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(refusalOf(outcomes[0])).toEqual({ code: "already_kept" })
    expect(createRun).not.toHaveBeenCalled()
  })

  it.each(["failed", "interrupted"] as const)(
    "relaunches it from the request of its %s run, then triages it",
    async (status) => {
      const id = await seedCandidate("A_TRIER", { companyName: "Acme", contactName: null })
      await withAdditionRun(id, { ...FAILED_ADDITION, status })

      const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

      expect(outcomes).toEqual([{ kind: "launched", id, triage: null }])
      expect(createRun).toHaveBeenCalledWith(
        { type: "add_lead", company: "Globex", name: "John Roe" },
        expect.any(String),
      )
      expect(await storedStatus(id)).toBe("GARDE")
    },
  )

  it("launches it normally with its own company and contact when agent-os purged the run", async () => {
    const id = await seedCandidate("A_TRIER", { companyName: "Acme", contactName: "Jane Doe" })
    await withAdditionRun(id, {})
    vi.mocked(getRun).mockResolvedValue(runNotFound())

    const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(outcomes).toEqual([{ kind: "launched", id, triage: null }])
    expect(createRun).toHaveBeenCalledWith(
      { type: "add_lead", company: "Acme", name: "Jane Doe" },
      expect.any(String),
    )
  })

  it("refuses it without launching when the run cannot be read", async () => {
    const id = await seedCandidate("A_TRIER")
    await withAdditionRun(id, {})
    vi.mocked(getRun).mockResolvedValue(unreachable())

    const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(refusalOf(outcomes[0])).toEqual({ code: "read_failed", error: unreachable().error })
    expect(createRun).not.toHaveBeenCalled()
  })
})

describe("keepSourcingCandidates on a kept candidate", () => {
  it("relaunches the addition whose run failed, from the request of that run, without triaging", async () => {
    const id = await seedCandidate("GARDE", { companyName: "Acme", contactName: null })
    await withAdditionRun(id, FAILED_ADDITION)

    const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(outcomes).toEqual([{ kind: "launched", id, triage: null }])
    expect(createRun).toHaveBeenCalledWith(
      { type: "add_lead", company: "Globex", name: "John Roe" },
      expect.any(String),
    )
  })

  it.each([
    ["is still running", "running", { code: "addition_running" }],
    ["is done", "done", { code: "already_kept" }],
  ] as const)("refuses it when its addition %s", async (_label, status, refusal) => {
    const id = await seedCandidate("GARDE")
    await withAdditionRun(id, { status })

    const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(refusalOf(outcomes[0])).toEqual(refusal)
    expect(createRun).not.toHaveBeenCalled()
  })

  it.each([
    ["no run", () => Promise.resolve()],
    [
      "a purged run",
      async (id: ReturnType<typeof candidateIdOf>) => {
        await withAdditionRun(id, {})
        vi.mocked(getRun).mockResolvedValue(runNotFound())
      },
    ],
  ] as const)("refuses it as already kept with %s", async (_label, arrange) => {
    const id = await seedCandidate("GARDE")
    await arrange(id)

    const outcomes = await keepSourcingCandidates([id], CLICK_KEY, NOW)

    expect(refusalOf(outcomes[0])).toEqual({ code: "already_kept" })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("launches the other candidates when one started its addition in another tab", async () => {
    const running = await seedCandidate("GARDE")
    const toTriage = await seedCandidate("A_TRIER")
    await withAdditionRun(running, { status: "queued" })

    const outcomes = await keepSourcingCandidates([running, toTriage], CLICK_KEY, NOW)

    expect(outcomes.map((outcome) => outcome.kind)).toEqual(["refused", "launched"])
    expect(createRun).toHaveBeenCalledTimes(1)
  })
})

describe("keepSourcingCandidates on a candidate it cannot keep", () => {
  it("renders a candidate that is gone or already discarded, launching nothing", async () => {
    const discarded = await seedCandidate("ECARTE", { companyName: "Acme" })
    const gone = await seedCandidate("A_TRIER")
    await prisma.sourcingCandidate.delete({ where: { id: gone } })

    const outcomes = await keepSourcingCandidates([gone, discarded], CLICK_KEY, NOW)

    expect(outcomes).toEqual([
      { kind: "refused", id: gone, companyName: "", refusal: { code: "candidate_gone" } },
      { kind: "refused", id: discarded, companyName: "Acme", refusal: { code: "already_dropped" } },
    ])
    expect(createRun).not.toHaveBeenCalled()
  })
})
