import { describe, expect, it } from "vitest"

import {
  companyDeletionCauses,
  companyDeletionDenial,
  OWNER_COMPANY_DENIAL,
  companyInUseReason,
  companyLinksLabel,
  countClientProjects,
  hasAcceptedOpportunity,
  isWorkedCompany,
  joinedEndClients,
} from "./companies"

describe("joinedEndClients", () => {
  it("names each accepted opportunity's end client once, sorted", () => {
    const company = {
      opportunitiesAsIntermediary: [
        { status: "ACCEPTEE" as const, client: { id: "c-globex", name: "Globex" } },
        { status: "ACCEPTEE" as const, client: { id: "c-acme", name: "Acme SAS" } },
        { status: "ACCEPTEE" as const, client: { id: "c-acme", name: "Acme SAS" } },
        { status: "PROPOSEE" as const, client: { id: "c-initech", name: "Initech" } },
        { status: "ACCEPTEE" as const, client: null },
      ],
    }

    const clients = joinedEndClients(company)

    expect(clients).toEqual([
      { id: "c-acme", name: "Acme SAS" },
      { id: "c-globex", name: "Globex" },
    ])
  })
})

describe("hasAcceptedOpportunity", () => {
  it.each([
    {
      label: "as client",
      opportunitiesAsIntermediary: [],
      opportunitiesAsClient: [{ status: "ACCEPTEE" as const }],
      expected: true,
    },
    {
      label: "as intermediary",
      opportunitiesAsIntermediary: [{ status: "ACCEPTEE" as const }],
      opportunitiesAsClient: [],
      expected: true,
    },
    {
      label: "by none of its opportunities",
      opportunitiesAsIntermediary: [{ status: "PROPOSEE" as const }],
      opportunitiesAsClient: [{ status: "REFUSEE" as const }],
      expected: false,
    },
  ])("marks a company worked $label: $expected", ({ expected, ...company }) => {
    const worked = hasAcceptedOpportunity(company)

    expect(worked).toBe(expected)
  })
})

describe("isWorkedCompany", () => {
  it("counts only client projects toward a company being worked", () => {
    const clientMetas = [
      { project: { type: "PERSONAL" as const } },
      { project: { type: "CLIENT" as const } },
      { project: { type: "CLIENT" as const } },
    ]

    const count = countClientProjects(clientMetas)

    expect(count).toBe(2)
  })

  it("does not mark a company worked for a personal project alone", () => {
    const clientProjectCount = countClientProjects([{ project: { type: "PERSONAL" as const } }])

    const worked = isWorkedCompany({
      clientProjectCount,
      opportunitiesAsIntermediary: [],
      opportunitiesAsClient: [],
    })

    expect(worked).toBe(false)
  })
})

describe("companyLinksLabel", () => {
  it.each([
    [2, 0, "2 projets"],
    [0, 1, "1 opportunité"],
    [2, 1, "2 projets et 1 opportunité"],
  ])("names %s projects and %s opportunities as %s", (projects, opportunities, expected) => {
    const label = companyLinksLabel({ projects, opportunities })

    expect(label).toBe(expected)
  })
})

describe("companyInUseReason", () => {
  it("names each opportunity with its role and each project", () => {
    const reason = companyInUseReason({
      opportunities: [
        { title: "Plateforme data", role: "client" },
        { title: "Refonte portail", role: "intermediary" },
      ],
      projects: [{ titleFr: "Alpha" }],
    })

    expect(reason).toBe(
      "Cette entreprise est rattachée à 1 projet et 2 opportunités et ne peut pas être supprimée. Opportunités : Plateforme data (Client final), Refonte portail (ESN). Projets : Alpha.",
    )
  })

  it("names the contract documents and the phases of a contractor company", () => {
    const reason = companyInUseReason({
      opportunities: [],
      projects: [],
      contractDocuments: [{ kind: "BON_DE_COMMANDE", reference: "BC-0001" }],
      phases: [{ label: "BDC T1" }],
    })

    expect(reason).toBe(
      "Cette entreprise est rattachée à 1 pièce contractuelle et 1 phase et ne peut pas être supprimée. Pièces contractuelles : Bon de commande BC-0001. Phases : BDC T1.",
    )
  })

  it("names the invoices of a company that stayed their contractor", () => {
    const reason = companyInUseReason({
      opportunities: [],
      projects: [],
      invoices: [{ number: "F202701-1" }, { number: "F202702-2" }],
    })

    expect(reason).toBe(
      "Cette entreprise est rattachée à 2 factures et ne peut pas être supprimée. Factures : F202701-1, F202702-2.",
    )
  })

  it("names the expenses in the admin refusal", () => {
    const reason = companyInUseReason({
      opportunities: [],
      projects: [],
      expenses: [{ name: "Hébergement web" }],
    })

    expect(reason).toBe(
      "Cette entreprise est rattachée à 1 dépense et ne peut pas être supprimée. Dépenses : Hébergement web.",
    )
  })

  it("names the loans in the admin refusal", () => {
    const reason = companyInUseReason({
      opportunities: [],
      projects: [],
      loans: [{ name: "Prêt auto" }],
    })

    expect(reason).toBe(
      "Cette entreprise est rattachée à 1 prêt et ne peut pas être supprimée. Prêts : Prêt auto.",
    )
  })

  it("names the placements in the admin refusal", () => {
    const reason = companyInUseReason({
      opportunities: [],
      projects: [],
      placements: [{ name: "ETF Monde" }, { name: "Livret" }],
    })

    expect(reason).toBe(
      "Cette entreprise est rattachée à 2 placements et ne peut pas être supprimée. Placements : ETF Monde, Livret.",
    )
  })

  it("names the accounts in the admin refusal", () => {
    const reason = companyInUseReason({
      opportunities: [],
      projects: [],
      bankAccounts: [{ name: "Compte pro" }, { name: "Livret impôts" }],
    })

    expect(reason).toBe(
      "Cette entreprise est rattachée à 2 comptes et ne peut pas être supprimée. Comptes : Compte pro, Livret impôts.",
    )
  })

  it("falls back to a generic sentence when no cause could be read", () => {
    const reason = companyInUseReason({ opportunities: [], projects: [] })

    expect(reason).toBe(
      "Cette entreprise est rattachée à des projets ou des opportunités et ne peut pas être supprimée.",
    )
  })
})

describe("companyDeletionCauses", () => {
  it("lists the client opportunities then the intermediary ones, each by title, and the projects by slug", () => {
    const links = {
      client: [{ title: "Plateforme data" }, { title: "Audit" }],
      intermediary: [{ title: "Refonte portail" }, { title: "Migration" }],
      projects: [{ slug: "beta" }, { slug: "alpha" }],
    }

    const causes = companyDeletionCauses(links)

    expect(causes).toEqual({
      opportunities: [
        { title: "Audit", role: "client" },
        { title: "Plateforme data", role: "client" },
        { title: "Migration", role: "intermediary" },
        { title: "Refonte portail", role: "intermediary" },
      ],
      projects: [{ slug: "alpha" }, { slug: "beta" }],
    })
  })
})

describe("companyDeletionDenial", () => {
  it("lists the opportunities by role and the projects, in the wording of the late refusal", () => {
    const company = {
      types: ["CLIENT_FINAL" as const],
      opportunitiesAsClient: [{ title: "Plateforme data" }],
      opportunitiesAsIntermediary: [{ title: "Refonte portail" }],
      linkedProjects: [{ slug: "alpha", titleFr: "Alpha" }],
    }

    const denial = companyDeletionDenial(company)

    expect(denial).toBe(
      companyInUseReason({
        opportunities: [
          { title: "Plateforme data", role: "client" },
          { title: "Refonte portail", role: "intermediary" },
        ],
        projects: [{ titleFr: "Alpha" }],
      }),
    )
    expect(denial).toContain(
      "Plateforme data (Client final), Refonte portail (ESN). Projets : Alpha.",
    )
  })

  it("allows the deletion of a company nothing holds", () => {
    const company = {
      types: ["CLIENT_FINAL" as const],
      opportunitiesAsClient: [],
      opportunitiesAsIntermediary: [],
      linkedProjects: [],
    }

    const denial = companyDeletionDenial(company)

    expect(denial).toBeNull()
  })

  it("denies the company of the owner ahead of the click, whatever holds it", () => {
    const company = {
      types: ["CLIENT_FINAL" as const, "MA_SOCIETE" as const],
      opportunitiesAsClient: [{ title: "Plateforme data" }],
      opportunitiesAsIntermediary: [],
      linkedProjects: [],
    }

    const denial = companyDeletionDenial(company)

    expect(denial).toBe(OWNER_COMPANY_DENIAL)
    expect(denial).toBe("Votre propre entreprise ne se supprime pas.")
  })
})
