import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/mcp/record-labels", () => ({ findRecordLabels: vi.fn() }))

import { getCurrentUser } from "@/lib/get-current-user"
import { findRecordLabels } from "@/server/mcp/record-labels"

import { GET } from "./route"

const readOf = (refs: readonly string[]) =>
  GET(
    new Request(
      `http://test.invalid/admin/api/record-labels?${new URLSearchParams(refs.map((ref) => ["ref", ref]))}`,
    ),
  )

describe("GET /admin/api/record-labels", () => {
  it("refuses an unauthenticated read", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    const response = readOf(["company:company-1"])

    await expect(response).rejects.toThrow("unauthorized")
    expect(findRecordLabels).not.toHaveBeenCalled()
  })

  it("refuses more than fifty references", async () => {
    const refs = Array.from({ length: 51 }, (_, index) => `company:company-${index}`)

    const response = await readOf(refs)

    expect(response.status).toBe(400)
    expect(findRecordLabels).not.toHaveBeenCalled()
  })

  it("reads an id that contains a colon", async () => {
    vi.mocked(findRecordLabels).mockResolvedValueOnce(
      new Map([["urssaf-declaration:urssaf:2027-02", { label: "février 2027" }]]),
    )

    const response = await readOf(["urssaf-declaration:urssaf:2027-02"])

    expect(findRecordLabels).toHaveBeenCalledWith([
      { entity: "urssaf-declaration", id: "urssaf:2027-02" },
    ])
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({
      labels: { "urssaf-declaration:urssaf:2027-02": { label: "février 2027" } },
    })
  })
})
