import { describe, expect, it } from "vitest"

import { composeInstructions } from "@/lib/dev/spec-sessions"
import { FOLLOW_UP_MAX_LENGTH } from "@/lib/schemas/agent-job"

import { specSessionInputSchema } from "./dev-spec-session"

const specSession = (overrides: Record<string, unknown> = {}) => ({
  type: "DECOUPAGE",
  projectId: "project-1",
  feature: "Alertes",
  newFeature: "false",
  instructions: "",
  ...overrides,
})

const quickSpec = (overrides: Record<string, unknown> = {}) =>
  specSession({
    type: "SPEC_RAPIDE",
    title: "Alerte envoyée deux fois",
    instructions: "Une même alerte part deux fois.",
    ...overrides,
  })

const refusedPaths = (input: Record<string, unknown>) =>
  specSessionInputSchema.safeParse(input).error?.issues.map((issue) => issue.path) ?? []

describe("specSessionInputSchema", () => {
  it("requires a document for a document session only", () => {
    const paths = [
      refusedPaths(specSession({ type: "DOCUMENT" })),
      refusedPaths(specSession({ type: "DOCUMENT", document: "ARCHITECTURE" })),
      refusedPaths(specSession()),
    ]

    expect(paths).toEqual([[["document"]], [], []])
  })

  it("requires a title and instructions for a quick spec", () => {
    const paths = refusedPaths(quickSpec({ title: " ", instructions: " " }))

    expect(paths).toEqual(expect.arrayContaining([["title"], ["instructions"]]))
  })

  it("refuses an address typed but not added", () => {
    const paths = [
      refusedPaths(specSession({ urlDraft: "https://docs.example.com" })),
      refusedPaths(specSession({ urlDraft: "  " })),
    ]

    expect(paths).toEqual([[["urlDraft"]], []])
  })

  it.each([
    {
      refused: "a title that gives no slug",
      input: quickSpec({ title: "??? !" }),
      field: "title",
    },
    {
      refused: "a new feature name that gives no slug",
      input: specSession({ feature: "Feature 3 : (v2)", newFeature: "true" }),
      field: "feature",
    },
    {
      refused: "a title on two lines",
      input: quickSpec({ title: "Alerte\r\nen double" }),
      field: "title",
    },
    {
      refused: "a feature name on two lines",
      input: specSession({ feature: "Alertes\nde veille" }),
      field: "feature",
    },
  ])("refuses $refused", ({ input, field }) => {
    const paths = refusedPaths(input)

    expect(paths).toEqual([[field]])
  })

  it.each(["Feature 3 : Alertes", "Alertes (v2)", "Alertes — envoi groupé"])(
    "accepts the new feature name %s",
    (feature) => {
      const paths = refusedPaths(specSession({ feature, newFeature: "true" }))

      expect(paths).toEqual([])
    },
  )

  it("cleans the typed instructions before measuring them", () => {
    const typed = `Trier\r\npar\tcanal\u200Bseul${"\r\n".repeat(FOLLOW_UP_MAX_LENGTH)}`

    const result = specSessionInputSchema.parse(specSession({ instructions: typed }))

    expect(result.instructions).toBe("Trier\npar canal seul")
  })

  it("counts the addresses in the length of the instructions", () => {
    const urls = ["https://docs.example.com"]
    const room = FOLLOW_UP_MAX_LENGTH - composeInstructions("", urls).length - "\n\n".length

    const paths = [room, room + 1].map((length) =>
      refusedPaths(specSession({ instructions: "a".repeat(length), urls })),
    )

    expect(paths).toEqual([[], [["instructions"]]])
  })

  it.each(["docs.example.com", "ftp://docs.example.com", "https://docs.example.com/a\u200Bb"])(
    "refuses an address without http or with an invisible character: %j",
    (address) => {
      const paths = refusedPaths(specSession({ urls: [address] }))

      expect(paths).toEqual([["urls", 0]])
    },
  )

  it("gives no attachment, address nor card when the form sends none", () => {
    const result = specSessionInputSchema.parse(specSession({ cardId: "" }))

    expect(result).toMatchObject({ attachmentIds: [], urls: [], cardId: null })
  })
})
