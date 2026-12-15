import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import { companyIdSchema, contractDocumentIdSchema } from "@/lib/ids"
import { logger } from "@/lib/logger"
import { adminR2 } from "@/lib/r2"
import type { ContractDocumentInput } from "@/lib/schemas/contract-document"
import { pdfBytes } from "@/testing/files"
import { objectMatch } from "@/testing/matchers"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedCompanyId,
  seedContractDocument,
  seedMissionPhase,
  storedRecordVersion,
} from "@/testing/prisma"

import {
  attachContractDocumentFile,
  createContractDocument,
  deleteContractDocument,
  updateContractDocument,
} from "./contract-documents"

const PIECES_PREFIX = "freelance/missions/pieces/"

function documentInput(overrides: Partial<ContractDocumentInput> = {}): ContractDocumentInput {
  return { kind: "CONTRAT", reference: null, signedAt: null, ...overrides }
}

const pdf = (name = "contrat.pdf") => new File([pdfBytes()], name)

const objectKeys = (kind: typeof PutObjectCommand | typeof DeleteObjectCommand) =>
  vi
    .mocked(adminR2.send)
    .mock.calls.flatMap(([command]) => (command instanceof kind ? [command.input.Key] : []))

const uploadedKeys = () => objectKeys(PutObjectCommand)

const deletedKeys = () => objectKeys(DeleteObjectCommand)

const storedVersion = (id: string) =>
  storedRecordVersion(prisma.contractDocument.findUniqueOrThrow({ where: { id } }))

beforeEach(async () => {
  await resetDatabase()
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
  vi.mocked(logger.warn).mockReset()
})

describe("createContractDocument", () => {
  it("creates a document without file for a platform purchase order", async () => {
    const companyId = await seedCompanyId()

    const result = await createContractDocument(
      companyId,
      documentInput({ kind: "BON_DE_COMMANDE", reference: "BC-0001" }),
      null,
    )

    const stored = await prisma.contractDocument.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      kind: "BON_DE_COMMANDE",
      reference: "BC-0001",
      companyId,
      fileKey: null,
    })
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("stores the file under a pieces key and records its metadata", async () => {
    const companyId = await seedCompanyId()

    await createContractDocument(companyId, documentInput(), pdf("contrat-cadre.pdf"))

    const stored = await prisma.contractDocument.findFirstOrThrow()
    expect(stored.fileKey).toMatch(new RegExp(`^${PIECES_PREFIX}.+\\.pdf$`))
    expect(stored).toMatchObject({
      fileName: "contrat-cadre.pdf",
      size: pdfBytes().byteLength,
    })
    expect(adminR2.send).toHaveBeenCalledWith(
      objectMatch({ input: objectMatch({ Key: stored.fileKey }) }),
    )
  })

  it("removes the uploaded object when the transaction fails", async () => {
    const missingCompany = companyIdSchema.parse("0198a000-0000-7000-8000-000000000000")

    const result = await createContractDocument(missingCompany, documentInput(), pdf())

    expect(result).toEqual({ ok: false, error: { code: "company_not_found" } })
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
    expect(deletedKeys()[0]).toMatch(new RegExp(`^${PIECES_PREFIX}`))
    expect(await prisma.contractDocument.count()).toBe(0)
  })

  it("refuses a file of a forbidden type without touching R2", async () => {
    const companyId = await seedCompanyId()

    const result = await createContractDocument(companyId, documentInput(), pdf("script.exe"))

    expect(result).toEqual({ ok: false, error: { code: "file_type_not_allowed" } })
    expect(adminR2.send).not.toHaveBeenCalled()
  })
})

describe("updateContractDocument", () => {
  it("adds a signature date afterwards", async () => {
    const companyId = await seedCompanyId()
    const id = await seedContractDocument(companyId, { kind: "CONTRAT" })
    const signedAt = new Date("2027-01-04")

    const result = await updateContractDocument(
      id,
      documentInput({ signedAt }),
      null,
      await storedVersion(id),
    )

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await prisma.contractDocument.findUniqueOrThrow({ where: { id } })).toMatchObject({
      signedAt,
      companyId,
    })
  })

  it("keeps the stored file when no file is sent", async () => {
    const companyId = await seedCompanyId()
    const id = await seedContractDocument(companyId, {
      fileKey: `${PIECES_PREFIX}old.pdf`,
      fileName: "old.pdf",
      size: 10,
    })

    await updateContractDocument(
      id,
      documentInput({ reference: "C-2027" }),
      null,
      await storedVersion(id),
    )

    expect(await prisma.contractDocument.findUniqueOrThrow({ where: { id } })).toMatchObject({
      reference: "C-2027",
      fileKey: `${PIECES_PREFIX}old.pdf`,
    })
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("replaces the file and deletes the previous object", async () => {
    const companyId = await seedCompanyId()
    const previousKey = `${PIECES_PREFIX}old.pdf`
    const id = await seedContractDocument(companyId, {
      fileKey: previousKey,
      fileName: "old.pdf",
      size: 10,
    })

    await updateContractDocument(id, documentInput(), pdf("new.pdf"), await storedVersion(id))

    const stored = await prisma.contractDocument.findUniqueOrThrow({ where: { id } })
    expect(stored).toMatchObject({ fileName: "new.pdf", size: pdfBytes().byteLength })
    expect(stored.fileKey).not.toBe(previousKey)
    expect(deletedKeys()).toEqual([previousKey])
  })

  it("warns without failing when the previous object cannot be deleted", async () => {
    const companyId = await seedCompanyId()
    const previousKey = `${PIECES_PREFIX}old.pdf`
    const id = await seedContractDocument(companyId, {
      fileKey: previousKey,
      fileName: "old.pdf",
      size: 10,
    })
    vi.mocked(adminR2.send)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new Error("r2 down"))

    const result = await updateContractDocument(
      id,
      documentInput(),
      pdf("new.pdf"),
      await storedVersion(id),
    )

    expect(result.ok).toBe(true)
    expect(logger.warn).toHaveBeenCalledWith(
      objectMatch({ event: "contract_document:orphan_file", key: previousKey }),
    )
  })

  it("refuses a stale update and removes the uploaded object", async () => {
    const companyId = await seedCompanyId()
    const id = await seedContractDocument(companyId)
    const openedVersion = await storedVersion(id)
    await prisma.contractDocument.update({ where: { id }, data: { reference: "C-1" } })

    const result = await updateContractDocument(id, documentInput(), pdf(), openedVersion)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(deletedKeys()).toHaveLength(1)
    expect((await prisma.contractDocument.findUniqueOrThrow({ where: { id } })).fileKey).toBeNull()
  })

  it("answers not_found for a document that no longer exists", async () => {
    const companyId = await seedCompanyId()
    const id = await seedContractDocument(companyId)
    const version = await storedVersion(id)
    await prisma.contractDocument.delete({ where: { id } })

    const result = await updateContractDocument(id, documentInput(), null, version)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("deleteContractDocument", () => {
  it("refuses to delete a document used by a phase", async () => {
    const companyId = await seedCompanyId()
    const fileKey = `${PIECES_PREFIX}used.pdf`
    const id = await seedContractDocument(companyId, {
      fileKey,
      fileName: "used.pdf",
      size: 10,
    })
    const opportunityId = await seedAcceptedOpportunity()
    await seedMissionPhase(opportunityId, companyId, { documentId: id })

    const result = await deleteContractDocument(id)

    expect(result).toEqual({ ok: false, error: { code: "document_in_use" } })
    expect(await prisma.contractDocument.count()).toBe(1)
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("deletes a document no phase uses and its object", async () => {
    const companyId = await seedCompanyId()
    const fileKey = `${PIECES_PREFIX}free.pdf`
    const id = await seedContractDocument(companyId, {
      fileKey,
      fileName: "free.pdf",
      size: 10,
    })

    const result = await deleteContractDocument(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.contractDocument.count()).toBe(0)
    expect(deletedKeys()).toEqual([fileKey])
  })

  it("answers not_found for an unknown document", async () => {
    const companyId = await seedCompanyId()
    const id = await seedContractDocument(companyId)
    await prisma.contractDocument.delete({ where: { id } })

    const result = await deleteContractDocument(id)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("attachContractDocumentFile", () => {
  it("replaces the file of a contract document and removes the old object after the commit", async () => {
    const companyId = await seedCompanyId()
    const id = await seedContractDocument(companyId, {
      fileKey: `${PIECES_PREFIX}old.pdf`,
      fileName: "old.pdf",
      size: 10,
    })
    const before = await storedVersion(id)

    const result = await attachContractDocumentFile(id, pdf("nouveau.pdf"))

    const stored = await prisma.contractDocument.findUniqueOrThrow({ where: { id } })
    expect(result).toEqual({ ok: true, value: true })
    expect(stored.fileName).toBe("nouveau.pdf")
    expect(stored.fileKey).toBe(uploadedKeys()[0])
    expect(deletedKeys()).toEqual([`${PIECES_PREFIX}old.pdf`])
    expect(await storedVersion(id)).not.toBe(before)
  })

  it("reports a missing document without writing any object", async () => {
    const result = await attachContractDocumentFile(
      contractDocumentIdSchema.parse("missing"),
      pdf(),
    )

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect(uploadedKeys()).toEqual([])
  })
})
