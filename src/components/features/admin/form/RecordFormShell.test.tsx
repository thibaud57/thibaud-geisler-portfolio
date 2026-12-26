import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Activity, StrictMode, startTransition, useState } from "react"
import { toast } from "sonner"
import { describe, expect, it, vi } from "vitest"

import { RecordFormShell } from "./RecordFormShell"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

type State = { ok: null | true; message: null } | { ok: false; message: "gone" }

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

function renderShell(version: string | null, action: (state: State) => Promise<State>) {
  const onSaved = vi.fn()
  const shell = (current: string | null, mode: "visible" | "hidden") => (
    <StrictMode>
      <Activity mode={mode}>
        <RecordFormShell<State>
          action={action}
          initialState={IDLE}
          record={current === null ? null : { version: current }}
          feedback={{ saved: "Saved", onSaved, gone: { code: "gone", toast: "Gone" } }}
        >
          {({ state, formAction }) => (
            <>
              <Draft />
              <button
                onClick={() => {
                  startTransition(() => {
                    formAction(new FormData())
                  })
                }}
              >
                Save
              </button>
              <output>{String(state.ok)}</output>
            </>
          )}
        </RecordFormShell>
      </Activity>
    </StrictMode>
  )
  const view = render(shell(version, "visible"))
  return {
    rerenderAt: (next: string) => {
      view.rerender(shell(next, "visible"))
    },
    leaveAndReturn: () => {
      view.rerender(shell(version, "hidden"))
      view.rerender(shell(version, "visible"))
    },
    unmount: view.unmount,
    onSaved,
  }
}

async function save(user: ReturnType<typeof userEvent.setup>) {
  await act(async () => {
    await user.click(screen.getByRole("button", { name: "Save" }))
  })
}

const saved = (): Promise<State> => Promise.resolve({ ok: true, message: null })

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
    const { rerenderAt } = renderShell("v1", saved)
    await save(user)

    rerenderAt("v2")

    expect(screen.getByRole("status")).toHaveTextContent("true")
  })

  it("does not replay a success when the hidden page is shown again", async () => {
    const user = userEvent.setup()
    const { leaveAndReturn, onSaved } = renderShell("v1", saved)
    await save(user)

    leaveAndReturn()

    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it("starts a blank form when a saved creation page is shown again", async () => {
    const user = userEvent.setup()
    const { leaveAndReturn } = renderShell(null, saved)
    await user.type(screen.getByLabelText("Draft"), "typed")
    await save(user)

    leaveAndReturn()

    expect(screen.getByLabelText("Draft")).toHaveValue("")
  })

  it("keeps an unsaved draft when the hidden page is shown again", async () => {
    const user = userEvent.setup()
    const { leaveAndReturn } = renderShell("v1", saved)
    await user.type(screen.getByLabelText("Draft"), "typed")

    leaveAndReturn()

    expect(screen.getByLabelText("Draft")).toHaveValue("typed")
  })

  it("keeps a draft typed after coming back from a save", async () => {
    const user = userEvent.setup()
    const { leaveAndReturn } = renderShell("v1", saved)
    await save(user)
    leaveAndReturn()
    await user.type(screen.getByLabelText("Draft"), "typed")

    leaveAndReturn()

    expect(screen.getByLabelText("Draft")).toHaveValue("typed")
  })

  it("announces a vanished record even when the form is gone before the answer renders", async () => {
    const user = userEvent.setup()
    const answer = Promise.withResolvers<State>()
    const { unmount, onSaved } = renderShell("v1", () => answer.promise)
    await save(user)

    unmount()
    await act(async () => {
      answer.resolve({ ok: false, message: "gone" })
      await answer.promise
    })

    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Gone")
    expect(onSaved).toHaveBeenCalledTimes(1)
  })
})
