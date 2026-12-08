import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { RecordVersionField } from "./RecordVersionField"

describe("RecordVersionField", () => {
  it("submits the version the form was opened on under the shared field name", () => {
    const { container } = render(
      <RecordVersionField record={{ version: "2026-01-01T00:00:00.000Z" }} />,
    )

    const field = container.querySelector<HTMLInputElement>("input[type=hidden]")
    expect(field?.name).toBe("version")
    expect(field?.value).toBe("2026-01-01T00:00:00.000Z")
  })

  it("renders nothing on a creation", () => {
    const { container } = render(<RecordVersionField record={null} />)

    expect(container).toBeEmptyDOMElement()
  })

  it("keeps the version it opened on when the record is refreshed under it", () => {
    const { container, rerender } = render(
      <RecordVersionField record={{ version: "2026-01-01T00:00:00.000Z" }} />,
    )

    rerender(<RecordVersionField record={{ version: "2026-01-02T00:00:00.000Z" }} />)

    const field = container.querySelector<HTMLInputElement>("input[type=hidden]")
    expect(field?.value).toBe("2026-01-01T00:00:00.000Z")
  })
})
