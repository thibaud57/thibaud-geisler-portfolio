import { useCallback, useMemo, useState } from "react"
import { OctagonX } from "lucide-react"

import type { DetailAction } from "@/components/features/admin/detail/DetailDialog"
import type { CrmJob } from "@/generated/prisma/client"
import type { IdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { JOB_DEFAULT_ORIGINS, JOB_LABELS, type LastRun, withTarget } from "@/lib/agent-jobs/jobs"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

import { useJobThread } from "./AgentPanelProvider"
import type { StopCloseReason } from "./StopRunDialog"
import { useLaunchJob } from "./use-launch-job"

export type ThreadRun = Pick<LastRun, "runId" | "job">

interface StopTarget<Row> {
  row: Row
  run: LastRun
}

interface Options<Row> {
  /** Le job que lance la fiche : son libellé de toast, son fil. */
  job: CrmJob
  nameOf: (row: Row) => string
  launch: (row: Row, idempotencyKey: string) => Promise<JobActionResult<{ runId: string }>>
  /** Un lancement dont le délai est dépassé a pu créer son run chez agent-os : un essai rejoue la même clé. */
  launchKeys: IdempotencyKeys
}

/** Ouvre le fil d'un run au nom d'une ligne : l'origine est celle par défaut de son job, sauf `from` (la vue Sourcing). */
export function useOpenJobThread<Row>(nameOf: (row: Row) => string, from?: string) {
  const { open: openJobThread } = useJobThread()

  return useCallback(
    (row: Row, run: ThreadRun) => {
      openJobThread({
        runId: run.runId,
        from: from ?? JOB_DEFAULT_ORIGINS[run.job],
        target: nameOf(row),
        job: run.job,
      })
    },
    [openJobThread, nameOf, from],
  )
}

/** Actions de run d'une ligne de liste et de sa vue détail : lancer son job, ouvrir son fil, arrêter son run actif. */
export function useJobRowActions<Row extends { id: string }>({
  job,
  nameOf,
  launch,
  launchKeys,
}: Options<Row>) {
  const [stop, setStop] = useState<StopTarget<Row> | null>(null)

  const openThread = useOpenJobThread(nameOf)
  const launchAndFollow = useLaunchJob(launchKeys)

  const launchJob = useCallback(
    async (row: Row) => {
      await launchAndFollow({
        job,
        scope: row.id,
        target: nameOf(row),
        run: (idempotencyKey) => launch(row, idempotencyKey),
      })
    },
    [job, nameOf, launch, launchAndFollow],
  )

  // Le fil flotte sous les modales : il s'ouvre une fois la vue détail fermée pour rester cliquable.
  const detailRun = useCallback(
    (row: Row, lastRun: LastRun | null, closeThen: (next: () => void) => void) => ({
      lastRun,
      onStop: () => {
        if (!lastRun) return
        setStop({ row, run: lastRun })
      },
      onOpenThread: () => {
        if (!lastRun) return
        closeThen(() => {
          openThread(row, lastRun)
        })
      },
    }),
    [openThread],
  )

  const stopTarget = useMemo(
    () =>
      stop && {
        runId: stop.run.runId,
        name: withTarget(JOB_LABELS[stop.run.job], nameOf(stop.row)),
      },
    [stop, nameOf],
  )

  // Annuler l'arrêt rouvre la vue détail (`reopen`), le confirmer non : le run passe Interrompu et la liste se rafraîchit.
  const handleStopClose = (reason: StopCloseReason, reopen: (row: Row) => void) => {
    setStop(null)
    if (reason === "dismissed" && stop) reopen(stop.row)
  }

  return { openThread, launchJob, detailRun, stopTarget, handleStopClose }
}

/** Action du pied de la vue détail : un run actif ne se relance pas, la fiche propose de l'arrêter, sinon de lancer. */
export function runDetailAction(
  { lastRun, onStop }: { lastRun: LastRun | null; onStop: () => void },
  launch: Pick<DetailAction, "key" | "label" | "icon" | "onClick">,
): DetailAction {
  return lastRun !== null && isActiveRunStatus(lastRun.status)
    ? {
        key: "stop",
        label: "Arrêter le run",
        icon: OctagonX,
        variant: "destructive",
        onClick: onStop,
      }
    : { ...launch, variant: "outline" }
}
