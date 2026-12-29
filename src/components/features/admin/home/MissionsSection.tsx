import type { ReactNode } from "react"

import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { MissionCard } from "@/components/features/admin/home/MissionCard"
import { Card, CardContent } from "@/components/ui/card"
import { StackedSkeleton } from "@/components/ui/stacked-skeleton"
import type { HomeMission } from "@/lib/missions/home"
import { SECTION_TITLE_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"

function SectionFrame({ year, children }: { year: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className={SECTION_TITLE_CLASS}>Suivi mission - {year}</h2>
      {children}
    </section>
  )
}

// Une carte seule prend toute la largeur.
const gridClass = (count: number): string => cn("grid gap-4", count > 1 && "md:grid-cols-2")

interface Props {
  year: string
  // Missions en cours seulement : les terminées ne gardent que leur historique dans l'agenda.
  missions: readonly HomeMission[]
  today: Date
}

export function MissionsSection({ year, missions, today }: Props) {
  const missionsByCompany = Map.groupBy(missions, (mission) => mission.company.id)
  return (
    <SectionFrame year={year}>
      {missions.length === 0 ? (
        <EmptyNote>Aucune mission en cours.</EmptyNote>
      ) : (
        <div className={gridClass(missions.length)}>
          {missions.map((mission) => (
            <MissionCard
              key={mission.opportunityId}
              mission={mission}
              today={today}
              showTitle={(missionsByCompany.get(mission.company.id)?.length ?? 0) > 1}
            />
          ))}
        </div>
      )}
    </SectionFrame>
  )
}

export function MissionsSectionSkeleton({ year }: { year: string }) {
  return (
    <SectionFrame year={year}>
      <Card>
        <CardContent>
          <StackedSkeleton heights={["h-5", "h-3.5", "h-1.5"]} className="space-y-3" />
        </CardContent>
      </Card>
    </SectionFrame>
  )
}
