import {
  Archive,
  Building2,
  CircleCheck,
  Handshake,
  House,
  Landmark,
  Moon,
  Network,
  Store,
} from "lucide-react"

import type {
  CompanySector,
  CompanySize,
  CompanyType,
  ContractDocumentKind,
  OpportunityStatus,
  ProjectType,
} from "@/generated/prisma/client"
import type { CompanyRelationDisplayStatus } from "@/lib/crm/company-relation-status"
import type { IconComponent } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import type { CompanyInput } from "@/lib/schemas/company"
import { OPPORTUNITY_FIELD_LABELS } from "@/lib/crm/opportunities"
import { CONTRACT_DOCUMENT_KIND_LABELS } from "@/lib/missions/contract-documents"
import { formatList } from "@/lib/text"
import { tintedIcons } from "@/lib/tinted-icon"

export const COMPANY_SECTOR_LABELS: Record<CompanySector, string> = {
  ASSURANCE: "Assurance",
  FINTECH: "Fintech",
  SAAS: "SaaS",
  SERVICES_RH: "Services RH",
  ESN_CONSEIL: "ESN / Conseil",
  LOGICIELS_ENTREPRISE: "Logiciels d'entreprise",
  ECOMMERCE: "E-commerce",
  IA_AUTOMATISATION: "IA / Automatisation",
  MARKETING_COMMUNICATION: "Marketing / Communication",
  BANQUE: "Banque",
  INDUSTRIE: "Industrie",
  HEALTHTECH: "Healthtech",
  SECTEUR_PUBLIC: "Secteur public",
  AUTRE: "Autre",
}

// Catégories légales (INSEE, décret n° 2008-1354) : le nom court tient dans un badge, l'effectif passe en tooltip.
export const COMPANY_SIZE_LABELS: Record<CompanySize, string> = {
  TPE: "TPE",
  PME: "PME",
  ETI: "ETI",
  GROUPE: "Grande entreprise",
}

export const COMPANY_SIZE_HEADCOUNTS: Record<CompanySize, string> = {
  TPE: "Moins de 10 salariés",
  PME: "10 à 249 salariés",
  ETI: "250 à 4 999 salariés",
  GROUPE: "5 000 salariés et plus",
}

export const COMPANY_TYPE_LABELS: Record<CompanyType, string> = {
  CLIENT_FINAL: "Client final",
  ESN_RECRUTEMENT: "ESN / Recrutement",
  PARTENAIRE: "Partenaire",
  MA_SOCIETE: "Ma société",
  FOURNISSEUR: "Fournisseur",
  ETABLISSEMENT_FINANCIER: "Établissement financier",
}

// La société du propriétaire : son entité légale est celle de l'éditeur du site, fermée aux agents.
export const isOwnerCompany = (types: readonly CompanyType[]): boolean =>
  types.includes("MA_SOCIETE")

export const COMPANY_TYPE_ICONS: Record<CompanyType, IconComponent | null> = {
  CLIENT_FINAL: Building2,
  ESN_RECRUTEMENT: Network,
  PARTENAIRE: Handshake,
  MA_SOCIETE: House,
  FOURNISSEUR: Store,
  ETABLISSEMENT_FINANCIER: Landmark,
}

export const RELATION_STATUS_LABELS: Record<CompanyRelationDisplayStatus, string> = {
  ACTIVE: "Active",
  DORMANTE: "Dormante",
  ARCHIVEE: "Archivée",
}

export const COMPANY_STATUS_ICONS: Record<CompanyRelationDisplayStatus, IconComponent | null> =
  tintedIcons({
    ACTIVE: [CircleCheck, "success"],
    DORMANTE: [Moon, "warning"],
    ARCHIVEE: [Archive, "muted"],
  })

export const COMPANY_SECTION_TITLES = {
  identity: "Identité",
  classification: "Classification",
  details: "Détails",
  relation: "Relation",
  logo: "Logo",
  notes: "Notes",
  legalEntity: "Entité légale",
  leads: "Leads",
  contacts: "Contacts",
  opportunities: "Opportunités",
} as const

export const COMPANY_FIELD_LABELS = {
  slug: "Slug",
  name: "Nom",
  websiteUrl: "Site web",
  sectors: "Secteurs",
  size: "Taille",
  legalEntity: "Entité légale",
  types: "Types",
  relationStatus: "Statut de la relation",
  tools: "Outils des relevés",
  worked: "Travaillée",
  projects: "Projets",
  firstContactAt: "Premier contact",
  lastInteractionAt: "Dernière interaction",
  endClients: "Clients finaux",
  zones: "Localités",
  run: "Run",
  notes: "Notes",
  details: "Détails",
} as const

export interface EndClient {
  id: string
  name: string
}

// Rien n'est écrit : le client final se lit sur les opportunités gagnées, jamais saisi sur l'ESN.
export function joinedEndClients(company: {
  opportunitiesAsIntermediary: readonly {
    status: OpportunityStatus
    client: EndClient | null
  }[]
}): EndClient[] {
  const clients = new Map<string, EndClient>()
  for (const opportunity of company.opportunitiesAsIntermediary) {
    if (opportunity.status === "ACCEPTEE" && opportunity.client) {
      clients.set(opportunity.client.id, {
        id: opportunity.client.id,
        name: opportunity.client.name,
      })
    }
  }
  return [...clients.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"))
}

export function hasAcceptedOpportunity(company: {
  opportunitiesAsIntermediary: readonly { status: OpportunityStatus }[]
  opportunitiesAsClient: readonly { status: OpportunityStatus }[]
}): boolean {
  return (
    company.opportunitiesAsIntermediary.some((opportunity) => opportunity.status === "ACCEPTEE") ||
    company.opportunitiesAsClient.some((opportunity) => opportunity.status === "ACCEPTEE")
  )
}

// Un projet personnel crée aussi un ClientMeta (ma société) : seul un projet CLIENT compte.
export function countClientProjects(
  clientMetas: readonly { project: { type: ProjectType } }[],
): number {
  return clientMetas.filter((meta) => meta.project.type === "CLIENT").length
}

export function isWorkedCompany(company: {
  clientProjectCount: number
  opportunitiesAsIntermediary: readonly { status: OpportunityStatus }[]
  opportunitiesAsClient: readonly { status: OpportunityStatus }[]
}): boolean {
  return company.clientProjectCount > 0 || hasAcceptedOpportunity(company)
}

export function companyCrmFields(data: Partial<CompanyInput>) {
  return {
    types: data.types,
    relationStatus: data.relationStatus,
    zones: data.zones,
    notes: data.notes,
    details: data.details,
  }
}

type CompanyFieldKey = Exclude<keyof CompanyInput, `legalEntity${string}`>

// Une création garde `slug` et `name` obligatoires, un patch les laisse `undefined`, que Prisma ignore.
export function companyFields<T extends Partial<CompanyInput>>(data: T): Pick<T, CompanyFieldKey>
export function companyFields(
  data: Partial<CompanyInput>,
): Pick<Partial<CompanyInput>, CompanyFieldKey> {
  return {
    slug: data.slug,
    name: data.name,
    sectors: data.sectors,
    size: data.size,
    websiteUrl: data.websiteUrl,
    logoFilename: data.logoFilename,
    ...companyCrmFields(data),
  }
}

export function isEsn(company: { types: readonly CompanyType[] }): boolean {
  return company.types.includes("ESN_RECRUTEMENT")
}

// Une entreprise peut être l'ESN d'une opportunité et le client final d'une autre : chaque ligne dit son rôle.
export function companyOpportunities<T>(company: {
  opportunitiesAsIntermediary: readonly T[]
  opportunitiesAsClient: readonly T[]
}): { opportunity: T; role: string }[] {
  return [
    ...company.opportunitiesAsIntermediary.map((opportunity) => ({
      opportunity,
      role: OPPORTUNITY_FIELD_LABELS.intermediaryId,
    })),
    ...company.opportunitiesAsClient.map((opportunity) => ({
      opportunity,
      role: OPPORTUNITY_FIELD_LABELS.clientId,
    })),
  ]
}

// Pièces, phases, factures, dépenses, prêts, placements et comptes bancaires ne se lisent qu'à la suppression : le refus préalable de l'écran les omet.
interface CompanyCauses {
  opportunities: readonly { title: string; role: "client" | "intermediary" }[]
  projects: readonly { titleFr: string }[]
  contractDocuments?: readonly { kind: ContractDocumentKind; reference: string | null }[]
  phases?: readonly { label: string }[]
  invoices?: readonly { number: string }[]
  expenses?: readonly { name: string }[]
  loans?: readonly { name: string }[]
  placements?: readonly { name: string }[]
  bankAccounts?: readonly { name: string }[]
}

// L'ordre des clés est celui de la phrase.
const CAUSE_NOUNS = {
  projects: ["projet", "projets"],
  opportunities: ["opportunité", "opportunités"],
  contractDocuments: ["pièce contractuelle", "pièces contractuelles"],
  phases: ["phase", "phases"],
  invoices: ["facture", "factures"],
  expenses: ["dépense", "dépenses"],
  loans: ["prêt", "prêts"],
  placements: ["placement", "placements"],
  bankAccounts: ["compte", "comptes"],
} as const satisfies Record<keyof CompanyCauses, readonly [string, string]>

// « 1 projet, 2 opportunités et 1 phase » : la virgule sépare, « et » ferme la liste.
export function companyLinksLabel(counts: Partial<Record<keyof CompanyCauses, number>>): string {
  const parts = keysOf(CAUSE_NOUNS).flatMap((cause) => {
    const count = counts[cause] ?? 0
    const [singular, plural] = CAUSE_NOUNS[cause]
    return count === 0 ? [] : [`${count} ${count > 1 ? plural : singular}`]
  })
  return formatList(parts)
}

const IN_USE_ROLE_LABELS = {
  client: OPPORTUNITY_FIELD_LABELS.clientId,
  intermediary: OPPORTUNITY_FIELD_LABELS.intermediaryId,
} as const

// Refus d'une suppression : nomme les opportunités et les projets qui retiennent l'entreprise. Sans cause lisible (contrainte hors des liens nommés), une phrase générique.
export function companyInUseReason({
  opportunities,
  projects,
  contractDocuments = [],
  phases = [],
  invoices = [],
  expenses = [],
  loans = [],
  placements = [],
  bankAccounts = [],
}: CompanyCauses): string {
  const links = companyLinksLabel({
    projects: projects.length,
    opportunities: opportunities.length,
    contractDocuments: contractDocuments.length,
    phases: phases.length,
    invoices: invoices.length,
    expenses: expenses.length,
    loans: loans.length,
    placements: placements.length,
    bankAccounts: bankAccounts.length,
  })
  if (links === "") {
    return "Cette entreprise est rattachée à des projets ou des opportunités et ne peut pas être supprimée."
  }

  const details = [
    opportunities.length > 0
      ? `Opportunités : ${opportunities.map(({ title, role }) => `${title} (${IN_USE_ROLE_LABELS[role]})`).join(", ")}.`
      : null,
    projects.length > 0 ? `Projets : ${projects.map(({ titleFr }) => titleFr).join(", ")}.` : null,
    contractDocuments.length > 0
      ? `Pièces contractuelles : ${contractDocuments
          .map(({ kind, reference }) =>
            [CONTRACT_DOCUMENT_KIND_LABELS[kind], reference]
              .filter((part) => part !== null)
              .join(" "),
          )
          .join(", ")}.`
      : null,
    phases.length > 0 ? `Phases : ${phases.map(({ label }) => label).join(", ")}.` : null,
    invoices.length > 0 ? `Factures : ${invoices.map(({ number }) => number).join(", ")}.` : null,
    expenses.length > 0 ? `Dépenses : ${expenses.map(({ name }) => name).join(", ")}.` : null,
    loans.length > 0 ? `Prêts : ${loans.map(({ name }) => name).join(", ")}.` : null,
    placements.length > 0 ? `Placements : ${placements.map(({ name }) => name).join(", ")}.` : null,
    bankAccounts.length > 0
      ? `Comptes : ${bankAccounts.map(({ name }) => name).join(", ")}.`
      : null,
  ].filter((part): part is string => part !== null)

  return [
    `Cette entreprise est rattachée à ${links} et ne peut pas être supprimée.`,
    ...details,
  ].join(" ")
}

const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title)

// Seul assemblage des causes d'une suppression, lu par l'écran et par les agents : le client puis l'intermédiaire, chacun par titre, les projets par slug.
export function companyDeletionCauses<O extends { title: string }, P extends { slug: string }>({
  client,
  intermediary,
  projects,
}: {
  client: readonly O[]
  intermediary: readonly O[]
  projects: readonly P[]
}): {
  opportunities: (O & { role: "client" | "intermediary" })[]
  projects: P[]
} {
  return {
    opportunities: [
      ...client
        .toSorted(byTitle)
        .map((opportunity) => ({ ...opportunity, role: "client" as const })),
      ...intermediary
        .toSorted(byTitle)
        .map((opportunity) => ({ ...opportunity, role: "intermediary" as const })),
    ],
    projects: projects.toSorted((a, b) => a.slug.localeCompare(b.slug)),
  }
}

export const OWNER_COMPANY_DENIAL = "Votre propre entreprise ne se supprime pas."

// Refus préalable de l'écran : même texte que le refus tardif, composé depuis la ligne de l'entreprise. Nul quand rien ne la retient.
export function companyDeletionDenial(company: {
  types: readonly CompanyType[]
  opportunitiesAsClient: readonly { title: string }[]
  opportunitiesAsIntermediary: readonly { title: string }[]
  linkedProjects: readonly { slug: string; titleFr: string }[]
}): string | null {
  if (isOwnerCompany(company.types)) return OWNER_COMPANY_DENIAL
  const causes = companyDeletionCauses({
    client: company.opportunitiesAsClient,
    intermediary: company.opportunitiesAsIntermediary,
    projects: company.linkedProjects,
  })
  return causes.opportunities.length === 0 && causes.projects.length === 0
    ? null
    : companyInUseReason(causes)
}
