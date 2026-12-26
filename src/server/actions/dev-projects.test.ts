import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/dev/dev-projects", () => ({
  createDevProject: vi.fn(),
  updateDevProject: vi.fn(),
  deleteDevProject: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { devProjectIdSchema } from "@/lib/ids"
import { RECORD_VERSION_FIELD } from "@/lib/record-version"
import { createDevProject, deleteDevProject, updateDevProject } from "@/server/dev/dev-projects"
import { fail, ok } from "@/server/result"
import { form } from "@/testing/form-data"
import { objectMatch } from "@/testing/matchers"

import {
  createDevProjectAction,
  deleteDevProjectAction,
  updateDevProjectAction,
} from "./dev-projects"

const ID = devProjectIdSchema.parse("d1")
const VERSION = "2027-01-04T09:00:00.000Z"

const fields = (overrides: Record<string, string> = {}) => ({
  name: "Agent de veille",
  description: "Veille automatisée pour Acme",
  status: "CONCEPTION",
  repo: "acme/agent-veille",
  details: "",
  [RECORD_VERSION_FIELD]: VERSION,
  ...overrides,
})

const update = (data: FormData) => updateDevProjectAction("d1", INITIAL_FORM_STATE, data)

beforeEach(() => {
  vi.mocked(createDevProject).mockResolvedValue(ok({ id: ID }))
  vi.mocked(updateDevProject).mockResolvedValue(ok({ id: ID }))
  vi.mocked(deleteDevProject).mockResolvedValue(ok({ id: ID }))
})

describe("authentication", () => {
  it.each([
    [
      "createDevProjectAction",
      (data: FormData) => createDevProjectAction(INITIAL_FORM_STATE, data),
    ],
    ["updateDevProjectAction", update],
    ["deleteDevProjectAction", () => deleteDevProjectAction("d1")],
  ])("refuses an unauthenticated call before reading the form: %s", async (_name, call) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))
    const data = form(fields())
    const reads = [vi.spyOn(data, "get"), vi.spyOn(data, "getAll"), vi.spyOn(data, "has")]

    await expect(call(data)).rejects.toThrow("unauthorized")

    for (const read of reads) expect(read).not.toHaveBeenCalled()
    for (const write of [createDevProject, updateDevProject, deleteDevProject]) {
      expect(write).not.toHaveBeenCalled()
    }
  })
})

describe("field refusals", () => {
  it.each([
    [
      "shows an unreachable agent-os under the repository field",
      "repos_unavailable",
      "repo",
      "Liste des dépôts indisponible pour le moment.",
    ],
    [
      "shows a taken repository under its field and keeps the input",
      "repo_taken",
      "repo",
      "Ce dépôt a déjà un projet",
    ],
    [
      "shows a repository outside the GitHub App under its field",
      "repo_not_in_app",
      "repo",
      "Ce dépôt ne fait pas partie de la GitHub App",
    ],
    [
      "shows a taken public project under its field",
      "public_project_taken",
      "publicProjectIds",
      "Ce projet public est déjà rattaché à un autre projet",
    ],
    [
      "names a client project to remove under its field",
      "public_project_client",
      "publicProjectIds",
      "Un projet client ne se rattache pas : retirez-le",
    ],
    [
      "shows a vanished public project under its field",
      "public_project_not_found",
      "publicProjectIds",
      "Un des projets publics n'existe plus, rechargez la page",
    ],
  ] as const)("%s", async (_name, code, field, text) => {
    vi.mocked(updateDevProject).mockResolvedValue(fail({ code }))

    const state = await update(form(fields()))

    expect(state).toEqual({
      ok: false,
      errors: { [field]: [text] },
      message: code,
      values: objectMatch({ name: "Agent de veille", repo: "acme/agent-veille" }),
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("refreshes the screen when the project is gone", async () => {
    vi.mocked(updateDevProject).mockResolvedValue(fail({ code: "not_found" }))

    const state = await update(form(fields()))

    expect(state).toMatchObject({ ok: false, message: "dev_project_not_found" })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })
})

describe("form reading", () => {
  it("leaves the repository unchanged when the form does not send it", async () => {
    const data = form(fields())
    data.delete("repo")

    await update(data)

    expect(updateDevProject).toHaveBeenCalledWith(ID, expect.anything(), {
      expectedVersion: VERSION,
    })
    expect(vi.mocked(updateDevProject).mock.lastCall?.[1].repo).toBeUndefined()
  })

  it("creates a project without repository when the form does not send it", async () => {
    const data = form(fields())
    data.delete("repo")

    await createDevProjectAction(INITIAL_FORM_STATE, data)

    expect(createDevProject).toHaveBeenCalledWith(objectMatch({ repo: null }))
  })

  it("removes every public project when none is sent", async () => {
    await update(form(fields()))

    expect(updateDevProject).toHaveBeenCalledWith(
      ID,
      objectMatch({ publicProjectIds: [] }),
      expect.anything(),
    )
  })

  it("sends every chosen public project", async () => {
    const data = form(fields())
    data.append("publicProjectIds", "p1")
    data.append("publicProjectIds", "p2")

    await update(data)

    expect(updateDevProject).toHaveBeenCalledWith(
      ID,
      objectMatch({ publicProjectIds: ["p1", "p2"] }),
      expect.anything(),
    )
  })
})

describe("writes", () => {
  it.each([
    ["create", () => createDevProjectAction(INITIAL_FORM_STATE, form(fields()))],
    ["update", () => update(form(fields()))],
    ["delete", () => deleteDevProjectAction("d1")],
  ])("refreshes the admin layout after a write: %s", async (_name, write) => {
    const state = await write()

    expect(state.ok).toBe(true)
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })
})

describe("deleteDevProjectAction", () => {
  it("reports a project that has cards", async () => {
    vi.mocked(deleteDevProject).mockResolvedValueOnce(fail({ code: "has_cards", count: 2 }))

    const state = await deleteDevProjectAction("d1")

    expect(state).toEqual({ ok: false, message: "has_cards" })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
