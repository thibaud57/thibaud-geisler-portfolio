import { describe, expect, it } from "vitest"

import { uploadTargetSchema } from "./targets"

describe("uploadTargetSchema", () => {
  it.each([
    ["entity", { kind: "record", entity: "", id: "p1", slot: "cover" }],
    ["id", { kind: "record", entity: "project", id: "", slot: "cover" }],
    ["slot", { kind: "record", entity: "project", id: "p1", slot: "" }],
    ["name", { kind: "record", entity: "project", id: "p1", slot: "image", name: "" }],
    ["file", { kind: "file", file: "" }],
  ])("refuses an empty %s", (_field, target) => {
    const result = uploadTargetSchema.safeParse(target)

    expect(result.success).toBe(false)
  })

  it("accepts a record target without a name", () => {
    const result = uploadTargetSchema.safeParse({
      kind: "record",
      entity: "project",
      id: "p1",
      slot: "cover",
    })

    expect(result.success).toBe(true)
  })
})
