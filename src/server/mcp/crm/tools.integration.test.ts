import { revalidatePath, revalidateTag } from "next/cache"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

const { childLog } = vi.hoisted(() => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() }
  // Même espion à chaque niveau : mcpLoggerFor enchaîne .child({ domain, keyId }) sur le logger de la requête
  log.child.mockReturnValue(log)
  return { childLog: log }
})
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => childLog) } }))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
// Mocks du préremplissage de l'admin, appelé tel quel pour comparer ses compteurs à ceux de l'outil.
vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/company-logo/fetch-company-logo", () => ({ retrieveCompanyLogo: vi.fn() }))

import type { Prisma } from "@/generated/prisma/client"
import { ADMIN_ASSETS_PATH } from "@/lib/admin/routes"
import {
  COMPANY_DETAILS_TEMPLATE,
  CONTACT_DETAILS_TEMPLATE,
  ENGAGEMENT_DETAILS_TEMPLATE,
  interviewDetailsTemplate,
  leadDetailsTemplate,
  OPPORTUNITY_DETAILS_TEMPLATE,
} from "@/lib/crm/details-templates"
import { OPTED_OUT_HIT_LABEL } from "@/lib/crm/opted-out-label"
import { SIGNAL_TYPE_LABELS } from "@/lib/crm/signals"
import { weekLabel } from "@/lib/crm/weekly-reviews"
import { dateColumnIsoDay, zonedIsoDay } from "@/lib/date-time"
import { objectMatch } from "@/testing/matchers"
import {
  deleteArgs,
  deletedSchema,
  ISO_INSTANT,
  jsonOf,
  textOf,
  setupMcpSession,
  ticketCount,
} from "@/testing/mcp"
import {
  CDI_START_MONTH,
  CLOSED_WEEK_COUNTS,
  CLOSED_WEEK_FRIDAY,
  MONDAY_MIDNIGHT_IN_PARIS,
  OPTED_OUT_AT,
  prisma,
  resetDatabase,
  REVIEW_DAY,
  seedAction,
  seedClosedWeek,
  companyIdOf,
  seedAcceptedOpportunity,
  seedBankAccount,
  seedAcmeCdi,
  seedCompany,
  seedContractDocument,
  seedExpense,
  seedLoan,
  seedMissionPhase,
  seedReportWithRecipient,
  seedWorkstream,
  seedCompanyWithLegalEntity,
  seedEngagementJournal,
  seedEngagementNote,
  seedEsn,
  seedInterview,
  seedLeadAt,
  seedOpportunity,
  seedOptedOutLead,
  seedPerson,
  seedPlacement,
  seedProject,
  seedReview,
  seedSignal,
  seedSourcingCandidate,
  SIGNAL_DAY,
  storedAction,
  storedCandidate,
  storedLead,
  storedReview,
  storedSignal,
} from "@/testing/prisma"
import { computeWeekCounters } from "@/server/actions/weekly-reviews"
import {
  retrieveCompanyLogo,
  type CompanyIconFailure,
} from "@/server/company-logo/fetch-company-logo"

const { call, client } = setupMcpSession("crm")

beforeEach(async () => {
  await resetDatabase([
    "Address",
    "Company",
    "Contact",
    "EngagementJournal",
    "EngagementNote",
    "Interview",
    "Lead",
    "LegalEntity",
    "McpUploadTicket",
    "Opportunity",
    "Person",
    "ProspectingAction",
    "Signal",
    "SourcingCandidate",
    "WeeklyReview",
  ])
})

afterEach(() => {
  vi.restoreAllMocks()
})

const searchBodySchema = z.object({ results: z.array(z.unknown()) })

function monthsAgo(months: number): Date {
  const date = new Date()
  date.setMonth(date.getMonth() - months)
  return date
}

// Une personne jointe par un message envoyé à `occurredAt` : la seule interaction de son entreprise.
const personContactedAt = (occurredAt: Date) => ({
  create: {
    name: "Jane Doe",
    prospectingActions: {
      create: {
        title: "Relance proposition",
        channel: "DM_LINKEDIN" as const,
        status: "FAIT" as const,
        occurredAt,
      },
    },
  },
})

// Les `activeCount` premières n'ont aucune interaction (Active), les suivantes datent de quatorze mois (Dormante).
function seedNumberedCompanies(count: number, activeCount: number) {
  const dormantSince = monthsAgo(14)
  return Promise.all(
    Array.from({ length: count }, (_, index) => {
      const number = String(index + 1).padStart(2, "0")
      return seedCompany({
        slug: `company-${number}`,
        name: `Company ${number}`,
        ...(index < activeCount ? {} : { persons: personContactedAt(dormantSince) }),
      })
    }),
  )
}

const createCompanyArgs = (data: Record<string, unknown>) => ({
  entity: "company",
  data: { types: ["CLIENT_FINAL"], ...data },
})

describe("crm_search", () => {
  it("finds a company ignoring case and accents, with its slug as hint", async () => {
    const company = await seedCompany({ slug: "societe-acme", name: "Société Acme" })
    await seedCompany({ slug: "globex", name: "Globex" })

    const result = await call("crm_search", { query: "societe acm" })

    expect(jsonOf(result)).toEqual({
      results: [{ entity: "company", id: company.id, label: "Société Acme", hint: "societe-acme" }],
    })
  })

  it("caps search results at 50", async () => {
    await seedNumberedCompanies(60, 60)

    const capped = await call("crm_search", { query: "company", limit: 50 })
    const overCap = await call("crm_search", { query: "company", limit: 51 })

    expect(searchBodySchema.parse(jsonOf(capped)).results).toHaveLength(50)
    expect(overCap.isError).toBe(true)
  })

  it("returns 10 results by default", async () => {
    await seedNumberedCompanies(12, 12)

    const result = await call("crm_search", { query: "company" })

    expect(searchBodySchema.parse(jsonOf(result)).results).toHaveLength(10)
  })

  it("ranks an exact match first even when it sorts last alphabetically and the limit would cut it", async () => {
    const data = Array.from({ length: 11 }, (_, index) => {
      const number = String(index + 1).padStart(2, "0")
      return { slug: `alpha-zed-${number}`, name: `Alpha Zed ${number}` }
    })
    await prisma.company.createMany({ data })
    const exact = await seedCompany({ slug: "zed", name: "Zed" })

    const result = await call("crm_search", { query: "zed" })

    const { results } = searchBodySchema.parse(jsonOf(result))
    expect(results).toHaveLength(10)
    expect(results[0]).toMatchObject({ id: exact.id })
  })

  it("ranks prefix matches before substring matches, alphabetically within a rank", async () => {
    await seedCompany({ slug: "alpha-zed", name: "Alpha Zed" })
    await seedCompany({ slug: "zedcorp", name: "Zedcorp" })
    await seedCompany({ slug: "zedzed", name: "Zedzed" })

    const result = await call("crm_search", { query: "zed" })

    const { results } = searchBodySchema.parse(jsonOf(result))
    expect(results).toMatchObject([
      { label: "Zedcorp" },
      { label: "Zedzed" },
      { label: "Alpha Zed" },
    ])
  })
})

describe("crm_fetch", () => {
  it("fetches a company with its legal entity, persons and opportunities", async () => {
    const company = await seedCompany({
      name: "Acme",
      legalEntity: { create: { slug: "acme", name: "Acme SAS", siret: "12345678901234" } },
    })
    const person = await seedPerson({ name: "Jane Doe", companyId: company.id })
    const opportunity = await prisma.opportunity.create({
      data: { title: "Mission Acme", clientId: company.id },
    })

    const result = await call("crm_fetch", { entity: "company", id: company.id })

    expect(result.isError).toBeFalsy()
    expect(jsonOf(result)).toMatchObject({
      id: company.id,
      name: "Acme",
      legalEntity: { name: "Acme SAS", siret: "12345678901234" },
      persons: [{ id: person.id, name: "Jane Doe", roles: ["lead"] }],
      opportunitiesAsClient: [{ id: opportunity.id, title: "Mission Acme" }],
      opportunitiesAsIntermediary: [],
    })
  })

  it("flags an unknown id in crm_fetch", async () => {
    const result = await call("crm_fetch", { entity: "company", id: "missing-id" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("missing-id")
    expect(textOf(result)).toContain("crm_search")
  })
})

describe("crm_query", () => {
  it("filters, sorts and paginates crm_query with a total", async () => {
    await seedNumberedCompanies(25, 12)

    const result = await call("crm_query", {
      entity: "company",
      filters: { relationStatus: "ACTIVE" },
      limit: 5,
      offset: 10,
    })

    expect(jsonOf(result)).toMatchObject({
      total: 12,
      rows: [{ name: "Company 11" }, { name: "Company 12" }],
    })
  })

  it("filters companies on the displayed status, dormant and active", async () => {
    await seedCompany({ slug: "acme", name: "Acme", persons: personContactedAt(monthsAgo(14)) })
    await seedCompany({ slug: "globex", name: "Globex", persons: personContactedAt(monthsAgo(2)) })

    const dormant = await call("crm_query", {
      entity: "company",
      filters: { relationStatus: "DORMANTE" },
    })
    const active = await call("crm_query", {
      entity: "company",
      filters: { relationStatus: "ACTIVE" },
    })

    expect(jsonOf(dormant)).toMatchObject({
      total: 1,
      rows: [{ slug: "acme", relationStatus: "DORMANTE" }],
    })
    expect(jsonOf(active)).toMatchObject({
      total: 1,
      rows: [{ slug: "globex", relationStatus: "ACTIVE" }],
    })
  })

  it("counts the total after the displayed status filter", async () => {
    await seedNumberedCompanies(25, 13)

    const result = await call("crm_query", {
      entity: "company",
      filters: { relationStatus: "DORMANTE" },
      limit: 5,
      offset: 10,
    })

    expect(jsonOf(result)).toMatchObject({
      total: 12,
      rows: [{ name: "Company 24" }, { name: "Company 25" }],
    })
  })

  it("keeps an archived company archived, without last interaction", async () => {
    await seedCompany({ slug: "acme", name: "Acme", relationStatus: "ARCHIVEE" })

    const result = await call("crm_query", {
      entity: "company",
      filters: { relationStatus: "ARCHIVEE" },
    })

    expect(jsonOf(result)).toMatchObject({
      total: 1,
      rows: [{ slug: "acme", relationStatus: "ARCHIVEE", lastInteractionAt: null }],
    })
  })

  it("sorts crm_query by name in the requested order", async () => {
    await seedNumberedCompanies(3, 3)

    const result = await call("crm_query", { entity: "company", sort: "name", order: "desc" })

    expect(jsonOf(result)).toMatchObject({
      rows: [{ name: "Company 03" }, { name: "Company 02" }, { name: "Company 01" }],
    })
  })

  it("filters crm_query on types, zones, sectors and size", async () => {
    await seedCompany({
      slug: "match",
      name: "Match",
      types: ["CLIENT_FINAL"],
      zones: ["PARIS"],
      sectors: ["SAAS"],
      size: "PME",
    })
    await seedCompany({ slug: "other", name: "Other", types: ["PARTENAIRE"], zones: ["MONDE"] })

    const result = await call("crm_query", {
      entity: "company",
      filters: { types: ["CLIENT_FINAL"], zones: ["PARIS"], sectors: ["SAAS"], size: "PME" },
    })

    expect(jsonOf(result)).toMatchObject({ total: 1, rows: [{ slug: "match" }] })
  })
})

describe("crm_create", () => {
  it("creates a company with the details template when details is absent", async () => {
    const result = await call("crm_create", createCompanyArgs({ slug: "acme", name: "Acme" }))

    const stored = await prisma.company.findUniqueOrThrow({ where: { slug: "acme" } })
    expect(jsonOf(result)).toEqual({ id: stored.id, slug: "acme", name: "Acme" })
    expect(stored.details).toBe(COMPANY_DETAILS_TEMPLATE)
  })

  it("requires at least one type, like the admin form", async () => {
    const missing = await call("crm_create", {
      entity: "company",
      data: { slug: "acme", name: "Acme" },
    })
    const empty = await call(
      "crm_create",
      createCompanyArgs({ slug: "acme", name: "Acme", types: [] }),
    )

    expect(missing.isError).toBe(true)
    expect(textOf(missing)).toContain("types")
    expect(empty.isError).toBe(true)
    expect(textOf(empty)).toContain("types")
    expect(await prisma.company.count()).toBe(0)
  })

  it("keeps an explicit null details instead of the template", async () => {
    await call("crm_create", createCompanyArgs({ slug: "acme", name: "Acme", details: null }))

    const stored = await prisma.company.findUniqueOrThrow({ where: { slug: "acme" } })
    expect(stored.details).toBeNull()
  })

  it("lowercases and trims the slug like the admin", async () => {
    await call("crm_create", createCompanyArgs({ slug: " Acme ", name: "Acme" }))

    const stored = await prisma.company.findMany()
    expect(stored.map((company) => company.slug)).toEqual(["acme"])
  })

  it("rejects a taken or malformed slug in crm_create", async () => {
    await seedCompany({ slug: "acme" })

    const taken = await call("crm_create", createCompanyArgs({ slug: "Acme", name: "Other" }))
    const malformed = await call(
      "crm_create",
      createCompanyArgs({ slug: "Acme Corp", name: "Other" }),
    )
    const created = await call(
      "crm_create",
      createCompanyArgs({ slug: " Acme-Corp ", name: "Corp" }),
    )

    expect(taken.isError).toBe(true)
    expect(textOf(taken)).toContain('"acme"')
    expect(textOf(taken)).toContain("already used")
    expect(malformed.isError).toBe(true)
    expect(textOf(malformed).toLowerCase()).toContain("slug")
    expect(created.isError).toBeFalsy()
    expect(jsonOf(created)).toMatchObject({ slug: "acme-corp" })
  })

  it("rejects legalEntity fields in crm_create and crm_update", async () => {
    const company = await seedCompany()

    const create = await call(
      "crm_create",
      createCompanyArgs({ slug: "globex", name: "Globex", legalEntityName: "Globex SAS" }),
    )
    const update = await call("crm_update", {
      entity: "company",
      id: company.id,
      fields: { legalEntityName: "Acme SAS" },
    })

    expect(create.isError).toBe(true)
    expect(update.isError).toBe(true)
    expect(await prisma.company.count({ where: { slug: "globex" } })).toBe(0)
    expect(await prisma.legalEntity.count()).toBe(0)
  })
})

describe("legal entity in crm_create and crm_update", () => {
  const LEGAL = {
    name: "Acme SAS",
    legalForm: "SAS",
    siret: "12345678901234",
    address: { street: "1 rue de l'Exemple", postalCode: "75000", city: "Paris", country: "FR" },
  }

  it("writes the legal entity of a client company and reads it back", async () => {
    const acme = await seedCompany({ types: ["CLIENT_FINAL"] })

    const result = await call("crm_update", {
      entity: "company",
      id: acme.id,
      fields: { legalEntity: LEGAL },
    })

    const fetched = await call("crm_fetch", { entity: "company", id: acme.id })
    expect(result.isError).toBeFalsy()
    expect(jsonOf(fetched)).toMatchObject({
      legalEntity: {
        slug: "acme",
        name: "Acme SAS",
        legalForm: "SAS",
        siret: "12345678901234",
        address: { city: "Paris" },
      },
    })
  })

  it("writes the legal form of a European company", async () => {
    const acme = await seedCompany({ types: ["CLIENT_FINAL"] })

    const result = await call("crm_update", {
      entity: "company",
      id: acme.id,
      fields: { legalEntity: { ...LEGAL, name: "Acme SE", legalForm: "SE" } },
    })

    expect(result.isError).toBeFalsy()
    expect(await prisma.legalEntity.findUniqueOrThrow({ where: { slug: "acme" } })).toMatchObject({
      name: "Acme SE",
      legalForm: "SE",
    })
  })

  it("creates a company with its legal entity", async () => {
    const result = await call(
      "crm_create",
      createCompanyArgs({
        slug: "globex",
        name: "Globex",
        legalEntity: { ...LEGAL, name: "Globex SAS", siret: "98765432109876" },
      }),
    )

    expect(result.isError).toBeFalsy()
    expect(
      await prisma.legalEntity.findUniqueOrThrow({
        where: { slug: "globex" },
        include: { address: true },
      }),
    ).toMatchObject({ name: "Globex SAS", siret: "98765432109876", address: { city: "Paris" } })
  })

  it("refuses the legal entity of the owner's company and points to the admin", async () => {
    const owner = await seedCompany({ types: ["MA_SOCIETE"] })

    const result = await call("crm_update", {
      entity: "company",
      id: owner.id,
      fields: { legalEntity: LEGAL },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("MA_SOCIETE")
    expect(textOf(result)).toContain("only edited in the admin")
    expect(await prisma.legalEntity.count()).toBe(0)
  })

  it("refuses the legal entity of a company created as the owner's", async () => {
    const result = await call(
      "crm_create",
      createCompanyArgs({
        slug: "globex",
        name: "Globex",
        types: ["MA_SOCIETE"],
        legalEntity: LEGAL,
      }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("MA_SOCIETE")
    expect(await prisma.company.count()).toBe(0)
  })

  it("names the missing address field and leaves the legal entity untouched", async () => {
    const acme = await seedCompanyWithLegalEntity()
    const { city: _city, ...address } = LEGAL.address

    const result = await call("crm_update", {
      entity: "company",
      id: acme.id,
      fields: { legalEntity: { ...LEGAL, name: "Other", address } },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("city")
    expect((await prisma.legalEntity.findFirstOrThrow()).name).toBe("Acme SAS")
  })

  it("keeps an omitted field and clears a field set to null", async () => {
    const acme = await seedCompanyWithLegalEntity({
      siret: "12345678901234",
      phone: "+33 1 00 00 00 00",
    })

    await call("crm_update", {
      entity: "company",
      id: acme.id,
      fields: { legalEntity: { name: "Acme SAS", address: LEGAL.address, phone: null } },
    })

    expect(await prisma.legalEntity.findFirstOrThrow()).toMatchObject({
      siret: "12345678901234",
      phone: null,
    })
  })

  it("refuses legalEntity sent with detailsSection", async () => {
    const acme = await seedCompany({ types: ["CLIENT_FINAL"] })

    const result = await call("crm_update", {
      entity: "company",
      id: acme.id,
      fields: { legalEntity: LEGAL },
      detailsSection: { heading: "À propos", content: "Texte" },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("detailsSection")
    expect(await prisma.legalEntity.count()).toBe(0)
  })

  it("refuses legalEntity null", async () => {
    const acme = await seedCompanyWithLegalEntity()

    const result = await call("crm_update", {
      entity: "company",
      id: acme.id,
      fields: { legalEntity: null },
    })

    expect(result.isError).toBe(true)
    expect(await prisma.legalEntity.count()).toBe(1)
  })

  it.each([
    ["a capital currency sent without its amount", { capitalCurrency: "CHF" }, "capitalAmount"],
    ["a capital above the 32-bit integer range", { capitalAmount: 2_147_483_648 }, "capitalAmount"],
    ["a SIRET that is not 14 digits", { siret: "123" }, "siret"],
  ] as const)("refuses %s", async (_name, override, term) => {
    const acme = await seedCompany({ types: ["CLIENT_FINAL"] })

    const result = await call("crm_update", {
      entity: "company",
      id: acme.id,
      fields: { legalEntity: { ...LEGAL, ...override } },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(term)
    expect(await prisma.legalEntity.count()).toBe(0)
  })

  it("ignores the RCS number of a French registered office", async () => {
    const acme = await seedCompany({ types: ["CLIENT_FINAL"] })

    await call("crm_update", {
      entity: "company",
      id: acme.id,
      fields: { legalEntity: { ...LEGAL, rcsNumber: "B123456" } },
    })

    expect((await prisma.legalEntity.findFirstOrThrow()).rcsNumber).toBeNull()
  })
})

describe("cache refresh", () => {
  it("refreshes the caches after a successful write only", async () => {
    await seedCompany({ slug: "acme" })

    await call("crm_create", createCompanyArgs({ slug: "acme", name: "Duplicate" }))

    expect(revalidateTag).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()

    await call("crm_create", createCompanyArgs({ slug: "globex", name: "Globex" }))

    expect(revalidateTag).toHaveBeenCalledWith("projects", "max")
    expect(revalidateTag).toHaveBeenCalledWith("legal-entity", "max")
    expect(revalidatePath).toHaveBeenCalledWith("/admin/entreprises", "layout")
  })

  it("refreshes the caches after a successful update", async () => {
    const company = await seedCompany()

    await call("crm_update", {
      entity: "company",
      id: company.id,
      fields: { relationStatus: "ARCHIVEE" },
    })

    expect(revalidateTag).toHaveBeenCalledWith("projects", "max")
    expect(revalidateTag).toHaveBeenCalledWith("legal-entity", "max")
    expect(revalidatePath).toHaveBeenCalledWith("/admin/entreprises", "layout")
  })
})

describe("crm_update", () => {
  async function createFromTemplate() {
    await call("crm_create", createCompanyArgs({ slug: "acme", name: "Acme" }))
    return prisma.company.findUniqueOrThrow({ where: { slug: "acme" } })
  }

  it("updates a field and a details section", async () => {
    const company = await createFromTemplate()

    const result = await call("crm_update", {
      entity: "company",
      id: company.id,
      fields: { relationStatus: "ARCHIVEE" },
      detailsSection: { heading: "Chiffres clés", content: "50 salariés" },
    })

    const stored = await prisma.company.findUniqueOrThrow({ where: { id: company.id } })
    expect(result.isError).toBeFalsy()
    expect(stored.relationStatus).toBe("ARCHIVEE")
    expect(stored.details).toBe(
      COMPANY_DETAILS_TEMPLATE.replace(
        "# 📊 Chiffres clés\n",
        "# 📊 Chiffres clés\n\n50 salariés\n",
      ),
    )
  })

  it.each([
    ["neither fields nor detailsSection", {}],
    ["an empty fields object", { fields: {} }],
  ])("rejects crm_update with %s", async (_label, patch) => {
    const company = await seedCompany()

    const result = await call("crm_update", { entity: "company", id: company.id, ...patch })

    expect(result.isError).toBe(true)
  })

  it("rejects a dormant status sent to crm_update", async () => {
    const company = await seedCompany()

    const result = await call("crm_update", {
      entity: "company",
      id: company.id,
      fields: { relationStatus: "DORMANTE" },
    })

    const stored = await prisma.company.findUniqueOrThrow({ where: { id: company.id } })
    expect(result.isError).toBe(true)
    expect(stored.relationStatus).toBe("ACTIVE")
  })

  it("rejects fields.details together with detailsSection", async () => {
    const company = await createFromTemplate()

    const result = await call("crm_update", {
      entity: "company",
      id: company.id,
      fields: { details: "# Texte" },
      detailsSection: { heading: "Chiffres clés", content: "50 salariés" },
    })

    const stored = await prisma.company.findUniqueOrThrow({ where: { id: company.id } })
    expect(result.isError).toBe(true)
    expect(stored.details).toBe(COMPANY_DETAILS_TEMPLATE)
  })

  it("rejects a detailsSection content that carries its own heading line", async () => {
    const company = await createFromTemplate()

    const result = await call("crm_update", {
      entity: "company",
      id: company.id,
      detailsSection: { heading: "Chiffres clés", content: "50 salariés\n# Autre titre" },
    })

    const stored = await prisma.company.findUniqueOrThrow({ where: { id: company.id } })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("without its heading")
    expect(stored.details).toBe(COMPANY_DETAILS_TEMPLATE)
  })

  it("rejects an empty types list in a patch", async () => {
    const company = await seedCompany({ types: ["CLIENT_FINAL"] })

    const result = await call("crm_update", {
      entity: "company",
      id: company.id,
      fields: { types: [] },
    })

    const stored = await prisma.company.findUniqueOrThrow({ where: { id: company.id } })
    expect(result.isError).toBe(true)
    expect(stored.types).toEqual(["CLIENT_FINAL"])
  })

  it("reports a missing section with the headings present and writes nothing", async () => {
    const company = await createFromTemplate()

    const result = await call("crm_update", {
      entity: "company",
      id: company.id,
      fields: { name: "Renamed" },
      detailsSection: { heading: "Effectifs", content: "50" },
    })

    const stored = await prisma.company.findUniqueOrThrow({ where: { id: company.id } })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("À propos")
    expect(textOf(result)).toContain("Chiffres clés")
    expect(stored.name).toBe("Acme")
    expect(stored.details).toBe(COMPANY_DETAILS_TEMPLATE)
  })

  it("names the lowercased slug when crm_update hits a taken slug", async () => {
    await seedCompany({ slug: "acme" })
    const other = await seedCompany({ slug: "globex", name: "Globex" })

    const result = await call("crm_update", {
      entity: "company",
      id: other.id,
      fields: { slug: " Acme " },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('"acme"')
  })

  it("keeps the legal entity untouched on crm_update", async () => {
    const company = await seedCompanyWithLegalEntity({ siret: "12345678901234" })
    const before = await prisma.legalEntity.findUniqueOrThrow({
      where: { slug: "acme" },
      include: { address: true },
    })

    await call("crm_update", { entity: "company", id: company.id, fields: { name: "Renamed" } })

    const after = await prisma.legalEntity.findUniqueOrThrow({
      where: { slug: "acme" },
      include: { address: true },
    })
    expect(after).toEqual(before)
  })
})

describe("crm_fetch_company_logo", () => {
  const LOGO_KEY = "freelance/crm/entreprises/acme/logo-0123456789ab.png"
  const PREVIOUS_LOGO_KEY = "freelance/crm/entreprises/acme/logo-previous.png"

  function seedCompanyWithSite(overrides: Partial<Prisma.CompanyCreateInput> = {}) {
    return seedCompany({
      websiteUrl: "https://acme.example.com",
      logoFilename: PREVIOUS_LOGO_KEY,
      ...overrides,
    })
  }

  async function storedLogo(id: string) {
    return (await prisma.company.findUniqueOrThrow({ where: { id } })).logoFilename
  }

  it("stores the fetched logo and returns its key", async () => {
    const company = await seedCompanyWithSite()
    vi.mocked(retrieveCompanyLogo).mockResolvedValueOnce({
      ok: true,
      key: LOGO_KEY,
      width: 256,
      height: 256,
      source: "icon",
    })

    const result = await call("crm_fetch_company_logo", { id: company.id })

    expect(result.isError).toBeFalsy()
    expect(jsonOf(result)).toEqual({ id: company.id, logoFilename: LOGO_KEY })
    expect(await storedLogo(company.id)).toBe(LOGO_KEY)
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ASSETS_PATH)
    expect(revalidatePath).toHaveBeenCalledWith("/admin/entreprises", "layout")
    expect(revalidateTag).toHaveBeenCalledWith("projects", "max")
    expect(revalidateTag).toHaveBeenCalledWith("legal-entity", "max")
    expect(childLog.info).toHaveBeenCalledWith({ event: "company_logo:fetched", id: company.id })
  })

  it("asks for a website when the company has none", async () => {
    const company = await seedCompanyWithSite({ websiteUrl: null })

    const result = await call("crm_fetch_company_logo", { id: company.id })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("websiteUrl")
    expect(textOf(result)).toContain("crm_update")
    expect(textOf(result)).toContain("Wayback")
    expect(retrieveCompanyLogo).not.toHaveBeenCalled()
    expect(await storedLogo(company.id)).toBe(PREVIOUS_LOGO_KEY)
  })

  it("flags an unknown id", async () => {
    const result = await call("crm_fetch_company_logo", { id: "missing-id" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("crm_search")
  })

  it("flags a website the logo service cannot parse", async () => {
    const company = await seedCompanyWithSite({ websiteUrl: "pas-une-url" })

    const result = await call("crm_fetch_company_logo", { id: company.id })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("websiteUrl")
    expect(retrieveCompanyLogo).not.toHaveBeenCalled()
  })

  it.each<[CompanyIconFailure, string]>([
    [{ ok: false, message: "site_unreachable", status: null }, "could not be reached"],
    [{ ok: false, message: "site_too_slow" }, "too slowly"],
    [{ ok: false, message: "address_blocked" }, "internal or private"],
    [{ ok: false, message: "icon_too_small", size: 16 }, "too small"],
    [{ ok: false, message: "no_icon_found" }, "No icon was found"],
  ])("reports the service failure cause %j", async (failure, cause) => {
    const company = await seedCompanyWithSite()
    vi.mocked(retrieveCompanyLogo).mockResolvedValueOnce(failure)

    const result = await call("crm_fetch_company_logo", { id: company.id })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(cause)
    expect(textOf(result)).toContain("websiteUrl")
    expect(await storedLogo(company.id)).toBe(PREVIOUS_LOGO_KEY)
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("logs and reports an unknown error when the storage throws", async () => {
    const company = await seedCompanyWithSite()
    const failure = new Error("storage down")
    vi.mocked(retrieveCompanyLogo).mockRejectedValueOnce(failure)

    const result = await call("crm_fetch_company_logo", { id: company.id })

    expect(result.isError).toBe(true)
    expect(textOf(result)).not.toContain("storage down")
    expect(await storedLogo(company.id)).toBe(PREVIOUS_LOGO_KEY)
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(childLog.error).toHaveBeenCalledWith({
      err: failure,
      event: "company_logo:fetch_failed",
      id: company.id,
    })
  })
})

describe("crm_upload", () => {
  const logoArgs = (id: string, overrides: Record<string, unknown> = {}) => ({
    entity: "company",
    id,
    slot: "logo",
    contentType: "image/png",
    size: 1_000,
    ...overrides,
  })

  it("issues a ticket for the logo of an existing company", async () => {
    const company = await seedCompany()

    const result = await call("crm_upload", logoArgs(company.id, { contentType: "image/webp" }))

    expect(result.isError).not.toBe(true)
    expect(await prisma.mcpUploadTicket.findMany()).toEqual([
      objectMatch({
        domain: "crm",
        target: { kind: "record", entity: "company", id: company.id, slot: "logo" },
        contentType: "image/webp",
        keyId: "key-1",
      }),
    ])
  })

  it.each(["image/gif", "image/svg+xml", "image/x-icon"])(
    "issues a ticket for a logo sent as %s",
    async (contentType) => {
      const company = await seedCompany()

      const result = await call("crm_upload", logoArgs(company.id, { contentType }))

      expect(result.isError).not.toBe(true)
      expect(await ticketCount()).toBe(1)
    },
  )

  it.each([
    ["an unknown slot", { slot: "banner" }, "logo"],
    ["a name on the logo", { name: "Main" }, "name"],
    ["an entity the CRM takes no file for", { entity: "lead" }, "company"],
    ["a PDF", { contentType: "application/pdf" }, "image/png"],
    ["a BMP", { contentType: "image/bmp" }, "contentType"],
    ["a fixed file", { file: "cv-fr", entity: undefined, id: undefined, slot: undefined }, "fixed"],
    ["an inherited slot name", { slot: "constructor" }, "logo"],
  ])("refuses %s without issuing a ticket", async (_label, overrides, hint) => {
    const company = await seedCompany()

    const result = await call("crm_upload", logoArgs(company.id, overrides))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(hint)
    expect(textOf(result)).not.toContain("internal error")
    expect(await ticketCount()).toBe(0)
  })

  it("refuses an absent company and points to crm_search", async () => {
    const result = await call("crm_upload", logoArgs("missing-company"))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("crm_search")
    expect(await ticketCount()).toBe(0)
  })
})

describe("tool logs", () => {
  it("logs a write with the key id", async () => {
    await call("crm_create", createCompanyArgs({ slug: "acme", name: "Acme" }))

    expect(childLog.child).toHaveBeenCalledWith({ domain: "crm", keyId: "key-1" })
    expect(childLog.info).toHaveBeenCalledWith(
      expect.objectContaining({ event: "company:created", slug: "acme" }),
    )
  })

  it("logs an unknown write failure and answers with a generic error", async () => {
    const failure = new Error("database down")
    vi.spyOn(prisma.company, "create").mockRejectedValueOnce(failure)

    const result = await call("crm_create", createCompanyArgs({ slug: "acme", name: "Acme" }))

    expect(result.isError).toBe(true)
    expect(textOf(result)).not.toContain("database down")
    expect(childLog.error).toHaveBeenCalledWith(
      expect.objectContaining({ err: failure, event: "company:create_failed", slug: "acme" }),
    )
  })

  it("logs an unknown update failure with the company id", async () => {
    const company = await seedCompany({ slug: "acme" })
    const failure = new Error("database down")
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(failure)

    const result = await call("crm_update", {
      entity: "company",
      id: company.id,
      fields: { name: "Renamed" },
    })

    expect(result.isError).toBe(true)
    expect(childLog.error).toHaveBeenCalledWith(
      expect.objectContaining({ err: failure, event: "company:update_failed", id: company.id }),
    )
  })

  it("logs an unknown read failure and answers with a generic error", async () => {
    const company = await seedCompany({ slug: "acme" })
    const failure = new Error("database down")
    vi.spyOn(prisma.company, "findUnique").mockRejectedValueOnce(failure)

    const result = await call("crm_fetch", { entity: "company", id: company.id })

    expect(result.isError).toBe(true)
    expect(textOf(result)).not.toContain("database down")
    expect(childLog.error).toHaveBeenCalledWith({
      err: failure,
      event: "crm:fetch_failed",
      entity: "company",
      id: company.id,
    })
  })
})

function seedLeadsWithStatus(status: "DISCUSSION" | "NOUVEAU", count: number) {
  return Promise.all(
    Array.from({ length: count }, (_, index) =>
      prisma.person.create({
        data: {
          name: `${status} ${index}`,
          lead: { create: { origin: "OUTBOUND", status } },
        },
      }),
    ),
  )
}

const idBodySchema = z.object({ id: z.string() })

const createLeadArgs = (data: Record<string, unknown>) => ({ entity: "lead", data })
const createContactArgs = (data: Record<string, unknown>) => ({ entity: "contact", data })

describe("persons in crm_search", () => {
  it("finds a person by name and by email, ignoring case and accents", async () => {
    const acme = await seedCompany()
    const jane = await seedPerson({
      name: "Jane Doe",
      email: "jane.doe@example.com",
      companyId: acme.id,
    })

    const byName = await call("crm_search", { query: "JÁNE doe" })
    const byEmail = await call("crm_search", { query: "Jane.Doe@Example" })

    const expected = {
      results: [{ entity: "lead", id: jane.id, label: "Jane Doe", hint: "Acme · lead" }],
    }
    expect(jsonOf(byName)).toEqual(expected)
    expect(jsonOf(byEmail)).toEqual(expected)
  })

  it("names every role of the person in the hint of each entity", async () => {
    const jane = await seedPerson({ name: "Jane Doe" }, { lead: true, contact: true })

    const result = await call("crm_search", { query: "jane" })

    expect(searchBodySchema.parse(jsonOf(result)).results).toEqual(
      expect.arrayContaining([
        { entity: "lead", id: jane.id, label: "Jane Doe", hint: "lead and contact" },
        { entity: "contact", id: jane.id, label: "Jane Doe", hint: "lead and contact" },
      ]),
    )
  })

  it("skips a person who holds no role", async () => {
    await seedPerson({ name: "Jane Doe" }, { lead: false, contact: false })

    const result = await call("crm_search", { query: "jane" })

    expect(jsonOf(result)).toEqual({ results: [] })
  })

  it.each(["jane_doe_ex", "jane.doe@exam"])(
    "finds a person by the fragment %j, never an opted-out one",
    async (fragment) => {
      const jane = await seedPerson({
        name: "Jane Doe",
        email: "jane.doe@example.com",
        linkedinUrl: "https://www.linkedin.com/in/jane_doe_example",
      })
      await seedOptedOutLead({
        email: "john.roe@example.com",
        linkedinUrl: "https://www.linkedin.com/in/john_roe_example",
      })

      const found = await call("crm_search", { query: fragment })
      const opposedByEmail = await call("crm_search", { query: "john.roe" })
      const opposedByLinkedin = await call("crm_search", { query: "john_roe" })

      expect(jsonOf(found)).toMatchObject({ results: [{ id: jane.id }] })
      expect(jsonOf(opposedByEmail)).toEqual({ results: [] })
      expect(jsonOf(opposedByLinkedin)).toEqual({ results: [] })
    },
  )

  it.each([
    ["her email", " John.Roe@Example.com ", "john.roe@example.com"],
    [
      "her LinkedIn URL",
      "linkedin.com/in/John_Roe_Example/",
      "https://www.linkedin.com/in/john_roe_example",
    ],
  ])("finds an opted-out person by %s only", async (_label, query, hint) => {
    const opposed = await seedOptedOutLead({
      email: "john.roe@example.com",
      linkedinUrl: "https://www.linkedin.com/in/john_roe_example",
    })

    const result = await call("crm_search", { query })

    expect(jsonOf(result)).toStrictEqual({
      results: [
        {
          entity: "lead",
          id: opposed.id,
          label: "Opposée à la prospection",
          hint,
          optedOut: true,
        },
      ],
    })
  })
})

describe("persons in crm_fetch", () => {
  it.each(["lead", "contact"] as const)(
    "fetches the metAt of a %s as the day crm_update takes",
    async (entity) => {
      const jane = await seedPerson(
        { name: "Jane Doe", metAt: new Date("2026-09-15T00:00:00Z") },
        { lead: true, contact: true },
      )

      const result = await call("crm_fetch", { entity, id: jane.id })

      expect(jsonOf(result)).toMatchObject({ metAt: "2026-09-15" })
    },
  )

  it("returns the last contact day of a lead from its held call", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    await seedAction(jane.id, {
      status: "REPONDU",
      occurredAt: new Date("2026-10-20T10:00:00Z"),
      respondedAt: new Date("2026-11-02T10:00:00Z"),
    })
    await seedAction(jane.id, {
      channel: "CALL",
      status: "FAIT",
      occurredAt: new Date("2026-11-10T23:30:00Z"),
    })

    const result = await call("crm_fetch", { entity: "lead", id: jane.id })

    expect(jsonOf(result)).toMatchObject({ lastContactAt: "2026-11-11" })
    expect(jsonOf(result)).not.toHaveProperty("plannedCalls")
  })

  it("returns RDV_PLANIFIE as the displayed status of a lead with an interview planned tomorrow", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const opportunity = await prisma.opportunity.create({
      data: { title: "Plateforme data", referrerId: jane.id },
    })
    await prisma.interview.create({
      data: {
        opportunityId: opportunity.id,
        side: "CLIENT_FINAL",
        type: "TECHNIQUE",
        status: "PLANIFIE",
        scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        correspondents: { connect: { id: jane.id } },
      },
    })

    const fetched = await call("crm_fetch", { entity: "lead", id: jane.id })

    expect(jsonOf(fetched)).toMatchObject({ displayStatus: "RDV_PLANIFIE" })
  })

  it("returns DEAL as the displayed status of a lead whose referred opportunity is accepted", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    await prisma.opportunity.create({
      data: { title: "Plateforme data", status: "ACCEPTEE", referrerId: jane.id },
    })

    const fetched = await call("crm_fetch", { entity: "lead", id: jane.id })

    expect(jsonOf(fetched)).toMatchObject({ displayStatus: "DEAL" })
  })

  it("returns the stored status as the displayed status when no fact applies", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    await prisma.lead.update({ where: { personId: jane.id }, data: { status: "SUSPECT" } })

    const fetched = await call("crm_fetch", { entity: "lead", id: jane.id })

    expect(jsonOf(fetched)).toMatchObject({ displayStatus: "SUSPECT" })
  })

  it("fetches a lead with its links and its roles", async () => {
    const acme = await seedCompany()
    const jane = await seedPerson({
      name: "Jane Doe",
      email: "jane.doe@example.com",
      companyId: acme.id,
    })
    const opportunity = await prisma.opportunity.create({
      data: { title: "Mission Acme", clientId: acme.id, referrerId: jane.id },
    })
    await prisma.signal.create({
      data: {
        personId: jane.id,
        type: "POST",
        occurredOn: new Date("2026-09-01"),
        content: "Post sur le recrutement",
      },
    })

    const result = await call("crm_fetch", { entity: "lead", id: jane.id })

    expect(result.isError).toBeFalsy()
    expect(jsonOf(result)).toMatchObject({
      id: jane.id,
      name: "Jane Doe",
      email: "jane.doe@example.com",
      company: { id: acme.id, name: "Acme" },
      roles: ["lead"],
      origin: "OUTBOUND",
      opportunities: [{ id: opportunity.id, title: "Mission Acme" }],
      signals: [{ content: "Post sur le recrutement" }],
      interviews: [],
      actionsCount: 0,
    })
  })

  it("fetches a contact with its roles", async () => {
    const jane = await seedPerson(
      { name: "Jane Doe", email: "jane.doe@example.com" },
      { lead: true, contact: true },
    )

    const result = await call("crm_fetch", { entity: "contact", id: jane.id })

    expect(jsonOf(result)).toMatchObject({
      id: jane.id,
      name: "Jane Doe",
      roles: ["lead", "contact"],
      status: "ACTIF",
    })
  })

  it("fetches an opted-out record reduced, without email or LinkedIn", async () => {
    const opposed = await seedOptedOutLead({
      email: "john.roe@example.com",
      linkedinUrl: "https://www.linkedin.com/in/john_roe_example",
    })

    const result = await call("crm_fetch", { entity: "lead", id: opposed.id })

    expect(jsonOf(result)).toStrictEqual({
      id: opposed.id,
      name: null,
      optedOut: true,
      optedOutAt: "2026-10-01T02:00:00.000+02:00",
    })
  })

  it("flags the id of a person who holds the other role only", async () => {
    const jane = await seedPerson({ name: "Jane Doe" }, { lead: false, contact: true })

    const result = await call("crm_fetch", { entity: "lead", id: jane.id })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("crm_search")
  })
})

describe("persons in crm_query", () => {
  it("filters leads and contacts in crm_query", async () => {
    const acme = await seedCompany()
    await seedLeadsWithStatus("DISCUSSION", 3)
    await seedLeadsWithStatus("NOUVEAU", 2)
    await prisma.person.create({
      data: {
        name: "Jane Doe",
        companyId: acme.id,
        contact: { create: { types: ["CLIENT"], status: "ACTIF" } },
      },
    })
    await prisma.person.create({
      data: { name: "John Roe", contact: { create: { types: ["MENTOR"], status: "INACTIF" } } },
    })

    const leads = await call("crm_query", { entity: "lead", filters: { status: "DISCUSSION" } })
    const contacts = await call("crm_query", {
      entity: "contact",
      filters: { types: ["CLIENT"], status: "ACTIF", companyId: acme.id },
    })

    expect(jsonOf(leads)).toMatchObject({ total: 3, rows: [{}, {}, {}] })
    expect(jsonOf(contacts)).toMatchObject({
      total: 1,
      rows: [{ name: "Jane Doe", company: { name: "Acme" }, status: "ACTIF", types: ["CLIENT"] }],
    })
  })

  it("returns summary rows with id, name, company, status and update date", async () => {
    const acme = await seedCompany()
    const jane = await seedPerson({ name: "Jane Doe", companyId: acme.id })

    const result = await call("crm_query", { entity: "lead" })

    expect(jsonOf(result)).toStrictEqual({
      total: 1,
      rows: [
        {
          id: jane.id,
          name: "Jane Doe",
          company: { id: acme.id, name: "Acme" },
          status: "NOUVEAU",
          score: null,
          updatedAt: expect.any(String) as unknown,
        },
      ],
    })
  })

  it("sorts and paginates leads", async () => {
    await seedLeadsWithStatus("NOUVEAU", 3)

    const result = await call("crm_query", {
      entity: "lead",
      sort: "name",
      order: "desc",
      limit: 1,
      offset: 1,
    })

    expect(jsonOf(result)).toMatchObject({ total: 3, rows: [{ name: "NOUVEAU 1" }] })
  })

  it("lists the score in the lead rows of crm_query", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    await prisma.lead.update({ where: { personId: jane.id }, data: { score: 8 } })

    const result = await call("crm_query", { entity: "lead" })

    expect(jsonOf(result)).toMatchObject({ rows: [{ id: jane.id, score: 8 }] })
  })

  it("keeps opted-out persons out of crm_query", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    await seedOptedOutLead({ email: "john.roe@example.com" })

    const unfiltered = await call("crm_query", { entity: "lead" })
    const asked = await call("crm_query", { entity: "lead", filters: { optedOut: true } })

    expect(jsonOf(unfiltered)).toMatchObject({ total: 1, rows: [{ id: jane.id }] })
    expect(asked.isError).toBe(true)
  })
})

describe("persons in crm_create", () => {
  it("creates a lead with the OUTBOUND template", async () => {
    const acme = await seedCompany()

    const result = await call(
      "crm_create",
      createLeadArgs({
        name: " Jane Doe ",
        origin: "OUTBOUND",
        email: "Jane.Doe@Example.com ",
        linkedinUrl: "linkedin.com/in/Jane_Doe_Example/",
        metAt: "2026-09-15",
        companyId: acme.id,
      }),
    )

    const stored = await prisma.person.findFirstOrThrow({ include: { lead: true } })
    expect(jsonOf(result)).toEqual({ id: stored.id })
    expect(stored).toMatchObject({
      name: "Jane Doe",
      email: "jane.doe@example.com",
      linkedinUrl: "https://www.linkedin.com/in/jane_doe_example",
      companyId: acme.id,
      details: leadDetailsTemplate("OUTBOUND"),
      lead: { origin: "OUTBOUND", status: "NOUVEAU", score: null },
    })
    expect(stored.metAt?.toISOString()).toBe("2026-09-15T00:00:00.000Z")
  })

  it("keeps an explicit null details instead of the template", async () => {
    await call("crm_create", createLeadArgs({ name: "Jane Doe", origin: "INBOUND", details: null }))

    const stored = await prisma.person.findFirstOrThrow()
    expect(stored.details).toBeNull()
  })

  it("creates a contact directly", async () => {
    const result = await call(
      "crm_create",
      createContactArgs({ name: "John Roe", types: ["CLIENT"], status: "ACTIF" }),
    )

    const stored = await prisma.person.findUniqueOrThrow({
      where: { id: idBodySchema.parse(jsonOf(result)).id },
      include: { contact: true, lead: true },
    })
    expect(stored).toMatchObject({
      details: CONTACT_DETAILS_TEMPLATE,
      contact: { types: ["CLIENT"] },
      lead: null,
    })
  })

  it("promotes a lead to a contact with fromLeadId", async () => {
    const lead = await seedPerson({ name: "Jane Doe", details: leadDetailsTemplate("OUTBOUND") })

    const result = await call(
      "crm_create",
      createContactArgs({ fromLeadId: lead.id, types: ["PARTENAIRE"], status: "ACTIF" }),
    )

    const stored = await prisma.person.findUniqueOrThrow({
      where: { id: lead.id },
      include: { contact: true, lead: true },
    })
    expect(jsonOf(result)).toEqual({ id: lead.id })
    expect(stored).toMatchObject({
      details: CONTACT_DETAILS_TEMPLATE,
      contact: { types: ["PARTENAIRE"] },
      lead: { origin: "OUTBOUND" },
    })
  })

  it("rejects fromLeadId mixed with person fields", async () => {
    const lead = await seedPerson({ name: "Jane Doe" })

    const result = await call(
      "crm_create",
      createContactArgs({ fromLeadId: lead.id, name: "Other", types: [], status: "ACTIF" }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("fromLeadId")
    expect(await prisma.contact.count()).toBe(0)
    expect(await prisma.person.count()).toBe(1)
  })

  it("reports the failing field of a contact without fromLeadId", async () => {
    const result = await call(
      "crm_create",
      createContactArgs({ name: "Jane Doe", email: "not-an-email", types: [], status: "ACTIF" }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("email")
    expect(await prisma.person.count()).toBe(0)
  })

  it("promotes a lead then writes a section of the contact Details", async () => {
    const created = await call(
      "crm_create",
      createLeadArgs({ name: "Jane Doe", origin: "OUTBOUND" }),
    )
    const { id } = idBodySchema.parse(jsonOf(created))
    await call(
      "crm_create",
      createContactArgs({ fromLeadId: id, types: ["CLIENT"], status: "ACTIF" }),
    )

    const result = await call("crm_update", {
      entity: "contact",
      id,
      detailsSection: { heading: "Relation", content: "Rencontrée au meetup" },
    })

    const stored = await prisma.person.findUniqueOrThrow({ where: { id } })
    expect(result.isError).toBeFalsy()
    expect(stored.details).toBe(
      CONTACT_DETAILS_TEMPLATE.replace(
        "# 🤝 Relation\n",
        "# 🤝 Relation\n\nRencontrée au meetup\n",
      ),
    )
  })

  it.each([
    ["an email in capitals with spaces", { email: "Jane.Doe@Example.com " }],
    ["a LinkedIn URL without scheme", { linkedinUrl: "linkedin.com/in/Jane_Doe_Example/" }],
  ])("rejects a duplicate after normalization (%s)", async (_label, identity) => {
    await seedPerson({
      name: "Jane Doe",
      email: "jane.doe@example.com",
      linkedinUrl: "https://www.linkedin.com/in/jane_doe_example",
    })

    const result = await call(
      "crm_create",
      createLeadArgs({ name: "Other", origin: "INBOUND", ...identity }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("Jane Doe")
    expect(textOf(result)).toContain("lead")
    expect(textOf(result)).toContain("crm_search")
    expect(await prisma.person.count()).toBe(1)
  })

  it("rejects an opted-out identity with its opt-out day in Paris", async () => {
    await seedPerson({
      name: null,
      email: "john.roe@example.com",
      optedOutAt: new Date("2026-09-30T22:30:00Z"),
    })

    const result = await call(
      "crm_create",
      createLeadArgs({ name: "John Roe", origin: "INBOUND", email: "john.roe@example.com" }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("2026-10-01")
    expect(await prisma.person.count()).toBe(1)
  })

  it("rejects an unknown companyId and points to crm_search", async () => {
    const result = await call(
      "crm_create",
      createLeadArgs({ name: "Jane Doe", origin: "INBOUND", companyId: "missing-id" }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("crm_search")
    expect(textOf(result)).toContain("companyId")
    expect(await prisma.person.count()).toBe(0)
  })

  it("rejects promoting a lead that is already a contact", async () => {
    const jane = await seedPerson({ name: "Jane Doe" }, { lead: true, contact: true })

    const result = await call(
      "crm_create",
      createContactArgs({ fromLeadId: jane.id, types: [], status: "ACTIF" }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("Jane Doe")
  })

  it("computes the lead score from the points sent to crm_create", async () => {
    await call(
      "crm_create",
      createLeadArgs({
        name: "Jane Doe",
        origin: "INBOUND",
        budgetPoints: 3,
        needPoints: 2,
        authorityPoints: 1,
        fitPoints: 2,
      }),
    )

    const person = await prisma.person.findFirstOrThrow()
    const fetched = await call("crm_fetch", { entity: "lead", id: person.id })
    expect(jsonOf(fetched)).toMatchObject({
      score: 8,
      budgetPoints: 3,
      needPoints: 2,
      authorityPoints: 1,
      fitPoints: 2,
    })
  })

  it("rejects a score in crm_create", async () => {
    const result = await call(
      "crm_create",
      createLeadArgs({ name: "Jane Doe", origin: "INBOUND", score: 8 }),
    )

    expect(result.isError).toBe(true)
    expect(await prisma.person.count()).toBe(0)
  })
})

describe("persons in crm_update", () => {
  it("updates the fields of a lead and normalizes its email", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })

    const result = await call("crm_update", {
      entity: "lead",
      id: jane.id,
      fields: { status: "DISCUSSION", email: " NEW@Example.com ", phone: "0102030405" },
    })

    const stored = await prisma.person.findUniqueOrThrow({
      where: { id: jane.id },
      include: { lead: true },
    })
    expect(jsonOf(result)).toEqual({ id: jane.id })
    expect(stored).toMatchObject({
      name: "Jane Doe",
      email: "new@example.com",
      phone: "0102030405",
      lead: { status: "DISCUSSION" },
    })
  })

  it("updates the role fields of a contact", async () => {
    const jane = await seedPerson({ name: "Jane Doe" }, { lead: false, contact: true })

    await call("crm_update", {
      entity: "contact",
      id: jane.id,
      fields: { types: ["MENTOR"], status: "A_RECONTACTER" },
    })

    const stored = await prisma.contact.findUniqueOrThrow({ where: { personId: jane.id } })
    expect(stored).toMatchObject({ types: ["MENTOR"], status: "A_RECONTACTER" })
  })

  it("recomputes the score on crm_update and leaves the other pillars unset", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })

    const result = await call("crm_update", {
      entity: "lead",
      id: jane.id,
      fields: { budgetPoints: 2, needPoints: 3 },
    })

    expect(result.isError).toBeFalsy()
    expect(await storedLead(jane.id)).toMatchObject({
      score: 5,
      authorityPoints: null,
      fitPoints: null,
    })
  })

  it("keeps a carried-over score when crm_update changes another field", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    await prisma.lead.update({ where: { personId: jane.id }, data: { score: 7 } })

    await call("crm_update", { entity: "lead", id: jane.id, fields: { status: "SUSPECT" } })

    expect(await storedLead(jane.id)).toMatchObject({
      status: "SUSPECT",
      score: 7,
    })
  })

  it("applies the points sent with a new origin", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    await prisma.lead.update({
      where: { personId: jane.id },
      data: {
        origin: "INBOUND",
        budgetPoints: 3,
        needPoints: 3,
        authorityPoints: 2,
        fitPoints: 2,
        score: 10,
      },
    })

    await call("crm_update", {
      entity: "lead",
      id: jane.id,
      fields: { origin: "OUTBOUND", needPoints: 2 },
    })

    expect(await storedLead(jane.id)).toMatchObject({
      origin: "OUTBOUND",
      score: 2,
      needPoints: 2,
      budgetPoints: null,
      authorityPoints: null,
      fitPoints: null,
    })
  })

  it("clears a point sent as null", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    await prisma.lead.update({
      where: { personId: jane.id },
      data: { budgetPoints: 3, needPoints: 2, score: 5 },
    })

    await call("crm_update", { entity: "lead", id: jane.id, fields: { budgetPoints: null } })

    expect(await storedLead(jane.id)).toMatchObject({
      budgetPoints: null,
      needPoints: 2,
      score: 2,
    })
  })

  it("rejects a point above its pillar maximum without writing", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })

    const result = await call("crm_update", {
      entity: "lead",
      id: jane.id,
      fields: { budgetPoints: 4 },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("budgetPoints")
    expect((await storedLead(jane.id)).budgetPoints).toBeNull()
  })

  it("rejects score in crm_update and keeps the score unchanged", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })

    const result = await call("crm_update", { entity: "lead", id: jane.id, fields: { score: 8 } })

    const stored = await storedLead(jane.id)
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("score")
    expect(stored.score).toBeNull()
  })

  it.each(["optedOutAt", "exchangesErasedAt"])("rejects %s in crm_update", async (field) => {
    const jane = await seedPerson({ name: "Jane Doe" })

    const result = await call("crm_update", {
      entity: "lead",
      id: jane.id,
      fields: { [field]: "2026-10-01T00:00:00Z" },
    })

    expect(result.isError).toBe(true)
  })

  it("rejects a locked record", async () => {
    const opposed = await seedOptedOutLead({ email: "john.roe@example.com" })

    const result = await call("crm_update", {
      entity: "lead",
      id: opposed.id,
      fields: { notes: "relance" },
    })

    const stored = await prisma.person.findUniqueOrThrow({ where: { id: opposed.id } })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("opted out")
    expect(stored.notes).toBeNull()
  })

  it("rejects an email held by another person", async () => {
    await seedPerson({ name: "Jane Doe", email: "jane.doe@example.com" })
    const john = await seedPerson({ name: "John Roe" })

    const result = await call("crm_update", {
      entity: "lead",
      id: john.id,
      fields: { email: "JANE.DOE@example.com" },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("Jane Doe")
  })

  it("reports a missing section with the headings present", async () => {
    const jane = await seedPerson({ name: "Jane Doe", details: leadDetailsTemplate("OUTBOUND") })

    const result = await call("crm_update", {
      entity: "lead",
      id: jane.id,
      detailsSection: { heading: "Inconnue", content: "x" },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("Sections present")
  })

  it.each([
    ["neither fields nor detailsSection", {}],
    ["an empty fields object", { fields: {} }],
  ])("rejects crm_update with %s", async (_label, patch) => {
    const jane = await seedPerson({ name: "Jane Doe" })

    const result = await call("crm_update", { entity: "lead", id: jane.id, ...patch })

    expect(result.isError).toBe(true)
  })
})

describe("person write side effects", () => {
  it("does not refresh the person lists when the write is refused", async () => {
    await seedPerson({ name: "Jane Doe", email: "jane.doe@example.com" })

    await call(
      "crm_create",
      createLeadArgs({ name: "Dup", origin: "INBOUND", email: "jane.doe@example.com" }),
    )

    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("refreshes the person lists after a successful write", async () => {
    await call("crm_create", createLeadArgs({ name: "John Roe", origin: "INBOUND" }))

    expect(revalidatePath).toHaveBeenCalledWith("/admin/leads", "layout")
    expect(revalidatePath).toHaveBeenCalledWith("/admin/contacts", "layout")
  })

  it("logs a lead write with the person id and no identity", async () => {
    const result = await call(
      "crm_create",
      createLeadArgs({ name: "Jane Doe", origin: "INBOUND", email: "jane.doe@example.com" }),
    )

    const { id } = idBodySchema.parse(jsonOf(result))
    expect(childLog.info).toHaveBeenCalledWith({ event: "lead:created", personId: id })
  })

  it("logs a contact update with the person id", async () => {
    const jane = await seedPerson({ name: "Jane Doe" }, { lead: false, contact: true })

    await call("crm_update", { entity: "contact", id: jane.id, fields: { notes: "x" } })

    expect(childLog.info).toHaveBeenCalledWith({ event: "contact:updated", personId: jane.id })
  })

  it("logs an unknown lead write failure and answers with a generic error", async () => {
    const failure = new Error("database down")
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(failure)

    const result = await call("crm_create", createLeadArgs({ name: "Jane Doe", origin: "INBOUND" }))

    expect(result.isError).toBe(true)
    expect(textOf(result)).not.toContain("database down")
    expect(childLog.error).toHaveBeenCalledWith({ err: failure, event: "lead:create_failed" })
  })

  it("logs an unknown contact update failure with the person id", async () => {
    const jane = await seedPerson({ name: "Jane Doe" }, { lead: false, contact: true })
    const failure = new Error("database down")
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(failure)

    const result = await call("crm_update", {
      entity: "contact",
      id: jane.id,
      fields: { notes: "x" },
    })

    expect(result.isError).toBe(true)
    expect(childLog.error).toHaveBeenCalledWith({
      err: failure,
      event: "contact:update_failed",
      personId: jane.id,
    })
  })
})

const createOpportunityArgs = (data: Record<string, unknown>) => ({ entity: "opportunity", data })

const startMonthBodySchema = z.object({ startMonth: z.string() })

describe("opportunities in crm_create", () => {
  it("creates an opportunity with its details template and rejects a same client and intermediary", async () => {
    const esn = await seedEsn()
    const acme = await seedCompany({ slug: "acme", name: "Acme", types: ["CLIENT_FINAL"] })

    const created = await call(
      "crm_create",
      createOpportunityArgs({
        title: "Plateforme data",
        intermediaryId: esn.id,
        clientId: acme.id,
      }),
    )
    const same = await call(
      "crm_create",
      createOpportunityArgs({ title: "Doublon", intermediaryId: esn.id, clientId: esn.id }),
    )

    const stored = await prisma.opportunity.findFirstOrThrow()
    expect(jsonOf(created)).toEqual({ id: stored.id, title: "Plateforme data" })
    expect(stored).toMatchObject({ status: "PROPOSEE", details: OPPORTUNITY_DETAILS_TEMPLATE })
    expect(same.isError).toBe(true)
    expect(await prisma.opportunity.count()).toBe(1)
  })

  it("names the ESN type for a non-ESN intermediary and the failing field for a missing relation", async () => {
    const acme = await seedCompany({ slug: "acme", name: "Acme", types: ["CLIENT_FINAL"] })

    const notEsn = await call(
      "crm_create",
      createOpportunityArgs({ title: "Mission", intermediaryId: acme.id }),
    )
    const noReferrer = await call(
      "crm_create",
      createOpportunityArgs({ title: "Mission", referrerId: "missing-person" }),
    )
    const noClient = await call(
      "crm_create",
      createOpportunityArgs({ title: "Mission", clientId: "missing-company" }),
    )

    expect(notEsn.isError).toBe(true)
    expect(textOf(notEsn)).toContain("ESN_RECRUTEMENT")
    expect(textOf(noReferrer)).toContain("referrerId")
    expect(textOf(noClient)).toContain("clientId")
  })

  it.each(["2026-13", "11/2026"])("rejects the malformed startMonth %j", async (startMonth) => {
    const result = await call("crm_create", createOpportunityArgs({ title: "Mission", startMonth }))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("startMonth")
    expect(await prisma.opportunity.count()).toBe(0)
  })

  it("stores a valid startMonth as the first day of the month", async () => {
    await call("crm_create", createOpportunityArgs({ title: "Mission", startMonth: "2026-11" }))

    const stored = await prisma.opportunity.findFirstOrThrow()
    expect(stored.startMonth).toEqual(new Date("2026-11-01T00:00:00.000Z"))
  })
})

describe("opportunities in crm_update", () => {
  it("tells the agent to move the ESN interviews to the end client before removing the ESN", async () => {
    const esn = await seedCompany({ slug: "esn", name: "Esn", types: ["ESN_RECRUTEMENT"] })
    const opportunity = await prisma.opportunity.create({
      data: { title: "Mission", intermediaryId: esn.id },
    })
    await seedInterview(opportunity.id, "ESN")

    const result = await call("crm_update", {
      entity: "opportunity",
      id: opportunity.id,
      fields: { intermediaryId: null },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("CLIENT_FINAL")
    expect(
      await prisma.opportunity.findUniqueOrThrow({ where: { id: opportunity.id } }),
    ).toMatchObject({
      intermediaryId: esn.id,
    })
  })

  it("updates fields and checks onSiteDays against the stored daysPerWeek", async () => {
    const opportunity = await prisma.opportunity.create({
      data: { title: "Mission", daysPerWeek: 3 },
    })

    const updated = await call("crm_update", {
      entity: "opportunity",
      id: opportunity.id,
      fields: { dailyRate: 650, startMonth: "2027-01", role: null },
    })
    const tooMany = await call("crm_update", {
      entity: "opportunity",
      id: opportunity.id,
      fields: { onSiteDays: 4 },
    })

    expect(jsonOf(updated)).toEqual({ id: opportunity.id, title: "Mission" })
    expect(tooMany.isError).toBe(true)
    expect(
      await prisma.opportunity.findUniqueOrThrow({ where: { id: opportunity.id } }),
    ).toMatchObject({
      dailyRate: 650,
      startMonth: new Date("2027-01-01T00:00:00.000Z"),
      onSiteDays: null,
    })
  })

  it("rejects a clientId alone that equals the stored intermediary", async () => {
    const esn = await seedEsn()
    const acme = await seedCompany({ slug: "acme", name: "Acme" })
    const opportunity = await prisma.opportunity.create({
      data: { title: "Mission", intermediaryId: esn.id, clientId: acme.id },
    })

    const result = await call("crm_update", {
      entity: "opportunity",
      id: opportunity.id,
      fields: { clientId: esn.id },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("end client cannot be the intermediary")
    expect(
      await prisma.opportunity.findUniqueOrThrow({ where: { id: opportunity.id } }),
    ).toMatchObject({ clientId: acme.id })
  })

  it("logs an opportunity write with its id and refreshes the lists", async () => {
    const result = await call("crm_create", createOpportunityArgs({ title: "Mission" }))

    const { id } = idBodySchema.parse(jsonOf(result))
    expect(childLog.info).toHaveBeenCalledWith({ event: "opportunity:created", id })
    expect(revalidatePath).toHaveBeenCalledWith("/admin/opportunites", "layout")
  })
})

describe("opportunities in crm_search and crm_query", () => {
  it("finds an opportunity by title or client name, hint client · status", async () => {
    const acme = await seedCompany({ slug: "acme", name: "Acme" })
    const opportunity = await prisma.opportunity.create({
      data: { title: "Plateforme data", clientId: acme.id, status: "EN_PROCESS" },
    })
    await prisma.opportunity.create({ data: { title: "Autre mission" } })

    const byTitle = await call("crm_search", { query: "plateforme", entities: ["opportunity"] })
    const byClient = await call("crm_search", { query: "acme", entities: ["opportunity"] })

    const expected = {
      results: [
        {
          entity: "opportunity",
          id: opportunity.id,
          label: "Plateforme data",
          hint: "Acme · EN_PROCESS",
        },
      ],
    }
    expect(jsonOf(byTitle)).toEqual(expected)
    expect(jsonOf(byClient)).toEqual(expected)
  })

  it("filters opportunities by status and client", async () => {
    const acme = await seedCompany({ slug: "acme", name: "Acme" })
    const globex = await seedCompany({ slug: "globex", name: "Globex" })
    await prisma.opportunity.createMany({
      data: [
        { title: "A", clientId: acme.id, status: "EN_PROCESS" },
        { title: "B", clientId: acme.id, status: "REFUSEE" },
        { title: "C", clientId: globex.id, status: "EN_PROCESS" },
      ],
    })

    const result = await call("crm_query", {
      entity: "opportunity",
      filters: { status: "EN_PROCESS", clientId: acme.id },
    })

    expect(jsonOf(result)).toMatchObject({
      total: 1,
      rows: [{ title: "A", status: "EN_PROCESS", client: { name: "Acme" } }],
    })
  })
})

describe("opportunities in crm_fetch", () => {
  it("renders startMonth as YYYY-MM in fetch and query, and writes back what it reads", async () => {
    const opportunity = await prisma.opportunity.create({
      data: { title: "Mission", startMonth: new Date("2026-11-01T00:00:00.000Z") },
    })

    const fetched = await call("crm_fetch", { entity: "opportunity", id: opportunity.id })
    const listed = await call("crm_query", { entity: "opportunity" })
    const { startMonth } = startMonthBodySchema.parse(jsonOf(fetched))
    await call("crm_update", {
      entity: "opportunity",
      id: opportunity.id,
      fields: { startMonth },
    })

    expect(startMonth).toBe("2026-11")
    expect(jsonOf(listed)).toMatchObject({ rows: [{ startMonth: "2026-11" }] })
    expect(
      (await prisma.opportunity.findUniqueOrThrow({ where: { id: opportunity.id } })).startMonth,
    ).toEqual(new Date("2026-11-01T00:00:00.000Z"))
  })

  it("renders an absent startMonth as null", async () => {
    const opportunity = await prisma.opportunity.create({ data: { title: "Mission" } })

    const fetched = await call("crm_fetch", { entity: "opportunity", id: opportunity.id })

    expect(jsonOf(fetched)).toMatchObject({ startMonth: null })
  })

  it("renders an opted-out referrer as id only", async () => {
    const referrer = await seedPerson({
      name: null,
      email: "john.roe@example.com",
      optedOutAt: OPTED_OUT_AT,
    })
    const opportunity = await prisma.opportunity.create({
      data: { title: "Mission", referrerId: referrer.id },
    })

    const result = await call("crm_fetch", { entity: "opportunity", id: opportunity.id })

    expect(jsonOf(result)).toMatchObject({
      id: opportunity.id,
      referrer: { id: referrer.id, name: null, optedOut: true },
    })
    expect(textOf(result)).not.toContain("john.roe@example.com")
  })

  it("fetches an opportunity with its referrer, companies and interviews", async () => {
    const esn = await seedEsn()
    const acme = await seedCompany({ slug: "acme", name: "Acme" })
    const jane = await seedPerson({ name: "Jane Doe" })
    const opportunity = await prisma.opportunity.create({
      data: {
        title: "Plateforme data",
        referrerId: jane.id,
        intermediaryId: esn.id,
        clientId: acme.id,
        interviews: {
          create: {
            side: "CLIENT_FINAL",
            type: "TECHNIQUE",
            scheduledAt: new Date("2026-11-20T10:00:00Z"),
          },
        },
      },
    })

    const result = await call("crm_fetch", { entity: "opportunity", id: opportunity.id })

    expect(jsonOf(result)).toMatchObject({
      title: "Plateforme data",
      referrer: { id: jane.id, name: "Jane Doe" },
      intermediary: { name: "Esn Corp" },
      client: { name: "Acme" },
      interviews: [{ type: "TECHNIQUE" }],
    })
  })
})

const createInterviewArgs = (data: Record<string, unknown>) => ({ entity: "interview", data })

const INTERVIEW_AT = {
  first: new Date("2026-11-20T10:00:00Z"),
  second: new Date("2026-11-25T10:00:00Z"),
}

// Deux entretiens techniques d'une opportunité « Plateforme data », plus un autre d'une seconde opportunité.
async function seedTechnicalInterviews() {
  const opportunity = await prisma.opportunity.create({ data: { title: "Plateforme data" } })
  const other = await prisma.opportunity.create({ data: { title: "Autre mission" } })
  const interview = (opportunityId: string, scheduledAt: Date, status: "PLANIFIE" | "FAIT") =>
    prisma.interview.create({
      data: { opportunityId, side: "CLIENT_FINAL", type: "TECHNIQUE", scheduledAt, status },
    })
  const first = await interview(opportunity.id, INTERVIEW_AT.first, "PLANIFIE")
  const second = await interview(opportunity.id, INTERVIEW_AT.second, "FAIT")
  await interview(other.id, new Date("2026-11-22T10:00:00Z"), "PLANIFIE")
  return { opportunity, first, second }
}

describe("interviews in crm_create", () => {
  it("creates a side CLIENT_FINAL, type TECHNIQUE interview with the TECHNIQUE template", async () => {
    const opportunity = await prisma.opportunity.create({ data: { title: "Plateforme data" } })

    const result = await call(
      "crm_create",
      createInterviewArgs({
        opportunityId: opportunity.id,
        side: "CLIENT_FINAL",
        type: "TECHNIQUE",
        scheduledAt: "2026-11-20T11:00:00+01:00",
      }),
    )

    const stored = await prisma.interview.findFirstOrThrow()
    expect(jsonOf(result)).toEqual({ id: stored.id })
    expect(stored).toMatchObject({
      opportunityId: opportunity.id,
      side: "CLIENT_FINAL",
      type: "TECHNIQUE",
      status: "PLANIFIE",
      scheduledAt: INTERVIEW_AT.first,
      details: interviewDetailsTemplate("TECHNIQUE"),
    })
    expect(childLog.info).toHaveBeenCalledWith({ event: "interview:created", id: stored.id })
    expect(revalidatePath).toHaveBeenCalledWith("/admin/entretiens", "layout")
  })

  it("rejects an ESN-side interview on an opportunity without intermediary and names the fix", async () => {
    const opportunity = await prisma.opportunity.create({ data: { title: "Plateforme data" } })

    const result = await call(
      "crm_create",
      createInterviewArgs({
        opportunityId: opportunity.id,
        side: "ESN",
        type: "RECRUTEUR_RH",
        scheduledAt: "2026-11-20T10:00:00Z",
      }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("CLIENT_FINAL")
    expect(await prisma.interview.count()).toBe(0)
  })

  it("rejects newCorrespondents as an unknown field", async () => {
    const opportunity = await prisma.opportunity.create({ data: { title: "Plateforme data" } })

    const result = await call(
      "crm_create",
      createInterviewArgs({
        opportunityId: opportunity.id,
        side: "CLIENT_FINAL",
        type: "TECHNIQUE",
        scheduledAt: "2026-11-20T10:00:00Z",
        newCorrespondents: [{ name: "Jane Doe", contactType: "COMMERCIAL" }],
      }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("newCorrespondents")
    expect(await prisma.interview.count()).toBe(0)
    expect(await prisma.person.count()).toBe(0)
  })

  it("rejects a date without its time zone offset and a score above 10", async () => {
    const opportunity = await prisma.opportunity.create({ data: { title: "Plateforme data" } })
    const base = { opportunityId: opportunity.id, side: "CLIENT_FINAL", type: "TECHNIQUE" }

    const noOffset = await call(
      "crm_create",
      createInterviewArgs({ ...base, scheduledAt: "2026-11-20T10:00" }),
    )
    const tooHigh = await call(
      "crm_create",
      createInterviewArgs({ ...base, scheduledAt: "2026-11-20T10:00:00Z", score: 11 }),
    )

    expect(noOffset.isError).toBe(true)
    expect(textOf(noOffset)).toContain("scheduledAt")
    expect(tooHigh.isError).toBe(true)
    expect(textOf(tooHigh)).toContain("score")
  })
})

describe("interviews in crm_update", () => {
  it("replaces correspondentIds, clears outcome unless FAIT and keeps the rest", async () => {
    const { first } = await seedTechnicalInterviews()
    const jane = await seedPerson({ name: "Jane Doe" }, { lead: false, contact: true })

    const done = await call("crm_update", {
      entity: "interview",
      id: first.id,
      fields: { status: "FAIT", outcome: "POSITIF", score: 8, correspondentIds: [jane.id] },
    })
    const cancelled = await call("crm_update", {
      entity: "interview",
      id: first.id,
      fields: { status: "ANNULE" },
    })

    expect(jsonOf(done)).toEqual({ id: first.id })
    expect(cancelled.isError).toBeFalsy()
    expect(
      await prisma.interview.findUniqueOrThrow({
        where: { id: first.id },
        include: { correspondents: true },
      }),
    ).toMatchObject({
      status: "ANNULE",
      outcome: null,
      score: 8,
      correspondents: [{ id: jane.id }],
    })
    expect(childLog.info).toHaveBeenCalledWith({ event: "interview:updated", id: first.id })
  })

  it("rejects newCorrespondents in fields and points to crm_search for an unknown id", async () => {
    const { first } = await seedTechnicalInterviews()

    const withNew = await call("crm_update", {
      entity: "interview",
      id: first.id,
      fields: { newCorrespondents: [] },
    })
    const unknown = await call("crm_update", {
      entity: "interview",
      id: "missing-interview",
      fields: { notes: "x" },
    })

    expect(withNew.isError).toBe(true)
    expect(textOf(withNew)).toContain("newCorrespondents")
    expect(unknown.isError).toBe(true)
    expect(textOf(unknown)).toContain("crm_search")
  })

  it("replaces one Details section of an interview", async () => {
    const opportunity = await prisma.opportunity.create({ data: { title: "Plateforme data" } })
    const interview = await prisma.interview.create({
      data: {
        opportunityId: opportunity.id,
        side: "CLIENT_FINAL",
        type: "TECHNIQUE",
        scheduledAt: INTERVIEW_AT.first,
        details: interviewDetailsTemplate("TECHNIQUE"),
      },
    })

    const result = await call("crm_update", {
      entity: "interview",
      id: interview.id,
      detailsSection: { heading: "Exercice technique", content: "Kata de revue de code" },
    })

    expect(result.isError).toBeFalsy()
    expect(
      (await prisma.interview.findUniqueOrThrow({ where: { id: interview.id } })).details,
    ).toContain("# 💻 Exercice technique\n\nKata de revue de code\n\n# 🗒️ Déroulé")
  })
})

describe("interviews in crm_search, crm_query and crm_fetch", () => {
  it("titles interviews Entretien N · Technique in search and fetch", async () => {
    const { opportunity, first, second } = await seedTechnicalInterviews()

    const search = await call("crm_search", {
      query: "plateforme",
      entities: ["opportunity", "interview"],
    })
    const fetched = await call("crm_fetch", { entity: "interview", id: second.id })

    const { results } = searchBodySchema.parse(jsonOf(search))
    expect(results).toHaveLength(3)
    expect(results).toEqual(
      expect.arrayContaining([
        { entity: "opportunity", id: opportunity.id, label: "Plateforme data", hint: "PROPOSEE" },
        {
          entity: "interview",
          id: first.id,
          label: "Entretien 1 · Technique",
          hint: "Plateforme data · 2026-11-20T11:00:00.000+01:00",
        },
        {
          entity: "interview",
          id: second.id,
          label: "Entretien 2 · Technique",
          hint: "Plateforme data · 2026-11-25T11:00:00.000+01:00",
        },
      ]),
    )
    expect(jsonOf(fetched)).toMatchObject({
      id: second.id,
      title: "Entretien 2 · Technique",
      opportunity: { id: opportunity.id, title: "Plateforme data" },
    })
  })

  it("lists the interviews of an opportunity with their titles and total", async () => {
    const { opportunity } = await seedTechnicalInterviews()

    const result = await call("crm_query", {
      entity: "interview",
      filters: { opportunityId: opportunity.id },
      sort: "createdAt",
    })

    expect(jsonOf(result)).toMatchObject({
      total: 2,
      rows: [
        { title: "Entretien 1 · Technique", type: "TECHNIQUE", status: "PLANIFIE" },
        { title: "Entretien 2 · Technique", type: "TECHNIQUE", status: "FAIT" },
      ],
    })
  })

  it("keeps the number of an interview when the query filters on it alone", async () => {
    const { second } = await seedTechnicalInterviews()

    const result = await call("crm_query", { entity: "interview", filters: { status: "FAIT" } })

    expect(jsonOf(result)).toMatchObject({
      total: 1,
      rows: [{ id: second.id, title: "Entretien 2 · Technique" }],
    })
  })

  it("filters interviews on a scheduledAt interval, bounds included", async () => {
    const { first, second } = await seedTechnicalInterviews()

    const result = await call("crm_query", {
      entity: "interview",
      filters: {
        opportunityId: first.opportunityId,
        scheduledAt: { from: "2026-11-25T11:00:00+01:00", to: "2026-11-25T10:00:00Z" },
      },
    })

    expect(jsonOf(result)).toMatchObject({ total: 1, rows: [{ id: second.id }] })
  })

  it("renders an opted-out correspondent as id only, keeps her on update and refuses her on create", async () => {
    const { opportunity, first } = await seedTechnicalInterviews()
    const correspondent = await seedPerson(
      { name: null, email: "john.roe@example.com", optedOutAt: OPTED_OUT_AT },
      { lead: false, contact: true },
    )
    await prisma.interview.update({
      where: { id: first.id },
      data: { correspondents: { connect: { id: correspondent.id } } },
    })

    const fetched = await call("crm_fetch", { entity: "interview", id: first.id })
    const kept = await call("crm_update", {
      entity: "interview",
      id: first.id,
      fields: { correspondentIds: [correspondent.id], notes: "Rappel" },
    })
    const created = await call(
      "crm_create",
      createInterviewArgs({
        opportunityId: opportunity.id,
        side: "CLIENT_FINAL",
        type: "TECHNIQUE",
        scheduledAt: "2026-12-01T10:00:00Z",
        correspondentIds: [correspondent.id],
      }),
    )

    expect(jsonOf(fetched)).toMatchObject({
      correspondents: [{ id: correspondent.id, name: null, optedOut: true }],
    })
    expect(textOf(fetched)).not.toContain("john.roe@example.com")
    expect(kept.isError).toBeFalsy()
    expect(created.isError).toBe(true)
    expect(textOf(created)).toContain("correspondentIds")
  })
})

const createActionArgs = (data: Record<string, unknown>) => ({
  entity: "prospecting-action",
  data,
})

const dayBodySchema = z.object({ occurredAt: z.string() })

describe("prospecting actions in crm_create", () => {
  it("creates a to-do action, refuses an opted-out lead with her date and a person without a lead role", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const opposed = await seedOptedOutLead({ email: "john.roe@example.com" })
    const contact = await seedPerson({ name: "Sami Bernard" }, { lead: false, contact: true })
    const data = { title: "Relance proposition", channel: "DM_LINKEDIN", occurredAt: "2026-11-23" }

    const created = await call("crm_create", createActionArgs({ ...data, personId: jane.id }))
    const refused = await call("crm_create", createActionArgs({ ...data, personId: opposed.id }))
    const withoutRole = await call(
      "crm_create",
      createActionArgs({ ...data, personId: contact.id }),
    )

    const stored = await prisma.prospectingAction.findFirstOrThrow()
    expect(jsonOf(created)).toEqual({ id: stored.id })
    expect(stored).toMatchObject({
      personId: jane.id,
      status: "A_FAIRE",
      occurredAt: MONDAY_MIDNIGHT_IN_PARIS,
      respondedAt: null,
    })
    expect(childLog.info).toHaveBeenCalledWith({
      event: "prospecting_action:created",
      id: stored.id,
    })
    expect(revalidatePath).toHaveBeenCalledWith("/admin/actions-prospection", "layout")
    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("2026-10-01")
    expect(withoutRole.isError).toBe(true)
    expect(textOf(withoutRole)).toContain("crm_search")
    expect(await prisma.prospectingAction.count()).toBe(1)
  })

  it("rejects a date with a time and a title over its limit", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const base = { personId: jane.id, channel: "DM_LINKEDIN", title: "Relance" }

    const withTime = await call(
      "crm_create",
      createActionArgs({ ...base, occurredAt: "2026-11-23T10:00:00Z" }),
    )
    const tooLong = await call(
      "crm_create",
      createActionArgs({ ...base, occurredAt: "2026-11-23", title: "x".repeat(121) }),
    )

    expect(withTime.isError).toBe(true)
    expect(textOf(withTime)).toContain("occurredAt")
    expect(tooLong.isError).toBe(true)
    expect(textOf(tooLong)).toContain("title")
    expect(await prisma.prospectingAction.count()).toBe(0)
  })
})

describe("prospecting actions in crm_update", () => {
  it("sets the dates with the status rules on a status-only patch to REPONDU", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const action = await seedAction(jane.id, { reply: null })
    const before = new Date()

    const result = await call("crm_update", {
      entity: "prospecting-action",
      id: action.id,
      fields: { status: "REPONDU" },
    })

    const stored = await storedAction(action.id)
    expect(jsonOf(result)).toEqual({ id: action.id })
    expect(stored.status).toBe("REPONDU")
    expect(stored.respondedAt?.getTime()).toBeGreaterThanOrEqual(before.getTime())
    expect(childLog.info).toHaveBeenCalledWith({
      event: "prospecting_action:updated",
      id: action.id,
    })
  })

  it("takes back the null respondedAt it reads from an action without reply", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const action = await seedAction(jane.id, { status: "FAIT", respondedAt: null })
    const { respondedAt } = z
      .object({ respondedAt: z.null() })
      .parse(jsonOf(await call("crm_fetch", { entity: "prospecting-action", id: action.id })))

    const result = await call("crm_update", {
      entity: "prospecting-action",
      id: action.id,
      fields: { respondedAt },
    })

    expect(result.isError).toBeFalsy()
    expect((await storedAction(action.id)).respondedAt).toBeNull()
  })

  it("keeps the reply when absent, clears it with null and writes a respondedAt day", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const action = await seedAction(jane.id, {
      status: "REPONDU",
      reply: "Merci",
      respondedAt: new Date("2026-11-24T09:00:00Z"),
    })

    await call("crm_update", {
      entity: "prospecting-action",
      id: action.id,
      fields: { message: "Relance envoyée" },
    })
    const kept = (await storedAction(action.id)).reply
    await call("crm_update", {
      entity: "prospecting-action",
      id: action.id,
      fields: { reply: null, respondedAt: "2026-11-25" },
    })

    expect(kept).toBe("Merci")
    expect(await storedAction(action.id)).toMatchObject({
      reply: null,
      respondedAt: new Date("2026-11-24T23:00:00Z"),
    })
  })

  it("refuses to rewrite the action of an opted-out lead and points to crm_search for an unknown id", async () => {
    const opposed = await seedOptedOutLead({ email: "john.roe@example.com" })
    const action = await seedAction(opposed.id, {})

    const refused = await call("crm_update", {
      entity: "prospecting-action",
      id: action.id,
      fields: { title: "Réécrit" },
    })
    const unknown = await call("crm_update", {
      entity: "prospecting-action",
      id: "missing-action",
      fields: { title: "x" },
    })

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("2026-10-01")
    expect(unknown.isError).toBe(true)
    expect(textOf(unknown)).toContain("crm_search")
    expect((await storedAction(action.id)).title).toBe("Relance proposition")
  })
})

describe("prospecting action statuses by channel", () => {
  it("rejects creating or updating a call with a replied status", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const heldCall = await seedAction(jane.id, { channel: "CALL", status: "FAIT" })

    const created = await call(
      "crm_create",
      createActionArgs({
        personId: jane.id,
        title: "Call de découverte",
        channel: "CALL",
        occurredAt: "2026-11-23",
        status: "REPONDU",
      }),
    )
    const updated = await call("crm_update", {
      entity: "prospecting-action",
      id: heldCall.id,
      fields: { status: "REPONDU" },
    })

    expect(created.isError).toBe(true)
    expect(textOf(created)).toContain("Statut impossible")
    expect(updated.isError).toBe(true)
    expect(textOf(updated)).toContain("Statut impossible")
    expect(await prisma.prospectingAction.count()).toBe(1)
    expect((await storedAction(heldCall.id)).status).toBe("FAIT")
  })
})

describe("prospecting actions in crm_search, crm_query and crm_fetch", () => {
  it("finds an action by title or lead name, hint lead · date · status", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const sami = await seedPerson({ name: "Sami Bernard" })
    const action = await seedAction(jane.id, { title: "Relance proposition", status: "FAIT" })
    await seedAction(sami.id, { title: "Candidature" })

    const byTitle = await call("crm_search", { query: "relance", entities: ["prospecting-action"] })
    const byLead = await call("crm_search", { query: "jane", entities: ["prospecting-action"] })

    const expected = {
      results: [
        {
          entity: "prospecting-action",
          id: action.id,
          label: "Relance proposition",
          hint: "Jane Doe · 2026-11-23 · FAIT",
        },
      ],
    }
    expect(jsonOf(byTitle)).toEqual(expected)
    expect(jsonOf(byLead)).toEqual(expected)
  })

  it("renders an opted-out lead as id only", async () => {
    const opposed = await seedOptedOutLead({ email: "john.roe@example.com" })
    const action = await seedAction(opposed.id, { title: "Message d'origine" })

    const fetched = await call("crm_fetch", { entity: "prospecting-action", id: action.id })
    const listed = await call("crm_query", { entity: "prospecting-action" })

    const lead = { id: opposed.id, name: null, optedOut: true }
    expect(jsonOf(fetched)).toMatchObject({ id: action.id, lead })
    expect(jsonOf(listed)).toMatchObject({ total: 1, rows: [{ id: action.id, lead }] })
    expect(textOf(fetched)).not.toContain("john.roe@example.com")
    expect(textOf(listed)).not.toContain("john.roe@example.com")
  })

  it("omits the message and the reply of an opted-out lead in fetch", async () => {
    const opposed = await seedOptedOutLead({ email: "john.roe@example.com" })
    const action = await seedAction(opposed.id, {
      status: "REPONDU",
      message: "Bonjour, écrivez-moi à john.roe@example.com",
      reply: "Appelez-moi au 06 00 00 00 00",
    })

    const fetched = await call("crm_fetch", { entity: "prospecting-action", id: action.id })

    expect(jsonOf(fetched)).not.toHaveProperty("message")
    expect(jsonOf(fetched)).not.toHaveProperty("reply")
    expect(textOf(fetched)).not.toContain("john.roe@example.com")
    expect(textOf(fetched)).not.toContain("06 00 00 00 00")
  })

  describe("title of an action of an opted-out lead", () => {
    const seedOpposedAction = async () => {
      const opposed = await seedOptedOutLead({ email: "john.roe@example.com" })
      return seedAction(opposed.id, { title: "Rappeler John Roe, john.roe@example.com" })
    }

    it("is not findable in crm_search", async () => {
      await seedOpposedAction()

      const result = await call("crm_search", {
        query: "john.roe",
        entities: ["prospecting-action"],
      })

      expect(jsonOf(result)).toEqual({ results: [] })
    })

    it("is omitted from crm_fetch", async () => {
      const action = await seedOpposedAction()

      const result = await call("crm_fetch", { entity: "prospecting-action", id: action.id })

      expect(jsonOf(result)).not.toHaveProperty("title")
      expect(textOf(result)).not.toContain("john.roe@example.com")
    })

    it("is omitted from crm_query", async () => {
      const action = await seedOpposedAction()

      const result = await call("crm_query", { entity: "prospecting-action" })

      expect(jsonOf(result)).toMatchObject({ total: 1, rows: [{ id: action.id }] })
      expect(textOf(result)).not.toContain("john.roe@example.com")
      expect(textOf(result)).not.toContain("Rappeler")
    })
  })

  it("keeps the message and the reply of a lead who did not opt out", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const action = await seedAction(jane.id, {
      status: "REPONDU",
      message: "Bonjour",
      reply: "Merci",
    })

    const fetched = await call("crm_fetch", { entity: "prospecting-action", id: action.id })

    expect(jsonOf(fetched)).toMatchObject({ message: "Bonjour", reply: "Merci" })
  })

  it("renders the day fields as Paris days in fetch and query, and the instants in Paris time", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const action = await seedAction(jane.id, {
      status: "REPONDU",
      respondedAt: new Date("2026-11-24T23:00:00Z"),
    })

    const fetched = await call("crm_fetch", { entity: "prospecting-action", id: action.id })
    const listed = await call("crm_query", { entity: "prospecting-action" })

    const days = { occurredAt: "2026-11-23", respondedAt: "2026-11-25" }
    expect(jsonOf(fetched)).toMatchObject({
      ...days,
      createdAt: ISO_INSTANT,
    })
    expect(jsonOf(listed)).toMatchObject({
      rows: [{ ...days, updatedAt: ISO_INSTANT }],
    })
  })

  it("writes back the day it reads without shifting the action", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const action = await seedAction(jane.id, {})
    const fetched = dayBodySchema.parse(
      jsonOf(await call("crm_fetch", { entity: "prospecting-action", id: action.id })),
    )

    const result = await call("crm_update", {
      entity: "prospecting-action",
      id: action.id,
      fields: { occurredAt: fetched.occurredAt },
    })

    const stored = await storedAction(action.id)
    expect(result.isError).toBeFalsy()
    expect(stored.occurredAt).toEqual(MONDAY_MIDNIGHT_IN_PARIS)
  })

  it("fetches an action with its lead", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const action = await seedAction(jane.id, { message: "Bonjour", status: "FAIT" })

    const result = await call("crm_fetch", { entity: "prospecting-action", id: action.id })

    expect(jsonOf(result)).toMatchObject({
      id: action.id,
      title: "Relance proposition",
      channel: "DM_LINKEDIN",
      status: "FAIT",
      message: "Bonjour",
      lead: { id: jane.id, name: "Jane Doe" },
    })
  })

  it("filters actions by status, channel and lead, and on an occurredAt interval including its last day", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const sami = await seedPerson({ name: "Sami Bernard" })
    const at = (iso: string) => new Date(iso)
    const early = await seedAction(jane.id, { title: "A", occurredAt: at("2026-11-19T10:00:00Z") })
    const lateSameDay = await seedAction(jane.id, {
      title: "B",
      status: "FAIT",
      channel: "EMAIL",
      occurredAt: at("2026-11-20T14:30:00Z"),
    })
    await seedAction(sami.id, { title: "C", occurredAt: at("2026-11-25T10:00:00Z") })

    const byFields = await call("crm_query", {
      entity: "prospecting-action",
      filters: { status: "FAIT", channel: "EMAIL", personId: jane.id },
    })
    const byInterval = await call("crm_query", {
      entity: "prospecting-action",
      filters: { occurredAt: { from: "2026-11-19", to: "2026-11-20" } },
      sort: "createdAt",
    })

    expect(jsonOf(byFields)).toMatchObject({ total: 1, rows: [{ id: lateSameDay.id }] })
    expect(jsonOf(byInterval)).toMatchObject({
      total: 2,
      rows: [{ id: early.id }, { id: lateSameDay.id }],
    })
  })
})

const createSignalArgs = (data: Record<string, unknown>) => ({ entity: "signal", data })

const signalDayBodySchema = z.object({ occurredOn: z.string() })

describe("signals in crm_create", () => {
  it("attaches a signal to a company or to a lead and invalidates both admin lists", async () => {
    const acme = await seedCompany()
    const jane = await seedPerson({ name: "Jane Doe" })
    const data = { occurredOn: "2026-09-14", content: "Recrute deux développeurs IA" }

    const onCompany = await call(
      "crm_create",
      createSignalArgs({ ...data, companyId: acme.id, type: "OFFRE_POSTE" }),
    )
    const onLead = await call(
      "crm_create",
      createSignalArgs({
        ...data,
        personId: jane.id,
        type: "POST",
        sourceUrl: "https://example.com/p",
      }),
    )

    const [byCompany, byLead] = await Promise.all([
      prisma.signal.findFirstOrThrow({ where: { companyId: acme.id } }),
      prisma.signal.findFirstOrThrow({ where: { personId: jane.id } }),
    ])
    expect(jsonOf(onCompany)).toEqual({ id: byCompany.id })
    expect(jsonOf(onLead)).toEqual({ id: byLead.id })
    expect(byCompany).toMatchObject({ occurredOn: SIGNAL_DAY, sourceUrl: null })
    expect(byLead.sourceUrl).toBe("https://example.com/p")
    expect(childLog.info).toHaveBeenCalledWith({ event: "signal:created", id: byCompany.id })
    expect(revalidatePath).toHaveBeenCalledWith("/admin/entreprises", "layout")
    expect(revalidatePath).toHaveBeenCalledWith("/admin/leads", "layout")
  })

  it("rejects both companyId and personId, or neither", async () => {
    const acme = await seedCompany()
    const jane = await seedPerson({ name: "Jane Doe" })
    const base = { occurredOn: "2026-09-14", content: "Signal", type: "OFFRE_POSTE" }

    const both = await call(
      "crm_create",
      createSignalArgs({ ...base, companyId: acme.id, personId: jane.id }),
    )
    const neither = await call("crm_create", createSignalArgs(base))

    expect(both.isError).toBe(true)
    expect(textOf(both)).toContain("exactly one of companyId or personId")
    expect(neither.isError).toBe(true)
    expect(textOf(neither)).toContain("exactly one of companyId or personId")
    expect(await prisma.signal.count()).toBe(0)
  })

  it("refuses a type that does not fit its target and names the types to use", async () => {
    const acme = await seedCompany()
    const jane = await seedPerson({ name: "Jane Doe" })
    const base = { occurredOn: "2026-09-14", content: "Signal" }

    const onCompany = await call(
      "crm_create",
      createSignalArgs({ ...base, companyId: acme.id, type: "POST" }),
    )
    const onLead = await call(
      "crm_create",
      createSignalArgs({ ...base, personId: jane.id, type: "LEVEE" }),
    )

    expect(onCompany.isError).toBe(true)
    expect(textOf(onCompany)).toContain("OFFRE_POSTE")
    expect(onLead.isError).toBe(true)
    expect(textOf(onLead)).toContain("INTERACTION")
    expect(await prisma.signal.count()).toBe(0)
  })

  it("refuses an inbound or opted-out lead", async () => {
    const inbound = await prisma.person.create({
      data: { name: "Sami Bernard", lead: { create: { origin: "INBOUND" } } },
    })
    const opposed = await seedOptedOutLead({ email: "john.roe@example.com" })
    const base = { occurredOn: "2026-09-14", content: "Signal", type: "POST" }

    const onInbound = await call("crm_create", createSignalArgs({ ...base, personId: inbound.id }))
    const onOpposed = await call("crm_create", createSignalArgs({ ...base, personId: opposed.id }))

    expect(onInbound.isError).toBe(true)
    expect(textOf(onInbound)).toContain("OUTBOUND")
    expect(onOpposed.isError).toBe(true)
    expect(await prisma.signal.count()).toBe(0)
  })

  it("points to crm_search for a company that does not exist", async () => {
    const result = await call(
      "crm_create",
      createSignalArgs({
        companyId: "missing-company",
        occurredOn: "2026-09-14",
        content: "Signal",
        type: "OFFRE_POSTE",
      }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("crm_search")
  })

  it("rejects a content over 500 characters, a link over 2048 and a date with a time", async () => {
    const acme = await seedCompany()
    const base = { companyId: acme.id, type: "OFFRE_POSTE", occurredOn: "2026-09-14" }

    const tooLong = await call(
      "crm_create",
      createSignalArgs({ ...base, content: "a".repeat(501) }),
    )
    const badLink = await call(
      "crm_create",
      createSignalArgs({
        ...base,
        content: "Signal",
        sourceUrl: `https://example.com/${"a".repeat(2048)}`,
      }),
    )
    const withTime = await call(
      "crm_create",
      createSignalArgs({ ...base, content: "Signal", occurredOn: "2026-09-14T10:00:00Z" }),
    )

    expect(textOf(tooLong)).toContain("content")
    expect(textOf(badLink)).toContain("sourceUrl")
    expect(textOf(withTime)).toContain("occurredOn")
    expect(await prisma.signal.count()).toBe(0)
  })
})

describe("signals in crm_update", () => {
  it("changes the sent fields and clears the link with null", async () => {
    const acme = await seedCompany()
    const signal = await seedSignal({ companyId: acme.id }, { sourceUrl: "https://example.com/a" })

    const result = await call("crm_update", {
      entity: "signal",
      id: signal.id,
      fields: { content: "Recrute trois développeurs", sourceUrl: null, occurredOn: "2026-09-20" },
    })

    expect(jsonOf(result)).toEqual({ id: signal.id })
    expect(await storedSignal(signal.id)).toMatchObject({
      type: "OFFRE_POSTE",
      content: "Recrute trois développeurs",
      sourceUrl: null,
      occurredOn: new Date("2026-09-20T00:00:00.000Z"),
    })
    expect(childLog.info).toHaveBeenCalledWith({ event: "signal:updated", id: signal.id })
  })

  it("refuses to move a signal to another owner and a type that does not fit its owner", async () => {
    const acme = await seedCompany()
    const jane = await seedPerson({ name: "Jane Doe" })
    const signal = await seedSignal({ companyId: acme.id })

    const moved = await call("crm_update", {
      entity: "signal",
      id: signal.id,
      fields: { personId: jane.id },
    })
    const retyped = await call("crm_update", {
      entity: "signal",
      id: signal.id,
      fields: { type: "POST" },
    })

    expect(moved.isError).toBe(true)
    expect(retyped.isError).toBe(true)
    expect(textOf(retyped)).toContain("OFFRE_POSTE")
    expect(await storedSignal(signal.id)).toMatchObject({
      companyId: acme.id,
      personId: null,
      type: "OFFRE_POSTE",
    })
  })
})

describe("signals in crm_search, crm_query and crm_fetch", () => {
  it("finds a signal by its content, label the type label, hint target · date", async () => {
    const acme = await seedCompany({ name: "Acme" })
    const jane = await seedPerson({ name: "Jane Doe" })
    const onCompany = await seedSignal({ companyId: acme.id })
    const onLead = await seedSignal(
      { personId: jane.id },
      { content: "Post sur l'IA générative", occurredOn: new Date("2026-09-20T00:00:00.000Z") },
    )

    const byContent = await call("crm_search", { query: "développeurs", entities: ["signal"] })
    const byLeadContent = await call("crm_search", { query: "generative", entities: ["signal"] })

    expect(jsonOf(byContent)).toEqual({
      results: [
        { entity: "signal", id: onCompany.id, label: "Offre de poste", hint: "Acme · 2026-09-14" },
      ],
    })
    expect(jsonOf(byLeadContent)).toEqual({
      results: [
        { entity: "signal", id: onLead.id, label: "Post engageant", hint: "Jane Doe · 2026-09-20" },
      ],
    })
  })

  it("fetches a signal with its company or its lead, the day as YYYY-MM-DD", async () => {
    const acme = await seedCompany({ name: "Acme" })
    const jane = await seedPerson({ name: "Jane Doe" })
    const onCompany = await seedSignal({ companyId: acme.id })
    const onLead = await seedSignal({ personId: jane.id })

    const fetchedCompany = await call("crm_fetch", { entity: "signal", id: onCompany.id })
    const fetchedLead = await call("crm_fetch", { entity: "signal", id: onLead.id })

    expect(jsonOf(fetchedCompany)).toMatchObject({
      id: onCompany.id,
      type: "OFFRE_POSTE",
      occurredOn: "2026-09-14",
      company: { id: acme.id, name: "Acme" },
      lead: null,
    })
    expect(jsonOf(fetchedLead)).toMatchObject({
      occurredOn: "2026-09-14",
      company: null,
      lead: { id: jane.id, name: "Jane Doe" },
    })
  })

  it("returns the freshness of each company signal in crm_fetch", async () => {
    const acme = await seedCompany({ name: "Acme" })
    await seedSignal(
      { companyId: acme.id },
      { type: "LEVEE", occurredOn: monthsAgo(8), content: "Levée de fonds" },
    )

    const fetched = await call("crm_fetch", { entity: "company", id: acme.id })

    expect(jsonOf(fetched)).toMatchObject({
      signals: [{ type: "LEVEE", freshness: "A_CONFIRMER" }],
    })
  })

  it("returns the freshness of signal rows in crm_query, null for a type without a rule", async () => {
    const acme = await seedCompany({ name: "Acme" })
    const jane = await seedPerson({ name: "Jane Doe" })
    await seedSignal({ companyId: acme.id }, { occurredOn: monthsAgo(7) })
    await seedSignal({ personId: jane.id }, { occurredOn: monthsAgo(1) })

    const result = await call("crm_query", { entity: "signal", sort: "createdAt" })

    expect(jsonOf(result)).toMatchObject({
      rows: [
        { type: "OFFRE_POSTE", freshness: "PERIME" },
        { type: "POST", freshness: null },
      ],
    })
  })

  it("returns the freshness of a lead signal in crm_fetch", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    await seedSignal({ personId: jane.id }, { type: "POST" })
    const acme = await seedCompany({ name: "Acme" })
    const onCompany = await seedSignal({ companyId: acme.id }, { occurredOn: monthsAgo(1) })

    const fetchedLead = await call("crm_fetch", { entity: "lead", id: jane.id })
    const fetchedSignal = await call("crm_fetch", { entity: "signal", id: onCompany.id })

    expect(jsonOf(fetchedLead)).toMatchObject({ signals: [{ type: "POST", freshness: null }] })
    expect(jsonOf(fetchedSignal)).toMatchObject({ freshness: "RECENT" })
  })

  it("writes back the day it reads without shifting the signal", async () => {
    const acme = await seedCompany()
    const signal = await seedSignal({ companyId: acme.id })
    const fetched = signalDayBodySchema.parse(
      jsonOf(await call("crm_fetch", { entity: "signal", id: signal.id })),
    )

    const result = await call("crm_update", {
      entity: "signal",
      id: signal.id,
      fields: { occurredOn: fetched.occurredOn },
    })

    expect(result.isError).toBeFalsy()
    expect((await storedSignal(signal.id)).occurredOn).toEqual(SIGNAL_DAY)
  })

  it("lists signals with their day, filters by owner, type and an interval including its bounds", async () => {
    const acme = await seedCompany({ name: "Acme" })
    const jane = await seedPerson({ name: "Jane Doe" })
    const day = (value: string) => new Date(`${value}T00:00:00.000Z`)
    const first = await seedSignal({ companyId: acme.id }, { occurredOn: day("2026-09-10") })
    const second = await seedSignal(
      { companyId: acme.id },
      { type: "LEVEE", occurredOn: day("2026-09-12") },
    )
    await seedSignal({ personId: jane.id }, { occurredOn: day("2026-09-20") })

    const byCompany = await call("crm_query", {
      entity: "signal",
      filters: { companyId: acme.id, type: "LEVEE" },
    })
    const byLead = await call("crm_query", { entity: "signal", filters: { personId: jane.id } })
    const byInterval = await call("crm_query", {
      entity: "signal",
      filters: { occurredOn: { from: "2026-09-10", to: "2026-09-12" } },
    })

    expect(jsonOf(byCompany)).toMatchObject({
      total: 1,
      rows: [{ id: second.id, occurredOn: "2026-09-12", company: { id: acme.id, name: "Acme" } }],
    })
    expect(jsonOf(byLead)).toMatchObject({
      total: 1,
      rows: [{ company: null, lead: { id: jane.id, name: "Jane Doe" } }],
    })
    expect(jsonOf(byInterval)).toMatchObject({
      total: 2,
      rows: [{ id: first.id }, { id: second.id }],
    })
  })
})

const createReviewArgs = (data: Record<string, unknown>) => ({ entity: "weekly-review", data })

const reviewDayBodySchema = z.object({ closingFriday: z.string() })

describe("weekly reviews in crm_create", () => {
  it("computes the counters the admin prefill would compute and refuses a second review of the week", async () => {
    await seedClosedWeek()
    const prefill = await computeWeekCounters(CLOSED_WEEK_FRIDAY)

    const created = await call(
      "crm_create",
      createReviewArgs({ closingFriday: CLOSED_WEEK_FRIDAY }),
    )
    const again = await call("crm_create", createReviewArgs({ closingFriday: CLOSED_WEEK_FRIDAY }))

    const stored = await prisma.weeklyReview.findFirstOrThrow()
    expect(jsonOf(created)).toEqual({ id: stored.id })
    expect(prefill).toEqual({ ok: true, counts: CLOSED_WEEK_COUNTS })
    expect(stored).toMatchObject({ closingFriday: REVIEW_DAY, ...CLOSED_WEEK_COUNTS })
    expect(childLog.info).toHaveBeenCalledWith({ event: "weekly_review:created", id: stored.id })
    expect(revalidatePath).toHaveBeenCalledWith("/admin/revues-hebdo", "layout")
    expect(again.isError).toBe(true)
    expect(textOf(again)).toContain("closingFriday")
    expect(await prisma.weeklyReview.count()).toBe(1)
  })

  it("keeps the counters it receives and computes the missing ones", async () => {
    await seedClosedWeek()

    await call(
      "crm_create",
      createReviewArgs({ closingFriday: CLOSED_WEEK_FRIDAY, connectionsSent: 9, activeLeads: 0 }),
    )

    expect(await prisma.weeklyReview.findFirstOrThrow()).toMatchObject({
      ...CLOSED_WEEK_COUNTS,
      connectionsSent: 9,
      activeLeads: 0,
    })
  })

  it("accepts the qualitative fields and their enums", async () => {
    const result = await call(
      "crm_create",
      createReviewArgs({
        closingFriday: CLOSED_WEEK_FRIDAY,
        status: "MOYENNE",
        motivation: "BASSE",
        wins: "Deux réponses",
        blockers: "Peu de leads",
        nextWeekPlan: "Relancer Acme",
        notes: "RAS",
      }),
    )

    expect(result.isError).toBeFalsy()
    expect(await prisma.weeklyReview.findFirstOrThrow()).toMatchObject({
      status: "MOYENNE",
      motivation: "BASSE",
      wins: "Deux réponses",
      blockers: "Peu de leads",
      nextWeekPlan: "Relancer Acme",
      notes: "RAS",
    })
  })

  it("rejects a closingFriday that is not a Friday or carries a time", async () => {
    const monday = await call("crm_create", createReviewArgs({ closingFriday: "2026-10-26" }))
    const withTime = await call(
      "crm_create",
      createReviewArgs({ closingFriday: "2026-10-30T10:00:00Z" }),
    )

    expect(monday.isError).toBe(true)
    expect(textOf(monday)).toContain("Friday")
    expect(withTime.isError).toBe(true)
    expect(textOf(withTime)).toContain("closingFriday")
    expect(await prisma.weeklyReview.count()).toBe(0)
  })

  it("rejects a counter out of 0 to 999, an unknown status and notes over 200 characters", async () => {
    const base = { closingFriday: CLOSED_WEEK_FRIDAY }

    const negative = await call("crm_create", createReviewArgs({ ...base, messagesSent: -1 }))
    const tooHigh = await call("crm_create", createReviewArgs({ ...base, messagesSent: 1000 }))
    const badStatus = await call("crm_create", createReviewArgs({ ...base, status: "EXCELLENTE" }))
    const longNotes = await call(
      "crm_create",
      createReviewArgs({ ...base, notes: "a".repeat(201) }),
    )

    expect(textOf(negative)).toContain("messagesSent")
    expect(textOf(tooHigh)).toContain("messagesSent")
    expect(textOf(badStatus)).toContain("status")
    expect(textOf(longNotes)).toContain("notes")
    expect(await prisma.weeklyReview.count()).toBe(0)
  })
})

describe("weekly reviews in crm_update", () => {
  it("changes the sent fields, leaves the counters unchanged and clears a field with null", async () => {
    await seedClosedWeek()
    const review = await seedReview({ wins: "Ancien", notes: "Note" })

    const result = await call("crm_update", {
      entity: "weekly-review",
      id: review.id,
      fields: { wins: null, status: "BONNE" },
    })

    expect(jsonOf(result)).toEqual({ id: review.id })
    expect(await storedReview(review.id)).toMatchObject({
      connectionsSent: 5,
      activeLeads: 7,
      wins: null,
      notes: "Note",
      status: "BONNE",
    })
    expect(childLog.info).toHaveBeenCalledWith({ event: "weekly_review:updated", id: review.id })
  })

  it("refuses to move a review onto a Friday already reviewed", async () => {
    await seedReview()
    const other = await seedReview({ closingFriday: new Date("2026-10-23T00:00:00.000Z") })

    const result = await call("crm_update", {
      entity: "weekly-review",
      id: other.id,
      fields: { closingFriday: CLOSED_WEEK_FRIDAY },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("closingFriday")
    expect((await storedReview(other.id)).closingFriday).toEqual(
      new Date("2026-10-23T00:00:00.000Z"),
    )
  })
})

describe("weekly reviews in crm_search, crm_query and crm_fetch", () => {
  it("finds a review by its week label or its date, label the week, hint the Friday", async () => {
    const review = await seedReview()

    const byWeek = await call("crm_search", { query: "S44", entities: ["weekly-review"] })
    const byDate = await call("crm_search", { query: "2026-10-30", entities: ["weekly-review"] })

    const hit = { entity: "weekly-review", id: review.id, label: "S44 · 2026", hint: "2026-10-30" }
    expect(jsonOf(byWeek)).toEqual({ results: [hit] })
    expect(jsonOf(byDate)).toEqual({ results: [hit] })
  })

  it("fetches a review with its Friday as YYYY-MM-DD and writes the day back without shifting it", async () => {
    const review = await seedReview({ wins: "Deux réponses" })

    const fetched = await call("crm_fetch", { entity: "weekly-review", id: review.id })
    const day = reviewDayBodySchema.parse(jsonOf(fetched)).closingFriday
    const result = await call("crm_update", {
      entity: "weekly-review",
      id: review.id,
      fields: { closingFriday: day },
    })

    expect(jsonOf(fetched)).toMatchObject({
      id: review.id,
      closingFriday: "2026-10-30",
      connectionsSent: 5,
      activeLeads: 7,
      wins: "Deux réponses",
    })
    expect(result.isError).toBeFalsy()
    expect((await storedReview(review.id)).closingFriday).toEqual(REVIEW_DAY)
  })

  it("lists the latest week first, filters by an interval including its bounds", async () => {
    const day = (value: string) => new Date(`${value}T00:00:00.000Z`)
    const first = await seedReview({ closingFriday: day("2026-10-16") })
    const second = await seedReview({ closingFriday: day("2026-10-23") })
    const third = await seedReview({ closingFriday: day("2026-10-30") })

    const byDefault = await call("crm_query", { entity: "weekly-review" })
    const ascending = await call("crm_query", { entity: "weekly-review", order: "asc" })
    const byInterval = await call("crm_query", {
      entity: "weekly-review",
      filters: { closingFriday: { from: "2026-10-16", to: "2026-10-23" } },
    })

    expect(jsonOf(byDefault)).toMatchObject({
      total: 3,
      rows: [
        { id: third.id, closingFriday: "2026-10-30" },
        { id: second.id, closingFriday: "2026-10-23" },
        { id: first.id, closingFriday: "2026-10-16" },
      ],
    })
    expect(jsonOf(ascending)).toMatchObject({
      rows: [{ id: first.id }, { id: second.id }, { id: third.id }],
    })
    expect(jsonOf(byInterval)).toMatchObject({
      total: 2,
      rows: [{ id: second.id }, { id: first.id }],
    })
  })
})

const createCandidateArgs = (data: Record<string, unknown> = {}) => ({
  entity: "sourcing-candidate",
  data: {
    companyName: "Acme",
    title: "Mission freelance : agents IA",
    family: "OFFRE_MISSION",
    signalType: "OFFRE_POSTE",
    occurredOn: dateColumnIsoDay(monthsAgo(1)),
    relevance: "HAUTE",
    contactName: "Jane Doe",
    contactJobTitle: "CTO",
    matchReason: "Offre directe",
    sourceUrl: "https://jobs.example.com/offres/123",
    ...data,
  },
})

describe("sourcing candidates", () => {
  it("creates a candidate that crm_query lists with its freshness", async () => {
    const created = await call("crm_create", createCandidateArgs())

    const listed = await call("crm_query", {
      entity: "sourcing-candidate",
      filters: { status: "A_TRIER" },
    })

    const stored = await prisma.sourcingCandidate.findFirstOrThrow()
    expect(jsonOf(created)).toEqual({ id: stored.id })
    expect(jsonOf(listed)).toMatchObject({
      total: 1,
      rows: [{ id: stored.id, companyName: "Acme", freshness: "RECENT" }],
    })
    expect(revalidatePath).toHaveBeenCalledWith("/admin/leads", "layout")
    expect(childLog.info).toHaveBeenCalledWith({
      event: "sourcing_candidate:created",
      id: stored.id,
    })
  })

  it("ages the freshness with the day of the signal and leaves it empty for a type without a rule", async () => {
    const fourMonthsAgo = dateColumnIsoDay(monthsAgo(4))
    const aging = await call("crm_create", createCandidateArgs({ occurredOn: fourMonthsAgo }))
    const pivot = await call(
      "crm_create",
      createCandidateArgs({
        signalType: "PIVOT",
        occurredOn: fourMonthsAgo,
        sourceUrl: "https://news.example.com/pivot",
      }),
    )

    const fetchedAging = await call("crm_fetch", {
      entity: "sourcing-candidate",
      id: idBodySchema.parse(jsonOf(aging)).id,
    })
    const fetchedPivot = await call("crm_fetch", {
      entity: "sourcing-candidate",
      id: idBodySchema.parse(jsonOf(pivot)).id,
    })

    expect(jsonOf(fetchedAging)).toMatchObject({ freshness: "A_CONFIRMER" })
    expect(jsonOf(fetchedPivot)).toMatchObject({ freshness: null })
  })

  it("refuses a source already recorded and tells its status", async () => {
    await seedSourcingCandidate({ status: "ECARTE" })

    const result = await call("crm_create", createCandidateArgs({ companyName: "Globex" }))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("ECARTE")
    expect(await prisma.sourcingCandidate.count()).toBe(1)
  })

  it("refuses a source that only differs by its surrounding spaces", async () => {
    await seedSourcingCandidate()

    const result = await call(
      "crm_create",
      createCandidateArgs({ sourceUrl: "  https://jobs.example.com/offres/123  " }),
    )

    expect(result.isError).toBe(true)
    expect(await prisma.sourcingCandidate.count()).toBe(1)
  })

  it.each([
    { family: "SIGNAL_ENTREPRISE" },
    { relevance: "FAIBLE" },
    { zone: "PARIS" },
    { signalType: "LEVEE" },
  ] as const)("lists only the candidates that match the filter %j", async (filter) => {
    await seedSourcingCandidate()
    const match = await seedSourcingCandidate({
      ...filter,
      sourceUrl: "https://news.example.com/match",
    })

    const listed = await call("crm_query", { entity: "sourcing-candidate", filters: filter })

    expect(jsonOf(listed)).toMatchObject({ total: 1, rows: [{ id: match.id }] })
  })

  it("triages a candidate once and clears its contact", async () => {
    const candidate = await seedSourcingCandidate()
    const triage = { entity: "sourcing-candidate", id: candidate.id, fields: { status: "ECARTE" } }

    const first = await call("crm_update", triage)
    const second = await call("crm_update", triage)

    expect(first.isError).toBeFalsy()
    expect(await storedCandidate(candidate.id)).toMatchObject({
      status: "ECARTE",
      contactName: null,
      contactJobTitle: null,
    })
    expect(second.isError).toBe(true)
  })

  it.each([
    [
      "a candidate whose signal is already outdated",
      { occurredOn: dateColumnIsoDay(monthsAgo(7)) },
      "PERIME",
    ],
    ["a lead signal type", { signalType: "POST" }, "OFFRE_POSTE"],
  ] as const)("refuses %s", async (_label, override, term) => {
    const result = await call("crm_create", createCandidateArgs(override))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(term)
    expect(await prisma.sourcingCandidate.count()).toBe(0)
  })

  it("refuses any other field than status in crm_update", async () => {
    const candidate = await seedSourcingCandidate()

    const result = await call("crm_update", {
      entity: "sourcing-candidate",
      id: candidate.id,
      fields: { relevance: "FAIBLE" },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("relevance")
    expect((await storedCandidate(candidate.id)).relevance).toBe("HAUTE")
  })

  it("leaves keeping a candidate to the owner, whose click also adds the lead", async () => {
    const candidate = await seedSourcingCandidate()

    const result = await call("crm_update", {
      entity: "sourcing-candidate",
      id: candidate.id,
      fields: { status: "GARDE" },
    })

    expect(result.isError).toBe(true)
    expect(await storedCandidate(candidate.id)).toMatchObject({
      status: "A_TRIER",
      contactName: "Jane Doe",
    })
  })

  it("refuses a status back to A_TRIER", async () => {
    const candidate = await seedSourcingCandidate({ status: "GARDE" })

    const result = await call("crm_update", {
      entity: "sourcing-candidate",
      id: candidate.id,
      fields: { status: "A_TRIER" },
    })

    expect(result.isError).toBe(true)
    expect((await storedCandidate(candidate.id)).status).toBe("GARDE")
  })

  it("finds a candidate by its company or its title, with title and status as hint", async () => {
    const candidate = await seedSourcingCandidate()

    const byTitle = await call("crm_search", {
      query: "agents ia",
      entities: ["sourcing-candidate"],
    })
    const byCompany = await call("crm_search", { query: "acme", entities: ["sourcing-candidate"] })

    const hit = {
      entity: "sourcing-candidate",
      id: candidate.id,
      label: "Acme",
      hint: "Mission freelance : agents IA · A_TRIER",
    }
    expect(jsonOf(byTitle)).toEqual({ results: [hit] })
    expect(jsonOf(byCompany)).toEqual({ results: [hit] })
  })

  it("lists the latest spotted candidate first by default", async () => {
    const first = await seedSourcingCandidate({
      sourceUrl: "https://jobs.example.com/offres/1",
      createdAt: monthsAgo(2),
    })
    const second = await seedSourcingCandidate({
      sourceUrl: "https://jobs.example.com/offres/2",
      createdAt: monthsAgo(1),
    })

    const byDefault = await call("crm_query", { entity: "sourcing-candidate" })
    const ascending = await call("crm_query", { entity: "sourcing-candidate", order: "asc" })

    expect(jsonOf(byDefault)).toMatchObject({ rows: [{ id: second.id }, { id: first.id }] })
    expect(jsonOf(ascending)).toMatchObject({ rows: [{ id: first.id }, { id: second.id }] })
  })

  it("never lists an expired candidate", async () => {
    await seedSourcingCandidate({ createdAt: monthsAgo(19) })

    const listed = await call("crm_query", { entity: "sourcing-candidate" })

    expect(jsonOf(listed)).toMatchObject({ total: 0, rows: [] })
  })
})

describe("unknown id in crm_update", () => {
  it.each([
    { entity: "company", id: "missing-id", fields: { name: "Renamed" } },
    { entity: "lead", id: "missing-id", fields: { notes: "x" } },
    { entity: "signal", id: "missing-signal", fields: { content: "x" } },
    { entity: "weekly-review", id: "missing-review", fields: { wins: "x" } },
    { entity: "sourcing-candidate", id: "missing-candidate", fields: { status: "ECARTE" } },
  ])("points to crm_search for an unknown $entity id", async (args) => {
    const result = await call("crm_update", args)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("crm_search")
  })
})

// Une entité sans Détails refuse `detailsSection` au lieu de l'ignorer en répondant un succès.
const WITHOUT_DETAILS = [
  {
    entity: "signal",
    seed: async () => (await seedSignal({ companyId: (await seedCompany()).id }, {})).id,
    read: storedSignal,
    fields: { content: "Recrute trois développeurs" },
  },
  {
    entity: "prospecting-action",
    seed: async () => (await seedAction((await seedPerson({ name: "Jane Doe" })).id, {})).id,
    read: storedAction,
    fields: { title: "Relance envoyée" },
  },
  {
    entity: "weekly-review",
    seed: async () => (await seedReview()).id,
    read: storedReview,
    fields: { wins: "Trois réponses" },
  },
  {
    entity: "sourcing-candidate",
    seed: async () => (await seedSourcingCandidate()).id,
    read: storedCandidate,
    fields: { status: "ECARTE" },
  },
] as const

describe("detailsSection in crm_update of entities without Details", () => {
  it.each(WITHOUT_DETAILS)(
    "rejects detailsSection alone on a $entity without touching it",
    async ({ entity, seed, read }) => {
      const id = await seed()
      const before = await read(id)

      const result = await call("crm_update", {
        entity,
        id,
        detailsSection: { heading: "Chiffres clés", content: "x" },
      })

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("detailsSection")
      expect((await read(id)).updatedAt).toEqual(before.updatedAt)
    },
  )

  it.each(WITHOUT_DETAILS)(
    "rejects fields sent with detailsSection on a $entity and writes neither",
    async ({ entity, seed, read, fields }) => {
      const id = await seed()
      const before = await read(id)

      const result = await call("crm_update", {
        entity,
        id,
        fields,
        detailsSection: { heading: "Chiffres clés", content: "x" },
      })

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("detailsSection")
      expect(await read(id)).toEqual(before)
    },
  )
})

describe("crm_delete", () => {
  const NOW = new Date("2026-12-12T10:00:00Z")

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const shifted = (from: Date, { years = 0, days = 0 }: { years?: number; days?: number }) => {
    const date = new Date(from)
    date.setUTCFullYear(date.getUTCFullYear() + years)
    date.setUTCDate(date.getUTCDate() + days)
    return date
  }

  // Un lead dont le dernier contact (une réponse) est daté de `contactedAt` : sa conservation finit trois ans plus tard.
  const seedTracedLead = ({
    status = "PERDU",
    createdAt,
    contactedAt,
    name = "Jane Doe",
  }: {
    status?: "NOUVEAU" | "PERDU"
    createdAt: Date
    contactedAt: Date
    name?: string
  }) =>
    seedLeadAt(
      { status, createdAt },
      {
        name,
        prospectingActions: {
          create: {
            title: "Relance proposition",
            channel: "DM_LINKEDIN",
            status: "REPONDU",
            occurredAt: contactedAt,
            respondedAt: contactedAt,
          },
        },
      },
    )

  const expiredLead = (name = "Jane Doe", status: "NOUVEAU" | "PERDU" = "PERDU") =>
    seedTracedLead({
      name,
      status,
      createdAt: shifted(NOW, { years: -5 }),
      contactedAt: shifted(NOW, { years: -4 }),
    })

  it("opens crm_delete to the ten entities, without the sourcing candidate", async () => {
    const { tools } = await client().listTools()

    const { entity } = z
      .object({ properties: z.object({ entity: z.object({ enum: z.array(z.string()) }) }) })
      .parse(tools.find(({ name }) => name === "crm_delete")?.inputSchema).properties

    expect(entity.enum).toEqual([
      "company",
      "lead",
      "contact",
      "opportunity",
      "engagement-journal",
      "engagement-note",
      "interview",
      "prospecting-action",
      "signal",
      "weekly-review",
    ])
  })

  describe("lead", () => {
    it("refuses a lost lead during its retention and gives the end day", async () => {
      const lead = await seedTracedLead({
        createdAt: shifted(NOW, { years: -2 }),
        contactedAt: shifted(NOW, { years: -1 }),
      })

      const result = await call("crm_delete", deleteArgs("lead", lead.id, "Jane Doe"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain(zonedIsoDay(shifted(NOW, { years: 2 })))
      expect(await prisma.lead.count({ where: { personId: lead.id } })).toBe(1)
    })

    it.each([
      ["a HORS_ICP status", "HORS_ICP", (id: string) => seedLeadAt({ status: "HORS_ICP" }, { id })],
      [
        "a prospecting action",
        "1 prospecting action",
        async (id: string) => {
          await seedPerson({ id, name: "Jane Doe" })
          await seedAction(id)
        },
      ],
      [
        "an interview",
        "correspondent of 1 interview",
        async (id: string) => {
          await seedPerson({ id, name: "Jane Doe" })
          const opportunityId = await seedOpportunity()
          await seedInterview(opportunityId, "CLIENT_FINAL", {
            correspondents: { connect: [{ id }] },
          })
        },
      ],
      [
        "an opportunity it brought",
        "it brought 1 opportunity",
        async (id: string) => {
          await seedPerson({ id, name: "Jane Doe" })
          await seedOpportunity({ referrerId: id })
        },
      ],
    ])(
      "refuses a lead in retention for %s and gives no way to detach it",
      async (_cause, mention, seed) => {
        const id = crypto.randomUUID()
        await seed(id)

        const result = await call("crm_delete", deleteArgs("lead", id, "Jane Doe"))

        expect(result.isError).toBe(true)
        expect(textOf(result)).toContain(mention)
        expect(textOf(result)).not.toMatch(/crm_delete|crm_update/)
        expect(await prisma.lead.count({ where: { personId: id } })).toBe(1)
      },
    )

    it("lists an expired lead by its status, then purges it with its person, signals and actions", async () => {
      const expired = await expiredLead()
      await expiredLead("John Roe", "NOUVEAU")
      await seedPerson({ name: "Fresh Lead" })
      const signal = await seedSignal({ personId: expired.id })

      const listed = await call("crm_query", {
        entity: "lead",
        filters: { retentionOver: true, status: "PERDU" },
      })
      const result = await call("crm_delete", deleteArgs("lead", expired.id, "Jane Doe"))

      expect(jsonOf(listed)).toMatchObject({ total: 1, rows: [{ id: expired.id }] })
      const body = deletedSchema.parse(jsonOf(result))
      expect(body.deleted).toEqual({ entity: "lead", id: expired.id, label: "Jane Doe" })
      expect(body.cascade).toEqual(
        expect.arrayContaining([
          { entity: "person", ids: [expired.id] },
          { entity: "signal", ids: [signal.id] },
          { entity: "prospecting-action", ids: [expect.any(String)] },
        ]),
      )
      expect(await prisma.person.count({ where: { id: expired.id } })).toBe(0)
      expect(revalidatePath).toHaveBeenCalledWith("/admin/leads", "layout")
    })

    it("deletes a lead once its retention ends, without listing again", async () => {
      const lead = await seedTracedLead({
        createdAt: shifted(NOW, { years: -4 }),
        contactedAt: shifted(NOW, { years: -3, days: 10 }),
      })

      const before = await call("crm_delete", deleteArgs("lead", lead.id, "Jane Doe"))
      vi.setSystemTime(shifted(NOW, { days: 11 }))
      const after = await call("crm_delete", deleteArgs("lead", lead.id, "Jane Doe"))

      expect(before.isError).toBe(true)
      expect(after.isError).not.toBe(true)
    })

    it("counts the expired leads of the status before paginating", async () => {
      await expiredLead("Anna Doe")
      await expiredLead("Bob Doe")
      await expiredLead("Cleo Doe", "NOUVEAU")

      const result = await call("crm_query", {
        entity: "lead",
        filters: { status: "PERDU", retentionOver: true },
        limit: 1,
      })

      expect(jsonOf(result)).toMatchObject({ total: 2, rows: [expect.anything()] })
    })

    it("refuses a person who opted out a year ago with the end of the three years", async () => {
      const person = await seedPerson({
        name: null,
        email: "john.roe@example.com",
        optedOutAt: shifted(NOW, { years: -1 }),
      })

      const result = await call("crm_delete", deleteArgs("lead", person.id, OPTED_OUT_HIT_LABEL))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain(zonedIsoDay(shifted(NOW, { years: 2 })))
      expect(await prisma.person.count({ where: { id: person.id } })).toBe(1)
    })

    it("deletes a person who opted out three years and a day ago under the generic label", async () => {
      const person = await seedPerson({
        name: null,
        email: "john.roe@example.com",
        optedOutAt: shifted(NOW, { years: -3, days: -1 }),
      })

      const result = await call("crm_delete", deleteArgs("lead", person.id, OPTED_OUT_HIT_LABEL))

      expect(deletedSchema.parse(jsonOf(result)).deleted.label).toBe(OPTED_OUT_HIT_LABEL)
      expect(await prisma.person.count({ where: { id: person.id } })).toBe(0)
    })

    it("deletes a new lead without trace and names its person in the cascade", async () => {
      const lead = await seedPerson({ name: "Jane Doe" })

      const result = await call("crm_delete", deleteArgs("lead", lead.id, "Jane Doe"))

      expect(deletedSchema.parse(jsonOf(result)).cascade).toEqual([
        { entity: "person", ids: [lead.id] },
      ])
    })

    it("refuses a wrong label and an unknown id", async () => {
      const lead = await seedPerson({ name: "Jane Doe" })

      const wrongLabel = await call("crm_delete", deleteArgs("lead", lead.id, "Jane"))
      const unknown = await call("crm_delete", deleteArgs("lead", "missing-id", "Jane Doe"))

      expect(wrongLabel.isError).toBe(true)
      expect(textOf(wrongLabel)).toContain("Jane Doe")
      expect(unknown.isError).toBe(true)
      expect(textOf(unknown)).toContain("crm_search")
      expect(await prisma.lead.count({ where: { personId: lead.id } })).toBe(1)
    })
  })

  describe("contact", () => {
    it.each([
      [
        "an interview",
        "interview",
        async (id: string) => {
          const opportunityId = await seedOpportunity()
          await seedInterview(opportunityId, "CLIENT_FINAL", {
            correspondents: { connect: [{ id }] },
          })
        },
      ],
      [
        "an opportunity it brought",
        "it brought 1 opportunity",
        async (id: string) => {
          await seedOpportunity({ referrerId: id })
        },
      ],
    ])("refuses a contact tied to %s and names the tool to use", async (_cause, mention, seed) => {
      const id = crypto.randomUUID()
      await seedPerson({ id, name: "Jane Doe" }, { lead: false, contact: true })
      await seed(id)

      const result = await call("crm_delete", deleteArgs("contact", id, "Jane Doe"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain(mention)
      expect(textOf(result)).toContain("crm_update")
      expect(await prisma.contact.count({ where: { personId: id } })).toBe(1)
    })

    it("deletes a free contact with its person", async () => {
      const contact = await seedPerson({ name: "Jane Doe" }, { lead: false, contact: true })

      const result = await call("crm_delete", deleteArgs("contact", contact.id, "Jane Doe"))

      expect(deletedSchema.parse(jsonOf(result))).toEqual({
        deleted: { entity: "contact", id: contact.id, label: "Jane Doe" },
        cascade: [{ entity: "person", ids: [contact.id] }],
      })
      expect(revalidatePath).toHaveBeenCalledWith("/admin/contacts", "layout")
    })

    it("keeps the person of a contact that is also a lead", async () => {
      const person = await seedPerson({ name: "Jane Doe" }, { lead: true, contact: true })

      const result = await call("crm_delete", deleteArgs("contact", person.id, "Jane Doe"))

      expect(deletedSchema.parse(jsonOf(result)).cascade).toEqual([])
      expect(await prisma.lead.count({ where: { personId: person.id } })).toBe(1)
    })

    it("refuses an unknown id", async () => {
      const result = await call("crm_delete", deleteArgs("contact", "missing-id", "Jane Doe"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("crm_search")
    })
  })

  describe("company", () => {
    it("refuses a linked company and lists its persons, opportunity and project with the tool that detaches each", async () => {
      const acme = await seedCompany()
      const jane = await seedPerson({ name: "Jane Doe", companyId: acme.id })
      const john = await seedPerson(
        { name: "John Roe", companyId: acme.id },
        { lead: false, contact: true },
      )
      const opportunityId = await seedOpportunity({ clientId: acme.id, title: "Plateforme data" })
      const project = await seedProject(acme.id)

      const result = await call("crm_delete", deleteArgs("company", acme.id, "Acme"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain(`Jane Doe (${jane.id})`)
      expect(textOf(result)).toContain(`John Roe (${john.id})`)
      expect(textOf(result)).toContain(`"Plateforme data" (${opportunityId}, client)`)
      expect(textOf(result)).toContain(`${project.slug} (${project.id})`)
      expect(textOf(result)).toContain("crm_update")
      expect(textOf(result)).toContain("clientId")
      expect(textOf(result)).toContain("portfolio_update")
      expect(await prisma.company.count({ where: { id: acme.id } })).toBe(1)
    })

    it("refuses a company that only has persons", async () => {
      const acme = await seedCompany()
      await seedPerson({ name: "Jane Doe", companyId: acme.id })

      const result = await call("crm_delete", deleteArgs("company", acme.id, "Acme"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("Jane Doe")
    })

    it("counts the expenses without naming them for an agent", async () => {
      const acme = await seedCompany()
      await seedExpense({ companyId: acme.id })

      const result = await call("crm_delete", deleteArgs("company", acme.id, "Acme"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("1 budget expense")
      expect(textOf(result)).toContain("the owner detaches it in the admin")
      expect(textOf(result)).not.toContain("Hébergement web")
      expect(await prisma.company.count({ where: { id: acme.id } })).toBe(1)
    })

    it("counts the loans without naming them for an agent", async () => {
      const acme = await seedCompany()
      await seedLoan({ loan: { companyId: acme.id } })

      const result = await call("crm_delete", deleteArgs("company", acme.id, "Acme"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("1 loan")
      expect(textOf(result)).toContain(
        "the owner changes the lender of the loan or deletes it in the admin",
      )
      expect(textOf(result)).not.toContain("Prêt auto")
      expect(await prisma.company.count({ where: { id: acme.id } })).toBe(1)
    })

    it("counts the placements without naming them for an agent", async () => {
      const acme = await seedCompany()
      await seedPlacement({ placement: { companyId: acme.id } })

      const result = await call("crm_delete", deleteArgs("company", acme.id, "Acme"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("1 placement")
      expect(textOf(result)).toContain(
        "the owner changes the institution of the placement or deletes it in the admin",
      )
      expect(textOf(result)).not.toContain("ETF Monde")
      expect(await prisma.company.count({ where: { id: acme.id } })).toBe(1)
    })

    it("counts the accounts without naming them for an agent", async () => {
      const acme = await seedCompany()
      await seedBankAccount({ companyId: acme.id })

      const result = await call("crm_delete", deleteArgs("company", acme.id, "Acme"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("1 bank account")
      expect(textOf(result)).toContain(
        "the owner changes the bank of the account or deletes it in the admin",
      )
      expect(textOf(result)).not.toContain("Compte courant")
      expect(await prisma.company.count({ where: { id: acme.id } })).toBe(1)
    })

    it("refuses the company of the owner", async () => {
      const own = await seedCompany({ slug: "own", name: "Own SAS", types: ["MA_SOCIETE"] })

      const result = await call("crm_delete", deleteArgs("company", own.id, "Own SAS"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("MA_SOCIETE")
      expect(await prisma.company.count({ where: { id: own.id } })).toBe(1)
    })

    it("deletes a free company with its signals and legal entity, and refreshes the company caches", async () => {
      const acme = await seedCompanyWithLegalEntity()
      const signal = await seedSignal({ companyId: acme.id })

      const result = await call("crm_delete", deleteArgs("company", acme.id, "Acme"))

      expect(deletedSchema.parse(jsonOf(result))).toEqual({
        deleted: { entity: "company", id: acme.id, label: "Acme" },
        cascade: [
          { entity: "signal", ids: [signal.id] },
          { entity: "legal-entity", ids: [acme.legalEntityId] },
        ],
      })
      expect(await prisma.company.count()).toBe(0)
      expect(revalidateTag).toHaveBeenCalledWith(expect.any(String), "max")
      expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ASSETS_PATH)
    })
  })

  describe("opportunity", () => {
    it.each(["ACCEPTEE", "REFUSEE", "DECLINEE", "ABANDONNEE"] as const)(
      "refuses a %s opportunity and names its status",
      async (status) => {
        const id = await seedOpportunity({ status })

        const result = await call("crm_delete", deleteArgs("opportunity", id, "Plateforme data"))

        expect(result.isError).toBe(true)
        expect(textOf(result)).toContain(status)
        expect(await prisma.opportunity.count({ where: { id } })).toBe(1)
      },
    )

    it("refuses an opportunity with an interview and names the tool that deletes it", async () => {
      const id = await seedOpportunity({ status: "EN_PROCESS" })
      const interview = await seedInterview(id, "CLIENT_FINAL", { status: "PLANIFIE" })

      const result = await call("crm_delete", deleteArgs("opportunity", id, "Plateforme data"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain(interview.id)
      expect(textOf(result)).toContain("crm_delete")
    })

    it("deletes a proposed opportunity and refreshes the admin lists", async () => {
      const id = await seedOpportunity({ status: "PROPOSEE" })

      const result = await call("crm_delete", deleteArgs("opportunity", id, "Plateforme data"))

      expect(deletedSchema.parse(jsonOf(result))).toEqual({
        deleted: { entity: "opportunity", id, label: "Plateforme data" },
        cascade: [],
      })
      expect(await prisma.opportunity.count()).toBe(0)
      expect(revalidatePath).toHaveBeenCalledWith("/admin/opportunites", "layout")
    })
  })

  describe("interview", () => {
    it("refuses a held interview, which grounds the last contact", async () => {
      const opportunityId = await seedOpportunity()
      const interview = await seedInterview(opportunityId, "CLIENT_FINAL", { status: "FAIT" })

      const result = await call(
        "crm_delete",
        deleteArgs("interview", interview.id, "Entretien 1 · Technique"),
      )

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("FAIT")
      expect(await prisma.interview.count({ where: { id: interview.id } })).toBe(1)
    })

    it("refuses an interview with a correspondent who opted out and points to the admin", async () => {
      const opportunityId = await seedOpportunity()
      const person = await seedOptedOutLead()
      const interview = await seedInterview(opportunityId, "CLIENT_FINAL", {
        status: "PLANIFIE",
        correspondents: { connect: [{ id: person.id }] },
      })

      const result = await call(
        "crm_delete",
        deleteArgs("interview", interview.id, "Entretien 1 · Technique"),
      )

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("Effacer les échanges")
    })

    it("deletes a planned interview under the label of crm_search", async () => {
      const opportunityId = await seedOpportunity()
      const interview = await seedInterview(opportunityId, "CLIENT_FINAL", { status: "PLANIFIE" })

      const result = await call(
        "crm_delete",
        deleteArgs("interview", interview.id, "Entretien 1 · Technique"),
      )

      expect(deletedSchema.parse(jsonOf(result)).cascade).toEqual([])
      expect(await prisma.interview.count()).toBe(0)
      expect(revalidatePath).toHaveBeenCalledWith("/admin/entretiens", "layout")
    })
  })

  describe("prospecting action", () => {
    it("deletes an action under its title", async () => {
      const person = await seedPerson({ name: "Jane Doe" })
      const action = await seedAction(person.id)

      const result = await call(
        "crm_delete",
        deleteArgs("prospecting-action", action.id, "Relance proposition"),
      )

      expect(deletedSchema.parse(jsonOf(result)).deleted).toEqual({
        entity: "prospecting-action",
        id: action.id,
        label: "Relance proposition",
      })
      expect(await prisma.prospectingAction.count()).toBe(0)
    })

    it("refuses the action of a person who opted out and points to the admin erasure", async () => {
      const person = await seedOptedOutLead()
      const action = await seedAction(person.id)

      const result = await call(
        "crm_delete",
        deleteArgs("prospecting-action", action.id, OPTED_OUT_HIT_LABEL),
      )

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("Effacer les échanges")
      expect(await prisma.prospectingAction.count()).toBe(1)
    })

    it("does not echo the title of an action of an opted-out person on a wrong label", async () => {
      const person = await seedOptedOutLead()
      const action = await seedAction(person.id, { title: "Message à john.roe@example.com" })

      const result = await call(
        "crm_delete",
        deleteArgs("prospecting-action", action.id, "Message"),
      )

      expect(result.isError).toBe(true)
      expect(textOf(result)).not.toContain("john.roe@example.com")
    })
  })

  describe("signal", () => {
    it("deletes a signal under the label of its type and refreshes the company and lead lists", async () => {
      const company = await seedCompany()
      const signal = await seedSignal({ companyId: company.id })

      const result = await call(
        "crm_delete",
        deleteArgs("signal", signal.id, SIGNAL_TYPE_LABELS.OFFRE_POSTE),
      )

      expect(deletedSchema.parse(jsonOf(result))).toEqual({
        deleted: { entity: "signal", id: signal.id, label: SIGNAL_TYPE_LABELS.OFFRE_POSTE },
        cascade: [],
      })
      expect(await prisma.signal.count()).toBe(0)
      expect(revalidatePath).toHaveBeenCalledWith("/admin/entreprises", "layout")
      expect(revalidatePath).toHaveBeenCalledWith("/admin/leads", "layout")
    })

    it("refuses a wrong label and an unknown id", async () => {
      const company = await seedCompany()
      const signal = await seedSignal({ companyId: company.id })

      const wrongLabel = await call("crm_delete", deleteArgs("signal", signal.id, "Levée de fonds"))
      const unknown = await call("crm_delete", deleteArgs("signal", "missing-id", "Offre de poste"))

      expect(wrongLabel.isError).toBe(true)
      expect(unknown.isError).toBe(true)
      expect(textOf(unknown)).toContain("crm_search")
      expect(await prisma.signal.count()).toBe(1)
    })
  })

  describe("weekly review", () => {
    it("deletes a review under its week label and refreshes the review lists", async () => {
      const review = await seedReview()

      const result = await call(
        "crm_delete",
        deleteArgs("weekly-review", review.id, weekLabel(REVIEW_DAY)),
      )

      expect(deletedSchema.parse(jsonOf(result)).deleted.label).toBe(weekLabel(REVIEW_DAY))
      expect(await prisma.weeklyReview.count()).toBe(0)
      expect(revalidatePath).toHaveBeenCalledWith("/admin/revues-hebdo", "layout")
    })
  })

  describe("guards on mission data", () => {
    it("refuses a contractor company and names its phase and its contract document", async () => {
      const acme = await seedCompany({ slug: "acme", name: "Acme" })
      const globex = await seedCompany({ slug: "globex", name: "Globex" })
      const missionId = await seedAcceptedOpportunity({ clientId: acme.id })
      await seedMissionPhase(missionId, companyIdOf(globex), { label: "BDC T1" })
      await seedContractDocument(companyIdOf(globex), { reference: "BC-0001" })

      const result = await call("crm_delete", deleteArgs("company", globex.id, "Globex"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain('1 mission phase ("BDC T1"')
      expect(textOf(result)).toContain("missions_update (entity phase)")
      expect(textOf(result)).toContain("1 contract document")
      expect(textOf(result)).toContain("from the admin")
      expect(await prisma.company.count()).toBe(2)
    })

    it("refuses a contact recipient of an unsent report and tells how to remove it", async () => {
      const contact = await seedPerson({ name: "Jane Doe" }, { lead: false, contact: true })
      await seedReportWithRecipient(contact.id, null)

      const result = await call("crm_delete", deleteArgs("contact", contact.id, "Jane Doe"))

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("recipientIds")
      expect(await prisma.contact.count()).toBe(1)
    })

    it("deletes the lead role of a recipient of a sent report and keeps the person", async () => {
      const lead = await expiredLead("John Roe")
      await seedReportWithRecipient(lead.id, new Date("2027-02-02"))

      const result = await call("crm_delete", deleteArgs("lead", lead.id, "John Roe"))

      expect(result.isError).toBeFalsy()
      expect(await prisma.lead.count()).toBe(0)
      expect(await prisma.person.count()).toBe(1)
    })

    it("names the workstreams among the mission data of an accepted opportunity", async () => {
      const missionId = await seedAcceptedOpportunity({ title: "Plateforme data" })
      await seedWorkstream(missionId)

      const deleted = await call(
        "crm_delete",
        deleteArgs("opportunity", missionId, "Plateforme data"),
      )
      const updated = await call("crm_update", {
        entity: "opportunity",
        id: missionId,
        fields: { status: "EN_PROCESS" },
      })

      expect(deleted.isError).toBe(true)
      expect(textOf(updated)).toContain("workstreams")
      expect(textOf(updated)).toContain("ACCEPTEE")
    })
  })
})

describe("engagement journals and notes", () => {
  const seedBackendCdi = () => seedAcmeCdi({ title: "Développeur backend", role: "Développeur" })

  const createJournalArgs = (data: Record<string, unknown>) => ({
    entity: "engagement-journal",
    data,
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("creates then fetches an engagement journal with its opportunity facts and template", async () => {
    const id = await seedBackendCdi()

    const created = await call(
      "crm_create",
      createJournalArgs({ opportunityId: id, exitRole: "Lead développeur", endMonth: "2025-10" }),
    )
    const fetched = await call("crm_fetch", { entity: "engagement-journal", id })

    expect(jsonOf(created)).toEqual({ id })
    expect(jsonOf(fetched)).toMatchObject({
      id,
      title: "Développeur backend",
      company: "Acme",
      contract: "CDI",
      role: "Développeur",
      startMonth: "2022-04",
      exitRole: "Lead développeur",
      endMonth: "2025-10",
      details: ENGAGEMENT_DETAILS_TEMPLATE,
      noteIds: [],
    })
  })

  it("replaces only the targeted details section", async () => {
    const id = await seedBackendCdi()
    await call("crm_create", createJournalArgs({ opportunityId: id, exitRole: "Lead" }))

    const updated = await call("crm_update", {
      entity: "engagement-journal",
      id,
      detailsSection: { heading: "Ressenti", content: "Équipe soudée" },
    })
    const fetched = await call("crm_fetch", { entity: "engagement-journal", id })

    expect(jsonOf(updated)).toEqual({ id })
    expect(jsonOf(fetched)).toMatchObject({
      exitRole: "Lead",
      details: ENGAGEMENT_DETAILS_TEMPLATE.replace(
        "# 💬 Ressenti\n",
        "# 💬 Ressenti\n\nÉquipe soudée\n",
      ),
    })
  })

  it("creates the journal when a note is created on an engagement without one", async () => {
    // 23h30 UTC le 11 décembre : déjà le 12 à Paris.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-11T23:30:00Z") })
    const id = await seedAcceptedOpportunity({ title: "Mission Umbrella" })

    const created = await call("crm_create", {
      entity: "engagement-note",
      data: { opportunityId: id, text: "Point d'étape" },
    })
    const listed = await call("crm_query", {
      entity: "engagement-note",
      filters: { opportunityId: id },
    })

    expect(created.isError).toBeFalsy()
    expect(await prisma.engagementJournal.count({ where: { opportunityId: id } })).toBe(1)
    expect(jsonOf(listed)).toMatchObject({
      total: 1,
      rows: [{ date: "2026-12-12", text: "Point d'étape" }],
    })
  })

  it("updates and deletes a note by its whole text", async () => {
    const opportunityId = await seedBackendCdi()
    await seedEngagementJournal(opportunityId)
    const noteId = await seedEngagementNote(opportunityId, { text: "Point d'étape" })

    const updated = await call("crm_update", {
      entity: "engagement-note",
      id: noteId,
      fields: { text: "Retour de recette", date: "2026-03-02" },
    })
    const deleted = await call(
      "crm_delete",
      deleteArgs("engagement-note", noteId, "Retour de recette"),
    )

    expect(jsonOf(updated)).toEqual({ id: noteId })
    expect(deletedSchema.parse(jsonOf(deleted))).toEqual({
      deleted: { entity: "engagement-note", id: noteId, label: "Retour de recette" },
      cascade: [],
    })
    expect(await prisma.engagementNote.count()).toBe(0)
  })

  it("refuses a journal on an opportunity that is not accepted", async () => {
    const id = await seedOpportunity({ status: "PROPOSEE", contract: "CDI" })

    const result = await call("crm_create", createJournalArgs({ opportunityId: id }))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("ACCEPTEE")
    expect(await prisma.engagementJournal.count()).toBe(0)
  })

  it("refuses an end month on a freelance mission", async () => {
    const id = await seedAcceptedOpportunity({ startMonth: CDI_START_MONTH })

    const result = await call(
      "crm_create",
      createJournalArgs({ opportunityId: id, endMonth: "2025-10" }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("phases")
    expect(await prisma.engagementJournal.count()).toBe(0)
  })

  it("refuses a second crm_create of the same journal", async () => {
    const id = await seedBackendCdi()
    await call("crm_create", createJournalArgs({ opportunityId: id, exitRole: "Lead" }))

    const second = await call(
      "crm_create",
      createJournalArgs({ opportunityId: id, exitRole: "Autre" }),
    )

    expect(second.isError).toBe(true)
    expect(textOf(second)).toContain("crm_update")
    expect(await prisma.engagementJournal.findFirstOrThrow()).toMatchObject({ exitRole: "Lead" })
  })

  it("refuses to delete a written journal and deletes an empty one", async () => {
    const written = await seedAcceptedOpportunity({ title: "Mission Acme", contract: "CDI" })
    await seedEngagementJournal(written, { exitRole: "Lead" })
    const empty = await seedAcceptedOpportunity({ title: "Stage Initech", contract: "STAGE" })
    await seedEngagementJournal(empty)

    const refused = await call(
      "crm_delete",
      deleteArgs("engagement-journal", written, "Mission Acme"),
    )
    const deleted = await call(
      "crm_delete",
      deleteArgs("engagement-journal", empty, "Stage Initech"),
    )

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("only the owner deletes it, from the admin")
    expect(await prisma.engagementJournal.count({ where: { opportunityId: written } })).toBe(1)
    expect(deletedSchema.parse(jsonOf(deleted))).toEqual({
      deleted: { entity: "engagement-journal", id: empty, label: "Stage Initech" },
      cascade: [],
    })
    expect(await prisma.engagementJournal.count({ where: { opportunityId: empty } })).toBe(0)
    expect(await prisma.opportunity.count({ where: { id: empty } })).toBe(1)
  })

  it("refuses a status change of an opportunity that carries a journal", async () => {
    const id = await seedBackendCdi()
    await seedEngagementJournal(id)

    const result = await call("crm_update", {
      entity: "opportunity",
      id,
      fields: { status: "EN_PAUSE" },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("engagement journal")
    expect(textOf(result)).toContain("ACCEPTEE")
    expect(await prisma.opportunity.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "ACCEPTEE",
    })
  })

  it("points an update of a missing journal to crm_create", async () => {
    const id = await seedBackendCdi()

    const result = await call("crm_update", {
      entity: "engagement-journal",
      id,
      fields: { exitRole: "Lead" },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("crm_create")
  })
})
