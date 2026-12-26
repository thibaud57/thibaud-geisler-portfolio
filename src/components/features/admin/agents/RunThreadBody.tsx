import type { ReactNode } from "react"

import { MessageScrollerItem } from "@/components/ui/message-scroller"
import type { ThreadActivity } from "@/lib/agent-jobs/thread-activity"

import { StreamLostMarker, ThreadErrorMarker } from "./ThreadErrorMarker"
import { WorkingMarker } from "./ThreadMarker"
import { ThreadScroller } from "./ThreadScroller"

interface Props {
  activity: ThreadActivity
  workingLabel: string
  /** Message de la chaîne illisible, `null` sinon. */
  unreadable: string | null
  streamFailed: boolean
  /** `MessageScrollerItem` du fil, avant l'indicateur et les marqueurs d'erreur. */
  children: ReactNode
}

/** Corps défilant du fil d'un run, dans sa fenêtre comme dans une page. */
export function RunThreadBody({
  activity,
  workingLabel,
  unreadable,
  streamFailed,
  children,
}: Props) {
  return (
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
  )
}
