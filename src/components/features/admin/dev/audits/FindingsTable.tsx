"use client"

import { ShieldCheck } from "lucide-react"
import { useMemo } from "react"

import { auditKindFacet } from "@/components/features/admin/dev/audits/audit-kind-facet"
import { findingColumns } from "@/components/features/admin/dev/audits/finding-columns"
import { useFindingDetail } from "@/components/features/admin/dev/audits/use-finding-detail"
import { projectSections } from "@/components/features/admin/dev/project-grouping"
import { DataTable } from "@/components/features/admin/table/DataTable"
import type { EmptyStateContent } from "@/components/features/admin/table/EmptyState"
import { enumFacet } from "@/components/features/admin/table/table-cells"
import { DevFindingCategory } from "@/generated/prisma/browser"
import {
  DEV_FINDING_CATEGORY_LABELS,
  DEV_FINDING_FIELD_LABELS as LABELS,
  DEV_FINDING_SEVERITIES,
  DEV_FINDING_SEVERITY_LABELS,
  findingGroupMeta,
  SHOWN_FINDING_STATE_LABELS,
} from "@/lib/dev/audits"
import { keysOf } from "@/lib/keys-of"
import type { FindingRow } from "@/server/queries/dev-audits"

const EMPTY: EmptyStateContent = {
  icon: ShieldCheck,
  title: "Aucun constat",
  description: "Aucun constat pour le moment. Un audit en relève à la fin de son run.",
}

const FACETS = [
  enumFacet(
    "severity",
    LABELS.severity,
    DEV_FINDING_SEVERITIES,
    DEV_FINDING_SEVERITY_LABELS,
    (finding: FindingRow) => finding.severity,
  ),
  enumFacet(
    "state",
    LABELS.state,
    keysOf(SHOWN_FINDING_STATE_LABELS),
    SHOWN_FINDING_STATE_LABELS,
    (finding: FindingRow) => finding.shownState,
  ),
  enumFacet(
    "category",
    LABELS.category,
    Object.values(DevFindingCategory),
    DEV_FINDING_CATEGORY_LABELS,
    (finding: FindingRow) => finding.category,
  ),
  auditKindFacet((finding: FindingRow) => finding.audit.kind),
]

export function FindingsTable({ findings }: { findings: readonly FindingRow[] }) {
  const { openDetail, openEdit, dialogs } = useFindingDetail(findings)

  const columns = useMemo(() => {
    const { finding, category, audit, severity, state, card, actions } = findingColumns({
      onEdit: openEdit,
    })
    return [finding, category, audit, severity, state, card, actions]
  }, [openEdit])
  const sections = useMemo(() => projectSections(findings, findingGroupMeta), [findings])

  return (
    <>
      <DataTable
        rows={findings}
        columns={columns}
        getRowId={(finding) => finding.id}
        sections={sections}
        facets={FACETS}
        searchPlaceholder="Rechercher un constat"
        noun="constat"
        onRowClick={openDetail}
        rowLabel={(finding) => finding.title}
        empty={EMPTY}
      />
      {dialogs}
    </>
  )
}
