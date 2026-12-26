import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/server/company-logo/fetch-company-logo", () => ({ retrieveCompanyLogo: vi.fn() }))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))
vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { COMPANY_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import { companyIdSchema } from "@/lib/ids"
import { adminR2, r2 } from "@/lib/r2"
import { constraintViolation, objectMatch } from "@/testing/matchers"
import {
  companyIdOf,
  holdWrite,
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedBankAccount,
  seedCompany,
  seedCompanyWithLegalEntity,
  seedContractDocument,
  seedExpense,
  seedLoan,
  seedInvoice,
  seedMissionPhase,
  seedOpportunity,
  seedPerson,
  seedPlacement,
  seedProject,
  seedPublisher,
  storedCompanyVersion,
  storedCompanyWithLegalEntity,
} from "@/testing/prisma"
import type { CompanyInput } from "@/lib/schemas/company"
import { retrieveCompanyLogo } from "@/server/company-logo/fetch-company-logo"

import {
  AGENT_WRITE,
  createCompany,
  deleteCompany,
  findCompanyJobFacts,
  refreshCompanyLogo,
  setCompanyLogo,
  updateCompany,
} from "./companies"

const LOGO_KEY = "freelance/crm/entreprises/acme/logo-0123456789ab.png"
const PREVIOUS_LOGO_KEY = "freelance/crm/entreprises/acme/logo-previous.png"

function companyInput(overrides: Partial<CompanyInput> = {}): CompanyInput {
  return {
    slug: "acme",
    name: "Acme",
    sectors: ["SAAS"],
    size: null,
    websiteUrl: null,
    logoFilename: null,
    types: ["CLIENT_FINAL"],
    ...overrides,
  }
}

function legalEntityFields(overrides: Partial<CompanyInput> = {}): Partial<CompanyInput> {
  return {
    legalEntityName: "Acme SAS",
    legalEntityStreet: "1 rue de l'Exemple",
    legalEntityPostalCode: "75000",
    legalEntityCity: "Paris",
    legalEntityCountry: "FR",
    ...overrides,
  }
}

function loadCompany(slug = "acme") {
  return prisma.company.findUniqueOrThrow({
    where: { slug },
    include: { legalEntity: { include: { address: true, publisher: true } } },
  })
}

const UNKNOWN_ID = companyIdSchema.parse("missing-company")

beforeEach(async () => {
  await resetDatabase(["Address", "Company", "LegalEntity", "Opportunity", "Project", "Publisher"])
  vi.mocked(adminR2.send).mockResolvedValue({} as never)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("createCompany", () => {
  it("creates a company with its nested legal entity, headquarters and the company slug", async () => {
    const result = await createCompany(
      companyInput(legalEntityFields({ legalEntityStatusKey: "SAS" })),
    )

    const company = await loadCompany()
    expect(result).toEqual({ ok: true, value: { id: company.id, slug: "acme", name: "Acme" } })
    expect(company.legalEntity).toMatchObject({
      slug: "acme",
      name: "Acme SAS",
      legalForm: "SAS",
      address: { street: "1 rue de l'Exemple", postalCode: "75000", city: "Paris", country: "FR" },
    })
  })

  it("creates no legal entity without legalEntityName", async () => {
    await createCompany(companyInput())

    expect((await loadCompany()).legalEntity).toBeNull()
  })

  it.each([
    ["slug_taken", "a company slug", async () => seedCompany(), companyInput()],
    [
      "siret_taken",
      "a SIRET",
      async () =>
        seedCompany({
          slug: "other",
          name: "Other",
          legalEntity: {
            create: { slug: "other", name: "Other SAS", siret: "11122233300044" },
          },
        }),
      companyInput(legalEntityFields({ legalEntitySiret: "11122233300044" })),
    ],
    [
      "legal_entity_slug_taken",
      "a legal entity slug",
      async () => prisma.legalEntity.create({ data: { slug: "acme", name: "Orphan" } }),
      companyInput(legalEntityFields()),
    ],
  ])("maps %s from a real unique violation on %s", async (code, _label, seed, input) => {
    await seed()

    const result = await createCompany(input)

    expect(result).toEqual({ ok: false, error: { code } })
  })

  it.each([
    ["ignores the RCS number when the headquarters is in France", {}, null],
    [
      "keeps the RCS number when the headquarters is abroad",
      { legalEntityCountry: "LU" },
      "B123456",
    ],
  ] as const)("%s", async (_label, headquarters, expected) => {
    await createCompany(
      companyInput(legalEntityFields({ legalEntityRcsNumber: "B123456", ...headquarters })),
    )

    expect((await loadCompany()).legalEntity?.rcsNumber).toBe(expected)
  })

  it("defaults the capital currency to EUR when a capital has none", async () => {
    await createCompany(companyInput(legalEntityFields({ legalEntityCapitalAmount: 10000 })))

    expect((await loadCompany()).legalEntity).toMatchObject({
      capitalAmount: 10000,
      capitalCurrency: "EUR",
    })
  })

  it("keeps the submitted capital currency", async () => {
    await createCompany(
      companyInput(
        legalEntityFields({ legalEntityCapitalAmount: 10000, legalEntityCapitalCurrency: "USD" }),
      ),
    )

    expect((await loadCompany()).legalEntity?.capitalCurrency).toBe("USD")
  })

  it("stores types, zones, relation status, notes and details", async () => {
    await createCompany(
      companyInput({
        types: ["CLIENT_FINAL", "PARTENAIRE"],
        zones: ["PARIS", "LUXEMBOURG"],
        relationStatus: "ARCHIVEE",
        notes: "Rencontrée au salon",
        details: "# 🏢 À propos\n\nÉditeur de logiciels.",
      }),
    )

    expect(await loadCompany()).toMatchObject({
      types: ["CLIENT_FINAL", "PARTENAIRE"],
      zones: ["PARIS", "LUXEMBOURG"],
      relationStatus: "ARCHIVEE",
      notes: "Rencontrée au salon",
      details: "# 🏢 À propos\n\nÉditeur de logiciels.",
    })
  })

  it("leaves the relation status to the database default when absent", async () => {
    await createCompany(companyInput())

    expect((await loadCompany()).relationStatus).toBe("ACTIVE")
  })
})

describe("updateCompany with an expected version", () => {
  it("refuses an update after an agent wrote the legal entity", async () => {
    const company = await seedCompanyWithLegalEntity()
    const before = await storedCompanyVersion(company.id)
    await updateCompany(companyIdOf(company), {
      kind: "fields",
      fields: legalEntityFields({ legalEntityCity: "Lyon" }),
    })

    const result = await updateCompany(
      companyIdOf(company),
      { kind: "fields", fields: legalEntityFields({ legalEntityCity: "Metz" }) },
      before,
    )

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedCompanyWithLegalEntity(company.id)).legalEntity?.address?.city).toBe("Lyon")
  })

  it("waits for a write in progress on the company, then refuses its outdated version", async () => {
    const company = await seedCompanyWithLegalEntity()
    const before = await storedCompanyVersion(company.id)
    const agentWrite = await holdWrite((tx) =>
      tx.company.update({ where: { id: company.id }, data: { name: "Acme Corp" } }),
    )

    const result = await agentWrite.resolveAfterCommit(
      updateCompany(companyIdOf(company), { kind: "fields", fields: { name: "Acme SAS" } }, before),
    )

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedCompanyWithLegalEntity(company.id)).name).toBe("Acme Corp")
  })

  it("refuses an update after an agent wrote the headquarters alone", async () => {
    const company = await seedCompanyWithLegalEntity()
    const before = await storedCompanyVersion(company.id)
    await prisma.address.updateMany({ data: { city: "Lyon" } })

    const result = await updateCompany(
      companyIdOf(company),
      { kind: "fields", fields: { name: "Acme Corp" } },
      before,
    )

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedCompanyWithLegalEntity(company.id)).name).toBe("Acme")
  })

  it("writes when the version is the current one", async () => {
    const company = await seedCompanyWithLegalEntity()
    const current = await storedCompanyVersion(company.id)

    const result = await updateCompany(
      companyIdOf(company),
      { kind: "fields", fields: { name: "Acme Corp" } },
      current,
    )

    expect(result).toEqual({
      ok: true,
      value: { id: company.id, slug: "acme", name: "Acme Corp" },
    })
  })

  it("answers not_found for a company that no longer exists", async () => {
    const result = await updateCompany(
      UNKNOWN_ID,
      { kind: "fields", fields: { name: "Acme Corp" } },
      "2026-01-01T00:00:00.000Z",
    )

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("updateCompany with fields", () => {
  it("leaves absent fields unchanged and clears fields set to null", async () => {
    const company = await seedCompany({ size: "PME", websiteUrl: "https://acme.example.com" })

    const result = await updateCompany(companyIdOf(company), {
      kind: "fields",
      fields: { size: null },
    })

    expect(result).toEqual({ ok: true, value: { id: company.id, slug: "acme", name: "Acme" } })
    expect(await loadCompany()).toMatchObject({
      size: null,
      name: "Acme",
      websiteUrl: "https://acme.example.com",
    })
  })

  it("stores types, zones, relation status, notes and details, and keeps the fields the patch omits", async () => {
    const company = await seedCompany({ sectors: ["SAAS"], types: ["CLIENT_FINAL"] })

    await updateCompany(companyIdOf(company), {
      kind: "fields",
      fields: {
        types: ["PARTENAIRE"],
        zones: ["PARIS", "LUXEMBOURG"],
        relationStatus: "ARCHIVEE",
        notes: "Rencontrée au salon",
        details: "# 🏢 À propos\n\nÉditeur de logiciels.",
      },
    })

    expect(await loadCompany()).toMatchObject({
      name: "Acme",
      sectors: ["SAAS"],
      types: ["PARTENAIRE"],
      zones: ["PARIS", "LUXEMBOURG"],
      relationStatus: "ARCHIVEE",
      notes: "Rencontrée au salon",
      details: "# 🏢 À propos\n\nÉditeur de logiciels.",
    })
  })

  it("clears the zones when given an empty list", async () => {
    const company = await seedCompany({ zones: ["PARIS"] })

    await updateCompany(companyIdOf(company), { kind: "fields", fields: { zones: [] } })

    expect((await loadCompany()).zones).toEqual([])
  })

  it("keeps the submitted logo key", async () => {
    const company = await seedCompany()

    await updateCompany(companyIdOf(company), {
      kind: "fields",
      fields: { logoFilename: LOGO_KEY },
    })

    expect((await loadCompany()).logoFilename).toBe(LOGO_KEY)
  })

  it("targets the company by its id", async () => {
    const company = await seedCompany()
    await seedCompany({ slug: "other", name: "Other" })

    await updateCompany(companyIdOf(company), { kind: "fields", fields: { name: "Acme 2" } })

    expect((await loadCompany("other")).name).toBe("Other")
  })

  it("leaves the legal entity and headquarters untouched without legalEntityName", async () => {
    const company = await seedCompanyWithLegalEntity({ phone: "+33 3 00 00 00 00" })
    const before = await loadCompany()

    await updateCompany(companyIdOf(company), { kind: "fields", fields: { name: "Acme 2" } })

    const after = await loadCompany()
    expect(after.name).toBe("Acme 2")
    expect(after.legalEntity).toEqual(before.legalEntity)
  })

  it("upserts the legal entity on update, creating it with the company slug", async () => {
    const company = await seedCompany()

    await updateCompany(companyIdOf(company), { kind: "fields", fields: legalEntityFields() })

    expect((await loadCompany()).legalEntity).toMatchObject({
      slug: "acme",
      name: "Acme SAS",
      address: { city: "Paris" },
    })
  })

  it("upserts the legal entity on update, updating the existing one", async () => {
    const company = await seedCompanyWithLegalEntity()
    const before = await loadCompany()

    await updateCompany(companyIdOf(company), {
      kind: "fields",
      fields: legalEntityFields({ legalEntityPhone: "+33 3 00 00 00 00", legalEntityCity: "Lyon" }),
    })

    const after = await loadCompany()
    expect(after.legalEntity).toMatchObject({
      id: before.legalEntity?.id,
      phone: "+33 3 00 00 00 00",
      address: { id: before.legalEntity?.address?.id, city: "Lyon" },
    })
  })

  it("removes the headquarters when the update gives no address", async () => {
    const company = await seedCompanyWithLegalEntity()
    const addressId = (await loadCompany()).legalEntity?.addressId

    await updateCompany(companyIdOf(company), {
      kind: "fields",
      fields: { legalEntityName: "Acme SAS" },
    })

    expect((await loadCompany()).legalEntity?.address).toBeNull()
    expect(await prisma.address.findUnique({ where: { id: addressId ?? "" } })).toBeNull()
  })

  it("clears the capital currency when the capital is emptied", async () => {
    const company = await seedCompanyWithLegalEntity({
      capitalAmount: 10000,
      capitalCurrency: "EUR",
    })

    await updateCompany(companyIdOf(company), {
      kind: "fields",
      fields: legalEntityFields({ legalEntityCapitalAmount: null }),
    })

    expect((await loadCompany()).legalEntity).toMatchObject({
      capitalAmount: null,
      capitalCurrency: null,
    })
  })

  describe("publisher VAT fields", () => {
    const vatFields = legalEntityFields({
      legalEntityVatNumber: "FR00000000000",
      legalEntityVatRegime: "REEL_SIMPLIFIE",
      legalEntityVatLiableSince: new Date("2026-01-01"),
    })

    const NORMAL_MONTHLY = { vatRegime: "REEL_NORMAL", vatReturnFrequency: "MENSUELLE" } as const

    const seedEntityPublisher = async (data: Parameters<typeof seedPublisher>[0] = {}) =>
      seedPublisher({ ...data, legalEntityId: (await loadCompany()).legalEntityId ?? "" })

    it("writes the publisher VAT fields when the entity has a publisher", async () => {
      const company = await seedCompanyWithLegalEntity()
      await seedEntityPublisher()

      await updateCompany(companyIdOf(company), { kind: "fields", fields: vatFields })

      expect((await loadCompany()).legalEntity?.publisher).toMatchObject({
        vatRegime: "REEL_SIMPLIFIE",
        vatLiableSince: new Date("2026-01-01"),
      })
    })

    it("leaves the publisher VAT fields untouched when the patch omits them", async () => {
      const company = await seedCompanyWithLegalEntity()
      await seedEntityPublisher(NORMAL_MONTHLY)

      await updateCompany(companyIdOf(company), { kind: "fields", fields: legalEntityFields() })

      expect((await loadCompany()).legalEntity?.publisher).toMatchObject({
        vatRegime: "REEL_NORMAL",
        vatReturnFrequency: "MENSUELLE",
      })
    })

    it("writes the dated regime on the publisher only", async () => {
      const company = await seedCompanyWithLegalEntity()
      const publisherId = await seedEntityPublisher()
      const other = await seedCompany({
        slug: "globex",
        name: "Globex",
        legalEntity: { create: { slug: "globex", name: "Globex SAS" } },
      })
      const datedFields = legalEntityFields({
        legalEntityVatNumber: "FR00000000000",
        legalEntityVatRegime: "REEL_NORMAL",
        legalEntityVatLiableSince: new Date("2026-01-01"),
        legalEntityVatRegimeSince: new Date("2027-01-01"),
        legalEntityVatReturnFrequency: "TRIMESTRIELLE",
      })

      await updateCompany(companyIdOf(company), { kind: "fields", fields: datedFields })
      await updateCompany(companyIdOf(other), { kind: "fields", fields: datedFields })

      expect(await prisma.publisher.findMany()).toMatchObject([
        {
          id: publisherId,
          vatRegimeSince: new Date("2027-01-01"),
          vatReturnFrequency: "TRIMESTRIELLE",
        },
      ])
    })

    // Le formulaire n'envoie la périodicité qu'au réel normal.
    it("clears the CA3 frequency when the regime leaves the normal one", async () => {
      const company = await seedCompanyWithLegalEntity()
      await seedEntityPublisher(NORMAL_MONTHLY)

      await updateCompany(companyIdOf(company), { kind: "fields", fields: vatFields })

      expect((await loadCompany()).legalEntity?.publisher).toMatchObject({
        vatRegime: "REEL_SIMPLIFIE",
        vatReturnFrequency: null,
      })
    })

    it("ignores the VAT fields when the entity has no publisher", async () => {
      const company = await seedCompanyWithLegalEntity()

      await updateCompany(companyIdOf(company), { kind: "fields", fields: vatFields })

      expect(await prisma.publisher.count()).toBe(0)
    })
  })

  it("maps real unique violations to slug_taken", async () => {
    await seedCompany({ slug: "other", name: "Other" })
    const company = await seedCompany()

    const result = await updateCompany(companyIdOf(company), {
      kind: "fields",
      fields: { slug: "other" },
    })

    expect(result).toEqual({ ok: false, error: { code: "slug_taken" } })
  })

  it.each([
    ["returns not_found for an unknown id", { name: "Acme 2" }],
    [
      "returns not_found for an unknown id when the patch writes a legal entity",
      legalEntityFields(),
    ],
  ])("%s", async (_label, fields) => {
    const result = await updateCompany(UNKNOWN_ID, { kind: "fields", fields })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it("rethrows a missing-record error when the company still exists", async () => {
    const company = await seedCompany()
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce({ code: "P2025" })

    const update = updateCompany(companyIdOf(company), {
      kind: "fields",
      fields: { name: "Acme 2" },
    })

    await expect(update).rejects.toEqual({ code: "P2025" })
  })
})

describe("legal entity of the owner's company", () => {
  it("refuses it to an agent write on update, without writing", async () => {
    const owner = await seedCompany({ types: ["MA_SOCIETE"] })

    const result = await updateCompany(
      companyIdOf(owner),
      { kind: "fields", fields: legalEntityFields() },
      AGENT_WRITE,
    )

    expect(result).toEqual({ ok: false, error: { code: "owner_legal_entity_locked" } })
    expect(await prisma.legalEntity.count()).toBe(0)
  })

  it("refuses it when the same call adds the MA_SOCIETE type", async () => {
    const company = await seedCompany({ types: ["CLIENT_FINAL"] })

    const result = await updateCompany(
      companyIdOf(company),
      { kind: "fields", fields: { types: ["MA_SOCIETE"], ...legalEntityFields() } },
      AGENT_WRITE,
    )

    expect(result).toEqual({ ok: false, error: { code: "owner_legal_entity_locked" } })
    expect(await prisma.legalEntity.count()).toBe(0)
    expect((await loadCompany()).types).toEqual(["CLIENT_FINAL"])
  })

  it("refuses it to an agent write on creation", async () => {
    const result = await createCompany(
      companyInput({ types: ["MA_SOCIETE"], ...legalEntityFields() }),
      AGENT_WRITE,
    )

    expect(result).toEqual({ ok: false, error: { code: "owner_legal_entity_locked" } })
    expect(await prisma.company.count()).toBe(0)
  })

  it("lets an agent write the other fields of the owner's company", async () => {
    const owner = await seedCompany({ types: ["MA_SOCIETE"] })

    const result = await updateCompany(
      companyIdOf(owner),
      { kind: "fields", fields: { name: "Renamed" } },
      AGENT_WRITE,
    )

    expect(result).toMatchObject({ ok: true, value: { name: "Renamed" } })
  })

  it("lets an agent write the legal entity of another company", async () => {
    const company = await seedCompany()

    const result = await updateCompany(
      companyIdOf(company),
      { kind: "fields", fields: legalEntityFields() },
      AGENT_WRITE,
    )

    expect(result.ok).toBe(true)
    expect((await loadCompany()).legalEntity?.name).toBe("Acme SAS")
  })

  it("still writes it from the admin, without the option", async () => {
    const owner = await seedCompany({ types: ["MA_SOCIETE"] })

    await updateCompany(companyIdOf(owner), { kind: "fields", fields: legalEntityFields() })

    expect((await loadCompany()).legalEntity?.name).toBe("Acme SAS")
  })

  describe("the MA_SOCIETE type and the publisher anchor", () => {
    const publisher = {
      create: {
        apeCode: "6201Z",
        registrationType: "RCS",
        publicEmail: "contact@example.com",
      },
    } as const

    it("refuses an agent patch that removes MA_SOCIETE from the owner's company", async () => {
      const owner = await seedCompany({ types: ["MA_SOCIETE", "CLIENT_FINAL"] })

      const result = await updateCompany(
        companyIdOf(owner),
        { kind: "fields", fields: { types: ["CLIENT_FINAL"] } },
        AGENT_WRITE,
      )

      expect(result).toEqual({ ok: false, error: { code: "owner_legal_entity_locked" } })
      expect((await loadCompany()).types).toEqual(["MA_SOCIETE", "CLIENT_FINAL"])
    })

    it("keeps the publisher legal entity untouched across the types then legalEntity sequence", async () => {
      const owner = await seedCompanyWithLegalEntity({ publisher })
      await prisma.company.update({ where: { id: owner.id }, data: { types: ["MA_SOCIETE"] } })

      await updateCompany(
        companyIdOf(owner),
        { kind: "fields", fields: { types: ["CLIENT_FINAL"] } },
        AGENT_WRITE,
      )
      const second = await updateCompany(
        companyIdOf(owner),
        { kind: "fields", fields: legalEntityFields({ legalEntityName: "Hijacked SAS" }) },
        AGENT_WRITE,
      )

      expect(second).toEqual({ ok: false, error: { code: "owner_legal_entity_locked" } })
      expect((await loadCompany()).legalEntity?.name).toBe("Acme SAS")
    })

    it("refuses an agent legal entity write on a legal entity with a publisher but no MA_SOCIETE type", async () => {
      const company = await seedCompanyWithLegalEntity({ publisher })

      const result = await updateCompany(
        companyIdOf(company),
        { kind: "fields", fields: legalEntityFields({ legalEntityName: "Hijacked SAS" }) },
        AGENT_WRITE,
      )

      expect(result).toEqual({ ok: false, error: { code: "owner_legal_entity_locked" } })
      expect((await loadCompany()).legalEntity?.name).toBe("Acme SAS")
    })

    it("lets an agent change the types of a company that is not the owner's", async () => {
      const company = await seedCompany({ types: ["CLIENT_FINAL"] })

      const result = await updateCompany(
        companyIdOf(company),
        { kind: "fields", fields: { types: ["PARTENAIRE"] } },
        AGENT_WRITE,
      )

      expect(result.ok).toBe(true)
    })

    it("lets the admin change the types then the legal entity of the owner's company", async () => {
      const owner = await seedCompanyWithLegalEntity({ publisher })
      await prisma.company.update({ where: { id: owner.id }, data: { types: ["MA_SOCIETE"] } })

      await updateCompany(companyIdOf(owner), {
        kind: "fields",
        fields: { types: ["CLIENT_FINAL"] },
      })
      await updateCompany(companyIdOf(owner), {
        kind: "fields",
        fields: legalEntityFields({ legalEntityName: "Renamed SAS" }),
      })

      const stored = await loadCompany()
      expect(stored.types).toEqual(["CLIENT_FINAL"])
      expect(stored.legalEntity?.name).toBe("Renamed SAS")
    })
  })
})

describe("updateCompany with a details section", () => {
  const sectionPatch = {
    kind: "section",
    fields: { notes: "Rencontrée au salon" },
    detailsSection: { heading: "À propos", content: "Éditeur de logiciels." },
  } as const

  it("replaces a details section with the fields in one transaction", async () => {
    const company = await seedCompany({ details: COMPANY_DETAILS_TEMPLATE, notes: "Avant" })

    const result = await updateCompany(companyIdOf(company), sectionPatch)

    expect(result.ok).toBe(true)
    expect(await loadCompany()).toMatchObject({
      notes: "Rencontrée au salon",
      details: COMPANY_DETAILS_TEMPLATE.replace(
        "# 🏢 À propos\n",
        "# 🏢 À propos\n\nÉditeur de logiciels.\n",
      ),
    })
  })

  it("writes nothing on section_not_found", async () => {
    const company = await seedCompany({
      details: COMPANY_DETAILS_TEMPLATE,
      notes: "Avant",
      relationStatus: "ACTIVE",
    })

    const result = await updateCompany(companyIdOf(company), {
      ...sectionPatch,
      fields: { notes: "Après", relationStatus: "ARCHIVEE" },
      detailsSection: { heading: "Inconnue", content: "x" },
    })

    expect(result).toEqual({
      ok: false,
      error: {
        code: "section_not_found",
        headings: [
          "🏢 À propos",
          "📊 Chiffres clés",
          "🌐 Activités",
          "🤝 Contexte de la relation",
          "🔗 Liens",
        ],
      },
    })
    expect(await loadCompany()).toMatchObject({
      notes: "Avant",
      relationStatus: "ACTIVE",
      details: COMPANY_DETAILS_TEMPLATE,
    })
  })

  it("writes nothing on no_details", async () => {
    const company = await seedCompany({ details: null, notes: "Avant" })

    const result = await updateCompany(companyIdOf(company), {
      ...sectionPatch,
      fields: { notes: "Après", relationStatus: "ARCHIVEE" },
    })

    expect(result).toEqual({ ok: false, error: { code: "no_details" } })
    expect(await loadCompany()).toMatchObject({ notes: "Avant", relationStatus: "ACTIVE" })
  })

  it("returns not_found for an unknown id", async () => {
    const result = await updateCompany(UNKNOWN_ID, sectionPatch)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("refreshCompanyLogo", () => {
  it("stores the logo key returned by retrieveCompanyLogo", async () => {
    const company = await seedCompany({ websiteUrl: "https://acme.example.com" })
    vi.mocked(retrieveCompanyLogo).mockResolvedValueOnce({
      ok: true,
      key: LOGO_KEY,
      width: 256,
      height: 256,
      source: "icon",
    })

    const result = await refreshCompanyLogo(companyIdOf(company))

    expect(result).toEqual({ ok: true, value: { key: LOGO_KEY } })
    expect(retrieveCompanyLogo).toHaveBeenCalledWith(new URL("https://acme.example.com"), "acme")
    expect((await loadCompany()).logoFilename).toBe(LOGO_KEY)
  })

  it("returns not_found for an unknown id", async () => {
    const result = await refreshCompanyLogo(UNKNOWN_ID)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it.each([
    ["no_website", null],
    ["invalid_website", "pas-une-url"],
  ])("returns %s without calling the service or writing", async (code, websiteUrl) => {
    const company = await seedCompany({ websiteUrl, logoFilename: PREVIOUS_LOGO_KEY })

    const result = await refreshCompanyLogo(companyIdOf(company))

    expect(result).toEqual({ ok: false, error: { code } })
    expect(retrieveCompanyLogo).not.toHaveBeenCalled()
    expect((await loadCompany()).logoFilename).toBe(PREVIOUS_LOGO_KEY)
  })

  it("returns the service failure without writing", async () => {
    const company = await seedCompany({
      websiteUrl: "https://acme.example.com",
      logoFilename: PREVIOUS_LOGO_KEY,
    })
    vi.mocked(retrieveCompanyLogo).mockResolvedValueOnce({ ok: false, message: "no_icon_found" })

    const result = await refreshCompanyLogo(companyIdOf(company))

    expect(result).toEqual({ ok: false, error: { code: "no_icon_found" } })
    expect((await loadCompany()).logoFilename).toBe(PREVIOUS_LOGO_KEY)
  })

  it("lets a storage error through", async () => {
    const company = await seedCompany({ websiteUrl: "https://acme.example.com" })
    vi.mocked(retrieveCompanyLogo).mockRejectedValueOnce(new Error("storage down"))

    const refresh = refreshCompanyLogo(companyIdOf(company))

    await expect(refresh).rejects.toThrow("storage down")
  })
})

describe("findCompanyJobFacts", () => {
  it.each([
    ["the owner's company", ["MA_SOCIETE"] as const, true],
    ["another company", ["CLIENT_FINAL"] as const, false],
  ])("tells whether %s is the owner's", async (_label, types, ownCompany) => {
    const company = await seedCompany({ types: [...types] })

    const facts = await findCompanyJobFacts(companyIdOf(company))

    expect(facts).toEqual({ ownCompany })
  })

  it("returns null for a company that does not exist", async () => {
    const facts = await findCompanyJobFacts(companyIdSchema.parse("missing"))

    expect(facts).toBeNull()
  })
})

describe("deleteCompany", () => {
  it("refuses a company still referenced and names each cause", async () => {
    const company = await seedCompany()
    const opportunityId = await seedOpportunity({ clientId: company.id })
    const project = await seedProject(company.id, {
      slug: "alpha",
      titleFr: "Alpha",
      status: "ARCHIVED",
    })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toEqual({
      ok: false,
      error: {
        code: "company_in_use",
        opportunities: [{ id: opportunityId, title: "Plateforme data", role: "client" }],
        projects: [{ id: project.id, slug: "alpha", titleFr: "Alpha" }],
        contractDocuments: [],
        phases: [],
        invoices: [],
        expenses: [],
        loans: [],
        placements: [],
        bankAccounts: [],
      },
    })
    expect(await prisma.company.count()).toBe(1)
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("names an opportunity the company brokers as intermediary", async () => {
    const company = await seedCompany()
    const opportunityId = await seedOpportunity({ intermediaryId: company.id })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toMatchObject({
      ok: false,
      error: { opportunities: [{ id: opportunityId, role: "intermediary" }] },
    })
  })

  it("keeps the persons out of the refusal causes", async () => {
    const company = await seedCompany()
    await seedOpportunity({ clientId: company.id })
    await seedPerson({ companyId: company.id })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toMatchObject({ ok: false, error: { code: "company_in_use", projects: [] } })
    expect(result).not.toHaveProperty("error.persons")
  })

  it("refuses the owner company", async () => {
    const owner = await seedCompany({ types: ["MA_SOCIETE"] })

    const result = await deleteCompany(companyIdOf(owner))

    expect(result).toEqual({ ok: false, error: { code: "company_is_owner" } })
    expect(await prisma.company.count()).toBe(1)
  })

  it("returns not_found for an unknown id", async () => {
    const result = await deleteCompany(UNKNOWN_ID)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it("deletes a free company with its signals, job runs and legal entity", async () => {
    const company = await seedCompanyWithLegalEntity()
    const signal = await prisma.signal.create({
      data: {
        type: "LEVEE",
        occurredOn: new Date("2026-10-01"),
        content: "Levée de fonds",
        companyId: company.id,
      },
    })
    const run = await prisma.crmJobRun.create({
      data: { runId: "run-1", job: "ENRICH_COMPANY", companyId: company.id },
    })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toEqual({
      ok: true,
      value: {
        id: company.id,
        name: "Acme",
        legalEntityId: company.legalEntityId,
        signalIds: [signal.id],
        jobRunIds: [run.id],
        removedFiles: [],
      },
    })
    expect(await prisma.company.count()).toBe(0)
    expect(await prisma.signal.count()).toBe(0)
    expect(await prisma.crmJobRun.count()).toBe(0)
    expect(await prisma.legalEntity.count()).toBe(0)
    expect(await prisma.address.count()).toBe(0)
  })

  it("keeps the legal entity of the publisher", async () => {
    const company = await seedCompanyWithLegalEntity({
      publisher: {
        create: { apeCode: "6201Z", registrationType: "RCS", publicEmail: "contact@example.com" },
      },
    })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toMatchObject({ ok: true, value: { legalEntityId: null } })
    expect(await prisma.legalEntity.count()).toBe(1)
    expect(await prisma.address.count()).toBe(1)
  })

  it("deletes the orphan logo after the commit", async () => {
    const company = await seedCompany({ logoFilename: LOGO_KEY })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toMatchObject({ ok: true, value: { removedFiles: [LOGO_KEY] } })
    expect(adminR2.send).toHaveBeenCalledWith(
      objectMatch({ input: { Bucket: "test-admin-bucket", Key: LOGO_KEY } }),
    )
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("re-reads the causes when a reference lands during the transaction", async () => {
    const company = await seedCompany()
    vi.spyOn(prisma, "$transaction").mockImplementationOnce(async () => {
      await seedOpportunity({ clientId: company.id })
      return Promise.reject(
        Object.assign(
          new Error("fkey violation"),
          constraintViolation("P2003", "Opportunity_clientId_fkey"),
        ),
      )
    })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "company_in_use",
        opportunities: [{ title: "Plateforme data", role: "client" }],
      },
    })
  })

  it("answers company_in_use with empty lists when a constraint outside the named causes refuses", async () => {
    const company = await seedCompany()
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(
      constraintViolation("P2003", "Unknown_companyId_fkey"),
    )

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toEqual({
      ok: false,
      error: {
        code: "company_in_use",
        opportunities: [],
        projects: [],
        contractDocuments: [],
        phases: [],
        invoices: [],
        expenses: [],
        loans: [],
        placements: [],
        bankAccounts: [],
      },
    })
  })

  it("refuses deleting a company that is still the contractor of an invoice", async () => {
    const acme = await seedCompany()
    const globex = await seedCompany({ slug: "globex", name: "Globex" })
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme.id })
    const phaseId = await seedMissionPhase(opportunityId, companyIdOf(globex))
    const invoiceId = await seedInvoice({ opportunityId, phaseId, contractorId: globex.id })
    await prisma.missionPhase.update({ where: { id: phaseId }, data: { contractorId: acme.id } })

    const result = await deleteCompany(companyIdOf(globex))

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "company_in_use",
        phases: [],
        invoices: [{ id: invoiceId, number: "F202701-1" }],
      },
    })
    expect(await prisma.company.count()).toBe(2)
  })

  it("refuses to delete a company an expense points to", async () => {
    const company = await seedCompany()
    const expenseId = await seedExpense({ companyId: company.id })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toMatchObject({
      ok: false,
      error: { code: "company_in_use", expenses: [{ id: expenseId, name: "Hébergement web" }] },
    })
    expect(await prisma.company.count()).toBe(1)
    expect(await prisma.expense.findUniqueOrThrow({ where: { id: expenseId } })).toMatchObject({
      companyId: company.id,
    })
  })

  it("refuses to delete a company a loan points to", async () => {
    const company = await seedCompany()
    const loanId = await seedLoan({ loan: { companyId: company.id } })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toMatchObject({
      ok: false,
      error: { code: "company_in_use", loans: [{ id: loanId, name: "Prêt auto" }] },
    })
    expect(await prisma.company.count()).toBe(1)
  })

  it("refuses to delete a company a placement points to", async () => {
    const company = await seedCompany()
    const placementId = await seedPlacement({ placement: { companyId: company.id } })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toMatchObject({
      ok: false,
      error: { code: "company_in_use", placements: [{ id: placementId, name: "ETF Monde" }] },
    })
    expect(await prisma.company.count()).toBe(1)
  })

  it("refuses to delete a company a bank account points to", async () => {
    const company = await seedCompany()
    const bankAccountId = await seedBankAccount({ companyId: company.id })

    const result = await deleteCompany(companyIdOf(company))

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "company_in_use",
        bankAccounts: [{ id: bankAccountId, name: "Compte courant" }],
      },
    })
    expect(await prisma.company.count()).toBe(1)
  })

  it("refuses a contractor company and names its contract documents and phases", async () => {
    const acme = await seedCompany()
    const globex = await seedCompany({ slug: "globex", name: "Globex" })
    const missionId = await seedAcceptedOpportunity({ clientId: acme.id })
    const documentId = await seedContractDocument(companyIdOf(globex), { reference: "BC-0001" })
    const phaseId = await seedMissionPhase(missionId, companyIdOf(globex), { label: "BDC T1" })

    const result = await deleteCompany(companyIdOf(globex))

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "company_in_use",
        contractDocuments: [{ id: documentId, reference: "BC-0001" }],
        phases: [{ id: phaseId, label: "BDC T1" }],
      },
    })
    expect(await prisma.company.count()).toBe(2)
  })
})

describe("setCompanyLogo", () => {
  it("replaces the logo and removes the previous orphan one", async () => {
    const company = await seedCompany({ logoFilename: PREVIOUS_LOGO_KEY })

    const result = await setCompanyLogo(companyIdOf(company), LOGO_KEY)

    expect(result).toEqual({
      ok: true,
      value: { id: company.id, slug: "acme", removedFiles: [PREVIOUS_LOGO_KEY] },
    })
    expect((await loadCompany()).logoFilename).toBe(LOGO_KEY)
    expect(adminR2.send).toHaveBeenCalledWith(
      objectMatch({ input: { Bucket: "test-admin-bucket", Key: PREVIOUS_LOGO_KEY } }),
    )
  })

  it("removes nothing when the company had no logo", async () => {
    const company = await seedCompany()

    const result = await setCompanyLogo(companyIdOf(company), LOGO_KEY)

    expect(result).toMatchObject({ ok: true, value: { removedFiles: [] } })
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("keeps the logo when the same file is attached again", async () => {
    const company = await seedCompany({ logoFilename: LOGO_KEY })

    const result = await setCompanyLogo(companyIdOf(company), LOGO_KEY)

    expect(result).toMatchObject({ ok: true, value: { removedFiles: [] } })
    expect((await loadCompany()).logoFilename).toBe(LOGO_KEY)
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("returns not_found for an unknown id", async () => {
    const result = await setCompanyLogo(UNKNOWN_ID, LOGO_KEY)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
