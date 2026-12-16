import { beforeEach, describe, expect, it } from "vitest"

import { OPTED_OUT_HIT_LABEL } from "@/lib/crm/opted-out-label"
import { findAllCompaniesForAdmin, findCompanyDeletionFacts } from "@/server/queries/companies"
import {
  companyIdOf,
  OPTED_OUT_AT,
  resetDatabase,
  seedAcceptedOpportunity,
  seedCompany,
  seedContractDocument,
  seedMissionPhase,
  seedPerson,
  seedProject,
} from "@/testing/prisma"

describe("findCompanyDeletionFacts", () => {
  beforeEach(async () => {
    await resetDatabase(["Company", "Contact", "Lead", "Opportunity", "Person"])
  })

  it("returns the label, the owner flag and the attached persons by name", async () => {
    const own = await seedCompany({ slug: "own", name: "Own SAS", types: ["MA_SOCIETE"] })
    const jane = await seedPerson({ name: "Jane Doe", companyId: own.id })
    const alex = await seedPerson({ name: "Alex Roe", companyId: own.id })

    const facts = await findCompanyDeletionFacts(companyIdOf(own))

    expect(facts).toMatchObject({
      label: "Own SAS",
      isOwner: true,
      persons: [
        { id: alex.id, name: "Alex Roe" },
        { id: jane.id, name: "Jane Doe" },
      ],
    })
  })

  it("names a person who opted out by the generic label", async () => {
    const acme = await seedCompany()
    const person = await seedPerson({
      name: null,
      email: "jane.doe@example.com",
      optedOutAt: OPTED_OUT_AT,
      companyId: acme.id,
    })

    const facts = await findCompanyDeletionFacts(companyIdOf(acme))

    expect(facts).toMatchObject({
      isOwner: false,
      persons: [{ id: person.id, name: OPTED_OUT_HIT_LABEL }],
    })
  })

  it("names the contract documents and the phases of a contractor company", async () => {
    const acme = await seedCompany()
    const globex = await seedCompany({ slug: "globex", name: "Globex" })
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme.id })
    const documentId = await seedContractDocument(companyIdOf(globex), { reference: "BC-0001" })
    const phaseId = await seedMissionPhase(opportunityId, companyIdOf(globex), {
      label: "BDC T1",
    })

    const facts = await findCompanyDeletionFacts(companyIdOf(globex))

    expect(facts).toMatchObject({
      contractDocuments: [{ id: documentId, kind: "BON_DE_COMMANDE", reference: "BC-0001" }],
      phases: [{ id: phaseId, label: "BDC T1" }],
    })
  })

  it("returns null for an unknown company", async () => {
    const facts = await findCompanyDeletionFacts(companyIdOf({ id: crypto.randomUUID() }))

    expect(facts).toBeNull()
  })
})

describe("findAllCompaniesForAdmin", () => {
  beforeEach(async () => {
    await resetDatabase(["Company", "Project", "ClientMeta"])
  })

  it("lists the projects that hold a company, for the deletion refusal", async () => {
    const acme = await seedCompany()
    const globex = await seedCompany({ slug: "globex", name: "Globex" })
    await seedProject(acme.id, { slug: "beta", titleFr: "Bêta" })
    await seedProject(acme.id, { slug: "alpha", titleFr: "Alpha" })
    await seedProject(globex.id, { slug: "gamma", titleFr: "Gamma" })

    const companies = await findAllCompaniesForAdmin()

    const linkedProjects = companies.find(({ id }) => id === acme.id)?.linkedProjects
    expect(linkedProjects).toHaveLength(2)
    expect(linkedProjects).toEqual(
      expect.arrayContaining([
        { slug: "alpha", titleFr: "Alpha" },
        { slug: "beta", titleFr: "Bêta" },
      ]),
    )
  })
})
