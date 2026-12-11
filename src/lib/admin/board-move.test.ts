import { describe, expect, it } from "vitest"

import { statusMoveFrom } from "./board-move"

describe("statusMoveFrom", () => {
  const statuses = ["TODO", "DONE"] as const

  function createPreviousValue() {
    return {
      TODO: [{ id: "first" }, { id: "second" }],
      DONE: [],
    }
  }

  it.each([
    {
      label: "reads a move to another column as a status change",
      kind: "item",
      overContainer: "DONE",
      expected: { item: { id: "second" }, status: "DONE" },
    },
    {
      label: "ignores a move within the same column",
      kind: "item",
      overContainer: "TODO",
      expected: null,
    },
    {
      label: "never saves a column move",
      kind: "column",
      overContainer: "DONE",
      expected: null,
    },
    {
      label: "ignores a drop on a container that is not a status",
      kind: "item",
      overContainer: "ELSEWHERE",
      expected: null,
    },
  ] as const)("$label", ({ kind, overContainer, expected }) => {
    const move = statusMoveFrom(
      {
        kind,
        activeContainer: "TODO",
        activeIndex: 1,
        overContainer,
        previousValue: createPreviousValue(),
      },
      statuses,
    )

    expect(move).toEqual(expected)
  })

  it("ignores a card that the previous value does not hold", () => {
    const move = statusMoveFrom(
      {
        kind: "item",
        activeContainer: "TODO",
        activeIndex: 5,
        overContainer: "DONE",
        previousValue: createPreviousValue(),
      },
      statuses,
    )

    expect(move).toBeNull()
  })
})
