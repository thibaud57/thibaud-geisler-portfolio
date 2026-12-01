import { describe, expect, it } from "vitest"

import { runOut } from "@/testing/agent-os-fixtures"
import { lastRun, sourcingViewCandidate } from "@/testing/agent-jobs"

import { candidateRunTarget, relaunchArgs, sourcingRows } from "./sourcing-view"

describe("sourcingRows", () => {
  it("shows a candidate to sort with its box", () => {
    const toSort = sourcingViewCandidate({ id: "cd-1", status: "A_TRIER" })

    const rows = sourcingRows([toSort], {})

    expect(rows).toEqual([
      { id: toSort.id, candidate: toSort, run: null, runTarget: "Acme", selectable: true },
    ])
  })

  it("shows a kept candidate without a box while its addition runs", () => {
    const kept = sourcingViewCandidate({ id: "cd-1", status: "GARDE", contactName: null })

    const rows = sourcingRows([kept], {
      "cd-1": {
        kind: "run",
        run: lastRun({ status: "waiting", job: "ADD_LEAD" }),
        target: "Jane Roe · Acme",
      },
    })

    expect(rows).toEqual([
      {
        id: kept.id,
        candidate: kept,
        run: lastRun({ status: "waiting", job: "ADD_LEAD" }),
        runTarget: "Jane Roe · Acme",
        selectable: false,
      },
    ])
  })

  it("falls back to the company when the run read gave no target", () => {
    const toSort = sourcingViewCandidate({ id: "cd-1", status: "A_TRIER", companyName: "Vandelay" })

    const rows = sourcingRows([toSort], {
      "cd-1": { kind: "run", run: lastRun({ status: "running" }), target: null },
    })

    expect(rows[0]?.runTarget).toBe("Vandelay")
  })

  it.each(["failed", "interrupted"] as const)(
    "gives back the box of a kept candidate whose addition is %s",
    (status) => {
      const kept = sourcingViewCandidate({ id: "cd-1", status: "GARDE" })

      const rows = sourcingRows([kept], {
        "cd-1": { kind: "run", run: lastRun({ status, job: "ADD_LEAD" }), target: null },
      })

      expect(rows[0]?.selectable).toBe(true)
    },
  )

  it("hides a kept candidate whose addition is done", () => {
    const kept = sourcingViewCandidate({ id: "cd-1", status: "GARDE" })

    const rows = sourcingRows([kept], {
      "cd-1": { kind: "run", run: lastRun({ status: "done", job: "ADD_LEAD" }), target: null },
    })

    expect(rows).toEqual([])
  })

  it("hides a kept candidate without any run state", () => {
    const kept = sourcingViewCandidate({ id: "cd-1", status: "GARDE" })

    const rows = sourcingRows([kept], {})

    expect(rows).toEqual([])
  })

  it("shows a kept candidate with an unknown run state without badge nor box", () => {
    const kept = sourcingViewCandidate({ id: "cd-1", status: "GARDE" })

    const rows = sourcingRows([kept], { "cd-1": { kind: "unknown" } })

    expect(rows).toEqual([
      { id: kept.id, candidate: kept, run: null, runTarget: "Acme", selectable: false },
    ])
  })

  it("sorts by relevance then newest first", () => {
    const oldHigh = sourcingViewCandidate({
      id: "old-high",
      relevance: "HAUTE",
      createdAt: new Date("2026-11-01T10:00:00Z"),
    })
    const newLow = sourcingViewCandidate({
      id: "new-low",
      relevance: "FAIBLE",
      createdAt: new Date("2026-11-28T10:00:00Z"),
    })
    const newHigh = sourcingViewCandidate({
      id: "new-high",
      relevance: "HAUTE",
      createdAt: new Date("2026-11-20T10:00:00Z"),
    })

    const rows = sourcingRows([newLow, oldHigh, newHigh], {})

    expect(rows.map((row) => row.candidate.id)).toEqual(["new-high", "old-high", "new-low"])
  })
})

describe("relaunchArgs", () => {
  it("returns the name and the company of an add_lead", () => {
    const request = runOut({
      request: { type: "add_lead", name: "Jane Doe", company: "Acme" },
    }).request

    const args = relaunchArgs(request)

    expect(args).toEqual({ name: "Jane Doe", company: "Acme" })
  })

  it("keeps a missing name missing", () => {
    const args = relaunchArgs({ type: "add_lead", company: "Acme" })

    expect(args).toEqual({ name: null, company: "Acme" })
  })

  it("returns null for a qualify_lead", () => {
    const args = relaunchArgs({ type: "qualify_lead", lead_id: "ld-1" })

    expect(args).toBeNull()
  })
})

describe("candidateRunTarget", () => {
  it("joins the contact name and the company of an add_lead", () => {
    const target = candidateRunTarget({ type: "add_lead", name: "Jane Roe", company: "Vandelay" })

    expect(target).toBe("Jane Roe · Vandelay")
  })

  it("keeps the company alone when the request has no name", () => {
    const target = candidateRunTarget({ type: "add_lead", company: "Vandelay" })

    expect(target).toBe("Vandelay")
  })

  it("returns null for a run that is not an add_lead", () => {
    const target = candidateRunTarget({ type: "qualify_lead", lead_id: "ld-1" })

    expect(target).toBeNull()
  })
})
