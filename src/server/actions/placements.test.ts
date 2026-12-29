import { describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/lib/prisma", () => ({
  prisma: { placement: { findUnique: vi.fn(() => ({ id: "placement-1" })) } },
}))
vi.mock("@/server/assets/buckets", () => ({ putAsset: vi.fn(), deleteAssetObject: vi.fn() }))
// L'écriture d'un relevé garde son vrai corps : c'est elle qui contrôle le fichier avant R2.
vi.mock("@/server/finances/placements", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/finances/placements")>()
  return {
    createPlacement: vi.fn(),
    updatePlacement: vi.fn(),
    deletePlacement: vi.fn(),
    saveStatement: vi.fn(actual.saveStatement),
    deleteStatement: vi.fn(),
  }
})

import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { getCurrentUser } from "@/lib/get-current-user"
import { putAsset } from "@/server/assets/buckets"
import * as domain from "@/server/finances/placements"
import { fail } from "@/server/result"
import { pdfBytes, pdfFile } from "@/testing/files"
import { form } from "@/testing/form-data"

import {
  createPlacementAction,
  deletePlacementAction,
  deleteStatementAction,
  saveStatementAction,
  updatePlacementAction,
} from "./placements"
import { initialPlacementFormState, initialStatementFormState } from "./placements.types"

const VERSION = "2027-01-01T00:00:00.000Z"

const placementForm = (): FormData =>
  form({
    id: "placement-1",
    version: VERSION,
    name: "ETF Monde",
    companyId: "company-1",
    category: "ACTIONS",
    vehicle: "PEA",
    monthlyPaymentCents: "300",
    paymentDay: "15",
    targetShare: "65",
    status: "EN_COURS",
  })

const statementForm = (file?: File): FormData => {
  const data = form({
    version: VERSION,
    placementId: "placement-1",
    valueCents: "19800",
    on: "2026-03-10",
    paidInCents: "600",
  })
  if (file) data.set("file", file)
  return data
}

describe("placement actions", () => {
  it.each([
    [
      "createPlacementAction",
      () => createPlacementAction(initialPlacementFormState, placementForm()),
    ],
    [
      "updatePlacementAction",
      () => updatePlacementAction(initialPlacementFormState, placementForm()),
    ],
    ["deletePlacementAction", () => deletePlacementAction("placement-1")],
    [
      "saveStatementAction",
      () =>
        saveStatementAction(null, initialStatementFormState, statementForm(pdfFile("rapport.pdf"))),
    ],
    ["deleteStatementAction", () => deleteStatementAction("placement-1", "statement-1")],
  ])("%s refuses without a session before any read", async (_name, act) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    await expect(act()).rejects.toThrow("unauthorized")

    for (const write of Object.values(domain)) expect(write).not.toHaveBeenCalled()
  })

  it.each([
    ["a refused type", () => new File([pdfBytes()], "rapport.exe")],
    ["a file over the cap", () => new File([new Uint8Array(MAX_FILE_BYTES + 1)], "rapport.pdf")],
  ])("refuses a deposit without calling R2 (%s)", async (_case, file) => {
    const state = await saveStatementAction(null, initialStatementFormState, statementForm(file()))

    expect(state.ok).toBe(false)
    expect(state.errors.file).toHaveLength(1)
    expect(putAsset).not.toHaveBeenCalled()
  })

  it.each([
    ["company_not_found", "companyId", "Cette entreprise n'existe plus, rechargez la page"],
    ["payment_day_missing", "paymentDay", "Indiquez le jour du versement."],
    ["target_missing", "targetShare", "Indiquez la cible de ce placement."],
    ["target_not_allowed", "targetShare", "L'épargne et la retraite n'ont pas de cible."],
  ] as const)("puts a domain refusal on its field (%s)", async (code, field, message) => {
    vi.mocked(domain.updatePlacement).mockResolvedValueOnce(fail({ code }))

    const state = await updatePlacementAction(initialPlacementFormState, placementForm())

    expect(state).toMatchObject({ ok: false, errors: { [field]: [message] } })
  })

  it.each([
    ["statement_date_taken", "on", "Un relevé existe déjà à cette date : modifiez-le."],
    ["statement_in_future", "on", "Un relevé ne peut pas être daté dans le futur."],
    ["paid_in_on_first", "paidInCents", "Le premier relevé d'un placement n'a pas de versé."],
  ] as const)("puts a domain refusal on its field (%s)", async (code, field, message) => {
    vi.mocked(domain.saveStatement).mockResolvedValueOnce(fail({ code }))

    const state = await saveStatementAction(
      "statement-1",
      initialStatementFormState,
      statementForm(),
    )

    expect(state).toMatchObject({ ok: false, errors: { [field]: [message] } })
  })

  it("checks the placement version on a new statement", async () => {
    vi.mocked(domain.saveStatement).mockResolvedValueOnce(fail({ code: "stale" }))

    const state = await saveStatementAction(null, initialStatementFormState, statementForm())

    expect(domain.saveStatement).toHaveBeenCalledWith(null, expect.anything(), null, VERSION)
    expect(state).toMatchObject({ ok: false, message: "record_stale" })
  })

  it("names the last statement in its delete refusal", async () => {
    vi.mocked(domain.deleteStatement).mockResolvedValueOnce(fail({ code: "last_statement" }))

    const state = await deleteStatementAction("placement-1", "statement-1")

    expect(state).toEqual({ ok: false, message: "last_statement" })
  })
})
