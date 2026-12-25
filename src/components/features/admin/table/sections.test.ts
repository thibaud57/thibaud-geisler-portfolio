import { describe, expect, it } from "vitest"

import { arrangeSections, type Sections } from "@/components/features/admin/table/sections"

interface Line {
  readonly group: string
  readonly name: string
}

const GROUP_ORDER = ["expenses", "purchases"]

const SECTIONS: Sections<Line> = {
  key: (line) => line.group,
  label: (key) => key,
  compare: (a, b) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b),
  meta: (lines) => String(lines.length),
}

describe("arrangeSections", () => {
  it.each([
    { context: "without a sort", sortedColumn: undefined },
    { context: "under a column sort", sortedColumn: "name" },
  ])(
    "keeps groups in their own order when no column carries them, $context",
    ({ sortedColumn }) => {
      const lines = [
        { group: "purchases", name: "Clavier" },
        { group: "expenses", name: "Loyer" },
      ]

      const { rows } = arrangeSections(lines, SECTIONS, sortedColumn)

      expect(rows.map((line) => line.group)).toEqual(["expenses", "purchases"])
    },
  )
})
