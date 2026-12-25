import { beforeEach, describe, expect, it, vi } from "vitest"

const { log } = vi.hoisted(() => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => log) } }))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/dev/audits", () => ({
  launchAudit: vi.fn(),
  createFindingCard: vi.fn(),
  updateFinding: vi.fn(),
  deleteFinding: vi.fn(),
  deleteAudit: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { devAuditIdSchema, devCardIdSchema, devFindingIdSchema } from "@/lib/ids"
import { RECORD_VERSION_FIELD } from "@/lib/record-version"
import {
  createFindingCard,
  deleteAudit,
  deleteFinding,
  launchAudit,
  updateFinding,
} from "@/server/dev/audits"
import { fail, ok } from "@/server/result"
import { rejected, RUN_1, unreachable } from "@/testing/agent-os-fixtures"
import { form } from "@/testing/form-data"

import {
  createFindingCardAction,
  deleteAuditAction,
  deleteFindingAction,
  launchAuditAction,
  relaunchAuditAction,
  updateFindingAction,
} from "./dev-audits"

const AUDIT_ID = devAuditIdSchema.parse("a1")
const FINDING_ID = devFindingIdSchema.parse("f1")
const CARD = { cardId: devCardIdSchema.parse("c1"), number: 22 }
const VERSION = "2027-01-04T09:00:00.000Z"
const ALREADY_RUNNING = "Un audit est déjà en cours sur ce projet."

const launchForm = (fields: Record<string, string> = {}) =>
  form({ projectId: "d1", kind: "DEPOT", idempotencyKey: "key-1", ...fields })

const findingForm = (fields: Record<string, string> = {}) =>
  form({ severity: "BASSE", state: "ACCEPTE", [RECORD_VERSION_FIELD]: VERSION, ...fields })

beforeEach(() => {
  vi.mocked(launchAudit).mockResolvedValue(ok({ id: AUDIT_ID, runId: RUN_1 }))
  vi.mocked(createFindingCard).mockResolvedValue(ok(CARD))
  vi.mocked(updateFinding).mockResolvedValue(ok({ id: FINDING_ID }))
  vi.mocked(deleteFinding).mockResolvedValue(ok({ id: FINDING_ID }))
  vi.mocked(deleteAudit).mockResolvedValue(ok({ id: AUDIT_ID }))
})

describe("authentication", () => {
  it.each([
    ["launchAuditAction", (data: FormData) => launchAuditAction(INITIAL_FORM_STATE, data)],
    ["relaunchAuditAction", () => relaunchAuditAction("d1", "DEPOT", "key-1")],
    ["createFindingCardAction", () => createFindingCardAction("f1")],
    [
      "updateFindingAction",
      (data: FormData) => updateFindingAction("f1", INITIAL_FORM_STATE, data),
    ],
    ["deleteFindingAction", () => deleteFindingAction("f1")],
    ["deleteAuditAction", () => deleteAuditAction("a1")],
  ])("refuses an unauthenticated call before reading its input: %s", async (_name, call) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))
    const data = launchForm()
    const reads = [vi.spyOn(data, "get"), vi.spyOn(data, "has")]

    await expect(call(data)).rejects.toThrow("unauthorized")

    for (const read of reads) expect(read).not.toHaveBeenCalled()
    for (const write of [launchAudit, createFindingCard, updateFinding, deleteFinding, deleteAudit])
      expect(write).not.toHaveBeenCalled()
  })
})

describe("launchAuditAction", () => {
  const launch = (data = launchForm()) => launchAuditAction(INITIAL_FORM_STATE, data)

  it("launches under the key of the click and gives the audit back", async () => {
    const state = await launch()

    expect(launchAudit).toHaveBeenCalledWith("d1", "DEPOT", "key-1")
    expect(state).toEqual({ ok: true, errors: {}, message: null, id: AUDIT_ID, runId: RUN_1 })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
    expect(log.info).toHaveBeenCalledWith({
      event: "dev_audit:launched",
      projectId: "d1",
      id: AUDIT_ID,
      runId: RUN_1,
    })
  })

  it("says an audit is already running on the project", async () => {
    vi.mocked(launchAudit).mockResolvedValue(fail({ code: "audit_active" }))

    const state = await launch()

    expect(state).toEqual({ ok: false, errors: { projectId: [ALREADY_RUNNING] }, message: null })
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith({
      event: "dev_audit:launch_failed",
      projectId: "d1",
      reason: "audit_active",
    })
  })

  it.each([
    {
      refusal: "a repository that is not piloted",
      error: rejected("repo_not_piloted", 409).error,
      message: "Ce dépôt n'est pas piloté : archivé, ou retiré de la GitHub App",
    },
    {
      refusal: "a silent agent-os",
      error: unreachable().error,
      message: "agent-os ne répond pas, réessayez plus tard",
    },
  ])("translates $refusal", async ({ error, message }) => {
    vi.mocked(launchAudit).mockResolvedValue(fail({ code: "agent_os", error }))

    const state = await launch()

    expect(state).toMatchObject({ ok: false, errors: { projectId: [message] } })
  })

  it("says a project without repository cannot be audited", async () => {
    vi.mocked(launchAudit).mockResolvedValue(fail({ code: "no_repo" }))

    const state = await launch()

    expect(state).toMatchObject({ errors: { projectId: ["Ce projet n'a pas de dépôt."] } })
  })

  it.each([
    { code: "no_site" as const, message: "Ce projet n'a pas de site." },
    {
      code: "site_blocked" as const,
      message: "Adresse du site interne ou introuvable : vérifiez la fiche du projet.",
    },
    {
      code: "site_changed" as const,
      message: "L'adresse du site vient de changer : relancez l'audit.",
    },
  ])("says why the site cannot be audited: $code", async ({ code, message }) => {
    vi.mocked(launchAudit).mockResolvedValue(fail({ code }))

    const state = await launch(launchForm({ kind: "SITE" }))

    expect(state).toMatchObject({ errors: { projectId: [message] } })
  })

  it("realigns the screen on a project deleted elsewhere", async () => {
    vi.mocked(launchAudit).mockResolvedValue(fail({ code: "project_not_found" }))

    const state = await launch()

    expect(state).toMatchObject({ errors: { projectId: ["Ce projet n'existe plus"] } })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it.each([
    ["projectId", "", "Choisissez un projet"],
    ["idempotencyKey", "key with spaces", "Demande invalide"],
    ["kind", "AUTRE", "Demande invalide"],
  ])("refuses the %s « %s » without launching", async (field, value, message) => {
    const state = await launch(launchForm({ [field]: value }))

    expect(state).toMatchObject({ ok: false, errors: { projectId: [message] } })
    expect(launchAudit).not.toHaveBeenCalled()
  })
})

describe("relaunchAuditAction", () => {
  it("launches a new run of the same kind on the project of the audit", async () => {
    const result = await relaunchAuditAction("d1", "SITE", "key-2")

    expect(launchAudit).toHaveBeenCalledWith("d1", "SITE", "key-2")
    expect(result).toEqual({ ok: true, value: { id: AUDIT_ID, runId: RUN_1 } })
  })

  it("says an audit is already running on the project", async () => {
    vi.mocked(launchAudit).mockResolvedValue(fail({ code: "audit_active" }))

    const result = await relaunchAuditAction("d1", "SITE", "key-2")

    expect(result).toEqual({ ok: false, message: ALREADY_RUNNING })
  })
})

describe("createFindingCardAction", () => {
  it("names the card created from a finding", async () => {
    const result = await createFindingCardAction("f1")

    expect(result).toEqual({ ok: true, value: CARD })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
    expect(log.info).toHaveBeenCalledWith({
      event: "dev_finding:carded",
      id: FINDING_ID,
      cardId: CARD.cardId,
    })
  })

  it.each([
    {
      error: { code: "card_exists" as const, number: 22 },
      message: "Ce constat a déjà la carte C-22",
    },
    { error: { code: "not_found" as const }, message: "Ce constat n'existe plus" },
  ])("realigns the screen on a refusal ($error.code)", async ({ error, message }) => {
    vi.mocked(createFindingCard).mockResolvedValue(fail(error))

    const result = await createFindingCardAction("f1")

    expect(result).toEqual({ ok: false, message })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
    expect(log.warn).toHaveBeenCalledWith({
      event: "dev_finding:card_failed",
      id: FINDING_ID,
      reason: error.code,
    })
  })
})

describe("updateFindingAction", () => {
  const update = (data = findingForm()) => updateFindingAction("f1", INITIAL_FORM_STATE, data)

  it("writes the state and the severity at the version of the form", async () => {
    const state = await update()

    expect(state).toMatchObject({ ok: true })
    expect(updateFinding).toHaveBeenCalledWith(
      FINDING_ID,
      { severity: "BASSE", state: "ACCEPTE" },
      VERSION,
    )
    expect(log.info).toHaveBeenCalledWith({ event: "dev_finding:updated", id: FINDING_ID })
  })

  it("accepts a form without state, the one of a carded finding", async () => {
    const data = form({ severity: "HAUTE", [RECORD_VERSION_FIELD]: VERSION })

    const state = await update(data)

    expect(state).toMatchObject({ ok: true })
    expect(updateFinding).toHaveBeenCalledWith(FINDING_ID, { severity: "HAUTE" }, VERSION)
  })

  it.each([
    { code: "stale" as const, message: "record_stale" },
    { code: "not_found" as const, message: "dev_finding_not_found" },
  ])("renders $code as $message", async ({ code, message }) => {
    vi.mocked(updateFinding).mockResolvedValue(fail({ code }))

    const state = await update()

    expect(state).toMatchObject({ ok: false, message })
  })

  it("never offers the shown state « Carte créée » to the domain", async () => {
    const state = await update(findingForm({ state: "CARTE_CREEE" }))

    expect(state).toMatchObject({ ok: false, errors: { state: ["État inconnu"] } })
    expect(updateFinding).not.toHaveBeenCalled()
  })
})

describe("deletions", () => {
  it.each([
    {
      name: "a finding",
      call: () => deleteFindingAction("f1"),
      event: "dev_finding:deleted",
      id: FINDING_ID,
    },
    {
      name: "an audit",
      call: () => deleteAuditAction("a1"),
      event: "dev_audit:deleted",
      id: AUDIT_ID,
    },
  ])("deletes $name then revalidates the admin", async ({ call, event, id }) => {
    const result = await call()

    expect(result).toEqual({ ok: true, message: null })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
    expect(log.info).toHaveBeenCalledWith({ event, id })
  })

  it("keeps a running audit", async () => {
    vi.mocked(deleteAudit).mockResolvedValue(fail({ code: "run_active" }))

    const result = await deleteAuditAction("a1")

    expect(result).toEqual({ ok: false, message: "run_active" })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
