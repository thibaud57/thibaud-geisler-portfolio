import { beforeEach, describe, expect, it, vi } from "vitest"

const { log } = vi.hoisted(() => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => log) } }))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/dev/card-runs", () => ({
  launchCardRun: vi.fn(),
  retryCardRun: vi.fn(),
  abandonCardRun: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { formatShortDateTime } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { abandonCardRun, launchCardRun, retryCardRun } from "@/server/dev/card-runs"
import { fail, ok } from "@/server/result"
import { QUOTA_RESETS_AT, quota, rejected, RUN_1, unreachable } from "@/testing/agent-os-fixtures"

import { abandonDevCardRun, launchDevCardRun, retryDevCardRun } from "./dev-card-runs"

const CARD_ID = "c1"
// Ce que rend chaque fonction du domaine, le statut n'étant lu que par l'abandon.
const DONE = { runId: RUN_1, cardStatus: "EN_COURS" } as const

const ACTIONS = [
  {
    name: "launchDevCardRun",
    call: (cardId: string) => launchDevCardRun(cardId, "key-1"),
    domain: launchCardRun,
    done: "dev_card_run:launched",
    failed: "dev_card_run:launch_failed",
    nothing: "Cette carte a changé : rechargez la page",
  },
  {
    name: "retryDevCardRun",
    call: (cardId: string) => retryDevCardRun(cardId),
    domain: retryCardRun,
    done: "dev_card_run:retried",
    failed: "dev_card_run:retry_failed",
    nothing: "Le run a changé : rechargez la page",
  },
  {
    name: "abandonDevCardRun",
    call: (cardId: string) => abandonDevCardRun(cardId),
    domain: abandonCardRun,
    done: "dev_card_run:abandoned",
    failed: "dev_card_run:abandon_failed",
    nothing: "Le run a changé : rechargez la page",
  },
] as const

const refusedBy = (reason: Parameters<typeof rejected>[0]) =>
  fail({ code: "agent_os" as const, error: rejected(reason, 409).error })

beforeEach(() => {
  for (const { domain } of ACTIONS) vi.mocked(domain).mockResolvedValue(ok(DONE))
})

describe.each(ACTIONS)("$name", ({ call, domain, done, failed, nothing }) => {
  it("acts on the card, then revalidates the admin and logs the run", async () => {
    const result = await call(CARD_ID)

    expect(result).toEqual({ ok: true, value: DONE })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
    expect(log.info).toHaveBeenCalledWith({ event: done, cardId: CARD_ID, runId: RUN_1 })
  })

  it("refuses an unauthenticated call before reading its input", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    await expect(call("")).rejects.toThrow("unauthorized")

    expect(domain).not.toHaveBeenCalled()
  })

  it("refuses an unreadable card id without reaching the domain", async () => {
    const result = await call("")

    expect(result).toEqual({ ok: false, message: "Demande invalide" })
    expect(domain).not.toHaveBeenCalled()
  })

  it("says what has changed when there is nothing left to act on", async () => {
    vi.mocked(domain).mockResolvedValue(fail({ code: "nothing_to_launch" }))

    const result = await call(CARD_ID)

    expect(result).toEqual({ ok: false, message: nothing })
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith({
      event: failed,
      cardId: CARD_ID,
      reason: "nothing_to_launch",
    })
  })
})

describe("refusals of a card run", () => {
  it.each([
    ["card_busy", "Un run est déjà en cours sur cette carte"],
    ["branch_busy", "Un run travaille déjà sur cette feature"],
    ["repo_not_piloted", "Ce dépôt n'est pas piloté : archivé, ou retiré de la GitHub App"],
    ["pull_request_open", "Une pull request est déjà ouverte sur cette branche"],
    [
      "branch_exists",
      "La branche de correction existe déjà : renommez la carte ou supprimez la branche",
    ],
    ["github_unavailable", "GitHub ne répond pas, réessayez plus tard"],
    ["not_retryable", "Le run a changé : rechargez la page"],
    ["not_abandonable", "Le run a changé : rechargez la page"],
    ["state_changed", "Le run a changé : rechargez la page"],
  ] as const)("translates %s", async (reason, message) => {
    vi.mocked(launchCardRun).mockResolvedValue(refusedBy(reason))

    const result = await launchDevCardRun(CARD_ID, "key-1")

    expect(result).toEqual({ ok: false, message })
    expect(log.warn).toHaveBeenCalledWith({
      event: "dev_card_run:launch_failed",
      cardId: CARD_ID,
      reason,
      code: "rejected",
      status: 409,
    })
  })

  it("gives the reset date when the quota is reached", async () => {
    vi.mocked(launchCardRun).mockResolvedValue(fail({ code: "agent_os", error: quota().error }))

    const result = await launchDevCardRun(CARD_ID, "key-1")

    expect(result).toEqual({
      ok: false,
      message: `Quota atteint, reprise possible le ${formatShortDateTime(QUOTA_RESETS_AT)}`,
    })
  })

  it("keeps the common message for a failure of agent-os itself", async () => {
    vi.mocked(retryCardRun).mockResolvedValue(
      fail({ code: "agent_os", error: unreachable().error }),
    )

    const result = await retryDevCardRun(CARD_ID)

    expect(result).toEqual({ ok: false, message: "agent-os ne répond pas, réessayez plus tard" })
  })

  it.each([
    {
      said: "why a card blocked by no_repo cannot launch",
      error: { code: "blocked", reason: "no_repo" },
      message: "Ce projet n'a pas de dépôt.",
    },
    {
      said: "why a card blocked by spec_not_merged cannot launch",
      error: { code: "blocked", reason: "spec_not_merged" },
      message: "Spec pas encore mergée.",
    },
    {
      said: "that a session already works on the card",
      error: { code: "card_busy", by: "session" },
      message: "Une session travaille déjà sur cette carte",
    },
    {
      said: "that a run already works on the card",
      error: { code: "card_busy", by: "run" },
      message: "Un run travaille déjà sur cette carte",
    },
  ] as const)("says $said", async ({ error, message }) => {
    vi.mocked(launchCardRun).mockResolvedValue(fail(error))

    const result = await launchDevCardRun(CARD_ID, "key-1")

    expect(result).toEqual({ ok: false, message })
  })

  it("realigns the screen on a card deleted elsewhere", async () => {
    vi.mocked(abandonCardRun).mockResolvedValue(fail({ code: "not_found" }))

    const result = await abandonDevCardRun(CARD_ID)

    expect(result).toEqual({ ok: false, message: "Cette carte n'existe plus" })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })
})

describe("launchDevCardRun idempotency", () => {
  it("hands the key of the click to the domain", async () => {
    await launchDevCardRun(CARD_ID, "key-1")

    expect(launchCardRun).toHaveBeenCalledWith(CARD_ID, "key-1")
  })

  it("refuses a key agent-os would not accept, without launching", async () => {
    const result = await launchDevCardRun(CARD_ID, "key with spaces")

    expect(result).toEqual({ ok: false, message: "Demande invalide" })
    expect(launchCardRun).not.toHaveBeenCalled()
  })
})
