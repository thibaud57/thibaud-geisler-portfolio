import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useCallback } from "react"
import { describe, expect, it, vi } from "vitest"

import { PageRecordProvider, usePageRecord } from "./page-record"
import { useEditableRowDetail } from "./use-editable-row-detail"

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/dev/audits/constats",
  useSearchParams: () => new URLSearchParams(),
}))

interface Row {
  id: string
  title: string
}

const rows: readonly Row[] = [{ id: "f1", title: "Flux sans reprise" }]

function PublishedRecord() {
  return <output>{usePageRecord().detail?.id ?? "aucune fiche"}</output>
}

function List({ publish }: { publish?: boolean }) {
  const build = useCallback(
    (row: Row, { onEdit }: { onEdit: () => void }) => ({
      title: row.title,
      sections: [],
      onEdit,
    }),
    [],
  )
  const { open, dialog, form, openForm, closeForm, reopenAfterSave } = useEditableRowDetail({
    rows,
    build,
    inUrl: false,
    publish,
  })

  return (
    <>
      {rows.map((row) => (
        <div key={row.id}>
          <button
            type="button"
            onClick={() => {
              open(row)
            }}
          >
            Ouvrir
          </button>
          <button
            type="button"
            onClick={() => {
              openForm(row)
            }}
          >
            Crayon
          </button>
        </div>
      ))}
      {dialog}
      {form ? (
        <button
          type="button"
          onClick={() => {
            reopenAfterSave(form.target)
            closeForm()
          }}
        >
          Enregistrer {form.target?.title}
        </button>
      ) : null}
    </>
  )
}

const save = () => screen.findByRole("button", { name: "Enregistrer Flux sans reprise" })

function renderList(publish?: boolean) {
  const user = userEvent.setup()
  render(
    <PageRecordProvider>
      <List publish={publish} />
      <PublishedRecord />
    </PageRecordProvider>,
  )
  return user
}

describe("useEditableRowDetail", () => {
  it("reopens the detail after a save when the form came from it", async () => {
    const user = renderList()
    await user.click(screen.getByRole("button", { name: "Ouvrir" }))
    await user.click(await screen.findByRole("button", { name: "Modifier" }))

    await user.click(await save())

    expect(await screen.findByRole("dialog")).toHaveTextContent("Flux sans reprise")
  })

  it("leaves the detail closed after a save when the form came from the list", async () => {
    const user = renderList()
    await user.click(screen.getByRole("button", { name: "Crayon" }))

    await user.click(await save())

    // La réouverture attend un tour : le laisser passer avant de conclure à son absence.
    await new Promise((resolve) => setTimeout(resolve, 20))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
  })

  it.each([
    { publish: undefined, published: "f1" },
    { publish: false, published: "aucune fiche" },
  ])("leaves the assistant with $published as the open record", async ({ publish, published }) => {
    const user = renderList(publish)

    await user.click(screen.getByRole("button", { name: "Ouvrir" }))
    await screen.findByRole("dialog")

    expect(screen.getByRole("status", { hidden: true })).toHaveTextContent(published)
  })
})
