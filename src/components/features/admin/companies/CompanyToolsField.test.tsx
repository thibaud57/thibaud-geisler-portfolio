import { render } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { CompanyToolsField } from "./CompanyToolsField"

const submittedNames = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLInputElement>('input[name="toolNames"]')).map(
    (input) => input.value,
  )

describe("CompanyToolsField", () => {
  it("submits a typed tool that was not confirmed with Enter", async () => {
    const user = userEvent.setup()
    const { container, getByRole } = render(
      <CompanyToolsField id="tools" defaults={[{ id: "tool-1", name: "Timesheet" }]} />,
    )

    await user.type(getByRole("textbox"), "Badge")

    expect(submittedNames(container)).toEqual(["Timesheet", "Badge"])
  })

  it("ignores a typed duplicate of an existing tool at submit", async () => {
    const user = userEvent.setup()
    const { container, getByRole } = render(
      <CompanyToolsField id="tools" defaults={[{ id: "tool-1", name: "Timesheet" }]} />,
    )

    await user.type(getByRole("textbox"), "timesheet")

    expect(submittedNames(container)).toEqual(["Timesheet"])
  })

  it("keeps a single entry once the draft is confirmed with Enter", async () => {
    const user = userEvent.setup()
    const { container, getByRole } = render(<CompanyToolsField id="tools" defaults={[]} />)

    await user.type(getByRole("textbox"), "Badge{Enter}")

    expect(submittedNames(container)).toEqual(["Badge"])
  })
})
