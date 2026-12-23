import { beforeEach, describe, expect, it } from "vitest"

import { workstreamEpicIdSchema, workstreamIdSchema, workstreamTaskIdSchema } from "@/lib/ids"
import type { TaskInput } from "@/lib/schemas/workstream-items"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedWorkstream,
  seedWorkstreamEpic,
  seedWorkstreamTask,
} from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import { addTask, deleteTask, setTaskDone, updateTask } from "./workstream-tasks"

function taskInput(overrides: Partial<TaskInput> = {}): TaskInput {
  return {
    label: "Brancher l'indexeur sur la file",
    epicId: null,
    ...overrides,
  }
}

async function seedTask() {
  const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
  return { workstreamId, id: await seedWorkstreamTask(workstreamId) }
}

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

describe("addTask", () => {
  it("adds an open task to an epic of the workstream", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
    const epicId = await seedWorkstreamEpic(workstreamId)

    const result = await addTask(workstreamId, taskInput({ epicId }))

    const stored = await prisma.workstreamTask.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      workstreamId,
      epicId,
      label: "Brancher l'indexeur sur la file",
      doneOn: null,
    })
  })

  it("refuses an epic of another workstream", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const workstreamId = await seedWorkstream(opportunityId)
    const other = await seedWorkstream(opportunityId, { title: "Migration des index" })
    const epicId = await seedWorkstreamEpic(other)

    const result = await addTask(workstreamId, taskInput({ epicId }))

    expect(result).toEqual({ ok: false, error: { code: "epic_not_found" } })
    expect(await prisma.workstreamTask.count()).toBe(0)
  })

  it("refuses a task on a missing workstream", async () => {
    const result = await addTask(workstreamIdSchema.parse("missing"), taskInput())

    expect(result).toEqual({ ok: false, error: { code: "workstream_not_found" } })
  })
})

describe("updateTask", () => {
  it.each([
    [
      "leaves an absent epic unchanged",
      { label: "Brancher l'indexeur" },
      "Brancher l'indexeur",
      true,
    ],
    ["clears a null epic", { epicId: null }, "Brancher l'indexeur sur la file", false],
  ] as const)("%s", async (_case, patch, label, keepsEpic) => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
    const epicId = await seedWorkstreamEpic(workstreamId)
    const id = await seedWorkstreamTask(workstreamId, { epicId })

    const result = await updateTask(id, patch)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamTask.findUniqueOrThrow({ where: { id } })).toMatchObject({
      label,
      epicId: keepsEpic ? epicId : null,
    })
  })

  it("refuses a missing epic and keeps the task as is", async () => {
    const { id } = await seedTask()

    const result = await updateTask(id, {
      label: "Autre",
      epicId: workstreamEpicIdSchema.parse("missing"),
    })

    expect(result).toEqual({ ok: false, error: { code: "epic_not_found" } })
    expect(await prisma.workstreamTask.findUniqueOrThrow({ where: { id } })).toMatchObject({
      label: "Brancher l'indexeur sur la file",
    })
  })

  it("refuses a missing task", async () => {
    const result = await updateTask(workstreamTaskIdSchema.parse("missing"), { label: "Autre" })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("setTaskDone", () => {
  it("checks a task on today and unchecks it", async () => {
    const { id } = await seedTask()

    const checked = await setTaskDone(id, true, new Date("2027-01-12"))
    const afterCheck = await prisma.workstreamTask.findUniqueOrThrow({ where: { id } })
    const unchecked = await setTaskDone(id, false, new Date("2027-01-13"))
    const afterUncheck = await prisma.workstreamTask.findUniqueOrThrow({ where: { id } })

    expect([checked, unchecked]).toEqual([
      { ok: true, value: true },
      { ok: true, value: true },
    ])
    expect(afterCheck.doneOn).toEqual(new Date("2027-01-12"))
    expect(afterUncheck.doneOn).toBeNull()
  })

  it("keeps the first date when a task already checked is checked again", async () => {
    const { id } = await seedTask()
    await setTaskDone(id, true, new Date("2027-01-12"))

    const result = await setTaskDone(id, true, new Date("2027-01-13"))

    expect(result).toEqual({ ok: true, value: true })
    expect((await prisma.workstreamTask.findUniqueOrThrow({ where: { id } })).doneOn).toEqual(
      new Date("2027-01-12"),
    )
  })

  it.each([
    ["checking", true],
    ["unchecking", false],
  ] as const)("refuses a missing task when %s", async (_label, done) => {
    const result = await setTaskDone(workstreamTaskIdSchema.parse("missing"), done, new Date())

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("deleteTask", () => {
  it("deletes a task", async () => {
    const { id } = await seedTask()

    const result = await deleteTask(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamTask.count()).toBe(0)
  })

  it("refuses a missing task", async () => {
    const result = await deleteTask(workstreamTaskIdSchema.parse("missing"))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
