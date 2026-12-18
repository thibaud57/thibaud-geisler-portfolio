import { render } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { CompanyToolsField } from "./CompanyToolsField"

const submittedValues = (container: HTMLElement, name: string) =>
  Array.from(container.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)).map(
    (input) => input.value,
  )

const submittedNames = (container: HTMLElement) => submittedValues(container, "toolNames")

const submittedKinds = (container: HTMLElement) => submittedValues(container, "toolKinds")

describe("CompanyToolsField", () => {
  it("submits a typed tool that was not confirmed with Enter", async () => {
    const user = userEvent.setup()
    const { container, getByRole } = render(
      <CompanyToolsField
        id="tools"
        defaults={[{ id: "tool-1", name: "Timesheet", kind: "TEMPS" }]}
      />,
    )

    await user.type(getByRole("textbox"), "Badge")

    expect(submittedNames(container)).toEqual(["Timesheet", "Badge"])
  })

  it("ignores a typed duplicate of an existing tool at submit", async () => {
    const user = userEvent.setup()
    const { container, getByRole } = render(
      <CompanyToolsField
        id="tools"
        defaults={[{ id: "tool-1", name: "Timesheet", kind: "TEMPS" }]}
      />,
    )

    await user.type(getByRole("textbox"), "timesheet")

    expect(submittedNames(container)).toEqual(["Timesheet"])
  })

  it("sends the chosen kind with each tool, in name order", async () => {
    const user = userEvent.setup()
    const { container, getByRole, findByRole } = render(
      <CompanyToolsField
        id="tools"
        defaults={[
          { id: "tool-1", name: "Calendrier d'équipe", kind: "PRESENCE" },
          { id: "tool-2", name: "Timesheet", kind: "AUTRE" },
        ]}
      />,
    )

    getByRole("combobox", { name: "Type de Timesheet" }).focus()
    await user.keyboard("{Enter}")
    await user.click(await findByRole("option", { name: "Temps" }))

    expect(submittedNames(container)).toEqual(["Calendrier d'équipe", "Timesheet"])
    expect(submittedKinds(container)).toEqual(["PRESENCE", "TEMPS"])
  })

  it("keeps a single entry once the draft is confirmed with Enter", async () => {
    const user = userEvent.setup()
    const { container, getByRole } = render(<CompanyToolsField id="tools" defaults={[]} />)

    await user.type(getByRole("textbox"), "Badge{Enter}")

    expect(submittedNames(container)).toEqual(["Badge"])
  })
})
