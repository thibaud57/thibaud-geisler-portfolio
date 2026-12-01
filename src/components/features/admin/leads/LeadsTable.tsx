"use client"

import { useCallback, useMemo, useState } from "react"
import { UserPlus } from "lucide-react"
import { useRouter } from "next/navigation"
import { JobBadge } from "@/components/features/admin/agents/JobBadge"
import { StopRunDialog } from "@/components/features/admin/agents/StopRunDialog"
import {
  useJobRowActions,
  type ThreadRun,
} from "@/components/features/admin/agents/use-job-row-actions"
import { DataTable, type Column } from "@/components/features/admin/table/DataTable"
import { EditRowLink } from "@/components/features/admin/table/EditRowLink"
import {
  actionsColumn,
  enumFacet,
  hideableColumn,
} from "@/components/features/admin/table/table-cells"
import { enumBadge, labelBadge } from "@/components/features/admin/display/badges"
import { DeleteLeadDialog } from "@/components/features/admin/leads/DeleteLeadDialog"
import { ErasePersonExchangesDialog } from "@/components/features/admin/persons/ErasePersonExchangesDialog"
import { personColumns, personFacets } from "@/components/features/admin/persons/person-table"
import { useSignalDetail } from "@/components/features/admin/signals/use-signal-detail"
import { Badge } from "@/components/ui/badge"
import type { Facet } from "@/lib/admin/facets"
import type { DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import type { LastRun } from "@/lib/agent-jobs/jobs"
import { groupByPersonRecentFirst } from "@/lib/crm/action-views"
import { ADMIN_LEADS_PATH } from "@/lib/admin/routes"
import {
  LEAD_COLUMN_WIDTHS,
  LEAD_VIEW_DEFAULT_VISIBLE_COLUMNS,
} from "@/components/features/admin/leads/lead-table-widths"
import { formatDateOnly, formatShortInstantDate } from "@/lib/date-time"
import { JOB_ROLE_LABELS, JOB_ROLES } from "@/lib/crm/job-roles"
import {
  LEAD_DISPLAY_STATUS_ICONS,
  LEAD_DISPLAY_STATUS_LABELS,
  LEAD_DISPLAY_STATUSES,
  leadDisplayStatus,
} from "@/lib/crm/lead-display-status"
import {
  PIPELINE_STATUSES,
  LEAD_VIEW_LOCKED_FACETS,
  type LeadFacetKey,
  leadsForView,
  type LeadView,
} from "@/lib/crm/lead-views"
import {
  LEAD_FIELD_LABELS,
  LEAD_INTEREST_LABELS,
  LEAD_ORIGIN_LABELS,
  LEAD_SECTION_TITLES,
} from "@/lib/crm/leads"
import { OPTED_OUT_LABEL, PERSON_FIELD_LABELS, personDisplayName } from "@/lib/crm/persons"
import { isOptOutOver, isRetentionOver, retentionEndOf } from "@/lib/crm/person-retention"
import { LEAD_INTERESTS, LEAD_ORIGINS } from "@/lib/schemas/lead"
import type { AdminLead } from "@/server/queries/leads"
import type { ActionTimelineRow } from "@/server/queries/prospecting-actions"
import { launchLeadJob } from "@/server/actions/agent-jobs"
import {
  buildLeadDetail,
  channelBadge,
  interestBadge,
  originBadge,
} from "@/components/features/admin/leads/lead-detail"

function statusBadge(lead: AdminLead, now: Date) {
  const status = leadDisplayStatus(lead, now)
  if (status === null) return <Badge variant="outline">{OPTED_OUT_LABEL}</Badge>
  return enumBadge(status, LEAD_DISPLAY_STATUS_LABELS, LEAD_DISPLAY_STATUS_ICONS)
}

// Une fiche en opposition ne se modifie pas : l'effacement des échanges lui reste, puis la suppression une fois l'opposition échue.
function rowActions(lead: AdminLead, now: Date) {
  if (lead.optedOutAt && isOptOutOver(lead.optedOutAt, now)) return <DeleteLeadDialog lead={lead} />
  if (lead.optedOutAt && lead.exchangesErasedAt) return null
  if (lead.optedOutAt) return <ErasePersonExchangesDialog person={lead} />
  return (
    <>
      <EditRowLink
        href={`${ADMIN_LEADS_PATH}/${lead.id}`}
        label={`Modifier ${personDisplayName(lead)}`}
      />
      <DeleteLeadDialog lead={lead} />
    </>
  )
}

function buildDataColumns(
  view: LeadView,
  now: Date,
  lastRuns: Readonly<Record<string, LastRun>>,
  openThread: (lead: AdminLead, run: ThreadRun) => void,
): readonly Column<AdminLead>[] {
  const visibleByDefault = LEAD_VIEW_DEFAULT_VISIBLE_COLUMNS[view]
  const person = personColumns<AdminLead>(LEAD_COLUMN_WIDTHS, visibleByDefault)
  return [
    person.name,
    {
      key: "status",
      header: LEAD_FIELD_LABELS.status,
      width: LEAD_COLUMN_WIDTHS.status,
      ...hideableColumn(visibleByDefault, "status"),
      cell: (lead) => statusBadge(lead, now),
    },
    {
      key: "run",
      header: LEAD_FIELD_LABELS.run,
      width: LEAD_COLUMN_WIDTHS.run,
      ...hideableColumn(visibleByDefault, "run"),
      cell: (lead) => {
        const run = lastRuns[lead.id]
        return run ? (
          <JobBadge
            run={run}
            onOpen={() => {
              openThread(lead, run)
            }}
          />
        ) : null
      },
    },
    {
      key: "interest",
      header: LEAD_FIELD_LABELS.interest,
      width: LEAD_COLUMN_WIDTHS.interest,
      ...hideableColumn(visibleByDefault, "interest"),
      cell: interestBadge,
    },
    {
      key: "score",
      header: LEAD_FIELD_LABELS.score,
      width: LEAD_COLUMN_WIDTHS.score,
      align: "right",
      className: "tabular-nums text-muted-foreground",
      ...hideableColumn(visibleByDefault, "score"),
      sortValue: (lead) => lead.score ?? -1,
      cell: (lead) => lead.score,
    },
    {
      key: "origin",
      header: LEAD_FIELD_LABELS.origin,
      width: LEAD_COLUMN_WIDTHS.origin,
      ...hideableColumn(visibleByDefault, "origin"),
      cell: originBadge,
    },
    {
      key: "channel",
      header: LEAD_FIELD_LABELS.channel,
      width: LEAD_COLUMN_WIDTHS.channel,
      ...hideableColumn(visibleByDefault, "channel"),
      cell: channelBadge,
    },
    {
      key: "metAt",
      wrapHeader: true,
      header: PERSON_FIELD_LABELS.metAt,
      width: LEAD_COLUMN_WIDTHS.metAt,
      className: "tabular-nums text-muted-foreground",
      ...hideableColumn(visibleByDefault, "metAt"),
      sortValue: (lead) => lead.metAt?.getTime() ?? 0,
      cell: (lead) => formatDateOnly(lead.metAt),
    },
    {
      key: "jobRole",
      header: PERSON_FIELD_LABELS.jobRole,
      width: LEAD_COLUMN_WIDTHS.jobRole,
      ...hideableColumn(visibleByDefault, "jobRole"),
      cell: (lead) => labelBadge(lead.jobRole ? JOB_ROLE_LABELS[lead.jobRole] : null),
    },
    person.zone,
    person.linkedinUrl,
    person.email,
    person.phone,
    {
      key: "actionsCount",
      header: LEAD_SECTION_TITLES.actions,
      width: LEAD_COLUMN_WIDTHS.actionsCount,
      align: "right",
      className: "tabular-nums text-muted-foreground",
      ...hideableColumn(visibleByDefault, "actionsCount"),
      sortValue: (lead) => lead.actionsCount,
      cell: (lead) => lead.actionsCount,
    },
    {
      key: "interviewsCount",
      header: LEAD_SECTION_TITLES.interviews,
      width: LEAD_COLUMN_WIDTHS.interviewsCount,
      align: "right",
      className: "tabular-nums text-muted-foreground",
      ...hideableColumn(visibleByDefault, "interviewsCount"),
      sortValue: (lead) => lead.interviews.length,
      cell: (lead) => lead.interviews.length,
    },
    {
      key: "retentionEnd",
      wrapHeader: true,
      header: LEAD_FIELD_LABELS.retentionEnd,
      width: LEAD_COLUMN_WIDTHS.retentionEnd,
      className: "tabular-nums text-muted-foreground",
      ...hideableColumn(visibleByDefault, "retentionEnd"),
      sortValue: (lead) => retentionEndOf(lead).getTime(),
      cell: (lead) => formatShortInstantDate(retentionEndOf(lead)),
    },
    person.notes,
  ]
}

const PIPELINE_DISPLAY_STATUSES = LEAD_DISPLAY_STATUSES.filter((status) =>
  PIPELINE_STATUSES.has(status),
)

const OPTED_OUT_FACET_VALUE = "opted-out"

// Une personne opposée n'a pas de statut : sans option dédiée, aucun filtre de Tous ne la retrouve.
function statusFacet(view: LeadView, now: Date): Facet<AdminLead, "status"> {
  const facet: Facet<AdminLead, "status"> = enumFacet(
    "status",
    LEAD_FIELD_LABELS.status,
    view === "en-cours" || view === "chauds" ? PIPELINE_DISPLAY_STATUSES : LEAD_DISPLAY_STATUSES,
    LEAD_DISPLAY_STATUS_LABELS,
    (lead) => leadDisplayStatus(lead, now),
  )
  if (view !== "all") return facet
  return {
    ...facet,
    options: [...facet.options, { value: OPTED_OUT_FACET_VALUE, label: OPTED_OUT_LABEL }],
    values: (lead) => [leadDisplayStatus(lead, now) ?? OPTED_OUT_FACET_VALUE],
  }
}

const baseFacets: readonly Facet<AdminLead, LeadFacetKey>[] = [
  enumFacet(
    "interest",
    LEAD_FIELD_LABELS.interest,
    LEAD_INTERESTS,
    LEAD_INTEREST_LABELS,
    (lead) => lead.interest,
  ),
  enumFacet(
    "origin",
    LEAD_FIELD_LABELS.origin,
    LEAD_ORIGINS,
    LEAD_ORIGIN_LABELS,
    (lead) => lead.origin,
  ),
  enumFacet(
    "jobRole",
    PERSON_FIELD_LABELS.jobRole,
    JOB_ROLES,
    JOB_ROLE_LABELS,
    (lead) => lead.jobRole,
  ),
]

interface Props {
  leads: readonly AdminLead[]
  lastRuns: Readonly<Record<string, LastRun>>
  view: LeadView
  actions: readonly ActionTimelineRow[]
  initialDetailId?: string
}

const launchKeys = createIdempotencyKeys()

const launchLead = (lead: AdminLead, idempotencyKey: string) =>
  launchLeadJob(lead.id, idempotencyKey)

export function LeadsTable({ leads, lastRuns, view, actions, initialDetailId }: Props) {
  const router = useRouter()
  // Instant figé au montage : le filtre d'échéance et la fraîcheur des signaux restent stables pendant la consultation.
  const [now] = useState(() => new Date())
  const { openSignal, detailFor, reset, formDialog } = useSignalDetail(now)
  const { openThread, launchJob, detailRun, stopTarget, handleStopClose } = useJobRowActions({
    job: "QUALIFY_LEAD",
    nameOf: personDisplayName,
    launch: launchLead,
    launchKeys,
  })

  const viewLeads = useMemo(() => leadsForView(leads, view, now), [leads, view, now])
  const facets = useMemo(() => {
    const { zone, overdue } = personFacets<AdminLead>((lead) => isRetentionOver(lead, now))
    return [statusFacet(view, now), ...baseFacets, zone, overdue]
  }, [view, now])
  const historyByPerson = useMemo(() => groupByPersonRecentFirst(actions), [actions])

  const columns = useMemo<readonly Column<AdminLead>[]>(
    () => [
      ...buildDataColumns(view, now, lastRuns, openThread),
      actionsColumn((lead: AdminLead) => rowActions(lead, now)),
    ],
    [view, now, lastRuns, openThread],
  )

  const buildDetail = useCallback(
    (
      lead: AdminLead,
      _open: (row: AdminLead) => void,
      closeThen: (next: () => void) => void,
    ): DetailContent =>
      detailFor({ kind: "lead", id: lead.id, name: personDisplayName(lead) }) ??
      buildLeadDetail(
        lead,
        historyByPerson.get(lead.id) ?? [],
        () => {
          router.push(`${ADMIN_LEADS_PATH}/${lead.id}`)
        },
        now,
        openSignal,
        {
          ...detailRun(lead, lastRuns[lead.id] ?? null, closeThen),
          onQualify: () => {
            void launchJob(lead)
          },
        },
      ),
    [detailFor, historyByPerson, router, now, openSignal, lastRuns, launchJob, detailRun],
  )

  // Toute la liste et non la vue : le lead ouvert par `?detail=` peut appartenir à une autre vue.
  const { open, dialog, closeThen } = useRowDetail({
    rows: leads,
    initialDetailId,
    build: buildDetail,
    onClose: reset,
  })

  return (
    <>
      <DataTable
        rows={viewLeads}
        columns={columns}
        getRowId={(lead) => lead.id}
        searchPlaceholder="Rechercher un nom ou une entreprise"
        noun="lead"
        onRowClick={(lead) => {
          reset()
          open(lead)
        }}
        rowLabel={personDisplayName}
        facets={facets}
        lockedFacets={LEAD_VIEW_LOCKED_FACETS[view]}
        empty={{
          icon: UserPlus,
          title: "Aucun lead",
          description: "Aucun lead dans cette vue. Créez-en un via le bouton ci-dessus.",
        }}
      />
      {dialog}
      {formDialog}
      <StopRunDialog
        target={stopTarget}
        onClose={(reason) => {
          handleStopClose(reason, (lead) => {
            closeThen(() => {
              open(lead)
            })
          })
        }}
      />
    </>
  )
}
