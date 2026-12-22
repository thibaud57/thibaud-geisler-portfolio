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
vi.mock("@/server/missions/workstream-epics", () => ({
  addEpic: vi.fn(),
  renameEpic: vi.fn(),
  deleteEpic: vi.fn(),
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
  workstreamEpicIdSchema,
  workstreamNoteIdSchema,
  workstreamOpenPointIdSchema,
  workstreamTaskIdSchema,
} from "@/lib/ids"
import { addEpic, deleteEpic, renameEpic } from "@/server/missions/workstream-epics"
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
import { form } from "@/testing/form-data"
import { objectMatch } from "@/testing/matchers"

import {
  addEpicAction,
  addNoteAction,
  addOpenPointAction,
  addTaskAction,
  deleteEpicAction,
  deleteNoteAction,
  deleteOpenPointAction,
  deleteTaskAction,
  renameEpicAction,
  reopenOpenPointAction,
  resolveOpenPointAction,
  setTaskDoneAction,
  updateNoteAction,
  updateOpenPointAction,
  updateTaskAction,
} from "./workstream-items"
import {
  initialEpicFormState,
  initialNoteFormState,
  initialOpenPointFormState,
  initialTaskFormState,
} from "./workstream-items.types"

const TASK_FIELDS = { label: "Écrire la spec", epicId: "" }
const EPIC_FIELDS = { name: "Mesure" }
const OPEN_POINT_FIELDS = { text: "Qui valide le périmètre ?", openedOn: "" }
const NOTE_FIELDS = { text: "Point hebdomadaire", date: "" }

const everyDomainMock = () => [
  addTask,
  updateTask,
  setTaskDone,
  deleteTask,
  addEpic,
  renameEpic,
  deleteEpic,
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
  vi.mocked(addEpic).mockResolvedValue(ok({ id: workstreamEpicIdSchema.parse("e1") }))
  vi.mocked(addOpenPoint).mockResolvedValue(ok({ id: workstreamOpenPointIdSchema.parse("p1") }))
  vi.mocked(addNote).mockResolvedValue(ok({ id: workstreamNoteIdSchema.parse("n1") }))
  for (const write of [
    updateTask,
    setTaskDone,
    deleteTask,
    renameEpic,
    deleteEpic,
    updateOpenPoint,
    resolveOpenPoint,
    reopenOpenPoint,
    deleteOpenPoint,
    updateNote,
    deleteNote,
  ]) {
    vi.mocked(write).mockResolvedValue(ok(true))
  }
})

describe("authentication", () => {
  const initialState = {
    task: initialTaskFormState,
    epic: initialEpicFormState,
    openPoint: initialOpenPointFormState,
    note: initialNoteFormState,
  }

  it.each([
    ["addTaskAction", () => addTaskAction("w1", initialState.task, form(TASK_FIELDS))],
    ["updateTaskAction", () => updateTaskAction("t1", initialState.task, form(TASK_FIELDS))],
    ["setTaskDoneAction", () => setTaskDoneAction("t1", true)],
    ["deleteTaskAction", () => deleteTaskAction("t1")],
    ["addEpicAction", () => addEpicAction("w1", initialState.epic, form(EPIC_FIELDS))],
    ["renameEpicAction", () => renameEpicAction("e1", initialState.epic, form(EPIC_FIELDS))],
    ["deleteEpicAction", () => deleteEpicAction("e1")],
    [
      "addOpenPointAction",
      () => addOpenPointAction("w1", initialState.openPoint, form(OPEN_POINT_FIELDS)),
    ],
    [
      "updateOpenPointAction",
      () => updateOpenPointAction("p1", initialState.openPoint, form(OPEN_POINT_FIELDS)),
    ],
    ["resolveOpenPointAction", () => resolveOpenPointAction("p1")],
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
    await addTaskAction("w1", initialTaskFormState, form({ ...TASK_FIELDS, epicId: "e1" }))

    expect(addTask).toHaveBeenCalledWith("w1", { label: "Écrire la spec", epicId: "e1" })
  })

  it("answers a vanished epic when saving a task", async () => {
    vi.mocked(updateTask).mockResolvedValueOnce(fail({ code: "epic_not_found" }))

    const state = await updateTaskAction(
      "t1",
      initialTaskFormState,
      form({ ...TASK_FIELDS, epicId: "e1" }),
    )

    expect(state.message).toBe("epic_not_found")
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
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

describe("epics", () => {
  it("hands the trimmed name to the domain and returns the id of the created epic", async () => {
    const state = await addEpicAction("w1", initialEpicFormState, form({ name: " Mesure " }))

    expect(addEpic).toHaveBeenCalledWith("w1", { name: "Mesure" })
    expect(state).toMatchObject({ ok: true, savedId: "e1" })
  })

  it("rejects an empty name without calling the domain", async () => {
    const state = await addEpicAction("w1", initialEpicFormState, form({ name: "  " }))

    expect(state.errors.name).toBeDefined()
    expect(addEpic).not.toHaveBeenCalled()
  })

  it("renders a name already taken on the name field", async () => {
    vi.mocked(renameEpic).mockResolvedValueOnce(fail({ code: "name_taken" }))

    const state = await renameEpicAction("e1", initialEpicFormState, form(EPIC_FIELDS))

    expect(state.errors.name).toHaveLength(1)
    expect(state.message).toBeNull()
  })

  it("answers a vanished epic on a renaming", async () => {
    vi.mocked(renameEpic).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await renameEpicAction("e1", initialEpicFormState, form(EPIC_FIELDS))

    expect(state.message).toBe("epic_not_found")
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

  it("resolves a point today, leaving any resolution text in place", async () => {
    await resolveOpenPointAction("p1")

    expect(resolveOpenPoint).toHaveBeenCalledWith("p1", {}, expect.any(Date))
  })

  it("hands the resolution text of an edited point to the domain", async () => {
    await updateOpenPointAction(
      "p1",
      initialOpenPointFormState,
      form({ ...OPEN_POINT_FIELDS, resolution: "Validé par le client" }),
    )

    expect(updateOpenPoint).toHaveBeenCalledWith(
      "p1",
      objectMatch({ resolution: "Validé par le client" }),
      expect.any(Date),
    )
  })

  it("leaves the resolution untouched when the form does not carry it", async () => {
    await updateOpenPointAction("p1", initialOpenPointFormState, form(OPEN_POINT_FIELDS))

    expect(vi.mocked(updateOpenPoint).mock.lastCall?.[1].resolution).toBeUndefined()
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
      "epic",
      () => vi.mocked(deleteEpic).mockResolvedValueOnce(fail({ code: "not_found" })),
      () => deleteEpicAction("e1"),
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
