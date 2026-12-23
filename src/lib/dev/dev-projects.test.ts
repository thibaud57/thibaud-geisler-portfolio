import { describe, expect, it } from "vitest"

import { compareDevProjects } from "./dev-projects"

describe("compareDevProjects", () => {
  it("sorts active projects first, then by name", () => {
    const projects = [
      { status: "ARCHIVE", name: "A" },
      { status: "ACTIF", name: "C" },
      { status: "CONCEPTION", name: "B" },
      { status: "ACTIF", name: "B" },
      { status: "EN_PAUSE", name: "A" },
    ] as const

    const sorted = projects.toSorted(compareDevProjects)

    expect(sorted.map(({ status, name }) => `${status} ${name}`)).toEqual([
      "ACTIF B",
      "ACTIF C",
      "CONCEPTION B",
      "EN_PAUSE A",
      "ARCHIVE A",
    ])
  })
})
