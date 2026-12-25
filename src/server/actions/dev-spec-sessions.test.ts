import { beforeEach, describe, expect, it, vi } from "vitest"

const { log } = vi.hoisted(() => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => log) } }))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/dev/spec-sessions", () => ({
  launchSpecSession: vi.fn(),
  retrySpecSession: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { ATTACHMENT_UNAVAILABLE_MESSAGE } from "@/lib/assistant/attachments"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { devSpecSessionIdSchema } from "@/lib/ids"
import { INSTRUCTIONS_TOO_LONG_MESSAGE } from "@/lib/schemas/dev-spec-session"
import { launchSpecSession, retrySpecSession } from "@/server/dev/spec-sessions"
import { fail, ok } from "@/server/result"
import { ATTACHMENT_ID, quota, rejected, RUN_1, unreachable } from "@/testing/agent-os-fixtures"
import { form } from "@/testing/form-data"

import { launchSpecSessionAction, retrySpecSessionAction } from "./dev-spec-sessions"

const SESSION_ID = devSpecSessionIdSchema.parse("s1")
const ADDRESS = "https://docs.example.com/alertes"
const BRANCH_BUSY = "Une session travaille déjà sur ces documents"
const CARD_BUSY = "Une session travaille déjà sur cette carte"

const fields = () => ({
  type: "SPEC_RAPIDE",
  projectId: "d1",
  feature: "Alertes",
  newFeature: "false",
  document: "",
  title: "Alerte envoyée deux fois",
  instructions: "Une même alerte part deux fois.",
  cardId: "c1",
  urlDraft: "",
})

const lists = () => ({
  attachmentIds: [ATTACHMENT_ID],
  attachmentNames: ["cadrage-alertes.pdf"],
  urls: [ADDRESS],
})

const launchForm = (overrides: Record<string, string> = {}) => {
  const data = form({ ...fields(), idempotencyKey: "key-1", ...overrides })
  for (const [name, values] of Object.entries(lists())) {
    for (const value of values) data.append(name, value)
  }
  return data
}

const launch = (data = launchForm()) => launchSpecSessionAction(INITIAL_FORM_STATE, data)

beforeEach(() => {
  vi.mocked(launchSpecSession).mockResolvedValue(ok({ id: SESSION_ID, runId: RUN_1 }))
  vi.mocked(retrySpecSession).mockResolvedValue(ok({ runId: RUN_1 }))
})

describe("authentication", () => {
  it.each([
    ["launchSpecSessionAction", (data: FormData) => launch(data)],
    ["retrySpecSessionAction", () => retrySpecSessionAction("s1")],
  ])("refuses an unauthenticated call before reading its input: %s", async (_name, call) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))
    const data = launchForm()
    const reads = [vi.spyOn(data, "get"), vi.spyOn(data, "getAll")]

    const pending = call(data)

    await expect(pending).rejects.toThrow("unauthorized")

    for (const read of reads) expect(read).not.toHaveBeenCalled()
    expect(launchSpecSession).not.toHaveBeenCalled()
    expect(retrySpecSession).not.toHaveBeenCalled()
  })
})

describe("launchSpecSessionAction", () => {
  it("launches the whole form under its key and gives the session back", async () => {
    const state = await launch()

    expect(launchSpecSession).toHaveBeenCalledWith(
      {
        type: "SPEC_RAPIDE",
        projectId: "d1",
        feature: "Alertes",
        newFeature: false,
        title: "Alerte envoyée deux fois",
        instructions: "Une même alerte part deux fois.",
        cardId: "c1",
        urlDraft: "",
        ...lists(),
      },
      "key-1",
    )
    expect(state).toEqual({ ok: true, errors: {}, message: null, id: SESSION_ID })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
    expect(log.info).toHaveBeenCalledWith({
      event: "dev_spec_session:launched",
      projectId: "d1",
      type: "SPEC_RAPIDE",
      id: SESSION_ID,
      runId: RUN_1,
    })
  })

  it.each([
    { refusal: "a busy branch", failure: rejected("branch_busy", 409), message: BRANCH_BUSY },
    {
      refusal: "an open pull request",
      failure: rejected("pull_request_open", 409),
      message: "Une session a déjà produit ces documents : reprenez-la, ou mergez sa pull request",
    },
    {
      refusal: "a pushed branch",
      failure: rejected("branch_exists", 409),
      message:
        "La branche de ces documents existe déjà : reprenez sa session, ou supprimez la branche si sa pull request est close",
    },
    {
      refusal: "a repository that is not piloted",
      failure: rejected("repo_not_piloted", 409),
      message: "Ce dépôt n'est pas piloté : archivé, ou retiré de la GitHub App",
    },
    {
      refusal: "an exhausted quota",
      failure: quota(),
      message: expect.stringContaining("Quota atteint, reprise possible le") as string,
    },
    {
      refusal: "a silent agent-os",
      failure: unreachable(),
      message: "agent-os ne répond pas, réessayez plus tard",
    },
  ])("translates $refusal", async ({ failure, message }) => {
    vi.mocked(launchSpecSession).mockResolvedValue(fail({ code: "agent_os", error: failure.error }))

    const state = await launch()

    expect(state).toMatchObject({ ok: false, errors: { form: [message] }, message: null })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("points at the sources when a piece has expired", async () => {
    const { error } = rejected("attachment_unavailable", 409)
    vi.mocked(launchSpecSession).mockResolvedValue(fail({ code: "agent_os", error }))

    const state = await launch()

    expect(state).toMatchObject({
      ok: false,
      errors: { attachmentIds: [ATTACHMENT_UNAVAILABLE_MESSAGE] },
      message: "attachment_unavailable",
    })
  })

  it.each([
    { code: "no_repo" as const, errors: { projectId: ["Ce projet n'a pas de dépôt."] } },
    { code: "card_busy" as const, errors: { form: [CARD_BUSY] } },
  ])("says why the app refuses: $code", async ({ code, errors }) => {
    vi.mocked(launchSpecSession).mockResolvedValue(fail({ code }))

    const state = await launch()

    expect(state).toMatchObject({ ok: false, errors })
    expect(log.warn).toHaveBeenCalledWith({
      event: "dev_spec_session:launch_failed",
      projectId: "d1",
      type: "SPEC_RAPIDE",
      reason: code,
    })
  })

  it("realigns the screen on a project deleted elsewhere", async () => {
    vi.mocked(launchSpecSession).mockResolvedValue(fail({ code: "project_not_found" }))

    const state = await launch()

    expect(state).toMatchObject({ errors: { projectId: ["Ce projet n'existe plus"] } })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("keeps the whole form when agent-os refuses", async () => {
    const { error } = rejected("branch_exists", 409)
    vi.mocked(launchSpecSession).mockResolvedValue(fail({ code: "agent_os", error }))

    const state = await launch()

    expect(state.values).toEqual({ ...fields(), ...lists() })
  })

  it("keeps the whole form and sends nothing with an address not added", async () => {
    const state = await launch(launchForm({ urlDraft: ADDRESS }))

    expect(state).toMatchObject({
      errors: { urlDraft: ["Cliquez sur « Ajouter » ou videz le champ"] },
      values: { ...fields(), urlDraft: ADDRESS, ...lists() },
    })
    expect(launchSpecSession).not.toHaveBeenCalled()
  })

  it("keeps the whole form and sends nothing when the text is too long", async () => {
    const instructions = "a".repeat(1500)

    const state = await launch(launchForm({ instructions }))

    expect(state).toMatchObject({
      ok: false,
      errors: { instructions: [INSTRUCTIONS_TOO_LONG_MESSAGE] },
      values: { ...fields(), instructions, ...lists() },
    })
    expect(launchSpecSession).not.toHaveBeenCalled()
  })

  it("refuses a malformed key without launching", async () => {
    const state = await launch(launchForm({ idempotencyKey: "key with spaces" }))

    expect(state).toMatchObject({ ok: false, errors: { form: ["Demande invalide"] } })
    expect(launchSpecSession).not.toHaveBeenCalled()
  })
})

describe("retrySpecSessionAction", () => {
  it("retries the session and gives its run back", async () => {
    const result = await retrySpecSessionAction("s1")

    expect(retrySpecSession).toHaveBeenCalledWith(SESSION_ID)
    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
    expect(log.info).toHaveBeenCalledWith({
      event: "dev_spec_session:retried",
      id: SESSION_ID,
      runId: RUN_1,
    })
  })

  it.each([
    { code: "not_found" as const, message: "Cette session n'existe plus" },
    { code: "card_busy" as const, message: CARD_BUSY },
  ])("says why the app refuses: $code", async ({ code, message }) => {
    vi.mocked(retrySpecSession).mockResolvedValue(fail({ code }))

    const result = await retrySpecSessionAction("s1")

    expect(result).toEqual({ ok: false, message })
    expect(log.warn).toHaveBeenCalledWith({
      event: "dev_spec_session:retry_failed",
      id: SESSION_ID,
      reason: code,
    })
  })

  it.each([
    { reason: "branch_busy" as const, message: BRANCH_BUSY },
    { reason: "not_retryable" as const, message: "Le run a changé : rechargez la page" },
  ])("translates a refused retry: $reason", async ({ reason, message }) => {
    const { error } = rejected(reason, 409)
    vi.mocked(retrySpecSession).mockResolvedValue(fail({ code: "agent_os", error }))

    const result = await retrySpecSessionAction("s1")

    expect(result).toEqual({ ok: false, message })
  })
})
