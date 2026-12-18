import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/prisma", async () => {
  const { mockPrismaClient } = await import("@/testing/prisma-mock")
  return { prisma: mockPrismaClient({}) }
})
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/crm/engagement-journals", () => ({
  saveEngagementJournal: vi.fn(),
  deleteEngagementJournal: vi.fn(),
  addEngagementNote: vi.fn(),
  updateEngagementNote: vi.fn(),
  deleteEngagementNote: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_HISTORY_PATH } from "@/lib/admin/routes"
import { zonedToday } from "@/lib/date-time"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { engagementNoteIdSchema, opportunityIdSchema } from "@/lib/ids"
import { NO_JOURNAL_VERSION, RECORD_VERSION_FIELD } from "@/lib/record-version"
import {
  addEngagementNote,
  deleteEngagementJournal,
  deleteEngagementNote,
  saveEngagementJournal,
  updateEngagementNote,
} from "@/server/crm/engagement-journals"
import { fail, ok } from "@/server/result"
import { form } from "@/testing/form-data"
import { objectMatch } from "@/testing/matchers"

import {
  addEngagementNoteAction,
  deleteEngagementJournalAction,
  deleteEngagementNoteAction,
  saveEngagementJournalAction,
  updateEngagementNoteAction,
} from "./engagements"

const OPPORTUNITY_ID = opportunityIdSchema.parse("o1")
const journalFields = (overrides: Record<string, string> = {}) => ({
  exitRole: "Lead developer",
  endMonth: "2026-06",
  details: "# 💬 Ressenti\n\nBonne équipe.\n",
  [RECORD_VERSION_FIELD]: NO_JOURNAL_VERSION,
  ...overrides,
})
const noteFields = (overrides: Record<string, string> = {}) => ({
  text: "Point de fin d'année",
  date: "",
  ...overrides,
})

const everyDomainMock = () => [
  saveEngagementJournal,
  deleteEngagementJournal,
  addEngagementNote,
  updateEngagementNote,
  deleteEngagementNote,
]

beforeEach(() => {
  vi.mocked(saveEngagementJournal).mockResolvedValue(ok({ id: OPPORTUNITY_ID }))
  vi.mocked(deleteEngagementJournal).mockResolvedValue(ok({ noteIds: [] }))
  vi.mocked(addEngagementNote).mockResolvedValue(ok({ id: engagementNoteIdSchema.parse("n1") }))
  vi.mocked(updateEngagementNote).mockResolvedValue(ok({ id: engagementNoteIdSchema.parse("n1") }))
  vi.mocked(deleteEngagementNote).mockResolvedValue(ok({ id: engagementNoteIdSchema.parse("n1") }))
})

afterEach(() => {
  vi.useRealTimers()
})

describe("authentication", () => {
  it.each([
    [
      "saveEngagementJournalAction",
      () => saveEngagementJournalAction("o1", INITIAL_FORM_STATE, form(journalFields())),
    ],
    ["deleteEngagementJournalAction", () => deleteEngagementJournalAction("o1")],
    [
      "addEngagementNoteAction",
      () => addEngagementNoteAction("o1", INITIAL_FORM_STATE, form(noteFields())),
    ],
    [
      "updateEngagementNoteAction",
      () => updateEngagementNoteAction("n1", INITIAL_FORM_STATE, form(noteFields())),
    ],
    ["deleteEngagementNoteAction", () => deleteEngagementNoteAction("n1")],
  ])("%s rejects an anonymous call before any read", async (_name, call) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

    const result = call()

    await expect(result).rejects.toThrow()
    for (const domain of everyDomainMock()) expect(domain).not.toHaveBeenCalled()
  })
})

describe("journal", () => {
  it("saves the journal and revalidates the history and the engagement page", async () => {
    const state = await saveEngagementJournalAction("o1", INITIAL_FORM_STATE, form(journalFields()))

    expect(state.ok).toBe(true)
    expect(saveEngagementJournal).toHaveBeenCalledWith(
      "o1",
      objectMatch({ exitRole: "Lead developer" }),
      NO_JOURNAL_VERSION,
    )
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_HISTORY_PATH)
    expect(revalidatePath).toHaveBeenCalledWith(`${ADMIN_HISTORY_PATH}/o1`)
  })

  it.each([
    ["end_on_freelance", "La fin d'une mission vient de ses phases"],
    ["end_before_start", "Le mois de fin suit le démarrage"],
  ] as const)("returns the field error of a refused end month (%s)", async (code, text) => {
    vi.mocked(saveEngagementJournal).mockResolvedValueOnce(fail({ code }))

    const state = await saveEngagementJournalAction("o1", INITIAL_FORM_STATE, form(journalFields()))

    expect(state).toMatchObject({ ok: false, message: null, errors: { endMonth: [text] } })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("keeps the typed values when the end month is refused", async () => {
    vi.mocked(saveEngagementJournal).mockResolvedValueOnce(fail({ code: "end_before_start" }))

    const state = await saveEngagementJournalAction("o1", INITIAL_FORM_STATE, form(journalFields()))

    expect(state.values).toEqual({
      exitRole: "Lead developer",
      endMonth: "2026-06",
      details: journalFields().details,
    })
  })

  it("flags a stale version without refreshing the page", async () => {
    vi.mocked(saveEngagementJournal).mockResolvedValueOnce(fail({ code: "stale" }))

    const state = await saveEngagementJournalAction("o1", INITIAL_FORM_STATE, form(journalFields()))

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("flags a missing version as stale without calling the domain", async () => {
    const { [RECORD_VERSION_FIELD]: _version, ...withoutVersion } = journalFields()

    const state = await saveEngagementJournalAction("o1", INITIAL_FORM_STATE, form(withoutVersion))

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
    expect(saveEngagementJournal).not.toHaveBeenCalled()
  })

  it.each(["not_found", "not_engagement"] as const)(
    "reports a vanished engagement for %s and refreshes its pages",
    async (code) => {
      vi.mocked(saveEngagementJournal).mockResolvedValueOnce(fail({ code }))

      const state = await saveEngagementJournalAction(
        "o1",
        INITIAL_FORM_STATE,
        form(journalFields()),
      )

      expect(state).toMatchObject({ ok: false, message: "engagement_not_found" })
      expect(revalidatePath).toHaveBeenCalledWith(ADMIN_HISTORY_PATH)
      expect(revalidatePath).toHaveBeenCalledWith(`${ADMIN_HISTORY_PATH}/o1`)
    },
  )

  it("rejects an invalid end month without calling the domain", async () => {
    const state = await saveEngagementJournalAction(
      "o1",
      INITIAL_FORM_STATE,
      form(journalFields({ endMonth: "juin" })),
    )

    expect(state.errors.endMonth).toBeDefined()
    expect(saveEngagementJournal).not.toHaveBeenCalled()
  })

  it("deletes the journal and revalidates the history", async () => {
    const state = await deleteEngagementJournalAction("o1")

    expect(state).toEqual({ ok: true, message: null })
    expect(deleteEngagementJournal).toHaveBeenCalledWith("o1")
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_HISTORY_PATH)
    expect(revalidatePath).toHaveBeenCalledWith(`${ADMIN_HISTORY_PATH}/o1`)
  })

  it("treats an already deleted journal as deleted", async () => {
    vi.mocked(deleteEngagementJournal).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await deleteEngagementJournalAction("o1")

    expect(state.ok).toBe(true)
  })
})

describe("notes", () => {
  it("dates a note without date to the day of the app time zone", async () => {
    const now = new Date("2026-12-17T23:30:00Z")
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(now)

    await addEngagementNoteAction("o1", INITIAL_FORM_STATE, form(noteFields()))

    expect(addEngagementNote).toHaveBeenCalledWith(
      "o1",
      objectMatch({ text: "Point de fin d'année" }),
      zonedToday(now),
    )
  })

  it("revalidates the history and the engagement page after adding a note", async () => {
    const state = await addEngagementNoteAction("o1", INITIAL_FORM_STATE, form(noteFields()))

    expect(state.ok).toBe(true)
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_HISTORY_PATH)
    expect(revalidatePath).toHaveBeenCalledWith(`${ADMIN_HISTORY_PATH}/o1`)
  })

  it.each(["not_found", "not_engagement"] as const)(
    "reports a vanished engagement when adding a note (%s)",
    async (code) => {
      vi.mocked(addEngagementNote).mockResolvedValueOnce(fail({ code }))

      const state = await addEngagementNoteAction("o1", INITIAL_FORM_STATE, form(noteFields()))

      expect(state).toMatchObject({ ok: false, message: "engagement_not_found" })
    },
  )

  it("updates a note and refreshes the whole history", async () => {
    const state = await updateEngagementNoteAction("n1", INITIAL_FORM_STATE, form(noteFields()))

    expect(state.ok).toBe(true)
    expect(updateEngagementNote).toHaveBeenCalledWith(
      "n1",
      objectMatch({ text: noteFields().text }),
    )
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_HISTORY_PATH, "layout")
  })

  it.each(["not_found", "not_engagement"] as const)(
    "reports a vanished note when updating it (%s)",
    async (code) => {
      vi.mocked(updateEngagementNote).mockResolvedValueOnce(fail({ code }))

      const state = await updateEngagementNoteAction("n1", INITIAL_FORM_STATE, form(noteFields()))

      expect(state).toMatchObject({ ok: false, message: "note_not_found" })
    },
  )

  it("rejects an empty text without calling the domain", async () => {
    const state = await updateEngagementNoteAction(
      "n1",
      INITIAL_FORM_STATE,
      form(noteFields({ text: "  " })),
    )

    expect(state.errors.text).toBeDefined()
    expect(updateEngagementNote).not.toHaveBeenCalled()
  })

  it("deletes a note and refreshes the whole history", async () => {
    const state = await deleteEngagementNoteAction("n1")

    expect(state).toEqual({ ok: true, message: null })
    expect(deleteEngagementNote).toHaveBeenCalledWith("n1")
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_HISTORY_PATH, "layout")
  })

  it("treats an already deleted note as deleted", async () => {
    vi.mocked(deleteEngagementNote).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await deleteEngagementNoteAction("n1")

    expect(state.ok).toBe(true)
  })

  it("refuses to delete a note of an engagement that is no longer accepted", async () => {
    vi.mocked(deleteEngagementNote).mockResolvedValueOnce(fail({ code: "not_engagement" }))

    const state = await deleteEngagementNoteAction("n1")

    expect(state).toEqual({ ok: false, message: "unknown_error" })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
