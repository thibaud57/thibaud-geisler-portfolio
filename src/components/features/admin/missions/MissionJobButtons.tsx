import { JobButtonSlot, JobMenuButtonSlot } from "@/components/features/admin/agents/JobButtonSlot"
import type { JobChoice } from "@/components/features/admin/agents/JobMenuButton"
import { JOB_LABELS, MISSION_DAILY_JOBS } from "@/lib/agent-jobs/jobs"
import { dateColumnIsoDay } from "@/lib/date-time"
import { craWeekLabel, craWeeksToWrite } from "@/lib/missions/cra-weeks"
import { launchMissionJob } from "@/server/actions/agent-jobs"
import type { ClientMission } from "@/server/queries/missions"

interface Props {
  mission: ClientMission
  clientName: string
  // Minuit UTC du jour de Paris (`zonedToday`) : `craWeeksToWrite` compare des lundis en UTC.
  today: Date
}

/** Revue du matin, clôture du soir et CRA de la semaine, au nom du client de la mission. */
export function MissionJobButtons({ mission, clientName, today }: Props) {
  const runTarget = { kind: "mission", opportunityId: mission.id } as const
  const craChoices: readonly JobChoice[] = craWeeksToWrite({
    phases: mission.phases,
    reports: mission.activityReports,
    today,
  }).map((week) => {
    const day = dateColumnIsoDay(week.monday)

    return {
      key: `cra:${day}`,
      ...craWeekLabel(week),
      tone: week.current ? "current" : "missing",
      launch: launchMissionJob.bind(null, {
        job: "MISSION_CRA",
        opportunityId: mission.id,
        day,
      }),
    }
  })

  return (
    <>
      {mission.ongoing
        ? MISSION_DAILY_JOBS.map((job) => (
            <JobButtonSlot
              key={job}
              job={job}
              runTarget={runTarget}
              label={JOB_LABELS[job]}
              launch={launchMissionJob.bind(null, { job, opportunityId: mission.id })}
              target={clientName}
            />
          ))
        : null}
      <JobMenuButtonSlot
        job="MISSION_CRA"
        runTarget={runTarget}
        label={JOB_LABELS.MISSION_CRA}
        target={clientName}
        choices={craChoices}
        emptyLabel="Aucune semaine à écrire"
      />
    </>
  )
}
