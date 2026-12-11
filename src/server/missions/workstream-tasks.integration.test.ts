import { beforeEach, describe, expect, it } from "vitest"

import { workstreamIdSchema, workstreamTaskIdSchema } from "@/lib/ids"
import type { TaskInput } from "@/lib/schemas/workstream-items"
import { prisma, resetDatabase, seedAcceptedOpportunity, seedWorkstream } from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import { addTask, deleteTask, setTaskDone, updateTask } from "./workstream-tasks"

function taskInput(overrides: Partial<TaskInput> = {}): TaskInput {
  return {
    label: "Brancher l'indexeur sur la file",
    group: null,
    ticketRef: null,
    ticketUrl: null,
    ...overrides,
  }
}

async function seedTask(overrides: Partial<TaskInput> = {}) {
  const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
  const result = await addTask(workstreamId, taskInput(overrides))
  if (!result.ok) throw new Error("task seed failed")
  return { workstreamId, id: result.value.id }
}

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

describe("addTask", () => {
  it("adds a task with a ticket reference and a group", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())

    const result = await addTask(
      workstreamId,
      taskInput({
        group: "Backend",
        ticketRef: "ACME-42",
        ticketUrl: "https://tickets.example.com/ACME-42",
      }),
    )

    const stored = await prisma.workstreamTask.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      workstreamId,
      label: "Brancher l'indexeur sur la file",
      group: "Backend",
      ticketRef: "ACME-42",
      ticketUrl: "https://tickets.example.com/ACME-42",
      doneOn: null,
    })
  })

  it("refuses a task on a missing workstream", async () => {
    const result = await addTask(workstreamIdSchema.parse("missing"), taskInput())

    expect(result).toEqual({ ok: false, error: { code: "workstream_not_found" } })
  })
})

describe("updateTask", () => {
  it("leaves absent fields unchanged and clears the null ones", async () => {
    const { id } = await seedTask({ group: "Backend", ticketRef: "ACME-42" })

    const result = await updateTask(id, { label: "Brancher l'indexeur", ticketRef: null })

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamTask.findUniqueOrThrow({ where: { id } })).toMatchObject({
      label: "Brancher l'indexeur",
      group: "Backend",
      ticketRef: null,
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

  it("refuses a missing task", async () => {
    const result = await setTaskDone(workstreamTaskIdSchema.parse("missing"), true, new Date())

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it("refuses a missing task when unchecking", async () => {
    const result = await setTaskDone(workstreamTaskIdSchema.parse("missing"), false, new Date())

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
