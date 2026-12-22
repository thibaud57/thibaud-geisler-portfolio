import { CalendarCheck, Clock, FileText } from "lucide-react"

import type { CompanyToolKind } from "@/generated/prisma/client"
import type { IconComponent } from "@/lib/icons"

export const COMPANY_TOOL_KIND_LABELS: Record<CompanyToolKind, string> = {
  PRESENCE: "Présence",
  TEMPS: "Temps",
  AUTRE: "Autre",
}

export const COMPANY_TOOL_KIND_ICONS: Record<CompanyToolKind, IconComponent> = {
  PRESENCE: CalendarCheck,
  TEMPS: Clock,
  AUTRE: FileText,
}

export const ACTIVITY_REPORT_FIELD_LABELS = {
  month: "Mois",
  phaseId: "Phase",
  workedDays: "Jours travaillés",
  sentAt: "Date d'envoi",
  recipientIds: "Envoyé à",
  content: "Contenu",
  pdf: "CRA",
  documents: "Relevés",
  invoice: "Facture",
} as const

export function expectedTools<T extends { id: string }>(
  clientTools: readonly T[],
  contractorTools: readonly T[],
): T[] {
  const clientIds = new Set(clientTools.map((tool) => tool.id))
  return [...clientTools, ...contractorTools.filter((tool) => !clientIds.has(tool.id))]
}

// Outils du client de la mission, puis ceux des cocontractants donnés, chaque outil une fois.
export function expectedToolsFor<T extends { id: string; companyId: string }>(
  tools: readonly T[],
  clientId: string | null,
  contractorIds: readonly string[],
): T[] {
  return expectedTools(
    tools.filter((tool) => tool.companyId === clientId),
    tools.filter((tool) => contractorIds.includes(tool.companyId)),
  )
}

export function missingTools<T extends { id: string }>(
  expected: readonly T[],
  deposited: readonly { toolId: string | null }[],
): T[] {
  const depositedIds = new Set(deposited.map((document) => document.toolId))
  return expected.filter((tool) => !depositedIds.has(tool.id))
}

export function recipientCandidateCompanyIds(mission: {
  clientId: string | null
  intermediaryId: string | null
  contractorIds: readonly string[]
}): string[] {
  const ids = [mission.clientId, mission.intermediaryId, ...mission.contractorIds].filter(
    (id) => id !== null,
  )
  return [...new Set(ids)]
}
