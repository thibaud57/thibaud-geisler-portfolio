import { describe, expect, it } from "vitest"

import { devProjectInputSchema } from "./dev-project"
import { NONE_VALUE } from "./none-value"

const devProject = (overrides: Record<string, unknown> = {}) => ({
  name: "Agent de veille",
  description: "Veille automatisée pour Acme",
  status: "CONCEPTION",
  repo: "acme/agent-veille",
  publicProjectIds: [],
  details: "",
  ...overrides,
})

describe("devProjectInputSchema", () => {
  it("refuses the same public project twice", () => {
    const result = devProjectInputSchema.safeParse(
      devProject({ publicProjectIds: ["project-1", "project-1"] }),
    )

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["publicProjectIds"]])
  })

  it("reads no repository from the none option", () => {
    const result = devProjectInputSchema.parse(devProject({ repo: NONE_VALUE }))

    expect(result.repo).toBeNull()
  })
})
