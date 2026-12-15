import { zAttachmentKind } from "@/generated/agent-os/zod.gen"
import { MAX_FILE_BYTES, MAX_FILE_MEBIBYTES } from "@/lib/file-limits"
import { FILE_TYPES } from "@/lib/file-types"

import { checkAttachment, checkAttachments } from "./attachments"

describe("FILE_TYPES", () => {
  it("names exactly the attachment kinds of the agent-os contract", () => {
    const kinds = Object.values(FILE_TYPES)
      .map(({ agentKind }) => agentKind)
      .filter((kind) => kind !== null)

    expect(new Set(kinds)).toEqual(new Set(zAttachmentKind.options))
  })
})

describe("checkAttachment", () => {
  it.each([
    [{ name: "fiche-acme.pdf", size: MAX_FILE_BYTES }, 0, { ok: true }],
    [
      { name: "fiche-acme.pdf", size: MAX_FILE_BYTES + 1 },
      0,
      { ok: false, reason: `Fichier de plus de ${MAX_FILE_MEBIBYTES} Mio` },
    ],
    [
      { name: "notes-acme.docx", size: 1024 },
      0,
      { ok: false, reason: "Format non pris en charge" },
    ],
    [
      { name: "capture-acme.png", size: 1024 },
      5,
      { ok: false, reason: "5 pièces au plus par message" },
    ],
  ])("checks %o with %i files already attached", (file, alreadyAttached, expected) => {
    const result = checkAttachment(file, alreadyAttached)

    expect(result).toEqual(expected)
  })

  it.each([
    "fiche-acme.pdf",
    "capture-acme.PNG",
    "photo-acme.jpg",
    "photo-acme.jpeg",
    "anim-acme.gif",
    "visuel-acme.webp",
    "notes-acme.md",
    "notes-acme.txt",
    "leads-acme.csv",
  ])("accepts %s", (name) => {
    const result = checkAttachment({ name, size: 1024 }, 0)

    expect(result).toEqual({ ok: true })
  })

  it.each(["notes-acme.docx", "script-acme.exe", "archive-acme.pdf.zip", "sans-extension", ".pdf"])(
    "refuses %s",
    (name) => {
      const result = checkAttachment({ name, size: 1024 }, 0)

      expect(result).toEqual({ ok: false, reason: "Format non pris en charge" })
    },
  )
})

describe("checkAttachments", () => {
  it("leaves the place of a file refused in the same batch to the next one", () => {
    const files = [
      { name: "notes-acme.docx", size: 1024 },
      { name: "fiche-acme.pdf", size: 1024 },
      { name: "capture-acme.png", size: 1024 },
    ]

    const checks = checkAttachments(files, 4)

    expect(checks.map(({ check }) => check)).toEqual([
      { ok: false, reason: "Format non pris en charge" },
      { ok: true },
      { ok: false, reason: "5 pièces au plus par message" },
    ])
  })
})
