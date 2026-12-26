import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ updateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/missions/company-tools", () => ({ setCompanyTools: vi.fn() }))
vi.mock("@/server/crm/companies", async (orig) => ({
  ...(await orig<typeof import("@/server/crm/companies")>()),
  createCompany: vi.fn(),
  updateCompany: vi.fn(),
  deleteCompany: vi.fn(),
}))

import { revalidatePath, updateTag } from "next/cache"
import { ADMIN_ASSETS_PATH } from "@/lib/admin/routes"
import { getCurrentUser } from "@/lib/get-current-user"
import { constraintViolation, objectMatch } from "@/testing/matchers"
import { NONE_VALUE } from "@/lib/schemas/none-value"
import {
  createCompany as createCompanyRecord,
  deleteCompany as deleteCompanyRecord,
  updateCompany as updateCompanyRecord,
} from "@/server/crm/companies"
import { setCompanyTools } from "@/server/missions/company-tools"
import { fail, ok } from "@/server/result"
import { createCompany, deleteCompany, updateCompany } from "./companies"
import { initialCompanyFormState } from "./companies.types"

const VERSION = "2026-01-01T00:00:00.000Z"

const baseFields = () => ({
  version: VERSION,
  slug: "acme",
  name: "Acme",
  size: NONE_VALUE,
  websiteUrl: "",
})

const summary = () => ({ id: "c1", slug: "acme", name: "Acme" })

function buildFormData(
  overrides: Record<string, string> = {},
  sectors: string[] = ["SAAS"],
  lists: Record<string, string[]> = {},
): FormData {
  const submittedLists = { types: ["CLIENT_FINAL"], ...lists }
  const data = new FormData()
  for (const [key, value] of Object.entries({ ...baseFields(), ...overrides })) {
    data.set(key, value)
  }
  for (const sector of sectors) data.append("sectors", sector)
  for (const [key, values] of Object.entries(submittedLists)) {
    for (const value of values) data.append(key, value)
  }
  return data
}

function withLegalEntity(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    legalEntityName: "Acme SAS",
    legalEntityStreet: "1 rue de l'Exemple",
    legalEntityPostalCode: "75000",
    legalEntityCity: "Paris",
    legalEntityCountry: "FR",
    ...overrides,
  }
}

beforeEach(() => {
  vi.mocked(createCompanyRecord).mockResolvedValue(ok(summary()))
  vi.mocked(updateCompanyRecord).mockResolvedValue(ok(summary()))
  vi.mocked(setCompanyTools).mockResolvedValue(ok(true))
  vi.mocked(deleteCompanyRecord).mockResolvedValue(
    ok({
      id: "c1",
      name: "Acme",
      legalEntityId: null,
      signalIds: [],
      jobRunIds: [],
      removedFiles: [],
    }),
  )
})

describe("createCompany", () => {
  it("rejects an empty slug without calling the domain", async () => {
    const state = await createCompany(initialCompanyFormState, buildFormData({ slug: "" }))

    expect(state.errors.slug).toBeDefined()
    expect(createCompanyRecord).not.toHaveBeenCalled()
  })

  it("rejects a malformed slug", async () => {
    const state = await createCompany(initialCompanyFormState, buildFormData({ slug: "Acme Corp" }))

    expect(state.errors.slug).toBeDefined()
  })

  it("normalizes the slug to lowercase", async () => {
    await createCompany(initialCompanyFormState, buildFormData({ slug: "Acme" }))

    expect(createCompanyRecord).toHaveBeenCalledWith(objectMatch({ slug: "acme" }))
  })

  it("accepts an empty sectors list", async () => {
    const state = await createCompany(initialCompanyFormState, buildFormData({}, []))

    expect(state.ok).toBe(true)
    expect(createCompanyRecord).toHaveBeenCalledWith(objectMatch({ sectors: [] }))
  })

  it("keeps every submitted sector", async () => {
    await createCompany(initialCompanyFormState, buildFormData({}, ["SAAS", "FINTECH"]))

    expect(createCompanyRecord).toHaveBeenCalledWith(objectMatch({ sectors: ["SAAS", "FINTECH"] }))
  })

  it.each([
    ["the aucune sentinel", NONE_VALUE],
    ["an empty value", ""],
  ])("stores %s as a null size", async (_label, size) => {
    await createCompany(initialCompanyFormState, buildFormData({ size }))

    expect(createCompanyRecord).toHaveBeenCalledWith(objectMatch({ size: null }))
  })

  it.each(["pas-une-url", "javascript:alert(1)"])(
    "rejects %s as a website url with a French message, without calling the domain",
    async (websiteUrl) => {
      const state = await createCompany(initialCompanyFormState, buildFormData({ websiteUrl }))

      expect(state.errors.websiteUrl).toEqual(["L'adresse du site n'est pas valide"])
      expect(createCompanyRecord).not.toHaveBeenCalled()
    },
  )

  it("stores an empty website url as null", async () => {
    await createCompany(initialCompanyFormState, buildFormData({ websiteUrl: "" }))

    expect(createCompanyRecord).toHaveBeenCalledWith(objectMatch({ websiteUrl: null }))
  })

  it("rejects a logo key outside the companies asset folder", async () => {
    const state = await createCompany(
      initialCompanyFormState,
      buildFormData({ logoFilename: "branding/logos/monogramme.svg" }),
    )

    expect(state.errors.logoFilename).toBeDefined()
    expect(createCompanyRecord).not.toHaveBeenCalled()
  })

  it("returns the submitted values on failure", async () => {
    const state = await createCompany(initialCompanyFormState, buildFormData({ slug: "" }))

    expect(state.values?.name).toBe("Acme")
  })

  it.each(["projects", "legal-entity"])(
    "invalidates the %s cache tag after a successful creation",
    async (tag) => {
      await createCompany(initialCompanyFormState, buildFormData())

      expect(updateTag).toHaveBeenCalledWith(tag)
    },
  )

  it("assigns a slug uniqueness violation to the slug field, without invalidating", async () => {
    vi.mocked(createCompanyRecord).mockResolvedValueOnce(fail({ code: "slug_taken" }))

    const state = await createCompany(initialCompanyFormState, buildFormData())

    expect(state.message).toBe("slug_taken")
    expect(state.errors.slug).toBeDefined()
    expect(updateTag).not.toHaveBeenCalled()
  })

  it("maps a SIRET uniqueness violation to the SIRET field", async () => {
    vi.mocked(createCompanyRecord).mockResolvedValueOnce(fail({ code: "siret_taken" }))

    const state = await createCompany(initialCompanyFormState, buildFormData(withLegalEntity()))

    expect(state.message).toBe("siret_taken")
    expect(state.errors.legalEntitySiret).toBeDefined()
    expect(state.errors.slug).toBeUndefined()
  })

  it("maps a legal entity slug collision to the legal name, without a form message", async () => {
    vi.mocked(createCompanyRecord).mockResolvedValueOnce(fail({ code: "legal_entity_slug_taken" }))

    const state = await createCompany(initialCompanyFormState, buildFormData(withLegalEntity()))

    expect(state.message).toBeNull()
    expect(state.errors.legalEntityName).toBeDefined()
    expect(state.errors.slug).toBeUndefined()
  })

  it("answers unknown_error and keeps the typed values when the domain throws", async () => {
    vi.mocked(createCompanyRecord).mockRejectedValueOnce(
      constraintViolation("P2003", "Company_other_fkey"),
    )

    const state = await createCompany(initialCompanyFormState, buildFormData())

    expect(state.message).toBe("unknown_error")
    expect(state.values?.name).toBe("Acme")
  })

  it("forwards the legal entity fields to the domain", async () => {
    await createCompany(
      initialCompanyFormState,
      buildFormData(withLegalEntity({ legalEntityStatusKey: "SAS" })),
    )

    expect(createCompanyRecord).toHaveBeenCalledWith(
      objectMatch({
        legalEntityName: "Acme SAS",
        legalEntityStatusKey: "SAS",
        legalEntityStreet: "1 rue de l'Exemple",
        legalEntityPostalCode: "75000",
        legalEntityCity: "Paris",
        legalEntityCountry: "FR",
      }),
    )
  })

  it("rejects a legal entity without a name", async () => {
    const state = await createCompany(
      initialCompanyFormState,
      buildFormData(withLegalEntity({ legalEntityName: "" })),
    )

    expect(state.errors.legalEntityName).toEqual(["La raison sociale est requise"])
    expect(createCompanyRecord).not.toHaveBeenCalled()
  })

  it("rejects a SIRET that is not 14 digits", async () => {
    const state = await createCompany(
      initialCompanyFormState,
      buildFormData(withLegalEntity({ legalEntitySiret: "123 456 789 0123" })),
    )

    expect(state.errors.legalEntitySiret).toEqual(["Le SIRET compte 14 chiffres"])
  })

  it("strips spaces from a SIRET", async () => {
    await createCompany(
      initialCompanyFormState,
      buildFormData(withLegalEntity({ legalEntitySiret: "111 222 333 00044" })),
    )

    expect(createCompanyRecord).toHaveBeenCalledWith(
      objectMatch({ legalEntitySiret: "11122233300044" }),
    )
  })

  it("rejects a partial registered office address", async () => {
    const state = await createCompany(
      initialCompanyFormState,
      buildFormData(
        withLegalEntity({
          legalEntityStreet: "",
          legalEntityPostalCode: "",
          legalEntityCountry: "",
        }),
      ),
    )

    expect(state.errors.legalEntityStreet).toEqual(["Requis pour un siège complet"])
    expect(state.errors.legalEntityPostalCode).toBeDefined()
    expect(state.errors.legalEntityCountry).toBeDefined()
    expect(createCompanyRecord).not.toHaveBeenCalled()
  })

  it("rejects a call without a session, before any validation", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

    await expect(createCompany(initialCompanyFormState, buildFormData())).rejects.toThrow()

    expect(createCompanyRecord).not.toHaveBeenCalled()
  })

  it("rejects a form that submits no type", async () => {
    const state = await createCompany(
      initialCompanyFormState,
      buildFormData({}, ["SAAS"], { types: [] }),
    )

    expect(state.errors.types).toEqual(["Sélectionnez au moins un type"])
    expect(createCompanyRecord).not.toHaveBeenCalled()
  })

  it("forwards the submitted types, zones, relation status, notes and details, with zones sorted into canonical order", async () => {
    await createCompany(
      initialCompanyFormState,
      buildFormData(
        {
          relationStatus: "ARCHIVEE",
          notes: "  Rencontrée au salon  ",
          details: "# 🏢 À propos\n\nÉditeur de logiciels.",
        },
        ["SAAS"],
        { types: ["CLIENT_FINAL", "PARTENAIRE"], zones: ["LUXEMBOURG", "PARIS"] },
      ),
    )

    expect(createCompanyRecord).toHaveBeenCalledWith(
      objectMatch({
        types: ["CLIENT_FINAL", "PARTENAIRE"],
        zones: ["PARIS", "LUXEMBOURG"],
        relationStatus: "ARCHIVEE",
        notes: "Rencontrée au salon",
        details: "# 🏢 À propos\n\nÉditeur de logiciels.",
      }),
    )
  })

  it("rejects notes longer than 200 characters", async () => {
    const state = await createCompany(
      initialCompanyFormState,
      buildFormData({ notes: "a".repeat(201) }),
    )

    expect(state.errors.notes).toEqual(["Les notes tiennent en 200 caractères au plus"])
    expect(createCompanyRecord).not.toHaveBeenCalled()
  })

  it("stores empty notes and details as null", async () => {
    await createCompany(initialCompanyFormState, buildFormData({ notes: "   ", details: "   " }))

    expect(createCompanyRecord).toHaveBeenCalledWith(objectMatch({ notes: null, details: null }))
  })
})

describe("updateCompany", () => {
  it("forwards the parsed fields to the domain, targeting the company by its id", async () => {
    await updateCompany("c1", initialCompanyFormState, buildFormData())

    expect(updateCompanyRecord).toHaveBeenCalledWith(
      "c1",
      { kind: "fields", fields: objectMatch({ slug: "acme", name: "Acme" }) },
      VERSION,
    )
  })

  it("answers company_not_found and purges the caches, without calling the domain, for an invalid id", async () => {
    const state = await updateCompany("  ", initialCompanyFormState, buildFormData())

    expect(state).toMatchObject({ ok: false, message: "company_not_found" })
    expect(state.values?.name).toBe("Acme")
    expect(updateCompanyRecord).not.toHaveBeenCalled()
    expect(updateTag).toHaveBeenCalledWith("projects")
    expect(updateTag).toHaveBeenCalledWith("legal-entity")
  })

  it("invalidates the projects cache tag after a successful update", async () => {
    await updateCompany("c1", initialCompanyFormState, buildFormData())

    expect(updateTag).toHaveBeenCalledWith("projects")
  })

  it("leaves the company untouched when the payload is invalid", async () => {
    const state = await updateCompany("c1", initialCompanyFormState, buildFormData({ slug: "" }))

    expect(state.errors.slug).toBeDefined()
    expect(updateCompanyRecord).not.toHaveBeenCalled()
  })

  it("rejects a call without a session, before any validation", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

    await expect(updateCompany("c1", initialCompanyFormState, buildFormData())).rejects.toThrow()

    expect(updateCompanyRecord).not.toHaveBeenCalled()
  })

  it("forwards no CRM or legal entity field the form does not send", async () => {
    await updateCompany("c1", initialCompanyFormState, buildFormData())

    const [, patch] = vi.mocked(updateCompanyRecord).mock.calls[0] ?? []
    expect(patch?.fields).toMatchObject({
      relationStatus: undefined,
      notes: undefined,
      details: undefined,
      legalEntityName: undefined,
    })
  })

  it("forwards an empty zones list when the form submits none", async () => {
    await updateCompany("c1", initialCompanyFormState, buildFormData())

    expect(updateCompanyRecord).toHaveBeenCalledWith(
      "c1",
      { kind: "fields", fields: objectMatch({ zones: [] }) },
      VERSION,
    )
  })

  it("forwards an emptied capital as null", async () => {
    await updateCompany(
      "c1",
      initialCompanyFormState,
      buildFormData(
        withLegalEntity({ legalEntityCapitalAmount: "", legalEntityCapitalCurrency: "EUR" }),
      ),
    )

    expect(updateCompanyRecord).toHaveBeenCalledWith(
      "c1",
      { kind: "fields", fields: objectMatch({ legalEntityCapitalAmount: null }) },
      VERSION,
    )
  })

  it("forwards the VAT liability date and the dated regime", async () => {
    await updateCompany(
      "c1",
      initialCompanyFormState,
      buildFormData(
        withLegalEntity({
          legalEntityVatLiableSince: "2026-01-01",
          legalEntityVatRegime: "REEL_NORMAL",
          legalEntityVatRegimeSince: "2027-01-01",
          legalEntityVatReturnFrequency: "MENSUELLE",
          legalEntityVatNumber: "FR00000000000",
        }),
      ),
    )

    expect(updateCompanyRecord).toHaveBeenCalledWith(
      "c1",
      {
        kind: "fields",
        fields: objectMatch({
          legalEntityVatLiableSince: new Date("2026-01-01"),
          legalEntityVatRegime: "REEL_NORMAL",
          legalEntityVatRegimeSince: new Date("2027-01-01"),
          legalEntityVatReturnFrequency: "MENSUELLE",
        }),
      },
      VERSION,
    )
  })

  it("answers record_stale when the domain finds the record version changed", async () => {
    vi.mocked(updateCompanyRecord).mockResolvedValueOnce(fail({ code: "stale" }))

    const state = await updateCompany("c1", initialCompanyFormState, buildFormData())

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
    expect(state.values?.name).toBe("Acme")
    expect(updateTag).not.toHaveBeenCalled()
  })

  it.each([
    ["absent", undefined],
    ["malformed", "yesterday"],
  ])(
    "answers record_stale without calling the domain when the version is %s",
    async (_label, version) => {
      const formData = buildFormData()
      formData.delete("version")
      if (version !== undefined) formData.set("version", version)

      const state = await updateCompany("c1", initialCompanyFormState, formData)

      expect(state).toMatchObject({ ok: false, message: "record_stale" })
      expect(updateCompanyRecord).not.toHaveBeenCalled()
    },
  )

  it("assigns a slug uniqueness violation to the slug field", async () => {
    vi.mocked(updateCompanyRecord).mockResolvedValueOnce(fail({ code: "slug_taken" }))

    const state = await updateCompany("c1", initialCompanyFormState, buildFormData())

    expect(state.message).toBe("slug_taken")
    expect(state.errors.slug).toBeDefined()
    expect(updateTag).not.toHaveBeenCalled()
  })
})

function withTools(tools: [id: string, name: string, kind: string][]): FormData {
  const data = buildFormData()
  for (const [id, name, kind] of tools) {
    data.append("toolIds", id)
    data.append("toolNames", name)
    data.append("toolKinds", kind)
  }
  return data
}

describe("company tools", () => {
  it("writes the tools in their submitted order once the company is written", async () => {
    await updateCompany(
      "c1",
      initialCompanyFormState,
      withTools([
        ["t1", "Timesheet", "TEMPS"],
        ["", "Calendrier", "PRESENCE"],
      ]),
    )

    expect(setCompanyTools).toHaveBeenCalledWith("c1", {
      tools: [
        { id: "t1", name: "Timesheet", kind: "TEMPS" },
        { name: "Calendrier", kind: "PRESENCE" },
      ],
    })
    expect(vi.mocked(updateCompanyRecord).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(setCompanyTools).mock.invocationCallOrder[0] ?? 0,
    )
  })

  it("writes the tools of a company just created under its new id", async () => {
    await createCompany(initialCompanyFormState, withTools([["", "Timesheet", "TEMPS"]]))

    expect(setCompanyTools).toHaveBeenCalledWith("c1", {
      tools: [{ name: "Timesheet", kind: "TEMPS" }],
    })
  })

  it("refuses the whole save on a duplicate tool, without writing the company", async () => {
    const state = await updateCompany(
      "c1",
      initialCompanyFormState,
      withTools([
        ["", "Timesheet", "TEMPS"],
        ["", "timesheet", "TEMPS"],
      ]),
    )

    expect(state.errors.tools).toEqual(["Cet outil figure déjà dans la liste"])
    expect(updateCompanyRecord).not.toHaveBeenCalled()
    expect(setCompanyTools).not.toHaveBeenCalled()
  })

  it("renders a vanished tool on the tools field and purges the caches", async () => {
    vi.mocked(setCompanyTools).mockResolvedValueOnce(fail({ code: "tool_not_found" }))

    const state = await updateCompany(
      "c1",
      initialCompanyFormState,
      withTools([["t1", "Timesheet", "TEMPS"]]),
    )

    expect(state.errors.tools).toBeDefined()
    expect(updateTag).toHaveBeenCalledWith("projects")
  })
})

describe("deleteCompany", () => {
  it("deletes the company through the domain and invalidates the caches", async () => {
    const state = await deleteCompany("c1")

    expect(state.ok).toBe(true)
    expect(deleteCompanyRecord).toHaveBeenCalledWith("c1")
    expect(updateTag).toHaveBeenCalledWith("projects")
    expect(updateTag).toHaveBeenCalledWith("legal-entity")
  })

  it("refreshes the assets screen, whose bucket lost the logo of the deleted company", async () => {
    await deleteCompany("c1")

    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ASSETS_PATH)
  })

  it("answers company_in_use with the named causes, without invalidating", async () => {
    const opportunities = [{ id: "o1", title: "Plateforme data", role: "client" as const }]
    const projects = [{ id: "p1", slug: "alpha", titleFr: "Alpha" }]
    vi.mocked(deleteCompanyRecord).mockResolvedValueOnce(
      fail({
        code: "company_in_use",
        opportunities,
        projects,
        contractDocuments: [{ id: "d1", kind: "BON_DE_COMMANDE", reference: "BC-0001" }],
        phases: [{ id: "ph1", label: "BDC T1" }],
        invoices: [{ id: "i1", number: "F202701-1" }],
        expenses: [{ id: "e1", name: "Hébergement web" }],
        loans: [{ id: "l1", name: "Prêt auto" }],
        placements: [{ id: "pl1", name: "ETF Monde" }],
        bankAccounts: [{ id: "b1", name: "Compte courant" }],
      }),
    )

    const state = await deleteCompany("c1")

    expect(state).toEqual({
      ok: false,
      errors: {},
      message: "company_in_use",
      opportunities,
      projects,
      contractDocuments: [{ id: "d1", kind: "BON_DE_COMMANDE", reference: "BC-0001" }],
      phases: [{ id: "ph1", label: "BDC T1" }],
      invoices: [{ id: "i1", number: "F202701-1" }],
      expenses: [{ id: "e1", name: "Hébergement web" }],
      loans: [{ id: "l1", name: "Prêt auto" }],
      placements: [{ id: "pl1", name: "ETF Monde" }],
      bankAccounts: [{ id: "b1", name: "Compte courant" }],
    })
    expect(updateTag).not.toHaveBeenCalled()
  })

  it("answers company_is_owner without invalidating", async () => {
    vi.mocked(deleteCompanyRecord).mockResolvedValueOnce(fail({ code: "company_is_owner" }))

    const state = await deleteCompany("c1")

    expect(state).toEqual({ ok: false, errors: {}, message: "company_is_owner" })
    expect(updateTag).not.toHaveBeenCalled()
  })

  it("treats a company already deleted elsewhere as deleted and invalidates the caches", async () => {
    vi.mocked(deleteCompanyRecord).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await deleteCompany("c1")

    expect(state.ok).toBe(true)
    expect(updateTag).toHaveBeenCalledWith("projects")
  })

  it("answers success without calling the domain for an unreadable id", async () => {
    const state = await deleteCompany("  ")

    expect(state.ok).toBe(true)
    expect(deleteCompanyRecord).not.toHaveBeenCalled()
  })

  it("answers unknown_error when the domain throws", async () => {
    vi.mocked(deleteCompanyRecord).mockRejectedValueOnce(new Error("boom"))

    const state = await deleteCompany("c1")

    expect(state.message).toBe("unknown_error")
  })

  it("rejects a call without a session, before touching the domain", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

    await expect(deleteCompany("c1")).rejects.toThrow()

    expect(deleteCompanyRecord).not.toHaveBeenCalled()
  })
})

describe("company deleted since the screen loaded", () => {
  it("answers an update with company_not_found, keeps the typed values and purges the caches", async () => {
    vi.mocked(updateCompanyRecord).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await updateCompany("c1", initialCompanyFormState, buildFormData())

    expect(state.ok).toBe(false)
    expect(state.message).toBe("company_not_found")
    expect(state.values?.name).toBe("Acme")
    expect(updateTag).toHaveBeenCalledWith("projects")
    expect(updateTag).toHaveBeenCalledWith("legal-entity")
  })

  it("answers an update with unknown_error when the domain throws", async () => {
    vi.mocked(updateCompanyRecord).mockRejectedValueOnce({ code: "P2025" })

    const state = await updateCompany("c1", initialCompanyFormState, buildFormData())

    expect(state.message).toBe("unknown_error")
  })
})
