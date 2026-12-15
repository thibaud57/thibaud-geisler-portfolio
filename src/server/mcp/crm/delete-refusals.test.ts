import { describe, expect, it } from "vitest"

import type { LeadDeletionFacts } from "@/server/queries/leads"

import { contactRefusal, leadRefusal, prospectingActionRefusal } from "./delete-refusals"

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
    const refusal = contactRefusal({ label: "Jane Doe", interviewCount: 1, referredCount: 1 })

    expect(refusal).toContain("crm_update (entity interview)")
    expect(refusal).toContain("crm_update (entity opportunity)")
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
