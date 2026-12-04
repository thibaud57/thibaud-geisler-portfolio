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
  it.each([
    ["appends the target to the label", "Acme", "Enrichissement · Acme"],
    ["keeps the label alone for an empty target", "", "Enrichissement"],
    ["keeps the label alone for a null target", null, "Enrichissement"],
  ])("%s", (_label, target, expected) => {
    const result = withTarget("Enrichissement", target)

    expect(result).toBe(expected)
  })
})

describe("launchedToastDescription", () => {
  it.each([
    ["puts the target before the Telegram reminder", "Acme", /^Acme · Telegram /],
    ["is the Telegram reminder alone without a target", null, /^Telegram /],
  ])("%s", (_label, target, expected) => {
    const description = launchedToastDescription(target)

    expect(description).toMatch(expected)
  })
})

describe("runRetentionCutoff", () => {
  it("goes back by the retention period", () => {
    const cutoff = runRetentionCutoff(new Date("2026-11-30T12:00:00Z"))

    expect(cutoff).toEqual(new Date("2026-10-31T12:00:00Z"))
  })
})

describe("launchedFromText", () => {
  it.each([
    ["leaves out an empty target", "Actions", null, "Lancé depuis Actions"],
    [
      "appends the target to the origin",
      "Leads · Sourcing",
      "Jane Doe · Acme",
      "Lancé depuis Leads · Sourcing · Jane Doe · Acme",
    ],
  ])("%s", (_label, origin, target, expected) => {
    const text = launchedFromText(origin, target)

    expect(text).toBe(expected)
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

  it.each([
    ["a lead only updated", { entity: "lead", id: PERSON_ID, action: "updated" }],
    ["a malformed lead identifier", { entity: "lead", id: "", action: "created" }],
  ] as const)("returns null for %s", (_label, entity) => {
    const id = createdLeadId([entity])

    expect(id).toBeNull()
  })
})
