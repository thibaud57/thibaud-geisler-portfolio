import { Archive, CircleCheck, CirclePause, CircleX, Clock, Hand, Inbox, Send } from "lucide-react"

import type { OpportunityStatus, WorkMode } from "@/generated/prisma/client"
import type { RelatedHref } from "@/lib/admin/related-links"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import { WORK_MODE_LABELS } from "@/lib/contract-terms"
import { toLinkMarker } from "@/lib/crm/link-marker"
import { formatEuros } from "@/lib/currency"
import { formatMonthYear } from "@/lib/date-time"
import type { IconComponent } from "@/lib/icons"
import { tintedIcons } from "@/lib/tinted-icon"

export const OPPORTUNITY_STATUS_LABELS: Record<OpportunityStatus, string> = {
  PROPOSEE: "Proposée",
  EN_PROCESS: "En process",
  OFFRE_RECUE: "Offre reçue",
  EN_PAUSE: "En pause",
  ACCEPTEE: "Acceptée",
  REFUSEE: "Refusée",
  DECLINEE: "Déclinée",
  ABANDONNEE: "Abandonnée",
}

export const OPPORTUNITY_STATUS_ICONS: Record<OpportunityStatus, IconComponent | null> =
  tintedIcons({
    PROPOSEE: [Send, "muted"],
    EN_PROCESS: [Clock, "info"],
    OFFRE_RECUE: [Inbox, "primary"],
    EN_PAUSE: [CirclePause, "warning"],
    ACCEPTEE: [CircleCheck, "success"],
    REFUSEE: [CircleX, "destructive"],
    DECLINEE: [Hand, "muted"],
    ABANDONNEE: [Archive, "destructive"],
  })

export const OPPORTUNITY_FIELD_LABELS = {
  title: "Intitulé",
  role: "Rôle",
  status: "Statut",
  referrerId: "Apporteur",
  intermediaryId: "ESN",
  clientId: "Client final",
  dailyRate: "TJM",
  contract: "Contrat",
  workMode: "Mode de travail",
  daysPerWeek: "Jours par semaine",
  rhythm: "Rythme",
  onSiteDays: "Jours sur site",
  zone: "Localité",
  startMonth: "Démarrage",
  durationMonths: "Durée",
  notes: "Notes",
  details: "Détails",
} as const

export function formatStartMonth(date: Date | null): string | null {
  return date ? formatMonthYear(date) : null
}

export function toMonthValue(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
}

// Règles croisées de l'opportunité, partagées par le formulaire et le domaine : un champ absent (`null`) ne contredit rien.
export const isClientIntermediary = (
  clientId: string | null,
  intermediaryId: string | null,
): boolean => clientId !== null && clientId === intermediaryId

export const exceedsDaysPerWeek = (
  onSiteDays: number | null,
  daysPerWeek: number | null,
): boolean => onSiteDays !== null && daysPerWeek !== null && onSiteDays > daysPerWeek

export const OPPORTUNITY_SECTION_TITLES = {
  opportunity: "Opportunité",
  conditions: "Conditions",
  calendar: "Calendrier",
  relations: "Relations",
  notes: "Notes",
  details: "Détails",
  interviews: "Entretiens",
} as const

export function formatDailyRate(rate: number | null): string | null {
  return rate === null ? null : formatEuros(rate)
}

export function formatDuration(months: number | null): string | null {
  return months === null ? null : `${months} mois`
}

const DAY_COUNT = new Intl.NumberFormat("fr-FR")

export function formatDayCount(days: number): string {
  return DAY_COUNT.format(days)
}

export function formatDays(days: number): string
export function formatDays(days: number | null): string | null
export function formatDays(days: number | null): string | null {
  return days === null ? null : `${formatDayCount(days)} j`
}

export function rhythmLines(
  daysPerWeek: number | null,
  onSiteDays: number | null,
): StackedLines | null {
  const onSite = onSiteDays === null ? null : `${onSiteDays} j site`
  const days = formatDays(daysPerWeek)
  if (days === null) return onSite === null ? null : { primary: onSite, secondary: null }
  return { primary: days, secondary: onSite }
}

// Rythme d'une mission ou d'une expérience : les jours par semaine, précisés du mode de travail et des jours sur site.
export function weeklyRhythmLines(
  daysPerWeek: number | null,
  workMode: WorkMode | null,
  onSiteDays: number | null,
): StackedLines | null {
  const days = daysPerWeek === null ? null : `${formatDayCount(daysPerWeek)} j / semaine`
  const place = [
    workMode === null ? null : WORK_MODE_LABELS[workMode],
    onSiteDays === null ? null : `${onSiteDays} j sur site`,
  ]
    .filter((part) => part !== null)
    .join(" · ")
  if (days === null) return place === "" ? null : { primary: place, secondary: null }
  return { primary: days, secondary: place === "" ? null : place }
}

export function toOpportunityLink(
  opportunity: {
    id: string
    title: string
    status: OpportunityStatus
    dailyRate: number | null
    startMonth: Date | null
    createdAt: Date
  },
  {
    href,
    metaSuffix,
    idPrefix,
  }: { href: RelatedHref; metaSuffix?: string | null; idPrefix?: string },
) {
  const status = OPPORTUNITY_STATUS_LABELS[opportunity.status]
  return {
    id: idPrefix ? `${idPrefix}-${opportunity.id}` : opportunity.id,
    href,
    label: opportunity.title,
    meta: metaSuffix ? `${status} · ${metaSuffix}` : status,
    trailing: formatDailyRate(opportunity.dailyRate) ?? undefined,
    at: opportunity.startMonth ?? opportunity.createdAt,
    marker: toLinkMarker(OPPORTUNITY_STATUS_ICONS[opportunity.status]),
  }
}
