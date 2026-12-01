import { personIdSchema } from "@/lib/ids"

import {
  createdLeadId,
  launchedFromText,
  launchedToastDescription,
  runRetentionCutoff,
  withTarget,
} from "./jobs"

const PERSON_ID = personIdSchema.parse("p-1")

describe("withTarget", () => {
  it("appends the target to the label", () => {
    const result = withTarget("Enrichissement", "Acme")

    expect(result).toBe("Enrichissement · Acme")
  })

  it.each([[""], [null]])("keeps the label alone for the target %j", (target) => {
    const result = withTarget("Enrichissement", target)

    expect(result).toBe("Enrichissement")
  })
})

describe("launchedToastDescription", () => {
  it("puts the target before the Telegram reminder", () => {
    const description = launchedToastDescription("Acme")

    expect(description).toMatch(/^Acme · Telegram /)
  })

  it("is the Telegram reminder alone without a target", () => {
    const description = launchedToastDescription(null)

    expect(description).toMatch(/^Telegram /)
  })
})

describe("runRetentionCutoff", () => {
  it("goes back by the retention period", () => {
    const cutoff = runRetentionCutoff(new Date("2026-11-30T12:00:00Z"))

    expect(cutoff).toEqual(new Date("2026-10-31T12:00:00Z"))
  })
})

describe("launchedFromText", () => {
  it("leaves out an empty target", () => {
    const text = launchedFromText("Actions", null)

    expect(text).toBe("Lancé depuis Actions")
  })

  it("appends the target to the origin", () => {
    const text = launchedFromText("Leads · Sourcing", "Jane Doe · Acme")

    expect(text).toBe("Lancé depuis Leads · Sourcing · Jane Doe · Acme")
  })
})

describe("createdLeadId", () => {
  it("returns the lead created by an addition", () => {
    const id = createdLeadId([
      { entity: "company", id: "c-1", action: "created" },
      { entity: "lead", id: PERSON_ID, action: "created" },
    ])

    expect(id).toBe(PERSON_ID)
  })

  it("returns null for a lead only updated", () => {
    const id = createdLeadId([{ entity: "lead", id: PERSON_ID, action: "updated" }])

    expect(id).toBeNull()
  })

  it("returns null for a malformed lead identifier", () => {
    const id = createdLeadId([{ entity: "lead", id: "", action: "created" }])

    expect(id).toBeNull()
  })
})
