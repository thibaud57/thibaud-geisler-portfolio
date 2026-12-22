"use client"

import type { Route } from "next"
import Link from "next/link"
import { CalendarRange, LayoutDashboard, ListTodo } from "lucide-react"

import { TableCard } from "@/components/features/admin/detail/TableCard"
import { phaseColumns } from "@/components/features/admin/missions/phase-columns"
import { workstreamReadColumns } from "@/components/features/admin/missions/workstreams/workstream-columns"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { MISSION_LINK_LABEL } from "@/lib/missions/missions"
import type { EngagementFollowUpData } from "@/server/queries/engagements"
import type { PhaseRow } from "@/server/queries/missions"
import type { WorkstreamRow } from "@/server/queries/workstreams"

const PHASE_COLUMNS = Object.values(phaseColumns<PhaseRow>())
const WORKSTREAM_COLUMNS = workstreamReadColumns<WorkstreamRow>()

interface Props {
  followUp: EngagementFollowUpData
  missionHref: Route
}

// Le suivi se lit ici et se modifie sur la page Mission.
export function EngagementFollowUp({ followUp, missionHref }: Props) {
  const missionLink = (
    <Button variant="outline" size="sm" asChild>
      <Link href={missionHref}>
        <LayoutDashboard aria-hidden data-icon="inline-start" />
        <CompactLabel>{MISSION_LINK_LABEL}</CompactLabel>
      </Link>
    </Button>
  )

  return (
    <>
      <TableCard
        title="Phases"
        action={missionLink}
        noun="phase"
        columns={PHASE_COLUMNS}
        rows={followUp.phases}
        getRowId={(phase) => phase.id}
        empty={{
          icon: CalendarRange,
          title: "Aucune phase",
          description: "Aucune phase contractuelle.",
        }}
      />
      <TableCard
        title="Chantiers"
        action={missionLink}
        noun="chantier"
        columns={WORKSTREAM_COLUMNS}
        rows={followUp.workstreams}
        getRowId={(workstream) => workstream.id}
        empty={{
          icon: ListTodo,
          title: "Aucun chantier",
          description: "Aucun chantier pour cette expérience.",
        }}
      />
    </>
  )
}
