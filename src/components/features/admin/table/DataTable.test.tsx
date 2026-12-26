import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Inbox } from "lucide-react"
import { describe, expect, it, vi } from "vitest"

import { DataTable, type Column } from "./DataTable"
import type { Sections } from "./sections"

interface Line {
  id: string
  client: string
  amount: number
  draft?: boolean
}

const buildLines = (): Line[] => [
  { id: "A-1", client: "Globex", amount: 300 },
  { id: "A-2", client: "Acme", amount: 100 },
  { id: "A-3", client: "Acme", amount: 200 },
  { id: "A-4", client: "Acme", amount: 50, draft: true },
]

const COLUMNS: readonly Column<Line>[] = [
  {
    key: "id",
    header: "Numéro",
    width: 120,
    cell: (line) => line.id,
    searchValue: (line) => `${line.id} ${line.client}`,
  },
  {
    key: "amount",
    header: "Montant",
    width: 120,
    align: "right",
    cell: (line) => line.amount,
    sortValue: (line) => line.amount,
  },
]

const SECTIONS: Sections<Line> = {
  key: (line) => line.client,
  label: (key) => key,
  compare: (a, b) => a.localeCompare(b, "fr"),
  column: "client",
  meta: (lines) => `${lines.length} lignes`,
  pinned: (line) => line.draft === true,
}

const BASE_PROPS = {
  columns: COLUMNS,
  getRowId: (line: Line) => line.id,
  empty: { icon: Inbox, title: "Aucune ligne", description: "Aucune ligne pour le moment." },
  searchPlaceholder: "Rechercher une ligne",
  noun: "ligne",
}

// En-tête, corps puis pied.
const rowGroups = () => screen.getAllByRole("rowgroup")

const bodyRowTexts = () =>
  rowGroups()
    .slice(1, 2)
    .flatMap((body) => within(body).getAllByRole("row"))
    .map((row) => row.textContent)

const footerCellTexts = () =>
  rowGroups()
    .slice(2)
    .flatMap((footer) => within(footer).getAllByRole("cell"))
    .map((cell) => cell.textContent)

const search = () => screen.getByRole("searchbox", { name: "Rechercher une ligne" })

describe("DataTable", () => {
  it("orders the groups by compare when no column is repeated by them", () => {
    const { column: _column, ...sections } = SECTIONS
    render(<DataTable {...BASE_PROPS} rows={buildLines()} sections={sections} />)

    const texts = bodyRowTexts()

    expect(texts[0]).toContain("Acme")
  })

  it("keeps sections visible while searching and filtering", async () => {
    const user = userEvent.setup()
    render(
      <DataTable
        {...BASE_PROPS}
        rows={buildLines()}
        sections={SECTIONS}
        facets={[
          {
            key: "client",
            label: "Client",
            options: [{ value: "Acme", label: "Acme" }],
            values: (line) => [line.client],
          },
        ]}
        defaultFacetSelections={{ client: ["Acme"] }}
      />,
    )

    await user.type(search(), "A-3")

    expect(bodyRowTexts()).toEqual(["Acme- 1 lignes", "A-3200"])
  })

  it("pins rows at the top of their section under any sort", async () => {
    const user = userEvent.setup()
    render(<DataTable {...BASE_PROPS} rows={buildLines()} sections={SECTIONS} />)

    await user.click(screen.getByRole("button", { name: "Montant" }))
    await user.click(screen.getByRole("button", { name: "Montant" }))

    expect(bodyRowTexts()).toEqual([
      "Acme- 3 lignes",
      "A-450",
      "A-3200",
      "A-2100",
      "Globex- 1 lignes",
      "A-1300",
    ])
  })

  it("orders the sections by the sort of the column they group", async () => {
    const user = userEvent.setup()
    const clientColumn: Column<Line> = {
      key: "client",
      header: "Client",
      width: 120,
      cell: (line) => line.client,
      sortValue: (line) => line.client,
    }
    render(
      <DataTable
        {...BASE_PROPS}
        columns={[...COLUMNS, clientColumn]}
        rows={buildLines()}
        sections={SECTIONS}
      />,
    )

    await user.click(screen.getByRole("button", { name: "Client" }))
    await user.click(screen.getByRole("button", { name: "Client" }))

    expect(bodyRowTexts().filter((text) => text.includes("lignes"))).toEqual([
      "Globex- 1 lignes",
      "Acme- 3 lignes",
    ])
  })

  it("renders the section meta from the filtered rows of the section", () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({
      id: `B-${index + 1}`,
      client: "Acme",
      amount: 1,
    }))

    render(<DataTable {...BASE_PROPS} rows={rows} sections={SECTIONS} pageSize={25} />)

    expect(bodyRowTexts()[0]).toBe("Acme- 30 lignes")
  })

  it("sums the footer over every filtered row, not the current page", async () => {
    const user = userEvent.setup()
    const rows = [
      ...Array.from({ length: 30 }, (_, index) => ({
        id: `B-${index + 1}`,
        client: "Acme",
        amount: 10,
      })),
      { id: "C-1", client: "Globex", amount: 1000 },
    ]
    render(
      <DataTable
        {...BASE_PROPS}
        rows={rows}
        pageSize={25}
        footer={(filtered) => ({
          amount: filtered.reduce((total, line) => total + line.amount, 0),
        })}
      />,
    )

    await user.type(search(), "B-")

    expect(footerCellTexts()).toEqual(["Total", "300"])
  })

  it("renders no footer when nothing matches", async () => {
    const user = userEvent.setup()
    render(<DataTable {...BASE_PROPS} rows={buildLines()} footer={() => ({ amount: 650 })} />)

    await user.type(search(), "Z-9")

    expect(footerCellTexts()).toEqual([])
  })

  it("repeats the section header on the next page", async () => {
    const user = userEvent.setup()
    const rows = Array.from({ length: 30 }, (_, index) => ({
      id: `B-${index + 1}`,
      client: "Acme",
      amount: 1,
    }))
    render(<DataTable {...BASE_PROPS} rows={rows} sections={SECTIONS} pageSize={25} />)

    await user.click(screen.getByLabelText("Page suivante"))

    expect(bodyRowTexts().slice(0, 2)).toEqual(["Acme- 30 lignes", "B-261"])
  })

  it("renders no footer without the prop", () => {
    render(<DataTable {...BASE_PROPS} rows={buildLines()} />)

    expect(screen.getAllByRole("rowgroup")).toHaveLength(2)
  })

  it("keeps ordered grouping unchanged", async () => {
    const user = userEvent.setup()
    render(
      <DataTable
        {...BASE_PROPS}
        rows={buildLines().map((line, index) => ({ ...line, order: index + 1 }))}
        orderValue={(line) => line.order}
        groupBy={{
          key: (line) => line.client,
          order: ["Globex", "Acme"],
          label: (key) => key,
        }}
      />,
    )
    const ordered = bodyRowTexts()

    await user.type(search(), "A-")

    expect(screen.getByRole("button", { name: "#" })).toBeInTheDocument()
    expect(ordered).toEqual(["Globex- 1", "1A-1300", "Acme- 3", "1A-2100", "2A-3200", "3A-450"])
    expect(bodyRowTexts()).toEqual(["1A-1300", "1A-2100", "2A-3200", "3A-450"])
  })

  it("announces the row with its own label when one is given", () => {
    const onRowClick = vi.fn()

    render(
      <>
        <DataTable
          {...BASE_PROPS}
          rows={buildLines().slice(0, 1)}
          onRowClick={onRowClick}
          rowLabel={(line) => line.id}
        />
        <DataTable
          {...BASE_PROPS}
          rows={buildLines().slice(1, 2)}
          onRowClick={onRowClick}
          rowLabel={(line) => line.id}
          rowAriaLabel={(line) => `Enregistrer la facture : ${line.client}`}
        />
      </>,
    )

    expect(screen.getByRole("row", { name: "Voir le détail : A-1" })).toBeInTheDocument()
    expect(screen.getByRole("row", { name: "Enregistrer la facture : Acme" })).toBeInTheDocument()
  })
})
