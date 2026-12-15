import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/prisma", async () => {
  const { mockPrismaClient } = await import("@/testing/prisma-mock")
  return {
    prisma: mockPrismaClient({
      workstream: { count: vi.fn() },
    }),
  }
})
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/missions/workstreams", () => ({
  createWorkstream: vi.fn(),
  updateWorkstream: vi.fn(),
  setWorkstreamStatus: vi.fn(),
  deleteWorkstream: vi.fn(),
}))
vi.mock("@/server/missions/workstream-links", () => ({
  linkWorkstreams: vi.fn(),
  unlinkWorkstreams: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"
import { getCurrentUser } from "@/lib/get-current-user"
import { workstreamIdSchema } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { linkWorkstreams, unlinkWorkstreams } from "@/server/missions/workstream-links"
import {
  createWorkstream,
  deleteWorkstream,
  setWorkstreamStatus,
  updateWorkstream,
} from "@/server/missions/workstreams"
import { fail, ok } from "@/server/result"
import { objectMatch } from "@/testing/matchers"

import {
  createWorkstreamAction,
  deleteWorkstreamAction,
  linkWorkstreamsAction,
  setWorkstreamStatusAction,
  unlinkWorkstreamsAction,
  updateWorkstreamAction,
} from "./workstreams"
import { initialWorkstreamFormState } from "./workstreams.types"

const VERSION = "2026-01-01T00:00:00.000Z"
const WORKSTREAM_ID = workstreamIdSchema.parse("workstream-1")

const BASE_FIELDS = {
  version: VERSION,
  title: "Migration du back-office",
  priority: "HAUTE",
  estimatedDays: "12.5",
  takenOn: "",
  details: "",
}

function buildFormData(
  types: readonly string[] = ["DEVELOPPEMENT"],
  overrides: Record<string, string> = {},
) {
  const data = new FormData()
  for (const [key, value] of Object.entries({ ...BASE_FIELDS, ...overrides })) {
    data.set(key, value)
  }
  for (const type of types) data.append("types", type)
  return data
}

beforeEach(() => {
  vi.mocked(createWorkstream).mockResolvedValue(ok({ id: WORKSTREAM_ID }))
  vi.mocked(updateWorkstream).mockResolvedValue(ok({ id: WORKSTREAM_ID }))
  vi.mocked(setWorkstreamStatus).mockResolvedValue(ok(true))
  vi.mocked(deleteWorkstream).mockResolvedValue(ok({ linkedWorkstreamIds: [], removedFiles: [] }))
  vi.mocked(linkWorkstreams).mockResolvedValue(ok(true))
  vi.mocked(unlinkWorkstreams).mockResolvedValue(ok(true))
})

describe("authentication", () => {
  it.each([
    [
      "createWorkstreamAction",
      () => createWorkstreamAction("o1", initialWorkstreamFormState, buildFormData()),
    ],
    [
      "updateWorkstreamAction",
      () => updateWorkstreamAction("w1", initialWorkstreamFormState, buildFormData()),
    ],
    ["setWorkstreamStatusAction", () => setWorkstreamStatusAction("w1", "FAIT")],
    ["deleteWorkstreamAction", () => deleteWorkstreamAction("w1")],
    ["linkWorkstreamsAction", () => linkWorkstreamsAction("w1", "w2")],
    ["unlinkWorkstreamsAction", () => unlinkWorkstreamsAction("w1", "w2")],
  ])("%s rejects an anonymous call before any read", async (_name, call) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

    const result = call()

    await expect(result).rejects.toThrow()
    expect(createWorkstream).not.toHaveBeenCalled()
    expect(updateWorkstream).not.toHaveBeenCalled()
    expect(setWorkstreamStatus).not.toHaveBeenCalled()
    expect(deleteWorkstream).not.toHaveBeenCalled()
    expect(linkWorkstreams).not.toHaveBeenCalled()
    expect(unlinkWorkstreams).not.toHaveBeenCalled()
    expect(prisma.workstream.count).not.toHaveBeenCalled()
  })
})

describe("createWorkstreamAction", () => {
  it("hands the parsed fields and today to the domain", async () => {
    await createWorkstreamAction("o1", initialWorkstreamFormState, buildFormData(["CADRAGE"]))

    expect(createWorkstream).toHaveBeenCalledWith(
      "o1",
      objectMatch({ title: "Migration du back-office", types: ["CADRAGE"], estimatedDays: 12.5 }),
      expect.any(Date),
    )
  })

  it("rejects a workstream without type without calling the domain", async () => {
    const state = await createWorkstreamAction("o1", initialWorkstreamFormState, buildFormData([]))

    expect(state.errors.types).toBeDefined()
    expect(createWorkstream).not.toHaveBeenCalled()
  })

  it("refreshes the mission screens after a success", async () => {
    await createWorkstreamAction("o1", initialWorkstreamFormState, buildFormData())

    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
  })

  it.each([
    [{ code: "not_found" }, "opportunity_not_found"],
    [{ code: "opportunity_not_accepted" }, "opportunity_not_accepted"],
  ] as const)(
    "answers %j with the %s message and refreshes the screens",
    async (error, message) => {
      vi.mocked(createWorkstream).mockResolvedValueOnce(fail(error))

      const state = await createWorkstreamAction("o1", initialWorkstreamFormState, buildFormData())

      expect(state.message).toBe(message)
      expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
    },
  )

  it("answers an unexpected failure with an unknown error", async () => {
    vi.mocked(createWorkstream).mockRejectedValueOnce(new Error("database down"))

    const state = await createWorkstreamAction("o1", initialWorkstreamFormState, buildFormData())

    expect(state.message).toBe("unknown_error")
  })
})

describe("updateWorkstreamAction", () => {
  it("hands the form version to the domain", async () => {
    await updateWorkstreamAction("w1", initialWorkstreamFormState, buildFormData())

    expect(updateWorkstream).toHaveBeenCalledWith("w1", objectMatch({ priority: "HAUTE" }), VERSION)
  })

  it("answers a stale record without calling the domain when the version is missing", async () => {
    const data = buildFormData()
    data.delete("version")

    const state = await updateWorkstreamAction("w1", initialWorkstreamFormState, data)

    expect(state.message).toBe("record_stale")
    expect(updateWorkstream).not.toHaveBeenCalled()
  })

  it("answers a vanished workstream and refreshes the screens", async () => {
    vi.mocked(updateWorkstream).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await updateWorkstreamAction("w1", initialWorkstreamFormState, buildFormData())

    expect(state.message).toBe("workstream_not_found")
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
  })
})

describe("setWorkstreamStatusAction", () => {
  it("hands the status to the domain", async () => {
    const state = await setWorkstreamStatusAction("w1", "EN_PAUSE")

    expect(state.ok).toBe(true)
    expect(setWorkstreamStatus).toHaveBeenCalledWith("w1", "EN_PAUSE")
  })

  it("refuses an unknown status without calling the domain", async () => {
    const state = await setWorkstreamStatusAction("w1", "TERMINE")

    expect(state).toEqual({ ok: false, message: "unknown_error" })
    expect(setWorkstreamStatus).not.toHaveBeenCalled()
  })

  it("answers a vanished workstream and refreshes the screens", async () => {
    vi.mocked(setWorkstreamStatus).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await setWorkstreamStatusAction("w1", "FAIT")

    expect(state).toEqual({ ok: false, message: "workstream_not_found" })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
  })
})

describe("deleteWorkstreamAction", () => {
  it("treats an already deleted workstream as deleted", async () => {
    vi.mocked(deleteWorkstream).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await deleteWorkstreamAction("w1")

    expect(state.ok).toBe(true)
  })
})

describe("linkWorkstreamsAction", () => {
  it("hands both workstreams to the domain", async () => {
    const state = await linkWorkstreamsAction("w1", "w2")

    expect(state.ok).toBe(true)
    expect(linkWorkstreams).toHaveBeenCalledWith("w1", "w2")
  })

  it.each([
    [{ code: "self_link" }, "self_link", false],
    [{ code: "link_other_mission" }, "link_other_mission", false],
    [{ code: "already_linked" }, "already_linked", false],
    [{ code: "not_found" }, "workstream_not_found", true],
  ] as const)("answers %j with the %s refusal", async (error, message, refreshes) => {
    vi.mocked(linkWorkstreams).mockResolvedValueOnce(fail(error))

    const state = await linkWorkstreamsAction("w1", "w2")

    expect(state).toEqual({ ok: false, message })
    expect(vi.mocked(revalidatePath).mock.calls.length > 0).toBe(refreshes)
  })
})

describe("unlinkWorkstreamsAction", () => {
  it("hands both workstreams to the domain", async () => {
    await unlinkWorkstreamsAction("w1", "w2")

    expect(unlinkWorkstreams).toHaveBeenCalledWith("w1", "w2")
  })

  it("treats an already removed link as removed", async () => {
    vi.mocked(unlinkWorkstreams).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await unlinkWorkstreamsAction("w1", "w2")

    expect(state.ok).toBe(true)
  })
})
