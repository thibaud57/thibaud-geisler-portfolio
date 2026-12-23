import { describe, expect, it } from "vitest"

import { journalState } from "@/lib/admin/journal"
import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"

describe("journalState", () => {
  const withRessenti = (text: string) =>
    ENGAGEMENT_DETAILS_TEMPLATE.replace("# 💬 Ressenti\n", `# 💬 Ressenti\n\n${text}\n`)

  it.each([
    ["null", null],
    ["empty", ""],
    ["template only", ENGAGEMENT_DETAILS_TEMPLATE],
    ["emptied sections", "# 👥 Rôle et équipe\n\n  \n\n# 💬 Ressenti\n\n"],
    ["blank text before the first heading", "  \n\n# 💬 Ressenti\n"],
  ])("marks a journal to write when %s", (_label, details) => {
    const state = journalState(details)

    expect(state).toBe("to_write")
  })

  it.each([
    ["a section has text", withRessenti("Équipe soudée.")],
    ["text precedes the first heading", `Intro libre\n\n${ENGAGEMENT_DETAILS_TEMPLATE}`],
    ["the bilan has no heading", "Un bilan sans titre."],
  ])("marks a journal written as soon as %s", (_label, details) => {
    const state = journalState(details)

    expect(state).toBe("written")
  })
})
