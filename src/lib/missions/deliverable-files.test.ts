import { describe, expect, it } from "vitest"

import { DELIVERABLE_FILE_TYPES, deliverableExtensionOf } from "./deliverable-files"

describe("deliverableExtensionOf", () => {
  it.each(["plan.pptx", "notes.md", "Export.CSV"])("accepts %s", (filename) => {
    expect(deliverableExtensionOf(filename)).not.toBeNull()
  })

  it.each(["archive.zip", "setup.exe", "sans-extension"])("refuses %s", (filename) => {
    expect(deliverableExtensionOf(filename)).toBeNull()
  })
})

describe("DELIVERABLE_FILE_TYPES", () => {
  it("maps csv to its canonical content type", () => {
    expect(DELIVERABLE_FILE_TYPES.csv).toBe("text/csv")
  })
})
