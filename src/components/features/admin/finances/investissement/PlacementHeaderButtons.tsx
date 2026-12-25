"use client"

import { CalendarCheck } from "lucide-react"

import { PlacementFormDialog } from "@/components/features/admin/finances/investissement/PlacementFormDialog"
import { StatementFormDialog } from "@/components/features/admin/finances/investissement/StatementFormDialog"
import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { ADMIN_HEADER_ACTIONS_CLASS, CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import type { PlacementView } from "@/lib/finances/placement-views"
import type { PlacementsData } from "@/server/queries/finances"

// Sur la vue Placements, le relevé passe en contour derrière « Nouveau placement ».
function SecondaryStatementButton(props: React.ComponentProps<typeof Button>) {
  return (
    <Button type="button" variant="outline" {...props}>
      <CalendarCheck aria-hidden data-icon="inline-start" />
      <CompactLabel>Nouveau relevé</CompactLabel>
    </Button>
  )
}

type Props = PlacementsData & { view: PlacementView; today: Date }

export function PlacementHeaderButtons({ view, placements, companies, today }: Props) {
  const statement = (trigger: React.ReactNode) => (
    <StatementFormDialog
      placements={placements}
      placement={null}
      statement={null}
      today={today}
      trigger={trigger}
    />
  )

  return view === "annees" ? (
    statement(<CreateButton label="Nouveau relevé" />)
  ) : (
    <div className={ADMIN_HEADER_ACTIONS_CLASS}>
      {statement(<SecondaryStatementButton />)}
      <PlacementFormDialog placement={null} companies={companies} />
    </div>
  )
}

export function PlacementHeaderButtonsSkeleton({ view }: { view: PlacementView }) {
  return view === "annees" ? (
    <CreateButton label="Nouveau relevé" disabled />
  ) : (
    <div className={ADMIN_HEADER_ACTIONS_CLASS}>
      <SecondaryStatementButton disabled />
      <CreateButton label="Nouveau placement" disabled />
    </div>
  )
}
