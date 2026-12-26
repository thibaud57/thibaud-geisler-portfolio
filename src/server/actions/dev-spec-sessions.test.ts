import { beforeEach, describe, expect, it, vi } from "vitest"

const { log } = vi.hoisted(() => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => log) } }))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/dev/spec-sessions", () => ({
  abandonSpecSession: vi.fn(),
  launchSpecSession: vi.fn(),
  requestFollowUp: vi.fn(),
  retrySpecSession: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { ATTACHMENT_UNAVAILABLE_MESSAGE } from "@/lib/assistant/attachments"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { devSpecSessionIdSchema } from "@/lib/ids"
import { FOLLOW_UP_EMPTY_MESSAGE, FOLLOW_UP_TOO_LONG_MESSAGE } from "@/lib/schemas/agent-job"
import { INSTRUCTIONS_TOO_LONG_MESSAGE } from "@/lib/schemas/dev-spec-session"
import {
  abandonSpecSession,
  launchSpecSession,
  requestFollowUp,
  retrySpecSession,
} from "@/server/dev/spec-sessions"
import { fail, ok } from "@/server/result"
import {
  ATTACHMENT_ID,
  quota,
  rejected,
  RUN_1,
  RUN_2,
  unreachable,
} from "@/testing/agent-os-fixtures"
import { form } from "@/testing/form-data"

import {
  abandonSpecSessionAction,
  launchSpecSessionAction,
  requestFollowUpAction,
  retrySpecSessionAction,
} from "./dev-spec-sessions"

const SESSION_ID = devSpecSessionIdSchema.parse("s1")
const ADDRESS = "https://docs.example.com/alertes"
const BRANCH_BUSY = "Une session travaille déjà sur ces documents"
const CARD_BUSY = "Une session travaille déjà sur cette carte"
const CARD_RUN_BUSY = "Un run travaille déjà sur cette carte"
const PULL_REQUEST_CLOSED = "La pull request est close : lancez une nouvelle session."
const RELAUNCH_ONLY = "Relancez la session pour la reprendre."
const SESSION_CHANGED = "La session a changé : rechargez la page"
const MESSAGE = "Ajoute une spec pour l'e-mail de résumé"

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

const followUp = ({
  id = "s1",
  message = MESSAGE,
  key = "key-1",
  attachmentIds = [ATTACHMENT_ID],
} = {}) => requestFollowUpAction(id, message, key, attachmentIds)

beforeEach(() => {
  vi.mocked(launchSpecSession).mockResolvedValue(ok({ id: SESSION_ID, runId: RUN_1 }))
  vi.mocked(retrySpecSession).mockResolvedValue(ok({ runId: RUN_1 }))
  vi.mocked(requestFollowUp).mockResolvedValue(ok({ runId: RUN_2 }))
  vi.mocked(abandonSpecSession).mockResolvedValue(ok({ id: SESSION_ID }))
})

describe("authentication", () => {
  it.each([
    ["launchSpecSessionAction", (data: FormData) => launch(data)],
    ["retrySpecSessionAction", () => retrySpecSessionAction("s1")],
    // Des entrées que la validation refuserait : le refus d'authentification passe avant.
    ["requestFollowUpAction", () => followUp({ id: "", message: "", key: "" })],
    ["abandonSpecSessionAction", () => abandonSpecSessionAction("")],
  ])("refuses an unauthenticated call before reading its input: %s", async (_name, call) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))
    const data = launchForm()
    const reads = [vi.spyOn(data, "get"), vi.spyOn(data, "getAll")]

    const pending = call(data)

    await expect(pending).rejects.toThrow("unauthorized")

    for (const read of reads) expect(read).not.toHaveBeenCalled()
    expect(launchSpecSession).not.toHaveBeenCalled()
    expect(retrySpecSession).not.toHaveBeenCalled()
    expect(requestFollowUp).not.toHaveBeenCalled()
    expect(abandonSpecSession).not.toHaveBeenCalled()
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
    {
      refused: { code: "no_repo" as const },
      errors: { projectId: ["Ce projet n'a pas de dépôt."] },
    },
    {
      refused: { code: "card_busy" as const, by: "session" as const },
      errors: { form: [CARD_BUSY] },
    },
    {
      refused: { code: "card_busy" as const, by: "run" as const },
      errors: { form: [CARD_RUN_BUSY] },
    },
  ])("says why the app refuses: $errors", async ({ refused, errors }) => {
    vi.mocked(launchSpecSession).mockResolvedValue(fail(refused))

    const state = await launch()

    expect(state).toMatchObject({ ok: false, errors })
    expect(log.warn).toHaveBeenCalledWith({
      event: "dev_spec_session:launch_failed",
      projectId: "d1",
      type: "SPEC_RAPIDE",
      reason: refused.code,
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
    { refused: { code: "not_found" as const }, message: "Cette session n'existe plus" },
    { refused: { code: "card_busy" as const, by: "session" as const }, message: CARD_BUSY },
    { refused: { code: "card_busy" as const, by: "run" as const }, message: CARD_RUN_BUSY },
  ])("says why the app refuses: $message", async ({ refused, message }) => {
    vi.mocked(retrySpecSession).mockResolvedValue(fail(refused))

    const result = await retrySpecSessionAction("s1")

    expect(result).toEqual({ ok: false, message })
    expect(log.warn).toHaveBeenCalledWith({
      event: "dev_spec_session:retry_failed",
      id: SESSION_ID,
      reason: refused.code,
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

describe("requestFollowUpAction", () => {
  it("sends the trimmed message with its pieces under the caller's key, never logged", async () => {
    const result = await followUp({ message: `  ${MESSAGE}  ` })

    expect(requestFollowUp).toHaveBeenCalledWith(SESSION_ID, MESSAGE, "key-1", [ATTACHMENT_ID])
    expect(result).toEqual({ ok: true, value: { runId: RUN_2 } })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
    expect(log.info).toHaveBeenCalledWith({
      event: "dev_spec_session:follow_up_requested",
      id: SESSION_ID,
      runId: RUN_2,
    })
  })

  it.each([
    { input: "an empty session id", given: { id: "" }, message: "Demande invalide" },
    { input: "a malformed key", given: { key: "key with spaces" }, message: "Demande invalide" },
    {
      input: "a repeated piece",
      given: { attachmentIds: [ATTACHMENT_ID, ATTACHMENT_ID] },
      message: "Demande invalide",
    },
    { input: "a blank message", given: { message: "   " }, message: FOLLOW_UP_EMPTY_MESSAGE },
    {
      input: "a message too long",
      given: { message: "a".repeat(1501) },
      message: FOLLOW_UP_TOO_LONG_MESSAGE,
    },
  ])("sends nothing with $input", async ({ given, message }) => {
    const result = await followUp(given)

    expect(result).toEqual({ ok: false, message })
    expect(requestFollowUp).not.toHaveBeenCalled()
  })

  it.each([
    {
      refused: { code: "not_found" as const },
      result: { message: "Cette session n'existe plus" },
      stale: true,
    },
    {
      refused: { code: "pull_request_closed" as const },
      result: { message: PULL_REQUEST_CLOSED },
      stale: true,
    },
    {
      refused: { code: "input_closed" as const },
      result: { message: SESSION_CHANGED, conflict: true },
      stale: true,
    },
    {
      refused: { code: "card_busy" as const, by: "run" as const },
      result: { message: CARD_RUN_BUSY },
      stale: false,
    },
    {
      refused: { code: "card_busy" as const, by: "session" as const },
      result: { message: CARD_BUSY },
      stale: false,
    },
  ])(
    "says why the app refuses a follow-up: $refused.code",
    async ({ refused, result: expected, stale }) => {
      vi.mocked(requestFollowUp).mockResolvedValue(fail(refused))

      const result = await followUp()

      expect(result).toEqual({ ok: false, ...expected })
      expect(log.warn).toHaveBeenCalledWith({
        event: "dev_spec_session:follow_up_failed",
        id: SESSION_ID,
        reason: refused.code,
      })
      // Un écran périmé se relit, les autres refus le laissent en place.
      expect(vi.mocked(revalidatePath).mock.calls.length > 0).toBe(stale)
    },
  )

  it("keeps only the relaunch when a stopped session refuses the message", async () => {
    vi.mocked(requestFollowUp).mockResolvedValue(fail({ code: "relaunch_only" }))

    const result = await followUp()

    expect(result).toEqual({ ok: false, message: RELAUNCH_ONLY, relaunchOnly: true })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it.each([
    {
      refusal: "a closed pull request",
      stale: true,
      failure: rejected("pull_request_closed", 409),
      expected: { message: PULL_REQUEST_CLOSED },
    },
    {
      refusal: "a finished session that no longer takes a message",
      stale: true,
      failure: rejected("not_retouchable", 409),
      expected: { message: SESSION_CHANGED },
    },
    {
      refusal: "a busy branch",
      stale: false,
      failure: rejected("branch_busy", 409),
      expected: { message: BRANCH_BUSY },
    },
    {
      refusal: "an expired piece",
      stale: false,
      failure: rejected("attachment_unavailable", 409),
      expected: { message: ATTACHMENT_UNAVAILABLE_MESSAGE, reason: "attachment_unavailable" },
    },
    {
      refusal: "a repository that is not piloted",
      stale: false,
      failure: rejected("repo_not_piloted", 409),
      expected: { message: "Ce dépôt n'est pas piloté : archivé, ou retiré de la GitHub App" },
    },
    {
      refusal: "an exhausted quota",
      stale: false,
      failure: quota(),
      expected: {
        message: expect.stringContaining("Quota atteint, reprise possible le") as string,
      },
    },
    {
      refusal: "a silent agent-os",
      stale: false,
      failure: unreachable(),
      expected: { message: "agent-os ne répond pas, réessayez plus tard" },
    },
  ])("translates $refusal on a follow-up", async ({ failure, expected, stale }) => {
    vi.mocked(requestFollowUp).mockResolvedValue(fail({ code: "agent_os", error: failure.error }))

    const result = await followUp()

    expect(result).toEqual({ ok: false, ...expected })
    expect(vi.mocked(revalidatePath).mock.calls.length > 0).toBe(stale)
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain(MESSAGE)
  })
})

describe("abandonSpecSessionAction", () => {
  it("abandons the last turn of the session", async () => {
    const result = await abandonSpecSessionAction("s1")

    expect(abandonSpecSession).toHaveBeenCalledWith(SESSION_ID)
    expect(result).toEqual({ ok: true, value: { id: SESSION_ID } })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
    expect(log.info).toHaveBeenCalledWith({
      event: "dev_spec_session:abandoned",
      id: SESSION_ID,
    })
  })

  it("realigns the screen on a session deleted elsewhere", async () => {
    vi.mocked(abandonSpecSession).mockResolvedValue(fail({ code: "not_found" }))

    const result = await abandonSpecSessionAction("s1")

    expect(result).toEqual({ ok: false, message: "Cette session n'existe plus" })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("realigns the screen on a run whose state has changed", async () => {
    const { error } = rejected("state_changed", 409)
    vi.mocked(abandonSpecSession).mockResolvedValue(fail({ code: "agent_os", error }))

    await abandonSpecSessionAction("s1")

    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("translates a run that is no longer abandonable", async () => {
    const { error } = rejected("not_abandonable", 409)
    vi.mocked(abandonSpecSession).mockResolvedValue(fail({ code: "agent_os", error }))

    const result = await abandonSpecSessionAction("s1")

    expect(result).toEqual({ ok: false, message: "Le run a changé : rechargez la page" })
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "dev_spec_session:abandon_failed",
        id: SESSION_ID,
        reason: "not_abandonable",
      }),
    )
  })
})
