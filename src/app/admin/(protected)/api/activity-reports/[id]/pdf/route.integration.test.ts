import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
const { log } = vi.hoisted(() => ({ log: { info: vi.fn(), warn: vi.fn() } }))
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => log) } }))

import { GetObjectCommand } from "@aws-sdk/client-s3"

import { mimeOf } from "@/lib/file-types"
import { getCurrentUser } from "@/lib/get-current-user"
import type { MissionDocumentExtension } from "@/lib/missions/document-files"
import { adminR2 } from "@/lib/r2"
import {
  fixtureJpeg,
  fixturePdf,
  fixturePng,
  fixtureWebp,
  pdfFontNames,
  pdfPageTexts,
} from "@/testing/pdf"
import {
  companyIdOf,
  resetDatabase,
  seedAcceptedOpportunity,
  seedActivityReport,
  seedActivityReportDocument,
  seedCompany,
  seedCompanyTool,
  seedMissionPhase,
} from "@/testing/prisma"

import { GET } from "./route"

const CONTENT = "# 📅 Prestations réalisées\n\n## Semaine 9 : 01 au 05/03\n\n- Index déployé\n"

// Les objets que `adminR2` rend, par clé de fichier.
const objects = new Map<string, Uint8Array>()

const context = (id: string) => ({ params: Promise.resolve({ id }) })

const download = (id: string) =>
  GET(new Request(`http://localhost/admin/api/activity-reports/${id}/pdf`), context(id))

const seedOwnerCompany = () =>
  seedCompany({
    slug: "ma-societe",
    name: "Ma Société",
    types: ["MA_SOCIETE"],
    legalEntity: { create: { slug: "ma-societe", name: "Jane Doe Conseil" } },
  })

async function seedReport(content: string | null = CONTENT) {
  await seedOwnerCompany()
  const client = await seedCompany()
  const opportunityId = await seedAcceptedOpportunity({ clientId: client.id })
  const phaseId = await seedMissionPhase(opportunityId, companyIdOf(client))
  const reportId = await seedActivityReport(opportunityId, phaseId, {
    month: new Date("2027-03-01"),
    workedDays: 12,
    content,
  })
  return { client, reportId }
}

// Mission portée par un intermédiaire seul : ses outils sont ceux du client, le prestataire de la phase est une autre société.
async function seedIntermediaryReport() {
  await seedOwnerCompany()
  const intermediary = await seedCompany()
  const contractor = await seedCompany({ slug: "globex", name: "Globex" })
  const opportunityId = await seedAcceptedOpportunity({ intermediaryId: intermediary.id })
  const phaseId = await seedMissionPhase(opportunityId, companyIdOf(contractor))
  const reportId = await seedActivityReport(opportunityId, phaseId, {
    month: new Date("2027-03-01"),
    workedDays: 12,
    content: CONTENT,
  })
  return { client: intermediary, contractor, reportId }
}

type SeededReport = Awaited<ReturnType<typeof seedReport>>
interface StoredFile {
  bytes: Uint8Array
  extension: MissionDocumentExtension
}

const png = async (): Promise<StoredFile> => ({
  bytes: await fixturePng(),
  extension: "png",
})
const pdf = async (pages: number): Promise<StoredFile> => ({
  bytes: await fixturePdf(pages),
  extension: "pdf",
})
const corruptedPng = (): StoredFile => ({
  bytes: new TextEncoder().encode("ceci n'est pas une image"),
  extension: "png",
})
const corruptedPdf = (): StoredFile => ({
  bytes: new TextEncoder().encode("ceci n'est pas un PDF"),
  extension: "pdf",
})

function storeObject({ reportId }: SeededReport, name: string, file: StoredFile) {
  const fileKey = `freelance/missions/cra/${reportId}/${name}.${file.extension}`
  objects.set(fileKey, file.bytes)
  return { toolName: name, fileKey, contentType: mimeOf(file.extension) }
}

// Les outils se rangent par `position` : leur ordre est celui des pages de l'export.
async function depositFile(
  report: SeededReport,
  tool: string,
  position: number,
  file: StoredFile,
  companyId = report.client.id,
) {
  const toolId = await seedCompanyTool(companyId, tool, position)
  await seedActivityReportDocument(report.reportId, toolId, storeObject(report, tool, file))
}

// Un outil retiré de la fiche laisse son document, sans `toolId`.
async function depositRemovedToolFile(report: SeededReport, tool: string, file: StoredFile) {
  await seedActivityReportDocument(report.reportId, null, storeObject(report, tool, file))
}

const textsOf = async (response: Response) =>
  pdfPageTexts(new Uint8Array(await response.arrayBuffer()))

const CAPTION = "CRA mars 2027 · Acme"
const pageNumber = (page: number, total: number) => `${page} / ${total}`

// Le pied d'une page de relevé : son préfixe, la légende, puis « n / total ».
const attachmentFooter = (tool: string, page: number, total: number) =>
  `Relevé : ${tool} · ${CAPTION}\n${pageNumber(page, total)}`

beforeEach(async () => {
  await resetDatabase()
  objects.clear()
  log.warn.mockReset()
  vi.mocked(getCurrentUser).mockReset()
  vi.mocked(adminR2.send as (command: unknown) => Promise<unknown>)
    .mockReset()
    .mockImplementation((command) => {
      const bytes =
        command instanceof GetObjectCommand ? objects.get(command.input.Key ?? "") : null
      return Promise.resolve(bytes ? { Body: { transformToByteArray: () => bytes } } : {})
    })
})

describe("GET /admin/api/activity-reports/[id]/pdf", () => {
  it("answers 404 for an unknown report", async () => {
    const response = await download("does-not-exist")

    expect(response.status).toBe(404)
  })

  it("renders the content then one page per image and the pages of a joined PDF", async () => {
    const report = await seedReport()
    await depositFile(report, "Timesheet", 0, await png())
    await depositFile(report, "Présence", 1, await pdf(2))

    const response = await download(report.reportId)
    const pages = await textsOf(response.clone())

    expect(response.status).toBe(200)
    expect(response.headers.get("Content-Type")).toBe("application/pdf")
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="2027-03_Acme_CRA.pdf"',
    )
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff")
    expect(pages).toHaveLength(4)
    expect(pages[0]).toContain(`${CAPTION}\n${pageNumber(1, 4)}`)
    expect(pages.slice(1)).toEqual([
      attachmentFooter("Timesheet", 2, 4),
      attachmentFooter("Présence", 3, 4),
      attachmentFooter("Présence", 4, 4),
    ])
  })

  it.each([
    ["a WebP capture", fixtureWebp, "webp"],
    ["a JPEG capture", fixtureJpeg, "jpg"],
  ] as const)("assembles %s on its own page", async (_label, fixture, extension) => {
    const report = await seedReport()
    await depositFile(report, "Timesheet", 0, { bytes: await fixture(), extension })

    const response = await download(report.reportId)

    expect((await textsOf(response)).slice(1)).toEqual([attachmentFooter("Timesheet", 2, 2)])
  })

  it("skips the page of a missing tool and keeps the other attachments", async () => {
    const report = await seedReport()
    await depositFile(report, "Timesheet", 0, await png())
    await seedCompanyTool(report.client.id, "Présence", 1)
    await depositFile(report, "Badge", 2, await png())

    const response = await download(report.reportId)
    const pages = await textsOf(response)

    expect(response.status).toBe(200)
    expect(pages.slice(1)).toEqual([
      attachmentFooter("Timesheet", 2, 3),
      attachmentFooter("Badge", 3, 3),
    ])
  })

  it("keeps the document of a removed tool under its name, after the expected tools", async () => {
    const report = await seedReport()
    await depositRemovedToolFile(report, "Ancien outil", await png())
    await depositFile(report, "Timesheet", 0, await png())

    const response = await download(report.reportId)

    expect((await textsOf(response)).slice(1)).toEqual([
      attachmentFooter("Timesheet", 2, 3),
      attachmentFooter("Ancien outil", 3, 3),
    ])
  })

  it("orders the pages of an intermediary-only mission with the intermediary tools first", async () => {
    const report = await seedIntermediaryReport()
    await depositFile(report, "Badge", 0, await png(), report.contractor.id)
    await depositFile(report, "Timesheet", 0, await png())

    const response = await download(report.reportId)

    expect((await textsOf(response)).slice(1)).toEqual([
      attachmentFooter("Timesheet", 2, 3),
      attachmentFooter("Badge", 3, 3),
    ])
  })

  it("renders the header alone when the content is empty", async () => {
    const report = await seedReport(null)

    const response = await download(report.reportId)

    expect(await textsOf(response)).toHaveLength(1)
  })

  it.each([
    [
      "PDF between valid attachments",
      [
        ["Timesheet", png],
        ["Présence", corruptedPdf],
        ["Badge", () => pdf(1)],
      ],
      "Présence",
    ],
    [
      "image",
      [
        ["Timesheet", corruptedPng],
        ["Badge", png],
      ],
      "Timesheet",
    ],
  ] as const)(
    "replaces an unreadable %s with a warning page",
    async (_label, deposits, unreadable) => {
      const report = await seedReport()
      for (const [position, [tool, file]] of deposits.entries()) {
        await depositFile(report, tool, position, await file())
      }

      const response = await download(report.reportId)
      const pages = await textsOf(response)

      expect(response.status).toBe(200)
      expect(pages.slice(1)).toEqual(
        deposits.map(([tool], index) => {
          const footer = attachmentFooter(tool, index + 2, deposits.length + 1)
          return tool === unreadable
            ? `Relevé ${tool} illisible : à joindre à part
${footer}`
            : footer
        }),
      )
      expect(log.warn).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          event: "activity_report_pdf:attachment_unreadable",
          reportId: report.reportId,
          tool: unreadable,
        }),
      )
    },
  )

  it("replaces a relevé whose key has an unexpected extension with a warning page", async () => {
    const report = await seedReport()
    const toolId = await seedCompanyTool(report.client.id, "Timesheet", 0)
    await seedActivityReportDocument(report.reportId, toolId, {
      toolName: "Timesheet",
      fileKey: `freelance/missions/cra/${report.reportId}/Timesheet.exe`,
    })
    await depositFile(report, "Badge", 1, await png())

    const response = await download(report.reportId)
    const pages = await textsOf(response)

    expect(response.status).toBe(200)
    expect(pages.slice(1)).toEqual([
      `Relevé Timesheet illisible : à joindre à part
${attachmentFooter("Timesheet", 2, 3)}`,
      attachmentFooter("Badge", 3, 3),
    ])
    expect(log.warn).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        event: "activity_report_pdf:attachment_unreadable",
        reportId: report.reportId,
        tool: "Timesheet",
      }),
    )
  })

  it("renders italic and bold italic text in their own font", async () => {
    const report = await seedReport("*italique* puis **gras** puis ***les deux***\n")

    const response = await download(report.reportId)
    const fonts = await pdfFontNames(new Uint8Array(await response.arrayBuffer()))

    expect(fonts).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/\+Geist-Italic$/),
        expect.stringMatching(/\+Geist-SemiBold$/),
        expect.stringMatching(/\+Geist-SemiBoldItalic$/),
      ]),
    )
  })
})
