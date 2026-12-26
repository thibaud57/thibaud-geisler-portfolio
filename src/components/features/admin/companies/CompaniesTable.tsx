"use client"

import { useCallback, useMemo, useState } from "react"
import { Building2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { StopRunDialog } from "@/components/features/admin/agents/StopRunDialog"
import { useJobRowActions } from "@/components/features/admin/agents/use-job-row-actions"
import { RunGlyph } from "@/components/features/admin/agents/RunGlyph"
import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { DataTable, type Column } from "@/components/features/admin/table/DataTable"
import type { Facet } from "@/lib/admin/facets"
import type { DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { EditRowLink } from "@/components/features/admin/table/EditRowLink"
import { externalUrlLine } from "@/components/features/admin/display/ExternalUrl"
import {
  actionsColumn,
  enumFacet,
  hideableColumn,
  truncatedCell,
} from "@/components/features/admin/table/table-cells"
import { enumBadge } from "@/components/features/admin/display/badges"
import { DeleteCompanyDialog } from "@/components/features/admin/companies/DeleteCompanyDialog"
import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { companyBadges } from "@/components/features/admin/display/record-links"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { useSignalDetail } from "@/components/features/admin/signals/use-signal-detail"
import {
  COMPANY_COLUMN_WIDTHS,
  COMPANY_VIEW_DEFAULT_VISIBLE_COLUMNS,
} from "@/components/features/admin/companies/company-table-widths"
import {
  COMPANY_FIELD_LABELS,
  COMPANY_STATUS_ICONS,
  COMPANY_TYPE_LABELS,
  isEsn,
  RELATION_STATUS_LABELS,
} from "@/lib/crm/companies"
import { COMPANY_RELATION_DISPLAY_STATUSES } from "@/lib/crm/company-relation-status"
import type { CompanyView } from "@/lib/crm/company-views"
import { ADMIN_COMPANIES_PATH } from "@/lib/admin/routes"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import {
  ENRICH_COMPANY_JOB,
  JOB_STOP_TEXTS,
  jobGlyphRunOf,
  type LastRun,
} from "@/lib/agent-jobs/jobs"
import { formatShortInstantDate } from "@/lib/date-time"
import { COMPANY_TYPES } from "@/lib/schemas/company"
import { signalFacet } from "@/lib/crm/signals"
import { ZONE_LABELS, ZONES } from "@/lib/crm/zones"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import type { AdminCompany } from "@/server/queries/companies"
import { launchCompanyJob } from "@/server/actions/agent-jobs"
import {
  TYPE_ICONS_BY_LABEL,
  buildCompanyDetail,
  sectorLabels,
  sizeBadge,
  typeLabels,
  workedLabel,
  zoneLabels,
} from "@/components/features/admin/companies/company-detail"

const VIEW_FILTER: Record<CompanyView, (company: AdminCompany) => boolean> = {
  all: () => true,
  travaillees: (company) => company.worked,
  recrutement: isEsn,
  prospects: (company) => company.isProspect,
}

function buildColumns(
  view: CompanyView,
  lastRuns: Readonly<Record<string, LastRun>>,
): readonly Column<AdminCompany>[] {
  const visibleByDefault = COMPANY_VIEW_DEFAULT_VISIBLE_COLUMNS[view]
  return [
    {
      key: "name",
      header: COMPANY_FIELD_LABELS.name,
      width: COMPANY_COLUMN_WIDTHS.name,
      sortValue: (company) => company.name,
      searchValue: (company) => `${company.name} ${company.slug}`,
      cell: (company) => (
        <TitleCell
          title={company.name}
          subtitle={company.slug}
          mono
          leading={<CompanyLogoTile logoFilename={company.logoFilename} />}
          status={<RunGlyph run={jobGlyphRunOf(lastRuns[company.id] ?? null)} />}
        />
      ),
    },
    {
      key: "types",
      header: COMPANY_FIELD_LABELS.types,
      width: COMPANY_COLUMN_WIDTHS.types,
      ...hideableColumn(visibleByDefault, "types"),
      cell: (company) => (
        <BadgeList labels={typeLabels(company)} noun="types" icons={TYPE_ICONS_BY_LABEL} />
      ),
    },
    {
      key: "sectors",
      header: COMPANY_FIELD_LABELS.sectors,
      width: COMPANY_COLUMN_WIDTHS.sectors,
      ...hideableColumn(visibleByDefault, "sectors"),
      cell: (company) => <BadgeList labels={sectorLabels(company)} noun="secteurs" />,
    },
    {
      key: "zones",
      header: COMPANY_FIELD_LABELS.zones,
      width: COMPANY_COLUMN_WIDTHS.zones,
      ...hideableColumn(visibleByDefault, "zones"),
      cell: (company) => <BadgeList labels={zoneLabels(company)} noun="localités" />,
    },
    {
      key: "size",
      header: COMPANY_FIELD_LABELS.size,
      width: COMPANY_COLUMN_WIDTHS.size,
      ...hideableColumn(visibleByDefault, "size"),
      cell: sizeBadge,
    },
    {
      key: "relationStatus",
      header: COMPANY_FIELD_LABELS.relationStatus,
      width: COMPANY_COLUMN_WIDTHS.relationStatus,
      ...hideableColumn(visibleByDefault, "relationStatus"),
      cell: (company) =>
        enumBadge(company.displayRelationStatus, RELATION_STATUS_LABELS, COMPANY_STATUS_ICONS),
    },
    {
      key: "worked",
      header: COMPANY_FIELD_LABELS.worked,
      width: COMPANY_COLUMN_WIDTHS.worked,
      className: "text-muted-foreground",
      ...hideableColumn(visibleByDefault, "worked"),
      cell: workedLabel,
    },
    {
      key: "firstContactAt",
      header: COMPANY_FIELD_LABELS.firstContactAt,
      width: COMPANY_COLUMN_WIDTHS.firstContactAt,
      className: "tabular-nums text-muted-foreground",
      ...hideableColumn(visibleByDefault, "firstContactAt"),
      sortValue: (company) => company.firstContactAt?.getTime() ?? 0,
      cell: (company) => formatShortInstantDate(company.firstContactAt),
    },
    {
      key: "endClients",
      header: COMPANY_FIELD_LABELS.endClients,
      width: COMPANY_COLUMN_WIDTHS.endClients,
      ...hideableColumn(visibleByDefault, "endClients"),
      cell: (company) => <BadgeList labels={companyBadges(company.endClients)} noun="clients" />,
    },
    {
      key: "legalEntity",
      header: COMPANY_FIELD_LABELS.legalEntity,
      width: COMPANY_COLUMN_WIDTHS.legalEntity,
      className: "text-muted-foreground",
      ...hideableColumn(visibleByDefault, "legalEntity"),
      cell: (company) => truncatedCell(company.legalEntity?.name),
    },
    {
      key: "websiteUrl",
      header: COMPANY_FIELD_LABELS.websiteUrl,
      width: COMPANY_COLUMN_WIDTHS.websiteUrl,
      ...hideableColumn(visibleByDefault, "websiteUrl"),
      cell: (company) => externalUrlLine(company.websiteUrl),
    },
    {
      key: "notes",
      header: COMPANY_FIELD_LABELS.notes,
      width: COMPANY_COLUMN_WIDTHS.notes,
      className: "text-muted-foreground",
      ...hideableColumn(visibleByDefault, "notes"),
      cell: (company) => truncatedCell(company.notes),
    },
    {
      key: "projects",
      header: COMPANY_FIELD_LABELS.projects,
      width: COMPANY_COLUMN_WIDTHS.projects,
      align: "right",
      className: "tabular-nums text-muted-foreground",
      ...hideableColumn(visibleByDefault, "projects"),
      sortValue: (company) => company.clientProjectCount,
      cell: (company) => company.clientProjectCount,
    },
    actionsColumn<AdminCompany>((company) => (
      <>
        <EditRowLink
          href={`${ADMIN_COMPANIES_PATH}/${company.id}`}
          label={`Modifier ${company.name}`}
        />
        <DeleteCompanyDialog company={company} />
      </>
    )),
  ]
}

const facets: readonly Facet<AdminCompany>[] = [
  enumFacet(
    "relationStatus",
    COMPANY_FIELD_LABELS.relationStatus,
    COMPANY_RELATION_DISPLAY_STATUSES,
    RELATION_STATUS_LABELS,
    (company: AdminCompany) => company.displayRelationStatus,
  ),
  enumFacet(
    "types",
    COMPANY_FIELD_LABELS.types,
    COMPANY_TYPES,
    COMPANY_TYPE_LABELS,
    (company: AdminCompany) => company.types,
  ),
  enumFacet(
    "zones",
    COMPANY_FIELD_LABELS.zones,
    ZONES,
    ZONE_LABELS,
    (company: AdminCompany) => company.zones,
  ),
]

interface Props {
  companies: readonly AdminCompany[]
  lastRuns: Readonly<Record<string, LastRun>>
  view: CompanyView
}

const launchKeys = createIdempotencyKeys()

const companyName = (company: AdminCompany) => company.name

const enrichCompany = (company: AdminCompany, idempotencyKey: string) =>
  launchCompanyJob(ENRICH_COMPANY_JOB, company.id, idempotencyKey)

export function CompaniesTable({ companies, lastRuns, view }: Props) {
  const router = useRouter()
  const [now] = useState(() => new Date())
  const { openSignal, detailFor, reset, formDialog } = useSignalDetail(now)
  const { launchJob, detailRun, stopTarget, handleStopClose } = useJobRowActions({
    job: ENRICH_COMPANY_JOB,
    nameOf: companyName,
    launch: enrichCompany,
    launchKeys,
  })

  const viewFacets = useMemo(() => [...facets, signalFacet<AdminCompany>(now)], [now])

  const viewCompanies = useMemo(() => companies.filter(VIEW_FILTER[view]), [companies, view])

  const columns = useMemo<readonly Column<AdminCompany>[]>(
    () => buildColumns(view, lastRuns),
    [view, lastRuns],
  )

  const buildDetail = useCallback(
    (
      company: AdminCompany,
      _open: (row: AdminCompany) => void,
      closeThen: (next: () => void) => void,
    ): DetailContent => {
      return (
        detailFor({ kind: "company", id: company.id, name: company.name }) ??
        buildCompanyDetail(
          company,
          () => {
            router.push(`${ADMIN_COMPANIES_PATH}/${company.id}`)
          },
          now,
          openSignal,
          {
            ...detailRun(company, lastRuns[company.id] ?? null, closeThen),
            onEnrich: () => {
              void launchJob(company)
            },
          },
        )
      )
    },
    [detailFor, now, router, openSignal, lastRuns, launchJob, detailRun],
  )

  const { open, dialog, closeThen } = useRowDetail({
    rows: companies,
    build: buildDetail,
    onClose: reset,
  })

  return (
    <>
      <DataTable
        rows={viewCompanies}
        columns={columns}
        getRowId={(company) => company.id}
        searchPlaceholder="Rechercher un nom ou un slug"
        noun="entreprise"
        onRowClick={(company) => {
          reset()
          open(company)
        }}
        rowLabel={(company) => company.name}
        empty={{
          icon: Building2,
          title: "Aucune entreprise",
          description: "Aucune entreprise dans cette vue. Créez-en une via le bouton ci-dessus.",
        }}
        facets={viewFacets}
      />
      {dialog}
      {formDialog}
      <StopRunDialog
        {...JOB_STOP_TEXTS}
        target={stopTarget}
        onClose={(reason) => {
          handleStopClose(reason, (company) => {
            closeThen(() => {
              open(company)
            })
          })
        }}
      />
    </>
  )
}
