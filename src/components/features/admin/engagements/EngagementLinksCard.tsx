import { Building2, CalendarCheck, ClipboardList, FolderKanban, Handshake } from "lucide-react"

import { RelatedLinksCard } from "@/components/features/admin/detail/RelatedLinksCard"
import type { RelatedLink } from "@/lib/admin/related-links"
import { toLinkMarker } from "@/lib/crm/link-marker"
import { formatEuros } from "@/lib/currency"
import { MISSION_LINK_LABEL } from "@/lib/missions/missions"
import { PROJECT_STATUS_LABELS } from "@/lib/projects"
import type { EngagementPageData } from "@/server/queries/engagements"

const countLabel = (count: number, one: string, many: string): string =>
  `${count} ${count > 1 ? many : one}`

function linksOf(engagement: EngagementPageData): RelatedLink[] {
  const { missionHref, missionTracking, projects, company, companyHref } = engagement
  return [
    ...(missionHref && missionTracking
      ? [
          {
            id: "mission",
            href: missionHref,
            label: MISSION_LINK_LABEL,
            meta: [
              countLabel(missionTracking.counts.phases, "phase", "phases"),
              countLabel(missionTracking.counts.workstreams, "chantier", "chantiers"),
            ].join(" · "),
            marker: toLinkMarker(ClipboardList),
          },
          {
            id: "reports",
            href: missionTracking.reportsHref,
            label: "CRA",
            meta: [
              countLabel(missionTracking.counts.activityReports, "CRA", "CRA"),
              ...(missionTracking.billedHtCents === null
                ? []
                : [`${formatEuros(missionTracking.billedHtCents / 100)} facturés`]),
            ].join(" · "),
            marker: toLinkMarker(CalendarCheck),
          },
        ]
      : []),
    ...projects.map((project) => ({
      id: project.id,
      href: project.href,
      label: project.title,
      meta: `Projet public · ${PROJECT_STATUS_LABELS[project.status]}`,
      marker: toLinkMarker(FolderKanban),
    })),
    {
      id: "opportunity",
      href: engagement.opportunityHref,
      label: "Opportunité acceptée",
      meta: "CRM",
      marker: toLinkMarker(Handshake),
    },
    ...(company && companyHref
      ? [
          {
            id: "company",
            href: companyHref,
            label: company.name,
            meta: "Fiche entreprise",
            marker: toLinkMarker(Building2),
          },
        ]
      : []),
  ]
}

export function EngagementLinksCard({ engagement }: { engagement: EngagementPageData }) {
  return (
    <RelatedLinksCard
      title="Fiches rattachées"
      links={linksOf(engagement)}
      emptyText="Aucune fiche rattachée."
    />
  )
}
