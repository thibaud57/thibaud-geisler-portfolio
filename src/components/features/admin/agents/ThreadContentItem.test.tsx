import { render } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { BillingIcon } from "@/lib/icons"

import { JOB_TOASTS, ThreadContentItem } from "./ThreadContentItem"

const actions = { answer: vi.fn(), decide: vi.fn() }

const writtenRecord = (entity: string, id: string) =>
  render(
    <ThreadContentItem
      item={{ kind: "entity", entity, id, action: "updated" }}
      proposalIcon={BillingIcon}
      pending={false}
      actions={actions}
      toasts={JOB_TOASTS}
    />,
  )

describe("ThreadContentItem", () => {
  it("links a written accounting record to the screen that shows it", () => {
    const { container } = writtenRecord("urssaf-declaration", "urssaf:2027-02")

    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "/admin/declarations/urssaf?detail=urssaf:2027-02",
    )
  })

  it("names a written record without link when its id has not the expected shape", () => {
    const { container } = writtenRecord("invoice", "F202701-1")

    expect(container.querySelector("a")).toBeNull()
    expect(container.textContent).toContain("Fiche écrite")
  })
})
