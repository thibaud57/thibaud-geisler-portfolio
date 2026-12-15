import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/prisma", async () => {
  const { mockPrismaClient } = await import("@/testing/prisma-mock")
  return {
    prisma: mockPrismaClient({
      activityReport: { findUnique: vi.fn() },
      activityReportDocument: { delete: vi.fn() },
    }),
  }
})
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/missions/activity-report-documents", () => ({
  depositActivityReportDocument: vi.fn(),
  removeActivityReportDocument: vi.fn(),
}))
vi.mock("@/server/missions/activity-reports", () => ({
  createActivityReport: vi.fn(),
  updateActivityReport: vi.fn(),
  setActivityReportRecipients: vi.fn(),
  deleteActivityReport: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"
import { getCurrentUser } from "@/lib/get-current-user"
import { prisma } from "@/lib/prisma"
import {
  activityReportDocumentIdSchema,
  activityReportIdSchema,
  companyToolIdSchema,
} from "@/lib/ids"
import {
  depositActivityReportDocument,
  type ActivityReportDocumentError,
} from "@/server/missions/activity-report-documents"
import {
  createActivityReport,
  deleteActivityReport,
  setActivityReportRecipients,
  updateActivityReport,
} from "@/server/missions/activity-reports"
import { fail, ok } from "@/server/result"
import { objectMatch } from "@/testing/matchers"

import {
  createActivityReportAction,
  deleteActivityReportAction,
  depositActivityReportDocumentAction,
  removeActivityReportDocumentAction,
  setActivityReportRecipientsAction,
  updateActivityReportAction,
} from "./activity-reports"
import {
  initialActivityReportDocumentFormState,
  initialActivityReportFormState,
} from "./activity-reports.types"

const VERSION = "2026-01-01T00:00:00.000Z"

const BASE_FIELDS = {
  version: VERSION,
  month: "2026-03",
  phaseId: "phase-1",
  workedDays: "20",
  sentAt: "",
  content: "",
}

function buildFormData(
  recipientIds: readonly string[] = [],
  overrides: Record<string, string> = {},
) {
  const data = new FormData()
  for (const [key, value] of Object.entries({ ...BASE_FIELDS, ...overrides })) {
    data.set(key, value)
  }
  for (const id of recipientIds) data.append("recipientIds", id)
  return data
}

function buildDeposit(fileName: string): FormData {
  const data = new FormData()
  data.set("file", new File([new Uint8Array(1024)], fileName))
  return data
}

const REPORT_ID = activityReportIdSchema.parse("report-1")

beforeEach(() => {
  vi.mocked(createActivityReport).mockResolvedValue(ok({ id: REPORT_ID }))
  vi.mocked(updateActivityReport).mockResolvedValue(ok({ id: REPORT_ID }))
  vi.mocked(setActivityReportRecipients).mockResolvedValue(ok(true))
  vi.mocked(deleteActivityReport).mockResolvedValue(ok({ removedFiles: [] }))
})

describe("authentication", () => {
  it.each([
    [
      "createActivityReportAction",
      () => createActivityReportAction("o1", initialActivityReportFormState, buildFormData()),
    ],
    [
      "updateActivityReportAction",
      () => updateActivityReportAction("r1", initialActivityReportFormState, buildFormData()),
    ],
    [
      "setActivityReportRecipientsAction",
      () =>
        setActivityReportRecipientsAction("r1", initialActivityReportFormState, buildFormData()),
    ],
    ["deleteActivityReportAction", () => deleteActivityReportAction("r1")],
    [
      "depositActivityReportDocumentAction",
      () =>
        depositActivityReportDocumentAction(
          "r1",
          "t1",
          initialActivityReportDocumentFormState,
          buildDeposit("rapport.pdf"),
        ),
    ],
    ["removeActivityReportDocumentAction", () => removeActivityReportDocumentAction("d1")],
  ])("%s rejects an anonymous call before any read", async (_name, call) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

    const result = call()

    await expect(result).rejects.toThrow()
    expect(createActivityReport).not.toHaveBeenCalled()
    expect(updateActivityReport).not.toHaveBeenCalled()
    expect(setActivityReportRecipients).not.toHaveBeenCalled()
    expect(deleteActivityReport).not.toHaveBeenCalled()
    expect(prisma.activityReport.findUnique).not.toHaveBeenCalled()
    expect(prisma.activityReportDocument.delete).not.toHaveBeenCalled()
    expect(depositActivityReportDocument).not.toHaveBeenCalled()
  })
})

describe("createActivityReportAction", () => {
  it("hands every checked recipient to the domain with the report", async () => {
    await createActivityReportAction(
      "o1",
      initialActivityReportFormState,
      buildFormData(["p1", "p2"]),
    )

    expect(createActivityReport).toHaveBeenCalledWith(
      "o1",
      objectMatch({
        phaseId: "phase-1",
        workedDays: 20,
        month: new Date("2026-03-01T00:00:00.000Z"),
      }),
      ["p1", "p2"],
    )
  })

  it("hands an empty list when no recipient is checked", async () => {
    await createActivityReportAction("o1", initialActivityReportFormState, buildFormData())

    expect(createActivityReport).toHaveBeenCalledWith("o1", expect.anything(), [])
  })

  it("rejects a day count that is not a half-day without calling the domain", async () => {
    const state = await createActivityReportAction(
      "o1",
      initialActivityReportFormState,
      buildFormData([], { workedDays: "20.3" }),
    )

    expect(state.errors.workedDays).toBeDefined()
    expect(createActivityReport).not.toHaveBeenCalled()
  })

  it("refreshes the mission screens after a success", async () => {
    await createActivityReportAction("o1", initialActivityReportFormState, buildFormData())

    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
  })

  it("leaves the mission screens alone after a domain refusal", async () => {
    vi.mocked(createActivityReport).mockResolvedValueOnce(fail({ code: "month_taken" }))

    await createActivityReportAction("o1", initialActivityReportFormState, buildFormData())

    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it.each([
    ["month_taken", "month"],
    ["phase_not_in_mission", "phaseId"],
    ["phase_outside_month", "phaseId"],
    ["recipient_not_candidate", "recipientIds"],
  ] as const)("renders %s on the %s field", async (code, field) => {
    vi.mocked(createActivityReport).mockResolvedValueOnce(fail({ code }))

    const state = await createActivityReportAction(
      "o1",
      initialActivityReportFormState,
      buildFormData(["p1"]),
    )

    expect(state.ok).toBe(false)
    expect(state.errors[field]).toHaveLength(1)
  })

  it("answers an unexpected failure with an unknown error", async () => {
    vi.mocked(createActivityReport).mockRejectedValueOnce(new Error("database down"))

    const state = await createActivityReportAction(
      "o1",
      initialActivityReportFormState,
      buildFormData(),
    )

    expect(state.message).toBe("unknown_error")
  })
})

describe("updateActivityReportAction", () => {
  it("hands the recipients and the form version to the domain", async () => {
    await updateActivityReportAction("r1", initialActivityReportFormState, buildFormData(["p1"]))

    expect(updateActivityReport).toHaveBeenCalledWith(
      "r1",
      objectMatch({ phaseId: "phase-1" }),
      VERSION,
      ["p1"],
    )
  })

  it("answers a stale record without calling the domain when the version is missing", async () => {
    const data = buildFormData()
    data.delete("version")

    const state = await updateActivityReportAction("r1", initialActivityReportFormState, data)

    expect(state.message).toBe("record_stale")
    expect(updateActivityReport).not.toHaveBeenCalled()
  })
})

describe("setActivityReportRecipientsAction", () => {
  it("replaces the recipients with the checked people", async () => {
    await setActivityReportRecipientsAction(
      "r1",
      initialActivityReportFormState,
      buildFormData(["p1", "p2"]),
    )

    expect(setActivityReportRecipients).toHaveBeenCalledWith("r1", ["p1", "p2"])
  })
})

describe("deleteActivityReportAction", () => {
  it("treats an already deleted report as deleted", async () => {
    vi.mocked(deleteActivityReport).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await deleteActivityReportAction("r1")

    expect(state.ok).toBe(true)
  })
})

describe("depositActivityReportDocumentAction", () => {
  const TOOL_ID = companyToolIdSchema.parse("t1")

  const deposit = (data: FormData) =>
    depositActivityReportDocumentAction("r1", TOOL_ID, initialActivityReportDocumentFormState, data)

  beforeEach(() => {
    vi.mocked(depositActivityReportDocument).mockResolvedValue(
      ok({ id: activityReportDocumentIdSchema.parse("d1") }),
    )
  })

  it("hands the chosen file to the domain with the report and the tool", async () => {
    const data = buildDeposit("rapport.pdf")

    await deposit(data)

    expect(depositActivityReportDocument).toHaveBeenCalledWith("r1", TOOL_ID, data.get("file"))
  })

  it("refreshes the mission screens after a deposit", async () => {
    await deposit(buildDeposit("rapport.pdf"))

    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
  })

  it("asks for a file when none is chosen, without calling the domain", async () => {
    const data = new FormData()
    data.set("file", new File([], ""))

    const state = await deposit(data)

    expect(state.errors.file).toHaveLength(1)
    expect(depositActivityReportDocument).not.toHaveBeenCalled()
  })

  it.each(["file_empty", "file_too_large", "file_type_not_allowed", "file_type_mismatch"] as const)(
    "renders the %s refusal on the file field",
    async (code) => {
      vi.mocked(depositActivityReportDocument).mockResolvedValueOnce(fail({ code }))

      const state = await deposit(buildDeposit("rapport.pdf"))

      expect(state.ok).toBe(false)
      expect(state.errors.file).toHaveLength(1)
    },
  )

  it.each([
    [{ code: "report_not_found" }, "activity_report_not_found"],
    [{ code: "tool_not_expected" }, "tool_not_expected"],
  ] as const satisfies readonly [ActivityReportDocumentError, string][])(
    "answers %j with the %s message and refreshes the screens",
    async (error, message) => {
      vi.mocked(depositActivityReportDocument).mockResolvedValueOnce(fail(error))

      const state = await deposit(buildDeposit("rapport.pdf"))

      expect(state.message).toBe(message)
      expect(revalidatePath).toHaveBeenCalledWith(ADMIN_MISSIONS_PATH, "layout")
    },
  )

  it("answers an unexpected failure with an unknown error", async () => {
    vi.mocked(depositActivityReportDocument).mockRejectedValueOnce(new Error("r2 down"))

    const state = await deposit(buildDeposit("rapport.pdf"))

    expect(state.message).toBe("unknown_error")
  })
})
