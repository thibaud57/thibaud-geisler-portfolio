import { describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/lib/prisma", () => ({
  prisma: { loan: { findUnique: vi.fn(() => ({ id: "loan-1" })) } },
}))
vi.mock("@/server/assets/buckets", () => ({ putAsset: vi.fn(), deleteAssetObject: vi.fn() }))
// Le dépôt garde son vrai corps : c'est lui qui contrôle le fichier avant R2.
vi.mock("@/server/finances/loans", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/finances/loans")>()
  return {
    createLoan: vi.fn(),
    updateLoan: vi.fn(),
    deleteLoan: vi.fn(),
    saveLoanPhase: vi.fn(),
    deleteLoanPhase: vi.fn(),
    saveLoanBalance: vi.fn(),
    deleteLoanBalance: vi.fn(),
    addLoanDocument: vi.fn(actual.addLoanDocument),
    deleteLoanDocument: vi.fn(),
  }
})

import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { getCurrentUser } from "@/lib/get-current-user"
import { putAsset } from "@/server/assets/buckets"
import * as domain from "@/server/finances/loans"
import { fail } from "@/server/result"
import { pdfBytes, pdfFile } from "@/testing/files"
import { form } from "@/testing/form-data"

import {
  addLoanDocumentAction,
  createLoanAction,
  deleteLoanAction,
  deleteLoanBalanceAction,
  deleteLoanDocumentAction,
  deleteLoanPhaseAction,
  saveLoanBalanceAction,
  saveLoanPhaseAction,
  updateLoanAction,
} from "./loans"
import {
  initialLoanBalanceFormState,
  initialLoanDocumentFormState,
  initialLoanFormState,
  initialLoanPhaseFormState,
} from "./loans.types"

const VERSION = "2027-01-01T00:00:00.000Z"

const loanForm = (): FormData =>
  form({
    id: "loan-1",
    version: VERSION,
    name: "Prêt auto",
    kind: "CONSOMMATION",
    direction: "EMPRUNTE",
    companyId: "company-1",
    capitalCents: "9000",
    startedOn: "2025-03-10",
    balanceCents: "3000",
    balanceOn: "2027-03-10",
    paymentCents: "250",
    rateBp: "0",
    chargeDay: "10",
  })

const phaseForm = (): FormData =>
  form({
    version: VERSION,
    nature: "SUSPENSION",
    startsOn: "2027-04-01",
    endsOn: "2027-09-30",
    rateBp: "0",
  })

const balanceForm = (): FormData =>
  form({ version: VERSION, on: "2027-03-12", balanceCents: "2700" })

const documentForm = (file: File): FormData => {
  const data = new FormData()
  data.set("file", file)
  return data
}

describe("loan actions", () => {
  it.each([
    ["createLoanAction", () => createLoanAction(initialLoanFormState, loanForm())],
    ["updateLoanAction", () => updateLoanAction(initialLoanFormState, loanForm())],
    ["deleteLoanAction", () => deleteLoanAction("loan-1")],
    [
      "saveLoanPhaseAction",
      () => saveLoanPhaseAction("loan-1", null, initialLoanPhaseFormState, phaseForm()),
    ],
    ["deleteLoanPhaseAction", () => deleteLoanPhaseAction("loan-1", "phase-1")],
    [
      "saveLoanBalanceAction",
      () => saveLoanBalanceAction("loan-1", null, initialLoanBalanceFormState, balanceForm()),
    ],
    ["deleteLoanBalanceAction", () => deleteLoanBalanceAction("loan-1", "balance-1")],
    [
      "addLoanDocumentAction",
      () =>
        addLoanDocumentAction(
          "loan-1",
          initialLoanDocumentFormState,
          documentForm(pdfFile("offre.pdf")),
        ),
    ],
    ["deleteLoanDocumentAction", () => deleteLoanDocumentAction("loan-1", "document-1")],
  ])("%s refuses without a session before any read", async (_name, act) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    await expect(act()).rejects.toThrow("unauthorized")

    for (const write of Object.values(domain)) expect(write).not.toHaveBeenCalled()
  })

  it.each([
    ["a refused type", () => new File([pdfBytes()], "offre.exe")],
    ["a file over the cap", () => new File([new Uint8Array(MAX_FILE_BYTES + 1)], "offre.pdf")],
  ])("refuses a deposit without calling R2 (%s)", async (_case, file) => {
    const state = await addLoanDocumentAction(
      "loan-1",
      initialLoanDocumentFormState,
      documentForm(file()),
    )

    expect(state.ok).toBe(false)
    expect(state.errors.file).toHaveLength(1)
    expect(putAsset).not.toHaveBeenCalled()
  })

  it("puts a domain refusal on its field (phase_overlap)", async () => {
    vi.mocked(domain.saveLoanPhase).mockResolvedValue(fail({ code: "phase_overlap" }))

    const state = await saveLoanPhaseAction("loan-1", null, initialLoanPhaseFormState, phaseForm())

    expect(state).toMatchObject({
      ok: false,
      errors: { startsOn: ["Cette phase en chevauche une autre."] },
    })
  })

  it("puts a domain refusal on its field (balance_date_taken)", async () => {
    vi.mocked(domain.saveLoanBalance).mockResolvedValue(fail({ code: "balance_date_taken" }))

    const state = await saveLoanBalanceAction(
      "loan-1",
      "balance-1",
      initialLoanBalanceFormState,
      balanceForm(),
    )

    expect(state).toMatchObject({
      ok: false,
      errors: { on: ["Un restant dû existe déjà à cette date."] },
    })
  })

  it("answers record_stale when the loan changed since the form opened", async () => {
    vi.mocked(domain.updateLoan).mockResolvedValueOnce(fail({ code: "stale" }))

    const state = await updateLoanAction(initialLoanFormState, loanForm())

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
  })

  it("answers record_stale when the phase changed since the form opened", async () => {
    vi.mocked(domain.saveLoanPhase).mockResolvedValueOnce(fail({ code: "stale" }))

    const state = await saveLoanPhaseAction(
      "loan-1",
      "phase-1",
      initialLoanPhaseFormState,
      phaseForm(),
    )

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
  })

  it("answers record_stale when the balance changed since the form opened", async () => {
    vi.mocked(domain.saveLoanBalance).mockResolvedValueOnce(fail({ code: "stale" }))

    const state = await saveLoanBalanceAction(
      "loan-1",
      "balance-1",
      initialLoanBalanceFormState,
      balanceForm(),
    )

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
  })
})
