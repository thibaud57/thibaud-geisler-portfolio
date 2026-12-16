import { describe, expect, it } from "vitest"

import {
  expectedTools,
  expectedToolsFor,
  missingTools,
  recipientCandidateCompanyIds,
} from "./activity-reports"

describe("expectedTools", () => {
  it("unions client and contractor tools without duplicates", () => {
    const shared = { id: "tool-shared" }
    const clientOnly = { id: "tool-client" }
    const contractorOnly = { id: "tool-contractor" }

    const result = expectedTools([clientOnly, shared], [shared, contractorOnly])

    expect(result).toEqual([clientOnly, shared, contractorOnly])
  })
})

describe("expectedToolsFor", () => {
  it("takes the client tools then those of the given contractors", () => {
    const clientTool = { id: "tool-client", companyId: "client" }
    const contractorTool = { id: "tool-contractor", companyId: "contractor" }
    const otherTool = { id: "tool-other", companyId: "other" }

    const result = expectedToolsFor([contractorTool, otherTool, clientTool], "client", [
      "contractor",
    ])

    expect(result).toEqual([clientTool, contractorTool])
  })
})

describe("missingTools", () => {
  it("lists expected tools without a deposited document", () => {
    const covered = { id: "tool-covered" }
    const missing = { id: "tool-missing" }

    const result = missingTools([covered, missing], [{ toolId: "tool-covered" }, { toolId: null }])

    expect(result).toEqual([missing])
  })
})

describe("recipientCandidateCompanyIds", () => {
  it("collects candidate companies from client, intermediary and contractors", () => {
    const result = recipientCandidateCompanyIds({
      clientId: "company-client",
      intermediaryId: null,
      contractorIds: ["company-contractor", "company-client"],
    })

    expect(result).toEqual(["company-client", "company-contractor"])
  })
})
