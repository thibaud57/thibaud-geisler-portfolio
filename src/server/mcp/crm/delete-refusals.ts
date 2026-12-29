import "server-only"

import type { InterviewStatus, OpportunityStatus } from "@/generated/prisma/client"
import { zonedIsoDay } from "@/lib/date-time"
import type { CompanyDeletionFacts } from "@/server/queries/companies"
import type { ContactDeletionFacts } from "@/server/queries/contacts"
import type { LeadDeletionFacts } from "@/server/queries/leads"

const plural = (noun: string): string =>
  noun.endsWith("y") ? `${noun.slice(0, -1)}ies` : `${noun}s`

const counted = (count: number, noun: string): string =>
  `${count} ${count === 1 ? noun : plural(noun)}`

const FIX_INTERVIEWS =
  "remove it from correspondentIds of each one first with crm_update (entity interview)"
const FIX_REFERRALS = "clear referrerId of each one first with crm_update (entity opportunity)"

// Nul quand aucune cause : sinon `message` compose la phrase depuis les causes jointes.
const refusalOf = (
  causes: readonly string[],
  message: (joined: string) => string,
): string | null => (causes.length === 0 ? null : message(causes.join("; ")))

// Les liens d'une personne que le contact et le lead partagent. `fixes` ajoute à chaque cause l'outil qui la détache : un lead en conservation n'en reçoit pas.
const personLinkCauses = (
  {
    interviewCount,
    referredCount,
  }: {
    interviewCount: number
    referredCount: number
  },
  fixes: boolean,
): string[] => [
  ...(interviewCount > 0
    ? [
        `it is a correspondent of ${counted(interviewCount, "interview")}${fixes ? `: ${FIX_INTERVIEWS}` : ""}`,
      ]
    : []),
  ...(referredCount > 0
    ? [`it brought ${counted(referredCount, "opportunity")}${fixes ? `: ${FIX_REFERRALS}` : ""}`]
    : []),
]

// Un CRA non envoyé se détache par `recipientIds` ; un CRA envoyé garde sa liste, le contact y reste : seul l'admin tranche.
function reportCauses(reports: ContactDeletionFacts["reports"]): string[] {
  const unsent = reports.filter(({ sent }) => !sent)
  const sent = reports.filter(({ sent: isSent }) => isSent)
  return [
    ...(unsent.length > 0
      ? [
          `it is a recipient of ${counted(unsent.length, "unsent activity report")} (${listed(unsent.map(({ id, month }) => `${month} (${id})`))}): remove it from recipientIds with missions_update (entity activity-report)`,
        ]
      : []),
    ...(sent.length > 0
      ? [
          `it is a recipient of ${counted(sent.length, "sent activity report")} (${listed(sent.map(({ id, month }) => `${month} (${id})`))}): a sent report keeps its recipients, so only the owner can delete this contact, from the admin`,
        ]
      : []),
  ]
}

export function contactRefusal(facts: ContactDeletionFacts): string | null {
  return refusalOf(
    [...personLinkCauses(facts, true), ...reportCauses(facts.reports)],
    (causes) =>
      `This contact is still tied to other records: ${causes}. Then call crm_delete again.`,
  )
}

export const OWNER_COMPANY_REFUSAL =
  "This is the company of the owner (type MA_SOCIETE): it is never deleted, by an agent or in the admin."

type CompanyLinks = Pick<
  CompanyDeletionFacts,
  | "persons"
  | "opportunities"
  | "projects"
  | "contractDocuments"
  | "phases"
  | "invoices"
  | "expenses"
  | "loans"
  | "placements"
  | "bankAccounts"
>

const listed = (items: readonly string[]): string => items.join(", ")

// Les causes, toutes ensemble : l'agent les détache en une passe. Nul quand rien ne retient l'entreprise.
export function companyLinksRefusal({
  persons,
  opportunities,
  projects,
  contractDocuments,
  phases,
  invoices,
  expenses,
  loans,
  placements,
  bankAccounts,
}: CompanyLinks): string | null {
  const causes = [
    ...(persons.length > 0
      ? [
          `${counted(persons.length, "person")} (${listed(persons.map(({ id, name }) => `${name} (${id})`))}): set companyId to null with crm_update (entity lead or contact)`,
        ]
      : []),
    ...(opportunities.length > 0
      ? [
          `${counted(opportunities.length, "opportunity")} (${listed(opportunities.map(({ id, title, role }) => `"${title}" (${id}, ${role})`))}): set clientId or intermediaryId, whichever holds this company, to null with crm_update (entity opportunity)`,
        ]
      : []),
    ...(projects.length > 0
      ? [
          `${counted(projects.length, "project")} (${listed(projects.map(({ id, slug }) => `${slug} (${id})`))}): give each another company with portfolio_update (field companyId)`,
        ]
      : []),
    ...(phases.length > 0
      ? [
          `${counted(phases.length, "mission phase")} (${listed(phases.map(({ id, label }) => `"${label}" (${id})`))}): give each another contractorId with missions_update (entity phase), or delete it with missions_delete`,
        ]
      : []),
    ...(invoices.length > 0
      ? [
          `${counted(invoices.length, "invoice")} (${listed(invoices.map(({ id, number }) => `${number} (${id})`))}): the contractor of an invoice is fixed at creation, so these invoices have to be deleted first, with comptabilite_delete (entity invoice) or by the owner in the admin`,
        ]
      : []),
    ...(contractDocuments.length > 0
      ? [
          `${counted(contractDocuments.length, "contract document")} (${listed(contractDocuments.map(({ id, kind, reference }) => `${[kind, reference].filter((part) => part !== null).join(" ")} (${id})`))}): no tool deletes a contract document, so the owner removes it from the admin`,
        ]
      : []),
    // Le nombre seul : une clé du seul CRM ne lit aucun libellé des finances.
    ...(expenses.length > 0
      ? [
          `${counted(expenses.length, "budget expense")}: set companyId to null with finances_update (entity expense), or the owner detaches ${expenses.length === 1 ? "it" : "them"} in the admin`,
        ]
      : []),
    ...(loans.length > 0
      ? [
          `${counted(loans.length, "loan")}: give each another companyId with finances_update (entity loan), or the owner changes the lender of ${loans.length === 1 ? "the loan or deletes it" : "the loans or deletes them"} in the admin`,
        ]
      : []),
    ...(placements.length > 0
      ? [
          `${counted(placements.length, "placement")}: give each another companyId with finances_update (entity placement), or the owner changes the institution of ${placements.length === 1 ? "the placement or deletes it" : "the placements or deletes them"} in the admin`,
        ]
      : []),
    ...(bankAccounts.length > 0
      ? [
          `${counted(bankAccounts.length, "bank account")}: give each another companyId with finances_update (entity bank-account), or the owner changes the bank of ${bankAccounts.length === 1 ? "the account or deletes it" : "the accounts or deletes them"} in the admin`,
        ]
      : []),
  ]
  return refusalOf(
    causes,
    (joined) =>
      `This company is still linked: ${joined}. Once every link is removed, call crm_delete again.`,
  )
}

export function companyRefusal(facts: CompanyDeletionFacts): string | null {
  return facts.isOwner ? OWNER_COMPANY_REFUSAL : companyLinksRefusal(facts)
}

const CLOSED_OPPORTUNITY_STATUSES: readonly OpportunityStatus[] = [
  "ACCEPTEE",
  "REFUSEE",
  "DECLINEE",
  "ABANDONNEE",
]

const opportunityRefusalMessage = (joined: string): string =>
  `This opportunity cannot be deleted: ${joined}. Then call crm_delete again.`

// Refus de structure `has_journal` du domaine, que `current` ne lit pas : même phrase que celle des causes de `opportunityRefusal`.
export const OPPORTUNITY_HAS_JOURNAL_REFUSAL = opportunityRefusalMessage(
  "it carries an engagement journal: a written journal is deleted by the owner only, from the admin; an empty one with crm_delete (entity engagement-journal)",
)

export function opportunityRefusal(facts: {
  status: OpportunityStatus
  interviews: readonly { id: string }[]
}): string | null {
  const causes = [
    ...(CLOSED_OPPORTUNITY_STATUSES.includes(facts.status)
      ? [
          `its status is ${facts.status}: a closed opportunity is the record of a decision. If the status is wrong, change it with crm_update (entity opportunity) first`,
        ]
      : []),
    ...(facts.interviews.length > 0
      ? [
          `it has ${counted(facts.interviews.length, "interview")} (${listed(facts.interviews.map(({ id }) => id))}): delete each one first with crm_delete (entity interview)`,
        ]
      : []),
  ]
  return refusalOf(causes, opportunityRefusalMessage)
}

// Un journal qui porte du contenu est celui du propriétaire : seul l'admin le supprime, ses notes avec lui.
export function engagementJournalRefusal(facts: {
  exitRole: boolean
  endMonth: boolean
  written: boolean
  noteCount: number
}): string | null {
  const holdsContent = facts.exitRole || facts.endMonth || facts.written || facts.noteCount > 0
  return holdsContent
    ? "An engagement journal that holds content is kept: only the owner deletes it, from the admin."
    : null
}

// L'effacement des échanges d'une personne opposée est un geste de l'admin, jamais d'un agent.
const ERASE_IN_ADMIN =
  "the exchanges of a person who opted out of prospecting are erased by the owner from the admin (« Effacer les échanges »), never by an agent"

export function interviewRefusal(facts: {
  status: InterviewStatus
  hasOptedOutCorrespondent: boolean
}): string | null {
  const causes = [
    ...(facts.status === "FAIT"
      ? [
          "its status is FAIT: a held interview sets the last contact of its correspondents, so it counts toward their retention. If it was recorded by mistake, set its status with crm_update (entity interview) first",
        ]
      : []),
    ...(facts.hasOptedOutCorrespondent ? [ERASE_IN_ADMIN] : []),
  ]
  return refusalOf(
    causes,
    (joined) => `This interview cannot be deleted: ${joined}. Then call crm_delete again.`,
  )
}

export const prospectingActionRefusal = (facts: { optedOut: boolean }): string | null =>
  facts.optedOut ? `This action belongs to a person who opted out: ${ERASE_IN_ADMIN}.` : null

// Refus propres aux agents : l'admin purge à la main, un agent n'efface jamais une trace pendant sa conservation. Les causes ne se détachent pas : supprimer une action envoyée ou un entretien tenu ferait reculer le dernier contact et échoir la conservation.
export function leadRefusal(facts: LeadDeletionFacts): string | null {
  // Une fois la conservation échue, aucun refus ne joue : c'est la purge du registre (Traitement 7).
  if (facts.retentionOver) return null

  const causes = [
    ...(facts.optedOut
      ? ["the person opted out of prospecting and stays on the opt-out list until then"]
      : []),
    ...(facts.status === "PERDU" || facts.status === "HORS_ICP"
      ? [`its status is ${facts.status}: the record is the trace that stops a duplicate`]
      : []),
    ...(facts.actionCount > 0
      ? [`it has ${counted(facts.actionCount, "prospecting action")}`]
      : []),
    ...personLinkCauses(facts, false),
  ]

  // findLeadsPage exclut les personnes opposées : le filtre ne les liste jamais.
  const listing = facts.optedOut
    ? ""
    : ", and crm_query with the entity lead and the filter retentionOver lists the leads in that case"
  return refusalOf(
    causes,
    (joined) =>
      `This lead is kept until the end of its retention period, ${zonedIsoDay(facts.retentionEnd)}: ${joined}. The record stays as a trace until then. From that day it can be deleted${listing}.`,
  )
}
