import { agentStep, recordStep, toolStep } from "@/testing/thread-steps"

import type { Step, ThreadItem } from "./thread"
import { hasFailedStep, recordRefsOf } from "./thread-steps"

describe("hasFailedStep", () => {
  it.each<[string, Step[], boolean]>([
    ["a failed call", [toolStep(), toolStep({ state: "error" })], true],
    ["a failed agent", [agentStep({ state: "error" })], true],
    [
      "a failed call inside an agent that succeeded",
      [agentStep({ steps: [toolStep({ state: "error" })] })],
      true,
    ],
    [
      "calls that succeeded, run or stopped",
      [
        toolStep({ state: "stopped" }),
        agentStep({ state: "running", steps: [toolStep({ state: "running" }), toolStep()] }),
      ],
      false,
    ],
  ])("tells whether there is a failure in %s", (_label, steps, expected) => {
    const result = hasFailedStep(steps)

    expect(result).toBe(expected)
  })
})

describe("recordRefsOf", () => {
  it("lists the records cited by the calls, those of sub-agents included", () => {
    const items: ThreadItem[] = [
      {
        kind: "steps",
        steps: [recordStep("company"), agentStep({ steps: [recordStep("lead")] })],
      },
      { kind: "text", markdown: "Voilà" },
    ]

    const refs = recordRefsOf(items)

    expect(refs).toEqual([
      { entity: "company", id: "company-1" },
      { entity: "lead", id: "lead-1" },
    ])
  })

  it("tells which call wrote a record, a deletion aside", () => {
    const steps = [
      recordStep("company", { callId: "call-2", written: "created" }),
      recordStep("lead", { callId: "call-3", written: "deleted" }),
    ]

    const refs = recordRefsOf([{ kind: "steps", steps }])

    expect(refs).toStrictEqual([
      { entity: "company", id: "company-1", writtenBy: "call-2" },
      { entity: "lead", id: "lead-1" },
    ])
  })

  it("leaves out a target without an id and a step without a record", () => {
    const steps = [
      recordStep("company", { id: null }),
      toolStep({ target: { kind: "path", path: "docs/plan.md" } }),
      toolStep(),
    ]

    const refs = recordRefsOf([{ kind: "steps", steps }])

    expect(refs).toEqual([])
  })
})
