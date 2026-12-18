"use client"

import { History } from "lucide-react"
import { useRouter } from "next/navigation"

import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { contractBadge } from "@/components/features/admin/display/badges"
import { EnumBadge } from "@/components/features/admin/display/EnumBadge"
import { InlineRecordLink } from "@/components/features/admin/display/record-links"
import { DeleteEngagementJournalDialog } from "@/components/features/admin/engagements/DeleteEngagementJournalDialog"
import { journalTargetOf } from "@/components/features/admin/engagements/engagement-journal-target"
import { EngagementJournalFormDialog } from "@/components/features/admin/engagements/EngagementJournalFormDialog"
import { ENGAGEMENT_COLUMN_WIDTHS as WIDTHS } from "@/components/features/admin/engagements/engagement-table-widths"
import { DataTable, type Column } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import {
  actionsColumn,
  enumFacet,
  stackedLinesCell,
} from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import type { Facet } from "@/lib/admin/facets"
import { engagementPagePath } from "@/lib/admin/routes"
import {
  ENGAGEMENT_FIELD_LABELS as LABELS,
  engagementRoleLines,
  engagementSubject,
  JOURNAL_WRITTEN_BADGE,
} from "@/lib/crm/engagements"
import { OPPORTUNITY_FIELD_LABELS } from "@/lib/crm/opportunities"
import { CONTRACT_STATUS_LABELS, CONTRACT_STATUSES } from "@/lib/contract-terms"
import { viaLabelOf } from "@/lib/missions/mission-view"
import { MISSION_LINK_LABEL } from "@/lib/missions/missions"
import type { EngagementRow } from "@/server/queries/engagements"

function rowActions(engagement: EngagementRow) {
  const subject = engagementSubject(engagement)
  const target = journalTargetOf(engagement)
  return (
    <>
      <EngagementJournalFormDialog
        engagement={target}
        trigger={<EditRowButton label={`Modifier le journal de ${subject}`} />}
      />
      <DeleteEngagementJournalDialog engagement={target} variant="row" />
    </>
  )
}

function trackingCell({ missionHref, projects }: EngagementRow) {
  const links = [
    ...(missionHref ? [{ key: "mission", href: missionHref, label: MISSION_LINK_LABEL }] : []),
    ...projects.map(({ id, href, title }) => ({
      key: id,
      href,
      label: title,
    })),
  ]
  return links.length === 0 ? null : (
    <span className="inline-flex flex-wrap gap-x-3 gap-y-1">
      {links.map(({ key, href, label }) => (
        <InlineRecordLink key={key} href={href}>
          {label}
        </InlineRecordLink>
      ))}
    </span>
  )
}

const COLUMNS: readonly Column<EngagementRow>[] = [
  {
    key: "engagement",
    header: LABELS.engagement,
    width: WIDTHS.engagement,
    identity: true,
    sortValue: (engagement) => engagementSubject(engagement),
    searchValue: (engagement) =>
      [
        engagement.title,
        engagement.company?.name,
        engagement.via,
        engagement.role,
        engagement.journalFields.exitRole,
      ].join(" "),
    cell: (engagement) => (
      <TitleCell
        title={engagementSubject(engagement)}
        subtitle={viaLabelOf(engagement.via)}
        leading={<CompanyLogoTile logoFilename={engagement.company?.logoFilename ?? null} />}
      />
    ),
  },
  {
    key: "contract",
    header: OPPORTUNITY_FIELD_LABELS.contract,
    width: WIDTHS.contract,
    cell: contractBadge,
  },
  {
    key: "role",
    header: OPPORTUNITY_FIELD_LABELS.role,
    width: WIDTHS.role,
    cell: (engagement) => stackedLinesCell(engagementRoleLines(engagement)),
  },
  {
    key: "period",
    header: LABELS.period,
    width: WIDTHS.period,
    sortValue: ({ period }) => period.start?.getTime() ?? 0,
    cell: ({ periodLines }) => stackedLinesCell(periodLines),
  },
  {
    key: "journal",
    header: LABELS.journal,
    width: WIDTHS.journal,
    // Sans bilan écrit : null, DataTable pose EmptyValue.
    cell: ({ journal }) =>
      journal === "written" ? (
        <EnumBadge label={JOURNAL_WRITTEN_BADGE.label} icon={JOURNAL_WRITTEN_BADGE.icon} />
      ) : null,
  },
  {
    key: "tracking",
    header: LABELS.tracking,
    width: WIDTHS.tracking,
    cell: trackingCell,
  },
  actionsColumn(rowActions),
]

const FACETS: readonly Facet<EngagementRow, "contract">[] = [
  enumFacet(
    "contract",
    OPPORTUNITY_FIELD_LABELS.contract,
    CONTRACT_STATUSES,
    CONTRACT_STATUS_LABELS,
    (engagement) => engagement.contract,
  ),
]

export function EngagementsTable({ engagements }: { engagements: readonly EngagementRow[] }) {
  const router = useRouter()

  return (
    <DataTable
      rows={engagements}
      columns={COLUMNS}
      getRowId={(engagement) => engagement.id}
      searchPlaceholder="Rechercher une expérience ou une entreprise"
      noun="expérience"
      onRowClick={(engagement) => {
        router.push(engagementPagePath(engagement.id))
      }}
      rowLabel={engagementSubject}
      facets={FACETS}
      empty={{
        icon: History,
        title: "Aucune expérience",
        description: "Une expérience arrive ici dès qu'une opportunité est acceptée.",
      }}
    />
  )
}
