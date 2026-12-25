import { describe, expect, it } from "vitest"

import { projectFacet, projectFilterOf, projectSections } from "./project-grouping"

const rows = [
  { project: { id: "d2", name: "Tri des factures" } },
  { project: { id: "d1", name: "Agent de veille" } },
  { project: { id: "d1", name: "Agent de veille" } },
]

describe("projectSections", () => {
  it("names each group after its project and sorts the groups by that name", () => {
    const sections = projectSections(rows, (members) => `${members.length}`)

    const keys = ["d2", "d1"].toSorted(sections.compare)

    expect(keys.map(sections.label)).toEqual(["Agent de veille", "Tri des factures"])
  })

  it("refuses a group none of its rows has", () => {
    const sections = projectSections(rows, () => "")

    expect(() => sections.label("d3")).toThrow('Unknown project group "d3"')
  })
})

describe("projectFacet", () => {
  it("offers each project of the rows once, by name", () => {
    const facet = projectFacet(rows)

    expect(facet.options).toEqual([
      { value: "d1", label: "Agent de veille" },
      { value: "d2", label: "Tri des factures" },
    ])
  })
})

describe("projectFilterOf", () => {
  it("filters the list on the project of its address", () => {
    const filter = projectFilterOf(rows, { projet: "d1" })

    expect(filter).toEqual({ tableKey: "d1", selections: { project: ["d1"] } })
  })

  it.each([
    { address: "a project without a row", params: { projet: "d9" } },
    { address: "a repeated parameter", params: { projet: ["d1", "d1"] } },
    { address: "no parameter", params: {} },
  ])("ignores $address", ({ params }) => {
    const filter = projectFilterOf(rows, params)

    expect(filter.selections).toBeUndefined()
  })

  it("changes its table identity with the address, so the list starts over", () => {
    const identities = [{}, { projet: "d1" }, { projet: "d9" }].map(
      (params) => projectFilterOf(rows, params).tableKey,
    )

    expect(new Set(identities).size).toBe(3)
  })
})
