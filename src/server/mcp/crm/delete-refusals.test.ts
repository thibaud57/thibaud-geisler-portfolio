import { describe, expect, it } from "vitest"

import type { LeadDeletionFacts } from "@/server/queries/leads"

import {
  companyLinksRefusal,
  contactRefusal,
  engagementJournalRefusal,
  leadRefusal,
  prospectingActionRefusal,
} from "./delete-refusals"

const EMPTY_JOURNAL = { exitRole: false, endMonth: false, written: false, noteCount: 0 }

const leadFacts = (overrides: Partial<LeadDeletionFacts> = {}): LeadDeletionFacts => ({
  label: "Jane Doe",
  optedOut: false,
  status: "NOUVEAU",
  retentionEnd: new Date("2028-10-01T10:00:00Z"),
  retentionOver: false,
  actionCount: 0,
  interviewCount: 0,
  referredCount: 0,
  ...overrides,
})

describe("leadRefusal", () => {
  it("points to the retentionOver filter for a lead the filter lists", () => {
    const facts = leadFacts({ status: "PERDU" })

    const refusal = leadRefusal(facts)

    expect(refusal).toContain("retentionOver")
  })

  it("does not point an opted-out person to the retentionOver filter that never lists her", () => {
    const facts = leadFacts({ optedOut: true })

    const refusal = leadRefusal(facts)

    expect(refusal).toContain("From that day it can be deleted")
    expect(refusal).not.toContain("retentionOver")
  })

  it("lists the causes of a lead in retention without telling to detach or delete them", () => {
    const facts = leadFacts({ actionCount: 2, interviewCount: 1, referredCount: 3 })

    const refusal = leadRefusal(facts)

    expect(refusal).toContain("2 prospecting actions")
    expect(refusal).toContain("it is a correspondent of 1 interview")
    expect(refusal).toContain("it brought 3 opportunities")
    expect(refusal).not.toMatch(/crm_delete \(entity prospecting-action\)|crm_update|Effacer/)
  })

  it("says the record stays as a trace until the end day", () => {
    const facts = leadFacts({ actionCount: 1 })

    const refusal = leadRefusal(facts)

    expect(refusal).toContain("2028-10-01")
    expect(refusal).toContain("stays as a trace")
  })

  it("joins the interview and referral links of a person in one sentence", () => {
    const facts = leadFacts({ interviewCount: 1, referredCount: 1 })

    const refusal = leadRefusal(facts)

    expect(refusal).toContain("it is a correspondent of 1 interview")
    expect(refusal).toContain("; it brought 1 opportunity")
  })
})

describe("contactRefusal", () => {
  it("keeps the instructions that detach the links of a contact", () => {
    const refusal = contactRefusal({
      label: "Jane Doe",
      interviewCount: 1,
      referredCount: 1,
      reports: [],
    })

    expect(refusal).toContain("crm_update (entity interview)")
    expect(refusal).toContain("crm_update (entity opportunity)")
  })

  it("tells to remove a recipient from an unsent report and keeps a sent report out of reach", () => {
    const refusal = contactRefusal({
      label: "Jane Doe",
      interviewCount: 0,
      referredCount: 0,
      reports: [
        { id: "r1", month: "2027-03", sent: false },
        { id: "r2", month: "2027-02", sent: true },
      ],
    })

    expect(refusal).toContain("1 unsent activity report (2027-03 (r1))")
    expect(refusal).toContain("remove it from recipientIds with missions_update")
    expect(refusal).toContain("1 sent activity report (2027-02 (r2))")
    expect(refusal).toContain("only the owner can delete this contact")
  })
})

describe("companyLinksRefusal", () => {
  it("names the phases with the tools that detach them and what only the owner detaches", () => {
    const refusal = companyLinksRefusal({
      persons: [],
      opportunities: [],
      projects: [],
      contractDocuments: [{ id: "d1", kind: "BON_DE_COMMANDE", reference: "BC-0001" }],
      phases: [{ id: "ph1", label: "BDC T1" }],
      invoices: [],
      expenses: [
        { id: "e1", name: "Hébergement web" },
        { id: "e2", name: "Sauvegarde" },
      ],
      loans: [
        { id: "l1", name: "Prêt auto" },
        { id: "l2", name: "Prêt travaux" },
      ],
      placements: [
        { id: "pl1", name: "ETF Monde" },
        { id: "pl2", name: "Livret" },
      ],
      bankAccounts: [
        { id: "b1", name: "Compte pro" },
        { id: "b2", name: "Compte joint" },
      ],
    })

    expect(refusal).toContain('1 mission phase ("BDC T1" (ph1))')
    expect(refusal).toContain("missions_update (entity phase)")
    expect(refusal).toContain("missions_delete")
    expect(refusal).toContain("1 contract document (BON_DE_COMMANDE BC-0001 (d1))")
    expect(refusal).toContain("from the admin")
    expect(refusal).toContain(
      "2 budget expenses: set companyId to null with finances_update (entity expense), or the owner detaches them in the admin",
    )
    expect(refusal).toContain(
      "2 loans: give each another companyId with finances_update (entity loan), or the owner changes the lender of the loans or deletes them in the admin",
    )
    expect(refusal).toContain(
      "2 placements: give each another companyId with finances_update (entity placement), or the owner changes the institution of the placements or deletes them in the admin",
    )
    expect(refusal).toContain(
      "2 bank accounts: give each another companyId with finances_update (entity bank-account), or the owner changes the bank of the accounts or deletes them in the admin",
    )
    expect(refusal).not.toMatch(/Hébergement web|Sauvegarde|Prêt|ETF Monde|Livret|Compte/)
    expect(refusal).toContain("Once every link is removed, call crm_delete again.")
  })

  it("asks to delete the invoices, whose contractor is fixed", () => {
    const refusal = companyLinksRefusal({
      persons: [],
      opportunities: [],
      projects: [],
      contractDocuments: [],
      phases: [],
      invoices: [{ id: "i1", number: "F202701-1" }],
      expenses: [],
      loans: [],
      placements: [],
      bankAccounts: [],
    })

    expect(refusal).toContain("1 invoice (F202701-1 (i1))")
    expect(refusal).toContain("comptabilite_delete")
  })

  it("does not refuse a company nothing holds", () => {
    const refusal = companyLinksRefusal({
      persons: [],
      opportunities: [],
      projects: [],
      contractDocuments: [],
      phases: [],
      invoices: [],
      expenses: [],
      loans: [],
      placements: [],
      bankAccounts: [],
    })

    expect(refusal).toBeNull()
  })
})

describe("engagementJournalRefusal", () => {
  it("refuses to delete a journal with an exit role, an end month, a written report or notes", () => {
    const holders = [
      { ...EMPTY_JOURNAL, exitRole: true },
      { ...EMPTY_JOURNAL, endMonth: true },
      { ...EMPTY_JOURNAL, written: true },
      { ...EMPTY_JOURNAL, noteCount: 2 },
    ]

    const refusals = holders.map(engagementJournalRefusal)

    expect(refusals).toEqual(
      holders.map(
        () =>
          "An engagement journal that holds content is kept: only the owner deletes it, from the admin.",
      ),
    )
  })

  it("lets an empty journal go", () => {
    const refusal = engagementJournalRefusal(EMPTY_JOURNAL)

    expect(refusal).toBeNull()
  })
})

describe("prospectingActionRefusal", () => {
  it("names the admin as the only way to erase the exchanges of a person who opted out", () => {
    const refusal = prospectingActionRefusal({ optedOut: true })

    expect(refusal).toBe(
      "This action belongs to a person who opted out: the exchanges of a person who opted out of prospecting are erased by the owner from the admin (« Effacer les échanges »), never by an agent.",
    )
  })

  it("does not refuse the action of a person who did not opt out", () => {
    const refusal = prospectingActionRefusal({ optedOut: false })

    expect(refusal).toBeNull()
  })
})
