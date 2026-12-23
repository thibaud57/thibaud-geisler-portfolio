import { Building2, ClipboardList, Handshake } from "lucide-react"

import { publicProjectLinks } from "@/components/features/admin/detail/public-project-links"
import { RelatedLinksCard } from "@/components/features/admin/detail/RelatedLinksCard"
import type { RelatedLink } from "@/lib/admin/related-links"
import { toLinkMarker } from "@/lib/crm/link-marker"
import { MISSION_LINK_LABEL } from "@/lib/missions/missions"
import type { EngagementPageData } from "@/server/queries/engagements"

const countLabel = (count: number, one: string, many: string): string =>
  `${count} ${count > 1 ? many : one}`

function linksOf(engagement: EngagementPageData): RelatedLink[] {
  const { missionHref, missionCounts, projects, company, companyHref } = engagement
  return [
    ...(missionHref && missionCounts
      ? [
          {
            id: "mission",
            href: missionHref,
            label: MISSION_LINK_LABEL,
            meta: [
              countLabel(missionCounts.phases, "phase", "phases"),
              countLabel(missionCounts.activityReports, "CRA", "CRA"),
              countLabel(missionCounts.workstreams, "chantier", "chantiers"),
            ].join(" · "),
            marker: toLinkMarker(ClipboardList),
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
