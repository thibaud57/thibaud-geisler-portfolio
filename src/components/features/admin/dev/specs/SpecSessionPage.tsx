"use client"

import { useCallback, useState, type ReactNode } from "react"
import { toast } from "sonner"

import { useActiveRuns } from "@/components/features/admin/agents/ActiveRunsProvider"
import { RunProgressCard } from "@/components/features/admin/agents/RunProgressCard"
import { RunStatusBadge } from "@/components/features/admin/agents/RunStatusBadge"
import { StopRunDialog } from "@/components/features/admin/agents/StopRunDialog"
import {
  abandonRunAction,
  retryRunAction,
  stopRunAction,
} from "@/components/features/admin/agents/use-job-row-actions"
import { useRunChain } from "@/components/features/admin/agents/use-job-chain"
import { usePromptDraft } from "@/components/features/admin/agents/use-prompt-draft"
import { AbandonRunDialog } from "@/components/features/admin/dev/cards/AbandonRunDialog"
import {
  PurgedConversation,
  SessionConversation,
} from "@/components/features/admin/dev/specs/SessionConversation"
import { SessionResultCard } from "@/components/features/admin/dev/specs/SessionResultCard"
import { SessionSourcesCard } from "@/components/features/admin/dev/specs/SessionSourcesCard"
import { useRetrySpecSession } from "@/components/features/admin/dev/specs/use-retry-spec-session"
import type { FooterAction } from "@/components/features/admin/display/ActionFooter"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import {
  HeaderActions,
  HeaderSubtitle,
  RecordPageHeader,
} from "@/components/features/admin/display/RecordPageHeader"
import { FormColumns } from "@/components/features/admin/form/FormColumns"
import { runStatusOf, type RunAction } from "@/lib/dev/card-runs"
import {
  sessionActionsOf,
  sessionProgressCardOf,
  sessionSubtitleOf,
} from "@/lib/dev/spec-session-view"
import {
  SESSION_ABANDON_DESCRIPTIONS,
  SESSION_STOP_TEXTS,
  sessionStatusTextsOf,
  SPEC_SESSION_ICONS,
} from "@/lib/dev/spec-sessions"
import type { DevSpecSessionId } from "@/lib/ids"
import { abandonSpecSessionAction } from "@/server/actions/dev-spec-sessions"
import type { SyncedDevSpecSession } from "@/server/dev/dev-runs"
import type { SpecSessionView } from "@/server/queries/dev-spec-sessions"

function SessionHeader({ session }: { session: SpecSessionView }) {
  const { id, title, runId } = session
  const retry = useRetrySpecSession()
  const { refresh } = useActiveRuns()
  const [confirming, setConfirming] = useState<"stop" | "abandon" | null>(null)
  const close = () => {
    setConfirming(null)
  }

  const buttons: Record<RunAction, FooterAction> = {
    stop: stopRunAction(() => {
      setConfirming("stop")
    }),
    abandon: abandonRunAction(() => {
      setConfirming("abandon")
    }),
    retry: retryRunAction(() => void retry({ id, title })),
  }

  const abandon = async (target: { id: DevSpecSessionId; name: string }) => {
    const result = await abandonSpecSessionAction(target.id)
    if (result.ok) {
      toast.success("Run abandonné", { description: target.name })
      refresh()
    }
    return result
  }

  return (
    <>
      <RecordPageHeader
        leading={<GlyphTile icon={SPEC_SESSION_ICONS[session.type]} size="lg" />}
        title={title}
        badges={<RunStatusBadge status={runStatusOf(session.status)} />}
        subtitle={<HeaderSubtitle>{sessionSubtitleOf(session)}</HeaderSubtitle>}
        actions={
          <HeaderActions actions={sessionActionsOf(session).map((action) => buttons[action])} />
        }
      />
      <StopRunDialog
        target={confirming === "stop" ? { runId, name: title } : null}
        {...SESSION_STOP_TEXTS}
        onClose={close}
      />
      <AbandonRunDialog
        target={confirming === "abandon" ? { id, name: title } : null}
        description={SESSION_ABANDON_DESCRIPTIONS[session.retouch ? "retouch" : "launch"]}
        abandon={abandon}
        onClose={close}
      />
    </>
  )
}

function SessionAside({ session, children }: { session: SpecSessionView; children?: ReactNode }) {
  return (
    <>
      {children}
      <SessionSourcesCard sourceNames={session.sourceNames} />
      <SessionResultCard session={session} />
    </>
  )
}

interface LiveProps {
  session: SpecSessionView
  promptProps: ReturnType<typeof usePromptDraft>
  onRestart: () => void
}

// Une seule ouverture du flux pour la conversation et l'avancement
function LiveSession({ session, promptProps, onRestart }: LiveProps) {
  // Le tour suivi au montage : la chaîne apprend les suivants, un autre remonte ce composant
  const [runId] = useState(session.runId)
  // Repart à faux avec le fil : un run qui repart reprend les messages
  const [relaunchOnly, setRelaunchOnly] = useState(false)
  const chain = useRunChain(runId, sessionStatusTextsOf({ ...session, relaunchOnly }))
  const { tasks } = chain.thread
  // Retenu : une suite demandée d'ici ne fait pas redevenir le fil non lu
  const [threadRead, setThreadRead] = useState(false)
  if (chain.replayed && !threadRead) setThreadRead(true)
  const status = chain.status ?? runStatusOf(session.status)
  const progress = sessionProgressCardOf(tasks, status, threadRead)

  return (
    <FormColumns
      main={
        <SessionConversation
          session={session}
          chain={chain}
          promptProps={promptProps}
          onRestart={onRestart}
          relaunchOnly={relaunchOnly}
          onRelaunchOnly={() => {
            setRelaunchOnly(true)
          }}
        />
      }
      aside={
        <SessionAside session={session}>
          {progress.kind === "hidden" ? null : (
            <RunProgressCard description={progress.description} tasks={tasks} />
          )}
        </SessionAside>
      }
    />
  )
}

export function SpecSessionPage({ session, runKept }: SyncedDevSpecSession) {
  const promptProps = usePromptDraft()
  // Change la clé du fil, qui repart de la session relue : un autre tour, ou un run reparti d'ailleurs
  const [opening, setOpening] = useState(0)
  const restart = useCallback(() => {
    setOpening((count) => count + 1)
  }, [])

  return (
    <>
      <SessionHeader session={session} />
      {runKept ? (
        <LiveSession
          key={opening}
          session={session}
          promptProps={promptProps}
          onRestart={restart}
        />
      ) : (
        <FormColumns
          main={<PurgedConversation session={session} />}
          aside={<SessionAside session={session} />}
        />
      )}
    </>
  )
}
