import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import type { CompanyId, ContractDocumentId, OpportunityId } from "@/lib/ids"
import { phaseStatus } from "@/lib/missions/phases"
import { adminR2 } from "@/lib/r2"
import type { ContractDocumentInput } from "@/lib/schemas/contract-document"
import type { PhaseDocumentInput, PhaseFormInput } from "@/lib/schemas/mission-phase"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedActivityReport,
  seedCompanyId,
  seedContractDocument,
  seedMissionPhase,
  storedRecordVersion,
} from "@/testing/prisma"
import { pdfBytes } from "@/testing/files"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import { savePhaseWithDocument, type PhaseTarget } from "./phase-with-document"

const documentFields = (overrides: Partial<ContractDocumentInput> = {}): ContractDocumentInput => ({
  kind: "BON_DE_COMMANDE",
  reference: "BC-0002",
  signedAt: null,
  ...overrides,
})

const pdf = (name = "bc-0002.pdf") => new File([pdfBytes()], name)

const objectKeys = (kind: typeof PutObjectCommand | typeof DeleteObjectCommand) =>
  vi
    .mocked(adminR2.send)
    .mock.calls.flatMap(([command]) => (command instanceof kind ? [command.input.Key] : []))

const uploadedKeys = () => objectKeys(PutObjectCommand)

const deletedKeys = () => objectKeys(DeleteObjectCommand)

interface Setup {
  acme: CompanyId
  globex: CompanyId
  opportunityId: OpportunityId
}

// Acme est cliente, Globex intermédiaire et cocontractant.
async function seedMission(): Promise<Setup> {
  const acme = await seedCompanyId({ slug: "acme", name: "Acme" })
  const globex = await seedCompanyId({ slug: "globex", name: "Globex" })
  const opportunityId = await seedAcceptedOpportunity({ clientId: acme, intermediaryId: globex })
  return { acme, globex, opportunityId }
}

const formInput = (
  contractorId: CompanyId,
  document: PhaseDocumentInput,
  phase: Partial<PhaseFormInput["phase"]> = {},
): PhaseFormInput => ({
  phase: {
    label: "BDC T2",
    contractorId,
    startDate: new Date("2027-04-01"),
    endDate: new Date("2027-06-30"),
    dailyRate: 620,
    soldDays: 60,
    ...phase,
  },
  document,
})

const existingDocument = async (
  id: ContractDocumentId,
  fields: ContractDocumentInput,
  version?: string,
): Promise<PhaseDocumentInput> => ({
  mode: "existing",
  id,
  version:
    version ??
    (await storedRecordVersion(prisma.contractDocument.findUniqueOrThrow({ where: { id } }))),
  fields,
})

const updateTarget = async (
  phaseId: Awaited<ReturnType<typeof seedMissionPhase>>,
): Promise<PhaseTarget> => ({
  kind: "update",
  id: phaseId,
  expectedVersion: await storedRecordVersion(
    prisma.missionPhase.findUniqueOrThrow({ where: { id: phaseId } }),
  ),
})

beforeEach(async () => {
  await resetDatabase(MISSION_TEST_TABLES)
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
})

describe("savePhaseWithDocument", () => {
  it("creates the document then the phase that points to it", async () => {
    const { globex, opportunityId } = await seedMission()

    const result = await savePhaseWithDocument(
      { kind: "create", opportunityId },
      formInput(globex, { mode: "new", fields: documentFields() }),
      pdf(),
    )

    const document = await prisma.contractDocument.findFirstOrThrow()
    const phase = await prisma.missionPhase.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: phase.id } })
    expect(phase.documentId).toBe(document.id)
    expect(document).toMatchObject({ companyId: globex, reference: "BC-0002", signedAt: null })
    expect(uploadedKeys()).toEqual([document.fileKey])
  })

  it("removes the new document and its object when the phase is refused", async () => {
    const { globex, opportunityId } = await seedMission()
    await seedMissionPhase(opportunityId, globex, {
      startDate: new Date("2027-01-04"),
      endDate: new Date("2027-03-31"),
    })

    const result = await savePhaseWithDocument(
      { kind: "create", opportunityId },
      formInput(
        globex,
        { mode: "new", fields: documentFields() },
        { startDate: new Date("2027-03-01") },
      ),
      pdf(),
    )

    expect(result).toEqual({ ok: false, error: { code: "phase_overlap" } })
    expect(await prisma.contractDocument.count()).toBe(0)
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })

  it("signs an existing document from the phase form", async () => {
    const { globex, opportunityId } = await seedMission()
    const documentId = await seedContractDocument(globex, { reference: "BC-0002" })
    const phaseId = await seedMissionPhase(opportunityId, globex, { documentId })
    const signedAt = new Date("2027-01-02")

    const result = await savePhaseWithDocument(
      await updateTarget(phaseId),
      formInput(globex, await existingDocument(documentId, documentFields({ signedAt })), {
        startDate: new Date("2027-01-04"),
        endDate: new Date("2027-03-31"),
      }),
      null,
    )

    const phase = await prisma.missionPhase.findUniqueOrThrow({
      where: { id: phaseId },
      include: { document: true },
    })
    expect(result).toEqual({ ok: true, value: { id: phaseId } })
    expect(phase.document?.signedAt).toEqual(signedAt)
    expect(phaseStatus(phase, new Date("2027-02-01"))).toBe("EN_COURS")
  })

  it("refuses a stale document and leaves the phase untouched", async () => {
    const { globex, opportunityId } = await seedMission()
    const documentId = await seedContractDocument(globex, { reference: "BC-0002" })
    const phaseId = await seedMissionPhase(opportunityId, globex, { documentId })
    const target = await updateTarget(phaseId)
    const openedDocument = await existingDocument(
      documentId,
      documentFields({ signedAt: new Date("2027-01-02") }),
    )
    await prisma.contractDocument.update({ where: { id: documentId }, data: { reference: "BC-9" } })

    const result = await savePhaseWithDocument(
      target,
      formInput(globex, openedDocument, { label: "Renommée" }),
      null,
    )

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await prisma.missionPhase.findUniqueOrThrow({ where: { id: phaseId } })).toMatchObject({
      label: "BDC T1",
    })
  })

  it("leaves an unchanged document untouched", async () => {
    const { globex, opportunityId } = await seedMission()
    const documentId = await seedContractDocument(globex, { reference: "BC-0002" })
    const phaseId = await seedMissionPhase(opportunityId, globex, { documentId })
    const before = await prisma.contractDocument.findUniqueOrThrow({ where: { id: documentId } })

    const result = await savePhaseWithDocument(
      await updateTarget(phaseId),
      formInput(globex, await existingDocument(documentId, documentFields()), {
        startDate: new Date("2027-01-04"),
        endDate: new Date("2027-03-31"),
        label: "Renommée",
      }),
      null,
    )

    const after = await prisma.contractDocument.findUniqueOrThrow({ where: { id: documentId } })
    expect(result.ok).toBe(true)
    expect(after.updatedAt).toEqual(before.updatedAt)
  })

  it("refuses an existing document of another contractor without touching it", async () => {
    const { acme, globex, opportunityId } = await seedMission()
    const documentId = await seedContractDocument(acme, { reference: "BC-0002" })
    const before = await prisma.contractDocument.findUniqueOrThrow({ where: { id: documentId } })

    const result = await savePhaseWithDocument(
      { kind: "create", opportunityId },
      formInput(
        globex,
        await existingDocument(documentId, documentFields({ signedAt: new Date("2027-01-02") })),
      ),
      null,
    )

    expect(result).toEqual({ ok: false, error: { code: "document_other_contractor" } })
    expect(await prisma.contractDocument.findUniqueOrThrow({ where: { id: documentId } })).toEqual(
      before,
    )
    expect(await prisma.missionPhase.count()).toBe(0)
  })

  it("refuses a spreadsheet as a new document without creating the phase", async () => {
    const { globex, opportunityId } = await seedMission()

    const result = await savePhaseWithDocument(
      { kind: "create", opportunityId },
      formInput(globex, { mode: "new", fields: documentFields() }),
      pdf("bc-0002.xlsx"),
    )

    expect(result).toEqual({ ok: false, error: { code: "file_type_not_allowed" } })
    expect(await prisma.missionPhase.count()).toBe(0)
    expect(uploadedKeys()).toEqual([])
  })

  it("keeps the signed document when the phase update is refused", async () => {
    const { globex, opportunityId } = await seedMission()
    const documentId = await seedContractDocument(globex, { reference: "BC-0002" })
    const phaseId = await seedMissionPhase(opportunityId, globex, { documentId })
    await seedActivityReport(opportunityId, phaseId, { month: new Date("2027-01-01") })
    const signedAt = new Date("2027-01-02")

    const result = await savePhaseWithDocument(
      await updateTarget(phaseId),
      formInput(globex, await existingDocument(documentId, documentFields({ signedAt })), {
        startDate: new Date("2027-02-01"),
        endDate: new Date("2027-03-31"),
      }),
      null,
    )

    expect(result).toEqual({
      ok: false,
      error: { code: "activity_reports_outside_period" },
    })
    expect(
      (await prisma.contractDocument.findUniqueOrThrow({ where: { id: documentId } })).signedAt,
    ).toEqual(signedAt)
  })
})
