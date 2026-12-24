import { describe, expect, it } from "vitest"

import { projectFacet, projectSections } from "./project-grouping"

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
