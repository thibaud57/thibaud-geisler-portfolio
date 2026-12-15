import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/prisma", () => {
  const prisma = {
    prospectingAction: {
      update: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  }
  prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => unknown) =>
    callback(prisma),
  )
  return { prisma }
})
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/crm/prospecting-actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/crm/prospecting-actions")>()),
  createProspectingAction: vi.fn(),
  deleteProspectingAction: vi.fn(),
  updateProspectingAction: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { getCurrentUser } from "@/lib/get-current-user"
import { prospectingActionIdSchema } from "@/lib/ids"
import { objectMatch } from "@/testing/matchers"
import { prisma } from "@/lib/prisma"
import {
  createProspectingAction as createProspectingActionRecord,
  deleteProspectingAction as deleteProspectingActionRecord,
  updateProspectingAction as updateProspectingActionRecord,
  type ProspectingActionWriteError,
} from "@/server/crm/prospecting-actions"
import { fail, ok } from "@/server/result"

import {
  changeProspectingActionStatus,
  createProspectingAction,
  deleteProspectingAction,
  rescheduleProspectingAction,
  updateProspectingAction,
} from "./prospecting-actions"
import { initialProspectingActionFormState } from "./prospecting-actions.types"

const NOW = new Date("2026-03-11T13:30:00Z")
const MONDAY_MIDNIGHT_IN_PARIS = new Date("2026-03-08T23:00:00Z")
const REPLY = "Merci, on peut en parler jeudi."
const OPTED_OUT_AT = new Date("2026-02-02T10:00:00Z")
const OPTED_OUT_MESSAGE = "Cette personne s'est opposée à la prospection le 02/02/2026"
const PROSPECTABLE_ROWS = [{ optedOutAt: null }]
const OPTED_OUT_ROWS = [{ optedOutAt: OPTED_OUT_AT }]
const OPTED_OUT_CONFLICT = {
  reason: "opted_out",
  field: "personId",
  optedOutAt: OPTED_OUT_AT,
} as const
const NO_LEAD_CONFLICT = { reason: "no_lead_role", field: "personId" } as const
const WRITTEN = { id: prospectingActionIdSchema.parse("a1") }

const VERSION = "2026-01-01T00:00:00.000Z"

const BASE_FIELDS = {
  version: VERSION,
  title: "Relance proposition",
  personId: "p1",
  channel: "DM_LINKEDIN",
  status: "A_FAIRE",
  occurredAt: "2026-03-09",
  respondedAt: "",
  message: "",
  reply: "",
}

function buildFormData(overrides: Record<string, string> = {}): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries({ ...BASE_FIELDS, ...overrides })) {
    data.set(key, value)
  }
  return data
}

beforeEach(() => {
  // Seule l'horloge est figée : les promesses et les timers du logger restent réels.
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(NOW)
  vi.mocked(createProspectingActionRecord).mockResolvedValue(ok(WRITTEN))
  vi.mocked(updateProspectingActionRecord).mockResolvedValue(ok(WRITTEN))
  vi.mocked(deleteProspectingActionRecord).mockResolvedValue(ok(WRITTEN))
  vi.mocked(prisma.prospectingAction.update).mockResolvedValue({ id: "a1" } as never)
  vi.mocked(prisma.$queryRaw).mockResolvedValue(PROSPECTABLE_ROWS)
})

afterEach(() => {
  vi.useRealTimers()
})

it.each([
  [
    "createProspectingAction",
    () => createProspectingAction(initialProspectingActionFormState, buildFormData()),
  ],
  [
    "updateProspectingAction",
    () => updateProspectingAction("a1", initialProspectingActionFormState, buildFormData()),
  ],
  ["deleteProspectingAction", () => deleteProspectingAction("a1")],
  ["changeProspectingActionStatus", () => changeProspectingActionStatus("a1", "FAIT")],
  ["rescheduleProspectingAction", () => rescheduleProspectingAction("a1", "2026-03-12")],
])("%s rejects a call without a session, before touching the database", async (_name, call) => {
  vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

  const result = call()

  await expect(result).rejects.toThrow()
  expect(prisma.$transaction).not.toHaveBeenCalled()
  expect(createProspectingActionRecord).not.toHaveBeenCalled()
  expect(updateProspectingActionRecord).not.toHaveBeenCalled()
  expect(prisma.prospectingAction.update).not.toHaveBeenCalled()
  expect(prisma.prospectingAction.updateMany).not.toHaveBeenCalled()
  expect(deleteProspectingActionRecord).not.toHaveBeenCalled()
})

describe("createProspectingAction", () => {
  it("rejects a missing title or person", async () => {
    const state = await createProspectingAction(
      initialProspectingActionFormState,
      buildFormData({ title: "", personId: "" }),
    )

    expect(state.errors.title).toEqual(["L'action est requise"])
    expect(state.errors.personId).toEqual(["Choisissez une personne"])
    expect(createProspectingActionRecord).not.toHaveBeenCalled()
  })

  it("rejects a date that is not a calendar day", async () => {
    const state = await createProspectingAction(
      initialProspectingActionFormState,
      buildFormData({ occurredAt: "2026-03-12T14:30" }),
    )

    expect(state.errors.occurredAt).toBeDefined()
  })

  it("hands the parsed fields to the domain, the day at midnight in Paris", async () => {
    await createProspectingAction(
      initialProspectingActionFormState,
      buildFormData({ status: "REPONDU", reply: REPLY }),
    )

    expect(createProspectingActionRecord).toHaveBeenCalledWith(
      objectMatch({
        title: "Relance proposition",
        personId: "p1",
        status: "REPONDU",
        occurredAt: MONDAY_MIDNIGHT_IN_PARIS,
        respondedAt: null,
        reply: REPLY,
      }),
    )
  })

  it("maps a missing person to the person field", async () => {
    vi.mocked(createProspectingActionRecord).mockResolvedValueOnce(
      fail({ code: "person_not_found" }),
    )

    const state = await createProspectingAction(initialProspectingActionFormState, buildFormData())

    expect(state.message).toBe("person_not_found")
    expect(state.errors.personId).toBeDefined()
  })

  it.each([
    [
      "refuses a person without a lead record",
      NO_LEAD_CONFLICT,
      "Cette personne n'a pas de fiche lead",
    ],
    ["refuses a person who opposed prospecting", OPTED_OUT_CONFLICT, OPTED_OUT_MESSAGE],
  ])("%s", async (_label, conflict, message) => {
    vi.mocked(createProspectingActionRecord).mockResolvedValueOnce(
      fail({ code: "person_conflict", conflict }),
    )

    const state = await createProspectingAction(initialProspectingActionFormState, buildFormData())

    expect(state.ok).toBe(false)
    expect(state.errors.personId).toEqual([message])
  })

  it("keeps the lists as they are after a refusal", async () => {
    vi.mocked(createProspectingActionRecord).mockResolvedValueOnce(
      fail({ code: "person_conflict", conflict: NO_LEAD_CONFLICT }),
    )

    await createProspectingAction(initialProspectingActionFormState, buildFormData())

    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("refreshes the lists after a success", async () => {
    await createProspectingAction(initialProspectingActionFormState, buildFormData())

    expect(revalidatePath).toHaveBeenCalled()
  })

  it("answers an unexpected failure with an unknown error", async () => {
    vi.mocked(createProspectingActionRecord).mockRejectedValueOnce(new Error("database down"))

    const state = await createProspectingAction(initialProspectingActionFormState, buildFormData())

    expect(state.message).toBe("unknown_error")
  })
})

describe("updateProspectingAction", () => {
  it("hands the parsed id and fields to the domain", async () => {
    await updateProspectingAction(
      "a1",
      initialProspectingActionFormState,
      buildFormData({ status: "FAIT" }),
    )

    expect(updateProspectingActionRecord).toHaveBeenCalledWith(
      WRITTEN.id,
      objectMatch({ personId: "p1", status: "FAIT", occurredAt: MONDAY_MIDNIGHT_IN_PARIS }),
      VERSION,
    )
  })

  it("answers record_stale when the domain finds the record version changed", async () => {
    vi.mocked(updateProspectingActionRecord).mockResolvedValueOnce(fail({ code: "stale" }))

    const state = await updateProspectingAction(
      "a1",
      initialProspectingActionFormState,
      buildFormData({ title: "Relance" }),
    )

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
    expect(state.values?.title).toBe("Relance")
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it.each([
    ["absent", undefined],
    ["malformed", "yesterday"],
  ])(
    "answers record_stale without calling the domain when the version is %s",
    async (_label, version) => {
      const formData = buildFormData()
      formData.delete("version")
      if (version !== undefined) formData.set("version", version)

      const state = await updateProspectingAction("a1", initialProspectingActionFormState, formData)

      expect(state).toMatchObject({ ok: false, message: "record_stale" })
      expect(updateProspectingActionRecord).not.toHaveBeenCalled()
    },
  )

  it.each<
    [string, typeof NO_LEAD_CONFLICT | typeof OPTED_OUT_CONFLICT, Record<string, string>, string]
  >([
    [
      "refuses to move an action to a person without a lead record",
      NO_LEAD_CONFLICT,
      {},
      "Cette personne n'a pas de fiche lead",
    ],
    [
      "refuses to rewrite an action of a person who opposed prospecting",
      OPTED_OUT_CONFLICT,
      { status: "FAIT" },
      OPTED_OUT_MESSAGE,
    ],
  ])("%s", async (_label, conflict, overrides, message) => {
    vi.mocked(updateProspectingActionRecord).mockResolvedValueOnce(
      fail({ code: "person_conflict", conflict }),
    )

    const state = await updateProspectingAction(
      "a1",
      initialProspectingActionFormState,
      buildFormData(overrides),
    )

    expect(state.errors.personId).toEqual([message])
  })

  it("answers prospecting_action_not_found and refreshes the lists when the action was deleted", async () => {
    vi.mocked(updateProspectingActionRecord).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await updateProspectingAction(
      "a1",
      initialProspectingActionFormState,
      buildFormData(),
    )

    expect(state.message).toBe("prospecting_action_not_found")
    expect(revalidatePath).toHaveBeenCalled()
  })

  it("answers prospecting_action_not_found for an empty action id, without writing", async () => {
    const state = await updateProspectingAction(
      "",
      initialProspectingActionFormState,
      buildFormData(),
    )

    expect(state.message).toBe("prospecting_action_not_found")
    expect(updateProspectingActionRecord).not.toHaveBeenCalled()
    expect(revalidatePath).toHaveBeenCalled()
  })

  it("answers an unexpected failure with an unknown error", async () => {
    vi.mocked(updateProspectingActionRecord).mockRejectedValueOnce(new Error("database down"))

    const state = await updateProspectingAction(
      "a1",
      initialProspectingActionFormState,
      buildFormData(),
    )

    expect(state.message).toBe("unknown_error")
  })
})

describe("deleteProspectingAction", () => {
  it("hands the action id to the domain and refreshes the lists", async () => {
    const state = await deleteProspectingAction("a1")

    expect(deleteProspectingActionRecord).toHaveBeenCalledWith(
      prospectingActionIdSchema.parse("a1"),
    )
    expect(state).toEqual({ ok: true, errors: {}, message: null })
    expect(revalidatePath).toHaveBeenCalled()
  })

  it("treats an action already deleted elsewhere as deleted", async () => {
    vi.mocked(deleteProspectingActionRecord).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await deleteProspectingAction("a1")

    expect(state.ok).toBe(true)
    expect(revalidatePath).toHaveBeenCalled()
  })

  it("answers ok without calling the domain for an empty id", async () => {
    const state = await deleteProspectingAction("")

    expect(state.ok).toBe(true)
    expect(deleteProspectingActionRecord).not.toHaveBeenCalled()
  })

  it("answers unknown_error without refreshing the lists when the domain throws", async () => {
    vi.mocked(deleteProspectingActionRecord).mockRejectedValueOnce(new Error("boom"))

    const state = await deleteProspectingAction("a1")

    expect(state.message).toBe("unknown_error")
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})

describe("changeProspectingActionStatus", () => {
  it("hands the status alone to the domain and refreshes the lists", async () => {
    const state = await changeProspectingActionStatus("a1", "REPONDU")

    expect(state).toEqual({ ok: true, errors: {}, message: null })
    expect(updateProspectingActionRecord).toHaveBeenCalledWith(WRITTEN.id, { status: "REPONDU" })
    expect(revalidatePath).toHaveBeenCalled()
  })

  it("rejects an unknown status without calling the domain", async () => {
    const state = await changeProspectingActionStatus("a1", "BOGUS")

    expect(state.errors.status).toEqual(["Statut inconnu"])
    expect(updateProspectingActionRecord).not.toHaveBeenCalled()
  })

  it.each<[string, ProspectingActionWriteError, string]>([
    [
      "status_not_allowed",
      { code: "status_not_allowed" },
      "Statut impossible pour ce type d'action",
    ],
    [
      "unsent_action_ignored",
      { code: "unsent_action_ignored" },
      "Une action jamais envoyée se supprime au lieu d'être ignorée",
    ],
    [
      "person_conflict (opted out)",
      { code: "person_conflict", conflict: OPTED_OUT_CONFLICT },
      OPTED_OUT_MESSAGE,
    ],
    [
      "person_conflict (no lead role)",
      { code: "person_conflict", conflict: NO_LEAD_CONFLICT },
      "Cette personne n'a pas de fiche lead",
    ],
  ])(
    "returns each domain refusal as a status error when a move is not allowed (%s)",
    async (_code, error, message) => {
      vi.mocked(updateProspectingActionRecord).mockResolvedValueOnce(fail(error))

      const state = await changeProspectingActionStatus("a1", "FAIT")

      expect(state).toEqual({ ok: false, errors: { status: [message] }, message: null })
    },
  )

  it("returns the deleted-action message when a moved action no longer exists", async () => {
    vi.mocked(updateProspectingActionRecord).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await changeProspectingActionStatus("a1", "FAIT")

    expect(state.ok).toBe(false)
    expect(state.errors.status).toEqual(["Cette action a été supprimée"])
    expect(revalidatePath).toHaveBeenCalled()
  })

  it("answers an unexpected failure with an unknown error", async () => {
    vi.mocked(updateProspectingActionRecord).mockRejectedValueOnce(new Error("database down"))

    const state = await changeProspectingActionStatus("a1", "FAIT")

    expect(state.message).toBe("unknown_error")
  })
})

describe("rescheduleProspectingAction", () => {
  const THURSDAY = "2026-03-12"
  const THURSDAY_MIDNIGHT_IN_PARIS = new Date("2026-03-11T23:00:00Z")

  it("moves a to-do action to its new day", async () => {
    vi.mocked(prisma.prospectingAction.updateMany).mockResolvedValueOnce({ count: 1 })

    const state = await rescheduleProspectingAction("a1", THURSDAY)

    expect(state.ok).toBe(true)
    expect(prisma.prospectingAction.updateMany).toHaveBeenCalledWith({
      where: { id: "a1", status: "A_FAIRE" },
      data: { occurredAt: THURSDAY_MIDNIGHT_IN_PARIS },
    })
  })

  it.each([
    ["refuses to move an action already sent", 1, "Seule une action à faire se replanifie"],
    ["tells a deleted action apart from one already sent", 0, "Cette action a été supprimée"],
  ])("%s", async (_label, remaining, message) => {
    vi.mocked(prisma.prospectingAction.updateMany).mockResolvedValueOnce({ count: 0 })
    vi.mocked(prisma.prospectingAction.count).mockResolvedValueOnce(remaining)

    const state = await rescheduleProspectingAction("a1", THURSDAY)

    expect(state.ok).toBe(false)
    expect(state.errors.occurredAt).toEqual([message])
  })

  it("refuses to move an action of a person who opposed prospecting", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([]).mockResolvedValueOnce(OPTED_OUT_ROWS)

    const state = await rescheduleProspectingAction("a1", THURSDAY)

    expect(state.ok).toBe(false)
    expect(state.errors.occurredAt).toEqual([OPTED_OUT_MESSAGE])
    expect(prisma.prospectingAction.updateMany).not.toHaveBeenCalled()
  })

  it("refreshes the screens after a refusal, which showed a stale action", async () => {
    vi.mocked(prisma.prospectingAction.updateMany).mockResolvedValueOnce({ count: 0 })
    vi.mocked(prisma.prospectingAction.count).mockResolvedValueOnce(1)

    await rescheduleProspectingAction("a1", THURSDAY)

    expect(revalidatePath).toHaveBeenCalled()
  })

  it("rejects a value that is not a calendar day", async () => {
    const state = await rescheduleProspectingAction("a1", "2026-03-12T09:00")

    expect(state.errors.occurredAt).toBeDefined()
    expect(prisma.prospectingAction.updateMany).not.toHaveBeenCalled()
  })
})
