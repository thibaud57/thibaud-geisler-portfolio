import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/dev/dev-cards", () => ({
  createDevCard: vi.fn(),
  updateDevCard: vi.fn(),
  setDevCardStatus: vi.fn(),
  deleteDevCard: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { devCardIdSchema } from "@/lib/ids"
import { RECORD_VERSION_FIELD } from "@/lib/record-version"
import {
  createDevCard,
  deleteDevCard,
  setDevCardStatus,
  updateDevCard,
} from "@/server/dev/dev-cards"
import { fail, ok } from "@/server/result"
import { form } from "@/testing/form-data"
import { objectMatch } from "@/testing/matchers"

import {
  createDevCardAction,
  deleteDevCardAction,
  setDevCardStatusAction,
  updateDevCardAction,
} from "./dev-cards"

const ID = devCardIdSchema.parse("c1")

const fields = () => ({
  projectId: "d1",
  title: "Alerte quand une source tombe",
  type: "FEATURE",
  priority: "HAUTE",
  status: "BACKLOG",
  subproject: "alertes/01-schema",
  sentryIssue: "",
  notes: "Prévenir après trois échecs de suite",
  [RECORD_VERSION_FIELD]: "2027-01-04T09:00:00.000Z",
})

beforeEach(() => {
  vi.mocked(createDevCard).mockResolvedValue(ok({ id: ID, number: 22 }))
  vi.mocked(updateDevCard).mockResolvedValue(ok({ id: ID }))
  vi.mocked(setDevCardStatus).mockResolvedValue(ok({ id: ID }))
  vi.mocked(deleteDevCard).mockResolvedValue(ok({ id: ID }))
})

describe("authentication", () => {
  it.each([
    ["createDevCardAction", (data: FormData) => createDevCardAction(INITIAL_FORM_STATE, data)],
    [
      "updateDevCardAction",
      (data: FormData) => updateDevCardAction("c1", INITIAL_FORM_STATE, data),
    ],
    ["setDevCardStatusAction", () => setDevCardStatusAction("c1", "FAIT")],
    ["deleteDevCardAction", () => deleteDevCardAction("c1")],
  ])("refuses an unauthenticated call before reading the form: %s", async (_name, call) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))
    const data = form(fields())
    const reads = [vi.spyOn(data, "get"), vi.spyOn(data, "getAll"), vi.spyOn(data, "has")]

    await expect(call(data)).rejects.toThrow("unauthorized")

    for (const read of reads) expect(read).not.toHaveBeenCalled()
    for (const write of [createDevCard, updateDevCard, setDevCardStatus, deleteDevCard]) {
      expect(write).not.toHaveBeenCalled()
    }
  })
})

describe("createDevCardAction", () => {
  it("marks a card created here as coming from the admin", async () => {
    await createDevCardAction(INITIAL_FORM_STATE, form(fields()))

    expect(createDevCard).toHaveBeenCalledWith(objectMatch({ projectId: "d1" }), "ADMIN")
  })
})

describe("updateDevCardAction", () => {
  it("names the card that carries the sub-project under its field and keeps the input", async () => {
    vi.mocked(updateDevCard).mockResolvedValue(fail({ code: "subproject_taken", number: 12 }))

    const state = await updateDevCardAction("c1", INITIAL_FORM_STATE, form(fields()))

    const { [RECORD_VERSION_FIELD]: _version, ...input } = fields()
    expect(state).toEqual({
      ok: false,
      errors: { subproject: ["Déjà sur la carte C-12"] },
      message: "subproject_taken",
      values: input,
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})

describe("updateDevCardAction on an engaged card", () => {
  it.each([
    ["a run keeps its project", "run_not_settled"],
    ["an open pull request keeps its reference", "open_pull_request"],
  ] as const)("explains why a card with %s", async (_name, code) => {
    vi.mocked(updateDevCard).mockResolvedValue(fail({ code }))

    const state = await updateDevCardAction("c1", INITIAL_FORM_STATE, form(fields()))

    const { [RECORD_VERSION_FIELD]: _version, ...input } = fields()
    expect(state).toEqual({ ok: false, errors: {}, message: code, values: input })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})

describe("setDevCardStatusAction", () => {
  it("reports a card gone during a move", async () => {
    vi.mocked(setDevCardStatus).mockResolvedValue(fail({ code: "not_found" }))

    const state = await setDevCardStatusAction("c1", "PRET")

    expect(state).toEqual({ ok: false, message: "dev_card_not_found" })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })
})
