import { describe, expect, it } from "vitest"

import type { Column } from "@/components/features/admin/table/DataTable"
import { statementRows } from "@/lib/finances/placement-views"
import { adminPlacement, statement } from "@/testing/finances"

import { placementColumns } from "./placement-columns"
import { statementColumns } from "./statement-columns"

// L'ordre croissant, comparé comme par `DataTable`.
function ascending<T>(columns: readonly Column<T>[], id: string, rows: readonly T[]): T[] {
  const sortValue = columns.find(({ key: columnId }) => columnId === id)?.sortValue
  if (!sortValue) throw new Error(`Colonne sans tri : ${id}`)
  return rows.toSorted((a, b) => {
    const [valueA, valueB] = [sortValue(a), sortValue(b)]
    if (valueA < valueB) return -1
    return valueA > valueB ? 1 : 0
  })
}

const held = adminPlacement({
  id: "held",
  statements: [statement("2027-03-10", 200000, 50000), statement("2026-12-31", 100000)],
})

const absent = adminPlacement({
  id: "absent",
  category: "EPARGNE",
  targetShare: null,
  statements: [],
})

describe("placementColumns", () => {
  it.each(["value", "paidIn", "gain", "statementOn", "targetShare"])(
    "sorts a placement without %s after the others",
    (id) => {
      const columns = placementColumns(2027)

      const sorted = ascending(columns, id, [absent, held])

      expect(sorted).toEqual([held, absent])
    },
  )
})

describe("statementColumns", () => {
  const [known, first] = statementRows([held])

  it.each(["paidIn", "gain"])("sorts a statement without %s after the others", (id) => {
    if (!known || !first) throw new Error("Deux relevés attendus")
    const columns = statementColumns()

    const sorted = ascending(columns, id, [first, known])

    expect(sorted).toEqual([known, first])
  })
})
