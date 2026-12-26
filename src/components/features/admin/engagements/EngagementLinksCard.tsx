import { Building2, CalendarCheck, ClipboardList, Handshake } from "lucide-react"

import { publicProjectLinks } from "@/components/features/admin/detail/public-project-links"
import { RelatedLinksCard } from "@/components/features/admin/detail/RelatedLinksCard"
import type { RelatedLink } from "@/lib/admin/related-links"
import { toLinkMarker } from "@/lib/crm/link-marker"
import { formatEuros } from "@/lib/currency"
import { MISSION_LINK_LABEL } from "@/lib/missions/missions"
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
    ...publicProjectLinks(projects),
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
