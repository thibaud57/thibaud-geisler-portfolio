"use client"

import { useCallback, useEffect, useMemo } from "react"
import { Inbox } from "lucide-react"

import { JobBadge } from "@/components/features/admin/agents/JobBadge"
import { useOpenJobThread } from "@/components/features/admin/agents/use-job-row-actions"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { zoneBadge } from "@/components/features/admin/display/badges"
import {
  buildSourcingDetail,
  familyBadge,
  freshnessBadge,
  relevanceBadge,
} from "@/components/features/admin/sourcing/sourcing-detail"
import { useSourcingSelection } from "@/components/features/admin/sourcing/SourcingSelection"
import { SOURCING_COLUMN_WIDTHS } from "@/components/features/admin/sourcing/sourcing-table-widths"
import { DataTable, type Column } from "@/components/features/admin/table/DataTable"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { Checkbox } from "@/components/ui/checkbox"
import { SOURCING_VIEW_ORIGIN } from "@/lib/agent-jobs/jobs"
import type { SourcingRow } from "@/lib/agent-jobs/sourcing-view"
import { CANDIDATE_FIELD_LABELS, CANDIDATE_RELEVANCE_RANK } from "@/lib/crm/sourcing-candidates"
import { formatShortInstantDate } from "@/lib/date-time"

interface Props {
  rows: readonly SourcingRow[]
}

const companyOf = ({ candidate }: SourcingRow) => candidate.companyName
const runTargetOf = ({ runTarget }: SourcingRow) => runTarget

export function SourcingTable({ rows }: Props) {
  const { selected, toggle, retain } = useSourcingSelection()
  const openThread = useOpenJobThread(runTargetOf, SOURCING_VIEW_ORIGIN)

  // Seules les lignes à case se sélectionnent : une ligne passée en cours d'ajout ailleurs ne reste pas comptée sans case à décocher.
  const selectableIds = useMemo(
    () => rows.filter((row) => row.selectable).map((row) => row.candidate.id),
    [rows],
  )
  useEffect(() => {
    retain(selectableIds)
  }, [retain, selectableIds])

  const columns = useMemo<readonly Column<SourcingRow>[]>(
    () => [
      {
        key: "pick",
        header: "",
        width: SOURCING_COLUMN_WIDTHS.pick,
        // Un élément vide plutôt que null : DataTable poserait un tiret dans la case absente.
        cell: ({ candidate, selectable }) =>
          selectable ? (
            <Checkbox
              checked={selected.includes(candidate.id)}
              onCheckedChange={() => {
                toggle(candidate.id)
              }}
              aria-label={`Sélectionner ${candidate.companyName}`}
            />
          ) : (
            <span />
          ),
      },
      {
        key: "name",
        header: CANDIDATE_FIELD_LABELS.name,
        width: SOURCING_COLUMN_WIDTHS.name,
        sortValue: ({ candidate }) => candidate.companyName,
        searchValue: ({ candidate }) => `${candidate.companyName} ${candidate.title}`,
        cell: ({ candidate }) => (
          <TitleCell title={candidate.companyName} subtitle={candidate.title} />
        ),
      },
      {
        key: "run",
        header: CANDIDATE_FIELD_LABELS.run,
        width: SOURCING_COLUMN_WIDTHS.run,
        hideable: true,
        cell: (row) => {
          const { run } = row
          return run ? (
            <JobBadge
              run={run}
              onOpen={() => {
                openThread(row, run)
              }}
            />
          ) : null
        },
      },
      {
        key: "relevance",
        header: CANDIDATE_FIELD_LABELS.relevance,
        width: SOURCING_COLUMN_WIDTHS.relevance,
        hideable: true,
        sortValue: ({ candidate }) => CANDIDATE_RELEVANCE_RANK[candidate.relevance],
        cell: ({ candidate }) => relevanceBadge(candidate),
      },
      {
        key: "family",
        header: CANDIDATE_FIELD_LABELS.family,
        width: SOURCING_COLUMN_WIDTHS.family,
        hideable: true,
        cell: ({ candidate }) => familyBadge(candidate),
      },
      {
        key: "freshness",
        header: CANDIDATE_FIELD_LABELS.freshness,
        width: SOURCING_COLUMN_WIDTHS.freshness,
        hideable: true,
        cell: ({ candidate }) => freshnessBadge(candidate),
      },
      {
        key: "zone",
        header: CANDIDATE_FIELD_LABELS.zone,
        width: SOURCING_COLUMN_WIDTHS.zone,
        hideable: true,
        cell: ({ candidate }) => zoneBadge(candidate),
      },
      {
        key: "contact",
        header: CANDIDATE_FIELD_LABELS.contact,
        width: SOURCING_COLUMN_WIDTHS.contact,
        hideable: true,
        cell: ({ candidate }) =>
          candidate.contactName ? (
            <TitleCell title={candidate.contactName} subtitle={candidate.contactJobTitle} />
          ) : null,
      },
      {
        key: "createdAt",
        header: CANDIDATE_FIELD_LABELS.createdAt,
        width: SOURCING_COLUMN_WIDTHS.createdAt,
        className: "tabular-nums text-muted-foreground",
        hideable: true,
        sortValue: ({ candidate }) => candidate.createdAt.getTime(),
        cell: ({ candidate }) => formatShortInstantDate(candidate.createdAt),
      },
    ],
    [selected, toggle, openThread],
  )

  const buildDetail = useCallback(
    (row: SourcingRow, _open: (row: SourcingRow) => void, closeThen: (next: () => void) => void) =>
      buildSourcingDetail(row, (run) => {
        closeThen(() => {
          openThread(row, run)
        })
      }),
    [openThread],
  )

  const { open, dialog } = useRowDetail({ rows, build: buildDetail })

  return (
    <>
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={({ id }) => id}
        searchPlaceholder="Rechercher une entreprise ou un intitulé"
        noun="candidat"
        onRowClick={open}
        rowLabel={companyOf}
        empty={{
          icon: Inbox,
          title: "Aucun candidat",
          description: "Rien à trier. Lancez un sourcing via le bouton ci-dessus.",
        }}
      />
      {dialog}
    </>
  )
}
