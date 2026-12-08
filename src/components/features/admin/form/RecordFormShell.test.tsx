import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"

import { RecordFormShell } from "./RecordFormShell"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

interface State {
  ok: null | true
  message: null
}

const IDLE: State = { ok: null, message: null }

function Draft() {
  const [draft, setDraft] = useState("")
  return (
    <input
      aria-label="Draft"
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value)
      }}
    />
  )
}

function renderShell(version: string, action: (state: State) => Promise<State>) {
  const shell = (current: string) => (
    <RecordFormShell
      action={action}
      initialState={IDLE}
      record={{ version: current }}
      feedback={{ saved: "Saved", onSaved: vi.fn() }}
    >
      {({ state, formAction }) => (
        <>
          <Draft />
          <button
            onClick={() => {
              formAction(new FormData())
            }}
          >
            Save
          </button>
          <output>{String(state.ok)}</output>
        </>
      )}
    </RecordFormShell>
  )
  const view = render(shell(version))
  return {
    rerenderAt: (next: string) => {
      view.rerender(shell(next))
    },
  }
}

describe("RecordFormShell", () => {
  it("remounts the form when the record version changes", async () => {
    const user = userEvent.setup()
    const { rerenderAt } = renderShell("v1", () => Promise.resolve(IDLE))
    await user.type(screen.getByLabelText("Draft"), "typed")

    rerenderAt("v2")

    expect(screen.getByLabelText("Draft")).toHaveValue("")
  })

  it("keeps the action state across a remount", async () => {
    const user = userEvent.setup()
    const { rerenderAt } = renderShell("v1", () => Promise.resolve({ ok: true, message: null }))
    await act(async () => {
      await user.click(screen.getByRole("button", { name: "Save" }))
    })

    rerenderAt("v2")

    expect(screen.getByRole("status")).toHaveTextContent("true")
  })
})
