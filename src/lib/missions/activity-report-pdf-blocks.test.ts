import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"

import {
  activityReportPdfFileName,
  bodySectionOf,
  markdownToPdfBlocks,
  splitAtPresenceEnd,
} from "./activity-report-pdf-blocks"

describe("markdownToPdfBlocks", () => {
  it("strips emoji from headings", () => {
    const blocks = markdownToPdfBlocks("# 🗓️ Présence")

    expect(blocks).toEqual([{ kind: "heading", level: 1, text: "Présence" }])
  })

  it("reads the entities written by the admin editor", () => {
    const blocks = markdownToPdfBlocks("# 🙋 Points &amp; besoins\n\nIndex &lt;v2&gt; &amp; cache")

    expect(blocks).toEqual([
      { kind: "heading", level: 1, text: "Points & besoins" },
      { kind: "paragraph", inlines: [{ text: "Index <v2> & cache" }] },
    ])
  })

  it("converts paragraphs with bold and links", () => {
    const blocks = markdownToPdfBlocks(
      "Index **déployé** sur [la préproduction](https://example.com)",
    )

    expect(blocks).toEqual([
      {
        kind: "paragraph",
        inlines: [
          { text: "Index " },
          { text: "déployé", bold: true },
          { text: " sur " },
          { text: "la préproduction", href: "https://example.com" },
        ],
      },
    ])
  })

  it("keeps the text of a link whose address is not a web address", () => {
    const blocks = markdownToPdfBlocks("Voir [le détail](javascript:alert(1))")

    expect(blocks).toEqual([
      { kind: "paragraph", inlines: [{ text: "Voir " }, { text: "le détail" }] },
    ])
  })

  it("converts italic text", () => {
    const blocks = markdownToPdfBlocks("Livré *en avance*")

    expect(blocks).toEqual([
      { kind: "paragraph", inlines: [{ text: "Livré " }, { text: "en avance", italic: true }] },
    ])
  })

  it("converts list items", () => {
    const blocks = markdownToPdfBlocks("- Revue du **BDC**\n- Atelier avec Acme")

    expect(blocks).toEqual([
      {
        kind: "list",
        items: [
          [{ text: "Revue du " }, { text: "BDC", bold: true }],
          [{ text: "Atelier avec Acme" }],
        ],
      },
    ])
  })

  it("converts the items of a loose list", () => {
    const blocks = markdownToPdfBlocks(
      "- Revue du BDC\n\n- Atelier avec Acme\n\n  Suite de l'atelier",
    )

    expect(blocks).toEqual([
      {
        kind: "list",
        items: [
          [{ text: "Revue du BDC" }],
          [{ text: "Atelier avec Acme" }, { text: "\n" }, { text: "Suite de l'atelier" }],
        ],
      },
    ])
  })

  it("strips emoji from paragraphs and list items", () => {
    const blocks = markdownToPdfBlocks("Livré 🎉 en **avance** ✅\n\n- Atelier 🚀 terminé")

    expect(blocks).toEqual([
      {
        kind: "paragraph",
        inlines: [{ text: "Livré  en " }, { text: "avance", bold: true }, { text: " " }],
      },
      { kind: "list", items: [[{ text: "Atelier  terminé" }]] },
    ])
  })

  it("renders struck-through text without its markers and keeps its styling", () => {
    const blocks = markdownToPdfBlocks("Retiré ~~l'ancien **plan**~~ du CRA")

    expect(blocks).toEqual([
      {
        kind: "paragraph",
        inlines: [
          { text: "Retiré " },
          { text: "l'ancien " },
          { text: "plan", bold: true },
          { text: " du CRA" },
        ],
      },
    ])
  })

  it("keeps the content of blocks it does not style", () => {
    const blocks = markdownToPdfBlocks("> Citation du client")

    expect(blocks).toEqual([{ kind: "paragraph", inlines: [{ text: "> Citation du client" }] }])
  })
})

describe("activityReportPdfFileName", () => {
  it("names the exported file", () => {
    const fileName = activityReportPdfFileName(isoDayToDate("2027-03-01"), "Acme")

    expect(fileName).toBe("2027-03_Acme_CRA.pdf")
  })

  it("removes accents and turns spaces into dashes", () => {
    const fileName = activityReportPdfFileName(isoDayToDate("2027-03-01"), "Société Générique")

    expect(fileName).toBe("2027-03_Societe-Generique_CRA.pdf")
  })

  it("drops the client segment when no latin letter is left", () => {
    const fileName = activityReportPdfFileName(isoDayToDate("2027-03-01"), "株式会社")

    expect(fileName).toBe("2027-03_CRA.pdf")
  })
})

describe("splitAtPresenceEnd", () => {
  it("splits blocks at the end of the Présence section", () => {
    const blocks = markdownToPdfBlocks(
      "# 🗓️ Présence\n\nRécap : 12 jours\n\n# 📅 Prestations réalisées\n\n- Index déployé\n",
    )

    const { before, after, hasPresence } = splitAtPresenceEnd(blocks)

    expect(hasPresence).toBe(true)
    expect(before).toEqual([
      { kind: "heading", level: 1, text: "Présence" },
      { kind: "paragraph", inlines: [{ text: "Récap : 12 jours" }] },
    ])
    expect(after[0]).toEqual({ kind: "heading", level: 1, text: "Prestations réalisées" })
    expect(after).toHaveLength(2)
  })

  it("starts the body when no Présence section exists", () => {
    const blocks = markdownToPdfBlocks("# 📅 Prestations réalisées\n\n- Index déployé\n")

    const { before, after, hasPresence } = splitAtPresenceEnd(blocks)

    expect(hasPresence).toBe(false)
    expect(before).toEqual([])
    expect(after).toEqual(blocks)
  })
})

describe("bodySectionOf", () => {
  it.each([
    ["a presence image", "PRESENCE", true, "presence"],
    ["a time image", "TEMPS", true, "temps"],
    ["a time PDF", "TEMPS", false, null],
    ["an Autre image", "AUTRE", true, null],
    ["the image of a removed tool", null, true, null],
  ] as const)("places %s", (_label, kind, isImage, section) => {
    const result = bodySectionOf({ kind, isImage })

    expect(result).toBe(section)
  })
})
