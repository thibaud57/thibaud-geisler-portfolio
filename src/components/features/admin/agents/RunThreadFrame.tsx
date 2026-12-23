"use client"

import { useMemo, useState, type ReactNode } from "react"

import { MessageScrollerItem } from "@/components/ui/message-scroller"
import type { RunStatus } from "@/generated/agent-os"
import type { ThreadActivity } from "@/lib/agent-jobs/thread-activity"
import type { IconComponent } from "@/lib/icons"

import { FloatingPanel } from "./FloatingPanel"
import { RunThreadHeader } from "./RunThreadHeader"
import { StopRunDialog } from "./StopRunDialog"
import { StreamLostMarker, ThreadErrorMarker } from "./ThreadErrorMarker"
import { WorkingMarker } from "./ThreadMarker"
import { ThreadScroller } from "./ThreadScroller"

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
  /** Run que le bouton d'en-tête arrête, et le nom que sa confirmation reprend. */
  stop: RunStopTexts & { runId: string; name: string }
  footer: ReactNode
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
        <ThreadScroller busy={activity === "writing"}>
          {children}
          {activity === "working" ? (
            <MessageScrollerItem>
              <WorkingMarker label={workingLabel} />
            </MessageScrollerItem>
          ) : null}
          {unreadable === null ? null : (
            <MessageScrollerItem>
              <ThreadErrorMarker>{unreadable}</ThreadErrorMarker>
            </MessageScrollerItem>
          )}
          {streamFailed ? (
            <MessageScrollerItem>
              <StreamLostMarker />
            </MessageScrollerItem>
          ) : null}
        </ThreadScroller>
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
