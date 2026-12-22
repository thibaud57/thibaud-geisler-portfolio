import { describe, expect, it } from "vitest"

import type { WorkstreamPriority, WorkstreamStatus } from "@/generated/prisma/client"
import {
  WORKSTREAM_BOARD_ORDER,
  boardColumns,
  deliverableLocation,
  deliverableUploadMessage,
  locationEntry,
  openTasksMessage,
  taskProgressLabel,
} from "@/lib/missions/workstream-view"

function row(status: WorkstreamStatus, priority: WorkstreamPriority, takenOn: string) {
  return { status, priority, takenOn: new Date(takenOn) }
}

function noLocation() {
  return { fileName: null, size: null, url: null, reference: null }
}

describe("boardColumns", () => {
  it("lays out the five board columns in mockup order, empty ones included", () => {
    const columns = boardColumns([])

    expect(columns).toEqual(WORKSTREAM_BOARD_ORDER.map((status) => ({ status, rows: [] })))
    expect(columns.map((column) => column.status)).toEqual([
      "BACKLOG",
      "EN_COURS",
      "FAIT",
      "EN_PAUSE",
      "ABANDONNE",
    ])
  })

  it("sorts the cards of a column by priority then taking date", () => {
    const medium = row("EN_COURS", "MOYENNE", "2027-01-02")
    const high = row("EN_COURS", "HAUTE", "2027-01-10")

    const columns = boardColumns([medium, high])

    expect(columns.find((column) => column.status === "EN_COURS")?.rows).toEqual([high, medium])
  })
})

describe("locationEntry", () => {
  it.each([
    ["", "https://example.com/doc/42", { kind: "url", url: "https://example.com/doc/42" }],
    ["", " DOC-7 ", { kind: "reference", reference: "DOC-7" }],
    ["DOC-7", "", { kind: "none" }],
  ])("reads a change from « %s » to « %s »", (initial, value, expected) => {
    const entry = locationEntry(initial, value)

    expect(entry).toEqual(expected)
  })

  it("leaves the location in place when the entry did not change", () => {
    const entry = locationEntry("DOC-7", "DOC-7 ")

    expect(entry).toBeNull()
  })
})

describe("deliverableLocation", () => {
  it("reads where a deliverable lives", () => {
    expect(
      deliverableLocation({ ...noLocation(), fileName: "lot-1.pptx", size: 10_695_475 }),
    ).toEqual({ kind: "file", fileName: "lot-1.pptx", size: 10_695_475 })
    expect(deliverableLocation({ ...noLocation(), url: "https://example.com/doc/42" })).toEqual({
      kind: "url",
      url: "https://example.com/doc/42",
      host: "example.com",
    })
    expect(
      deliverableLocation({ ...noLocation(), url: "http://localhost:3000/doc" }),
    ).toMatchObject({ kind: "url", host: "localhost:3000" })
    expect(deliverableLocation({ ...noLocation(), reference: "DOC-7" })).toEqual({
      kind: "reference",
      reference: "DOC-7",
    })
    expect(deliverableLocation(noLocation())).toEqual({ kind: "none" })
  })

  it("reads an unparseable link as no location", () => {
    expect(deliverableLocation({ ...noLocation(), url: "pas un lien" })).toEqual({ kind: "none" })
  })

  it("reads a link with an unsafe scheme as no location", () => {
    expect(deliverableLocation({ ...noLocation(), url: "javascript:alert(1)" })).toEqual({
      kind: "none",
    })
  })
})

describe("deliverableUploadMessage", () => {
  it.each([
    [{ status: 400, code: "file_too_large" }, "Fichier trop volumineux (32 Mo maximum)."],
    [
      { status: 400, code: "file_type_not_allowed" },
      "Format refusé : PDF, Office, CSV, texte ou image.",
    ],
    [
      { status: 400, code: "file_type_mismatch" },
      "Le contenu du fichier ne correspond pas à son extension.",
    ],
    [{ status: 404, code: "not_found" }, "Ce livrable n'existe plus."],
    [{ status: 401, code: null }, "Session expirée : reconnectez-vous."],
    [{ status: 400, code: "file_missing" }, "Une erreur est survenue, réessayez"],
    [{ status: 500, code: null }, "Une erreur est survenue, réessayez"],
  ])("explains a refused upload (%o)", (refusal, message) => {
    expect(deliverableUploadMessage(refusal)).toBe(message)
  })
})

describe("task progress wording", () => {
  it("words done tasks over the total", () => {
    expect(taskProgressLabel({ done: 2, total: 5 })).toBe("2 sur 5")
  })
})

describe("openTasksMessage", () => {
  it("words the open tasks left after a move to done", () => {
    expect(openTasksMessage("FAIT", { done: 2, total: 2 })).toBeUndefined()
    expect(openTasksMessage("FAIT", { done: 1, total: 2 })).toBe("1 tâche reste ouverte")
    expect(openTasksMessage("FAIT", { done: 1, total: 3 })).toBe("2 tâches restent ouvertes")
  })

  it("stays silent for a move to any other status", () => {
    expect(openTasksMessage("EN_COURS", { done: 0, total: 3 })).toBeUndefined()
  })
})
