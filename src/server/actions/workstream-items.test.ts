import { beforeEach, describe, expect, it, vi } from "vitest"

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
vi.mock("@/server/missions/workstream-tasks", () => ({
  addTask: vi.fn(),
  updateTask: vi.fn(),
  setTaskDone: vi.fn(),
  deleteTask: vi.fn(),
}))
vi.mock("@/server/missions/workstream-deliverables", () => ({
  addDeliverable: vi.fn(),
  updateDeliverable: vi.fn(),
  advanceDeliverable: vi.fn(),
  deleteDeliverable: vi.fn(),
}))
vi.mock("@/server/missions/workstream-open-points", () => ({
  addOpenPoint: vi.fn(),
  updateOpenPoint: vi.fn(),
  resolveOpenPoint: vi.fn(),
  reopenOpenPoint: vi.fn(),
  deleteOpenPoint: vi.fn(),
}))
vi.mock("@/server/missions/workstream-notes", () => ({
  addNote: vi.fn(),
  updateNote: vi.fn(),
  deleteNote: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  workstreamDeliverableIdSchema,
  workstreamNoteIdSchema,
  workstreamOpenPointIdSchema,
  workstreamTaskIdSchema,
} from "@/lib/ids"
import {
  addDeliverable,
  advanceDeliverable,
  deleteDeliverable,
  updateDeliverable,
} from "@/server/missions/workstream-deliverables"
import { addNote, deleteNote, updateNote } from "@/server/missions/workstream-notes"
import {
  addOpenPoint,
  deleteOpenPoint,
  reopenOpenPoint,
  resolveOpenPoint,
  updateOpenPoint,
} from "@/server/missions/workstream-open-points"
import { addTask, deleteTask, setTaskDone, updateTask } from "@/server/missions/workstream-tasks"
import { fail, ok } from "@/server/result"
import { objectMatch } from "@/testing/matchers"

import {
  addDeliverableAction,
  addNoteAction,
  addOpenPointAction,
  addTaskAction,
  advanceDeliverableAction,
  deleteDeliverableAction,
  deleteNoteAction,
  deleteOpenPointAction,
  deleteTaskAction,
  reopenOpenPointAction,
  resolveOpenPointAction,
  setDeliverableStatusAction,
  setTaskDoneAction,
  updateDeliverableAction,
  updateNoteAction,
  updateOpenPointAction,
  updateTaskAction,
} from "./workstream-items"
import {
  initialDeliverableFormState,
  initialNoteFormState,
  initialOpenPointFormState,
  initialOpenPointResolutionFormState,
  initialTaskFormState,
} from "./workstream-items.types"

function form(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

const TASK_FIELDS = { label: "Écrire la spec", group: "", ticketRef: "", ticketUrl: "" }
const DELIVERABLE_FIELDS = { label: "Dossier d'architecture", group: "", location: "none" }
const OPEN_POINT_FIELDS = { text: "Qui valide le périmètre ?", openedOn: "" }
const NOTE_FIELDS = { text: "Point hebdomadaire", date: "" }

const everyDomainMock = () => [
  addTask,
  updateTask,
  setTaskDone,
  deleteTask,
  addDeliverable,
  updateDeliverable,
  advanceDeliverable,
  deleteDeliverable,
  addOpenPoint,
  updateOpenPoint,
  resolveOpenPoint,
  reopenOpenPoint,
  deleteOpenPoint,
  addNote,
  updateNote,
  deleteNote,
]

beforeEach(() => {
  vi.mocked(addTask).mockResolvedValue(ok({ id: workstreamTaskIdSchema.parse("t1") }))
  vi.mocked(addDeliverable).mockResolvedValue(ok({ id: workstreamDeliverableIdSchema.parse("d1") }))
  vi.mocked(addOpenPoint).mockResolvedValue(ok({ id: workstreamOpenPointIdSchema.parse("p1") }))
  vi.mocked(addNote).mockResolvedValue(ok({ id: workstreamNoteIdSchema.parse("n1") }))
  vi.mocked(advanceDeliverable).mockResolvedValue(ok({ status: "EN_COURS" }))
  for (const write of [
    updateTask,
    setTaskDone,
    deleteTask,
    updateDeliverable,
    updateOpenPoint,
    resolveOpenPoint,
    reopenOpenPoint,
    deleteOpenPoint,
    updateNote,
    deleteNote,
  ]) {
    vi.mocked(write).mockResolvedValue(ok(true))
  }
  vi.mocked(deleteDeliverable).mockResolvedValue(ok({ removedFiles: [] }))
})

describe("authentication", () => {
  const initialState = {
    task: initialTaskFormState,
    deliverable: initialDeliverableFormState,
    openPoint: initialOpenPointFormState,
    resolution: initialOpenPointResolutionFormState,
    note: initialNoteFormState,
  }

  it.each([
    ["addTaskAction", () => addTaskAction("w1", initialState.task, form(TASK_FIELDS))],
    ["updateTaskAction", () => updateTaskAction("t1", initialState.task, form(TASK_FIELDS))],
    ["setTaskDoneAction", () => setTaskDoneAction("t1", true)],
    ["deleteTaskAction", () => deleteTaskAction("t1")],
    [
      "addDeliverableAction",
      () => addDeliverableAction("w1", initialState.deliverable, form(DELIVERABLE_FIELDS)),
    ],
    [
      "updateDeliverableAction",
      () => updateDeliverableAction("d1", initialState.deliverable, form(DELIVERABLE_FIELDS)),
    ],
    ["advanceDeliverableAction", () => advanceDeliverableAction("d1")],
    ["setDeliverableStatusAction", () => setDeliverableStatusAction("d1", "EN_PAUSE")],
    ["deleteDeliverableAction", () => deleteDeliverableAction("d1")],
    [
      "addOpenPointAction",
      () => addOpenPointAction("w1", initialState.openPoint, form(OPEN_POINT_FIELDS)),
    ],
    [
      "updateOpenPointAction",
      () => updateOpenPointAction("p1", initialState.openPoint, form(OPEN_POINT_FIELDS)),
    ],
    [
      "resolveOpenPointAction",
      () => resolveOpenPointAction("p1", initialState.resolution, form({ resolution: "" })),
    ],
    ["reopenOpenPointAction", () => reopenOpenPointAction("p1")],
    ["deleteOpenPointAction", () => deleteOpenPointAction("p1")],
    ["addNoteAction", () => addNoteAction("w1", initialState.note, form(NOTE_FIELDS))],
    ["updateNoteAction", () => updateNoteAction("n1", initialState.note, form(NOTE_FIELDS))],
    ["deleteNoteAction", () => deleteNoteAction("n1")],
  ])("%s rejects an anonymous call before any read", async (_name, call) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

    const result = call()

    await expect(result).rejects.toThrow()
    for (const domain of everyDomainMock()) expect(domain).not.toHaveBeenCalled()
  })
})

describe("tasks", () => {
  it("hands the parsed fields to the domain with the workstream", async () => {
    await addTaskAction(
      "w1",
      initialTaskFormState,
      form({ ...TASK_FIELDS, ticketUrl: "https://tickets.example.com/ACME-1" }),
    )

    expect(addTask).toHaveBeenCalledWith(
      "w1",
      objectMatch({ label: "Écrire la spec", ticketUrl: "https://tickets.example.com/ACME-1" }),
    )
  })

  it("rejects a ticket address outside http without calling the domain", async () => {
    const state = await addTaskAction(
      "w1",
      initialTaskFormState,
      form({ ...TASK_FIELDS, ticketUrl: "javascript:alert(1)" }),
    )

    expect(state.errors.ticketUrl).toBeDefined()
    expect(addTask).not.toHaveBeenCalled()
  })

  it("refreshes the mission screens after a success", async () => {
    await updateTaskAction("t1", initialTaskFormState, form(TASK_FIELDS))

    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
  })

  it("answers a vanished workstream when adding a task", async () => {
    vi.mocked(addTask).mockResolvedValueOnce(fail({ code: "workstream_not_found" }))

    const state = await addTaskAction("w1", initialTaskFormState, form(TASK_FIELDS))

    expect(state.message).toBe("workstream_not_found")
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
  })

  it("answers a vanished task on an update", async () => {
    vi.mocked(updateTask).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await updateTaskAction("t1", initialTaskFormState, form(TASK_FIELDS))

    expect(state.message).toBe("task_not_found")
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
  })

  it("hands the done flag and today to the domain", async () => {
    const state = await setTaskDoneAction("t1", true)

    expect(state.ok).toBe(true)
    expect(setTaskDone).toHaveBeenCalledWith("t1", true, expect.any(Date))
  })

  it("answers a vanished task when ticking it", async () => {
    vi.mocked(setTaskDone).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await setTaskDoneAction("t1", false)

    expect(state).toEqual({ ok: false, message: "task_not_found" })
  })

  it("answers an unexpected failure with an unknown error", async () => {
    vi.mocked(addTask).mockRejectedValueOnce(new Error("database down"))

    const state = await addTaskAction("w1", initialTaskFormState, form(TASK_FIELDS))

    expect(state.message).toBe("unknown_error")
  })
})

describe("deliverables", () => {
  it.each([
    ["none", {}, { kind: "none" }],
    [
      "url",
      { url: "https://drive.example.com/doc" },
      { kind: "url", url: "https://drive.example.com/doc" },
    ],
    ["reference", { reference: "Wiki, page 4" }, { kind: "reference", reference: "Wiki, page 4" }],
  ] as const)("builds the %s location from the form", async (kind, fields, location) => {
    await addDeliverableAction(
      "w1",
      initialDeliverableFormState,
      form({ ...DELIVERABLE_FIELDS, location: kind, ...fields }),
    )

    expect(addDeliverable).toHaveBeenCalledWith(
      "w1",
      objectMatch({ label: "Dossier d'architecture", location }),
      expect.any(Date),
    )
  })

  it("rejects an address outside http on the location field", async () => {
    const state = await addDeliverableAction(
      "w1",
      initialDeliverableFormState,
      form({ ...DELIVERABLE_FIELDS, location: "url", url: "ftp://files.example.com/a" }),
    )

    expect(state.errors.location).toBeDefined()
    expect(addDeliverable).not.toHaveBeenCalled()
  })

  it("keeps the typed address when the location is refused", async () => {
    const state = await addDeliverableAction(
      "w1",
      initialDeliverableFormState,
      form({ ...DELIVERABLE_FIELDS, location: "url", url: "ftp://files.example.com/a" }),
    )

    expect(state.values?.url).toBe("ftp://files.example.com/a")
  })

  it("leaves the location untouched when an update posts none", async () => {
    const { location: _location, ...fields } = DELIVERABLE_FIELDS

    await updateDeliverableAction("d1", initialDeliverableFormState, form(fields))

    expect(vi.mocked(updateDeliverable).mock.calls[0]?.[1].location).toBeUndefined()
  })

  it("answers a vanished deliverable on an update", async () => {
    vi.mocked(updateDeliverable).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await updateDeliverableAction(
      "d1",
      initialDeliverableFormState,
      form(DELIVERABLE_FIELDS),
    )

    expect(state.message).toBe("deliverable_not_found")
  })

  it("advances the deliverable with today", async () => {
    const state = await advanceDeliverableAction("d1")

    expect(state.ok).toBe(true)
    expect(advanceDeliverable).toHaveBeenCalledWith("d1", expect.any(Date))
  })

  it("hands the status alone to the domain with today", async () => {
    const state = await setDeliverableStatusAction("d1", "EN_PAUSE")

    expect(state.ok).toBe(true)
    expect(updateDeliverable).toHaveBeenCalledWith("d1", { status: "EN_PAUSE" }, expect.any(Date))
  })

  it("answers a vanished deliverable when setting its status", async () => {
    vi.mocked(updateDeliverable).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await setDeliverableStatusAction("d1", "EN_COURS")

    expect(state).toEqual({ ok: false, message: "deliverable_not_found" })
  })

  it("refuses an unknown status without calling the domain", async () => {
    // @ts-expect-error appel forgé : le type interdit un statut inconnu
    const state = await setDeliverableStatusAction("d1", "ARCHIVE")

    expect(state).toEqual({ ok: false, message: "unknown_error" })
    expect(updateDeliverable).not.toHaveBeenCalled()
  })
})

describe("open points", () => {
  it("hands the text and today to the domain", async () => {
    await addOpenPointAction("w1", initialOpenPointFormState, form(OPEN_POINT_FIELDS))

    expect(addOpenPoint).toHaveBeenCalledWith(
      "w1",
      objectMatch({ text: "Qui valide le périmètre ?" }),
      expect.any(Date),
    )
  })

  it("renders an opening day in the future on the openedOn field", async () => {
    vi.mocked(addOpenPoint).mockResolvedValueOnce(fail({ code: "opened_in_future" }))

    const state = await addOpenPointAction(
      "w1",
      initialOpenPointFormState,
      form({ ...OPEN_POINT_FIELDS, openedOn: "2099-01-01" }),
    )

    expect(state.errors.openedOn).toHaveLength(1)
  })

  it("hands the resolution text to the domain with today", async () => {
    await resolveOpenPointAction(
      "p1",
      initialOpenPointResolutionFormState,
      form({ resolution: "Validé par le client" }),
    )

    expect(resolveOpenPoint).toHaveBeenCalledWith(
      "p1",
      { resolution: "Validé par le client" },
      expect.any(Date),
    )
  })

  it("answers a vanished point when reopening it", async () => {
    vi.mocked(reopenOpenPoint).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await reopenOpenPointAction("p1")

    expect(state).toEqual({ ok: false, message: "open_point_not_found" })
  })
})

describe("notes", () => {
  it("hands the text and today to the domain", async () => {
    await addNoteAction("w1", initialNoteFormState, form(NOTE_FIELDS))

    expect(addNote).toHaveBeenCalledWith(
      "w1",
      objectMatch({ text: "Point hebdomadaire" }),
      expect.any(Date),
    )
  })

  it("rejects an empty text without calling the domain", async () => {
    const state = await updateNoteAction(
      "n1",
      initialNoteFormState,
      form({ ...NOTE_FIELDS, text: "  " }),
    )

    expect(state.errors.text).toBeDefined()
    expect(updateNote).not.toHaveBeenCalled()
  })
})

describe("deletions", () => {
  it.each([
    [
      "task",
      () => vi.mocked(deleteTask).mockResolvedValueOnce(fail({ code: "not_found" })),
      () => deleteTaskAction("t1"),
    ],
    [
      "deliverable",
      () => vi.mocked(deleteDeliverable).mockResolvedValueOnce(fail({ code: "not_found" })),
      () => deleteDeliverableAction("d1"),
    ],
    [
      "open point",
      () => vi.mocked(deleteOpenPoint).mockResolvedValueOnce(fail({ code: "not_found" })),
      () => deleteOpenPointAction("p1"),
    ],
    [
      "note",
      () => vi.mocked(deleteNote).mockResolvedValueOnce(fail({ code: "not_found" })),
      () => deleteNoteAction("n1"),
    ],
  ])("treats an already deleted %s as deleted", async (_label, vanish, run) => {
    vanish()

    const state = await run()

    expect(state.ok).toBe(true)
  })
})
