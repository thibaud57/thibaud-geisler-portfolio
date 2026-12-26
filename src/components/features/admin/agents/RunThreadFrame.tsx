"use client"

import { useMemo, useState, type ReactNode } from "react"

import type { RunStatus } from "@/generated/agent-os"
import type { ThreadActivity } from "@/lib/agent-jobs/thread-activity"
import type { RunTask, RunTimes } from "@/lib/agent-jobs/run-progress"
import type { IconComponent } from "@/lib/icons"

import { FloatingPanel } from "./FloatingPanel"
import { RunProgressStrip } from "./RunProgressStrip"
import { RunThreadBody } from "./RunThreadBody"
import { RunThreadHeader } from "./RunThreadHeader"
import { StopRunDialog } from "./StopRunDialog"

/** Ce que l'arrêt du run dit avant et après confirmation. */
export interface RunStopTexts {
  description: string
  requestedToast: string
}

interface Props {
  title: string
  icon: IconComponent
  status: RunStatus | null
  activity: ThreadActivity
  workingLabel: string
  /** Message de la chaîne illisible, `null` sinon. */
  unreadable: string | null
  streamFailed: boolean
  /** Run que le bouton d'en-tête arrête, avec le nom que sa confirmation reprend. */
  stop: RunStopTexts & { runId: string; name: string }
  footer: ReactNode
  /** Avancement de la session, en bandeau épinglé sous l'en-tête, hors de la zone qui défile. */
  tasks: readonly RunTask[]
  times: RunTimes
  /** Le run travaille : la ligne du bandeau brille. */
  working: boolean
  onClose: () => void
  /** `MessageScrollerItem` du fil, avant l'indicateur et les marqueurs d'erreur. */
  children: ReactNode
}

/** Fenêtre du fil d'un run : ce que les fils d'un job et d'un run de dev ont en commun. */
export function RunThreadFrame({
  title,
  icon: Icon,
  status,
  activity,
  workingLabel,
  unreadable,
  streamFailed,
  stop: { runId, name, description, requestedToast },
  footer,
  tasks,
  times,
  working,
  onClose,
  children,
}: Props) {
  const [stopOpen, setStopOpen] = useState(false)
  const stopTarget = useMemo(() => (stopOpen ? { runId, name } : null), [stopOpen, runId, name])

  return (
    <>
      <FloatingPanel
        title={title}
        icon={<Icon />}
        actions={
          <RunThreadHeader
            status={status}
            onStop={() => {
              setStopOpen(true)
            }}
          />
        }
        footer={footer}
        onClose={onClose}
      >
        <RunProgressStrip tasks={tasks} times={times} working={working} />
        <RunThreadBody
          activity={activity}
          workingLabel={workingLabel}
          unreadable={unreadable}
          streamFailed={streamFailed}
        >
          {children}
        </RunThreadBody>
      </FloatingPanel>
      <StopRunDialog
        target={stopTarget}
        description={description}
        requestedToast={requestedToast}
        onClose={() => {
          setStopOpen(false)
        }}
      />
    </>
  )
}
